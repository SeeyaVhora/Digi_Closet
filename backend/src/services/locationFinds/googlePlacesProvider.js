/**
 * Google Places (New) provider for Location Finds, used when
 * GOOGLE_PLACES_API_KEY is set. Gives live Google Maps data: store photos,
 * ratings, open-now status and websites.
 *
 *   Nearby:   POST places:searchNearby (clothing, footwear, jewellery and
 *             department stores; malls and markets for the browsing strip)
 *   Details:  GET places/{id}
 *   Photos:   GET {photo}/media?skipHttpRedirect=true -> a public photo URL,
 *             so the API key never reaches the browser
 *
 * Geocoding of typed places stays with Nominatim (osmProvider).
 * Only fields Google returns are used; nothing is filled in.
 */

const env = require('../../config/env');

const API = 'https://places.googleapis.com/v1';
const TIMEOUT_MS = 15000;
const PHOTO_LIMIT = 24; // photos resolved per search (each is a billed call)
const ID_PATTERN = /^gplace-([A-Za-z0-9_-]{10,300})$/;

const PLACE_FIELDS = [
  'id', 'displayName', 'formattedAddress', 'addressComponents', 'location', 'types', 'primaryType',
  'websiteUri', 'nationalPhoneNumber', 'internationalPhoneNumber', 'rating', 'userRatingCount',
  'currentOpeningHours.openNow', 'regularOpeningHours.weekdayDescriptions', 'photos', 'googleMapsUri',
  'editorialSummary',
];

// Each group is one Nearby Search (20 results max per call). Spots failing
// doesn't fail the search.
const SEARCH_GROUPS = [
  { types: ['clothing_store'], required: true },
  { types: ['shoe_store', 'jewelry_store', 'department_store'], required: true },
  { types: ['shopping_mall', 'market'], required: false },
];

const ATTRIBUTION = { label: 'Google Maps', url: 'https://www.google.com/maps' };

function providerError(message, statusCode = 503) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function component(place, type) {
  return (place.addressComponents || []).find((c) => c.types?.includes(type))?.longText || null;
}

function parsePhone(place) {
  const raw = place.nationalPhoneNumber || place.internationalPhoneNumber;
  if (!raw) return null;
  const tel = (place.internationalPhoneNumber || raw).replace(/[^\d+]/g, '');
  return tel.replace(/\D/g, '').length >= 6 ? { display: raw.slice(0, 40), tel } : null;
}

function placeKind(place) {
  const type = place.primaryType || '';
  if (type === 'shopping_mall') return 'mall';
  if (type === 'market') return 'market';
  return null;
}

/** Google place -> provider-neutral store. */
function normalisePlace(place) {
  const name = place.displayName?.text?.trim();
  const lat = place.location?.latitude;
  const lng = place.location?.longitude;
  if (!place.id || !name || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const photo = place.photos?.[0];
  return {
    id: `gplace-${place.id}`,
    name: name.slice(0, 120),
    location: { lat, lng },
    kind: placeKind(place),
    street: component(place, 'route'),
    area: component(place, 'sublocality_level_1') || component(place, 'neighborhood') || component(place, 'sublocality'),
    shop: null,
    clothes: [],
    placeTypes: place.types || [],
    brand: null,
    description: place.editorialSummary?.text?.slice(0, 500) || null,
    address: place.formattedAddress?.slice(0, 200) || null,
    phone: parsePhone(place),
    website: place.websiteUri || null,
    openingHours: place.regularOpeningHours?.weekdayDescriptions?.join(' · ').slice(0, 400) || null,
    rating: typeof place.rating === 'number' ? place.rating : null,
    ratingCount: place.userRatingCount ?? null,
    openNow: typeof place.currentOpeningHours?.openNow === 'boolean' ? place.currentOpeningHours.openNow : null,
    imageUrl: null,
    imageCredit: photo?.authorAttributions?.[0]?.displayName || null,
    photoName: photo?.name || null,
    source: ATTRIBUTION,
    details: {
      email: null,
      instagram: null,
      payments: [],
      wheelchair: null,
      secondHand: null,
      sourceUrl: place.googleMapsUri || null,
    },
  };
}

function createGooglePlacesProvider({ apiKey = env.GOOGLE_PLACES_API_KEY, fetchImpl = (...args) => globalThis.fetch(...args) } = {}) {
  async function call(url, init = {}) {
    let res;
    try {
      res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw providerError('Google Maps took too long to respond. Please try again.', 504);
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) throw providerError(`Google Maps is unavailable right now (${data?.error?.status || res.status}).`);
    return data || {};
  }

  // Public photo URL for a photo resource, or null.
  async function photoUrl(photoName) {
    try {
      const data = await call(`${API}/${photoName}/media?maxWidthPx=640&skipHttpRedirect=true&key=${encodeURIComponent(apiKey)}`);
      return typeof data.photoUri === 'string' && data.photoUri.startsWith('https://') ? data.photoUri : null;
    } catch {
      return null;
    }
  }

  async function withPhotos(stores) {
    await Promise.all(stores.slice(0, PHOTO_LIMIT).map(async (store) => {
      if (store.photoName) store.imageUrl = await photoUrl(store.photoName);
    }));
    // The photo resource name stays server-side.
    return stores.map(({ photoName: _photoName, ...store }) => store);
  }

  return {
    name: 'google',
    attribution: ATTRIBUTION,
    supportsRatings: true,

    async searchNearby({ lat, lng, radiusKm }) {
      const headers = {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': PLACE_FIELDS.map((f) => `places.${f}`).join(','),
      };
      const results = await Promise.allSettled(SEARCH_GROUPS.map((group) => call(`${API}/places:searchNearby`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          includedTypes: group.types,
          maxResultCount: 20,
          rankPreference: 'DISTANCE',
          locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius: Math.min(radiusKm * 1000, 50000) } },
        }),
      })));
      const failed = results.find((r, i) => r.status === 'rejected' && SEARCH_GROUPS[i].required);
      if (failed) throw failed.reason;

      const seen = new Set();
      const stores = [];
      results.forEach((r) => {
        if (r.status !== 'fulfilled') return;
        (r.value.places || []).forEach((place) => {
          const store = normalisePlace(place);
          if (store && !seen.has(store.id)) {
            seen.add(store.id);
            stores.push(store);
          }
        });
      });
      return withPhotos(stores);
    },

    async getStore(id) {
      const match = ID_PATTERN.exec(id);
      if (!match) return null;
      const place = await call(`${API}/places/${match[1]}`, {
        headers: { 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': PLACE_FIELDS.join(',') },
      });
      const store = normalisePlace(place);
      return store ? (await withPhotos([store]))[0] : null;
    },

    isValidStoreId: (id) => ID_PATTERN.test(id),
  };
}

/**
 * Google first, OpenStreetMap when Google fails. Typed places are geocoded
 * with OpenStreetMap's Nominatim either way.
 */
function withOsmFallback(google, osm) {
  return {
    name: 'google+openstreetmap',
    attribution: osm.attribution,
    supportsRatings: true,
    async searchNearby(args) {
      try {
        return await google.searchNearby(args);
      } catch {
        return osm.searchNearby(args);
      }
    },
    getStore: (id) => (google.isValidStoreId(id) ? google.getStore(id) : osm.getStore(id)),
    isValidStoreId: (id) => google.isValidStoreId(id) || osm.isValidStoreId(id),
    geocode: (query) => osm.geocode(query),
  };
}

module.exports = { createGooglePlacesProvider, withOsmFallback, normalisePlace };
