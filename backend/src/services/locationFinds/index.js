/**
 * Location Finds: physical fashion stores near a point.
 *
 * The provider (Google Places when GOOGLE_PLACES_API_KEY is set, otherwise
 * OpenStreetMap) returns raw nearby shops, markets and malls. This service
 * measures each one's distance from the user's exact point, enforces the
 * radius strictly, classifies the fashion specialisation, ranks the results
 * and finds "fashion spots": markets, malls, and streets or clusters with
 * several fashion shops.
 *
 * Privacy: coordinates are never stored or logged. The provider and the
 * short-lived in-memory cache only ever see the point rounded to ~110 m.
 */

const { haversineKm, coarsen, COARSEN_MARGIN_KM } = require('./geo');
const { classifyStore, CATEGORIES } = require('./storeClassifier');
const { createOsmProvider } = require('./osmProvider');
const { createGooglePlacesProvider, withOsmFallback } = require('./googlePlacesProvider');
const { createGeocoder } = require('./geocoder');
const env = require('../../config/env');

const DEFAULT_RADIUS_KM = 5;
const MIN_RADIUS_KM = 0.5;
const MAX_RADIUS_KM = 10;
const MAX_RESULTS = 60;
const MAX_SPOTS = 12;
const STREET_MIN_STORES = 3; // shops on one street to call it a fashion street
const CLUSTER_MIN_STORES = 5; // shops in one ~330 m cell with no common street
const CLUSTER_CELL_DEG = 0.003;
// Map markets carry no speciality, so food and grocery markets are left out by name.
const NON_FASHION_MARKET = /\b(fruits?|vegetables?|veg|sabzi|subzi|mandi|fish|meat|mutton|chicken|grains?|anaj|flowers?|phool|kirana|grocery|grocers?|food|dairy)\b/i;

const NEARBY_TTL_MS = 10 * 60 * 1000;
const DETAILS_TTL_MS = 30 * 60 * 1000;
const GEOCODE_TTL_MS = 24 * 60 * 60 * 1000;

class TtlCache {
  constructor(ttlMs, maxEntries) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.entries = new Map();
  }

  get(key) {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.at > this.ttlMs) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key, value) {
    this.entries.delete(key);
    this.entries.set(key, { value, at: Date.now() });
    if (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value);
  }
}

/**
 * How useful a result is: a clear specialisation and complete details rank
 * higher. Used to choose which stores to keep in dense areas and for the
 * "Relevant first" sort.
 */
function relevanceScore(store, classification) {
  const specialised = classification.categories.filter((id) => id !== 'all-fashion').length;
  return Math.min(specialised, 3) * 2
    + (classification.categoryBasis === 'listing' ? 2 : classification.categoryBasis === 'name' ? 1 : 0)
    + [store.address, store.phone, store.openingHours, store.website, store.rating].filter(Boolean).length;
}

// Card-level fields; the details endpoint adds the rest.
function toListItem(store, classification, distanceKm) {
  return {
    id: store.id,
    name: store.name,
    brand: store.brand,
    ...classification,
    distanceKm: Math.round(distanceKm * 100) / 100,
    location: store.location,
    address: store.address,
    phone: store.phone,
    website: store.website,
    openingHours: store.openingHours,
    rating: store.rating,
    ratingCount: store.ratingCount,
    openNow: store.openNow,
    imageUrl: store.imageUrl,
    imageCredit: store.imageCredit || null,
    relevance: relevanceScore(store, classification),
  };
}

const mostCommon = (values) => {
  const counts = new Map();
  values.filter(Boolean).forEach((v) => counts.set(v, (counts.get(v) || 0) + 1));
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
};

const centroid = (points) => ({
  lat: points.reduce((sum, p) => sum + p.lat, 0) / points.length,
  lng: points.reduce((sum, p) => sum + p.lng, 0) / points.length,
});

const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

/**
 * Places to browse many shops at once, all from the data itself:
 *   - markets and malls the map lists;
 *   - streets with STREET_MIN_STORES+ fashion shops on the same addr:street;
 *   - dense clusters of shops without a shared street name.
 * `shops` are { store, item } pairs inside the radius; `listed` the ids of
 * stores in the response, so a spot can highlight its stores on the map.
 */
function findSpots(point, shops, markets, listed) {
  const spots = [];
  const summarise = (members) => {
    const location = centroid(members.map((m) => m.store.location));
    return {
      location,
      distanceKm: Math.round(haversineKm(point, location) * 100) / 100,
      storeCount: members.length,
      categories: [...new Set(members.map((m) => m.item.primaryCategory))].slice(0, 4),
      storeIds: members.map((m) => m.item.id).filter((id) => listed.has(id)),
    };
  };

  const byStreet = new Map();
  shops.forEach((m) => {
    if (!m.store.street) return;
    const key = m.store.street.toLowerCase().replace(/\s+/g, ' ').trim();
    if (!byStreet.has(key)) byStreet.set(key, []);
    byStreet.get(key).push(m);
  });
  const onStreet = new Set();
  byStreet.forEach((members, key) => {
    if (members.length < STREET_MIN_STORES) return;
    members.forEach((m) => onStreet.add(m.item.id));
    spots.push({
      id: `street-${slug(key)}`,
      type: 'street',
      name: mostCommon(members.map((m) => m.store.street)),
      area: mostCommon(members.map((m) => m.store.area)),
      ...summarise(members),
    });
  });

  const byCell = new Map();
  shops.forEach((m) => {
    if (onStreet.has(m.item.id)) return;
    const key = `${Math.floor(m.store.location.lat / CLUSTER_CELL_DEG)}:${Math.floor(m.store.location.lng / CLUSTER_CELL_DEG)}`;
    if (!byCell.has(key)) byCell.set(key, []);
    byCell.get(key).push(m);
  });
  // Neighbouring cells often share a name (one big bazaar), so clusters are
  // grouped by name and summarised once.
  const clusters = new Map();
  byCell.forEach((members, key) => {
    if (members.length < CLUSTER_MIN_STORES) return;
    const area = mostCommon(members.map((m) => m.store.area));
    const middle = centroid(members.map((m) => m.store.location));
    const nearMarket = markets.find((mk) => haversineKm(middle, mk.store.location) <= 0.4);
    const name = area || (nearMarket ? nearMarket.store.name : `Shops around ${members[0].store.name}`);
    const nameKey = name.toLowerCase();
    if (!clusters.has(nameKey)) clusters.set(nameKey, { key, name, nearMarket, members: [] });
    clusters.get(nameKey).members.push(...members);
  });

  // A market or mall that a cluster is named after takes over its shops.
  const marketByName = new Map();
  markets.forEach((mk) => {
    const nameKey = mk.store.name.toLowerCase();
    if (!marketByName.has(nameKey)) marketByName.set(nameKey, mk); // nearest first
  });
  clusters.forEach(({ key, name, nearMarket, members }, nameKey) => {
    const market = marketByName.get(nameKey);
    if (market) {
      market.members = [...(market.members || []), ...members];
      return;
    }
    spots.push({
      id: `cluster-${key}`,
      type: 'cluster',
      name,
      area: nearMarket && nearMarket.store.name.toLowerCase() !== nameKey ? nearMarket.store.name : null,
      ...summarise(members),
    });
  });

  marketByName.forEach(({ store, distanceKm, members }) => {
    const shopsInside = members ? summarise(members) : null;
    spots.push({
      id: store.id,
      type: store.kind,
      name: store.name,
      area: store.area,
      address: store.address,
      imageUrl: store.imageUrl,
      location: store.location,
      distanceKm: Math.round(distanceKm * 100) / 100,
      storeCount: shopsInside ? shopsInside.storeCount : null,
      categories: shopsInside ? shopsInside.categories : [],
      storeIds: shopsInside ? shopsInside.storeIds : [],
    });
  });

  // Streets and clusters with the most shops first, then markets by distance.
  return spots
    .sort((a, b) => (b.storeCount ?? -1) - (a.storeCount ?? -1) || a.distanceKm - b.distanceKm)
    .slice(0, MAX_SPOTS);
}

function createDefaultProvider() {
  const osm = createOsmProvider();
  return env.GOOGLE_PLACES_API_KEY ? withOsmFallback(createGooglePlacesProvider(), osm) : osm;
}

function createLocationFindsService({ provider = createDefaultProvider(), geocoder } = {}) {
  // Typed places: Google (with a key), then OpenStreetMap search, then a
  // piece-by-piece fuzzy search (see geocoder.js).
  const places = geocoder || createGeocoder({ nominatim: (q) => provider.geocode(q) });
  const nearbyCache = new TtlCache(NEARBY_TTL_MS, 200);
  const detailsCache = new TtlCache(DETAILS_TTL_MS, 500);
  const geocodeCache = new TtlCache(GEOCODE_TTL_MS, 500);

  return {
    categories: CATEGORIES,
    isValidStoreId: (id) => provider.isValidStoreId(id),

    async findNearby({ lat, lng, radiusKm = DEFAULT_RADIUS_KM, refresh = false }) {
      const coarse = coarsen({ lat, lng });
      const key = `${coarse.lat},${coarse.lng},${radiusKm}`;
      let raw = refresh ? undefined : nearbyCache.get(key);
      if (!raw) {
        // Search slightly wider around the rounded point so no store within
        // radiusKm of the exact point is missed; the filter below trims it.
        raw = await provider.searchNearby({ ...coarse, radiusKm: radiusKm + COARSEN_MARGIN_KM });
        nearbyCache.set(key, raw);
      }

      const seen = new Set();
      const shops = [];
      const markets = [];
      for (const store of raw) {
        if (seen.has(store.id)) continue;
        seen.add(store.id);
        const distanceKm = haversineKm({ lat, lng }, store.location);
        if (distanceKm > radiusKm) continue;
        if (store.kind) {
          if (!NON_FASHION_MARKET.test(store.name)) markets.push({ store, distanceKm });
        }
        else shops.push({ store, item: toListItem(store, classifyStore(store), distanceKm) });
      }

      // Dense markets can have hundreds of shops: keep the most useful ones.
      const stores = shops.map((m) => m.item)
        .sort((a, b) => b.relevance - a.relevance || a.distanceKm - b.distanceKm)
        .slice(0, MAX_RESULTS)
        .sort((a, b) => a.distanceKm - b.distanceKm);
      const listed = new Set(stores.map((st) => st.id));

      return {
        radiusKm,
        stores,
        count: stores.length,
        totalFound: shops.length,
        spots: findSpots({ lat, lng }, shops, markets.sort((a, b) => a.distanceKm - b.distanceKm), listed),
        hasRatings: stores.some((st) => st.rating != null),
        source: raw.find((st) => st.source)?.source || provider.attribution,
      };
    },

    async getStoreDetails(id) {
      let store = detailsCache.get(id);
      if (store === undefined) {
        store = await provider.getStore(id);
        detailsCache.set(id, store);
      }
      if (!store) return null;
      return {
        ...store,
        ...classifyStore(store),
        shop: undefined,
        clothes: undefined,
        placeTypes: undefined,
        source: store.source || provider.attribution,
      };
    },

    async geocode(query) {
      const key = query.trim().toLowerCase();
      let place = geocodeCache.get(key);
      if (place === undefined) {
        place = await places.geocode(query.trim());
        geocodeCache.set(key, place);
      }
      return place;
    },
  };
}

module.exports = {
  createLocationFindsService,
  locationFinds: createLocationFindsService(),
  DEFAULT_RADIUS_KM,
  MIN_RADIUS_KM,
  MAX_RADIUS_KM,
  MAX_RESULTS,
};
