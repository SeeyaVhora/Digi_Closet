/**
 * Place search for Location Finds: turns whatever the user typed ("bangalore,
 * karnataka, divyashree, polaris school of technology") into a point on the
 * map, as precisely as the data allows.
 *
 *   1. Google Places Text Search, when GOOGLE_PLACES_API_KEY is set: finds
 *      nearly any business, school or landmark.
 *   2. The whole text on Nominatim, then on Photon (komoot; fuzzier, good with
 *      partial names). Both are free OpenStreetMap search services.
 *   3. Piece by piece: the comma-separated parts are looked up on their own,
 *      the city/area ("anchor") is found, and the more specific parts are
 *      searched near it. The most specific match wins.
 *   4. Otherwise the anchor itself.
 *
 * When only part of the text could be placed, the result says so
 * (approximate + unmatched), so the page can tell the user instead of
 * pretending to be exact. Nothing is invented: every point comes from a
 * search service.
 */

const env = require('../../config/env');
const { haversineKm } = require('./geo');

const TIMEOUT_MS = 12000;
const PHOTON_TIMEOUT_MS = 6000;
const NEAR_ANCHOR_KM = 40;

// Words too common to identify a place on their own.
const GENERIC = new Set([
  'the', 'of', 'and', 'in', 'at', 'near', 'opp', 'opposite', 'behind', 'next', 'to', 'road', 'rd', 'street', 'st',
  'main', 'cross', 'lane', 'marg', 'nagar', 'layout', 'colony', 'sector', 'block', 'phase', 'stage', 'school',
  'college', 'university', 'institute', 'technology', 'tech', 'engineering', 'academy', 'international', 'public',
  'hospital', 'clinic', 'market', 'mall', 'plaza', 'tower', 'towers', 'park', 'apartment', 'apartments',
  'complex', 'centre', 'center', 'station', 'metro', 'bus', 'stop', 'temple', 'church', 'mosque', 'hotel',
  'office', 'building', 'city', 'town', 'village', 'district', 'india',
]);

// Photon place types, broadest first: these make a good anchor.
const BROAD_RANK = { country: 0, state: 1, county: 2, city: 3, district: 4, town: 4 };

const tokens = (text) => String(text || '')
  .toLowerCase()
  .normalize('NFKD')
  .replace(/[^a-z0-9\s]/g, ' ')
  .split(/\s+/)
  .filter(Boolean);

function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const temp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = temp;
    }
  }
  return row[b.length];
}

// "divyasree" ~ "divyashree"; short words must match exactly.
const sameWord = (a, b) => a === b || (a.length >= 5 && b.length >= 5 && editDistance(a, b) <= Math.floor(Math.min(a.length, b.length) / 5));

/**
 * Does a search result's name really match what was typed? Every
 * distinctive word typed must appear in the name, so "polaris school of
 * technology" never matches "School of Engineering and Technology".
 */
function namesMatch(typed, name) {
  const wanted = tokens(typed).filter((t) => !GENERIC.has(t) && t.length > 1);
  const have = tokens(name);
  if (!wanted.length) {
    const all = tokens(typed);
    return all.length > 0 && all.every((t) => have.some((h) => sameWord(t, h)));
  }
  return wanted.every((t) => have.some((h) => sameWord(t, h)));
}

const splitParts = (query) => {
  const seen = new Set();
  return query.split(/[,;\n|]+/).map((p) => p.trim().replace(/\s+/g, ' ')).filter((p) => {
    const key = p.toLowerCase();
    if (p.length < 2 || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

function photonLabel(props) {
  return [props.name, props.district || props.locality, props.city || props.county, props.state]
    .filter(Boolean)
    .filter((v, i, all) => all.indexOf(v) === i)
    .slice(0, 3)
    .join(', ');
}

function createGeocoder({
  nominatim, // (query) => { label, lat, lng } | null   (osmProvider.geocode)
  googleApiKey = env.GOOGLE_PLACES_API_KEY,
  photonUrl = env.PHOTON_API_URL,
  nominatimGapMs = 1100, // Nominatim usage policy: at most one request a second
  fetchImpl = (...args) => globalThis.fetch(...args),
} = {}) {
  async function getJson(url, init = {}, timeoutMs = TIMEOUT_MS) {
    const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`search failed (${res.status})`);
    return res.json();
  }

  async function google(query) {
    const data = await getJson('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': googleApiKey,
        'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.location',
      },
      body: JSON.stringify({ textQuery: query, regionCode: 'IN', maxResultCount: 1 }),
    });
    const place = data.places?.[0];
    const lat = place?.location?.latitude;
    const lng = place?.location?.longitude;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const label = [place.displayName?.text, place.formattedAddress].filter(Boolean).join(', ').slice(0, 160);
    return { label, lat, lng };
  }

  // Photon features for `query`, India first, optionally biased to a point.
  async function photon(query, near) {
    const params = new URLSearchParams({ q: query, limit: '8', lang: 'en' });
    if (near) {
      params.set('lat', String(near.lat));
      params.set('lon', String(near.lng));
    }
    const data = await getJson(`${photonUrl}/api/?${params}`, {
      headers: { 'User-Agent': env.OSM_USER_AGENT, Accept: 'application/json' },
    }, PHOTON_TIMEOUT_MS);
    return (data.features || [])
      .map((f) => ({
        name: f.properties?.name || '',
        type: f.properties?.type || f.properties?.osm_value || '',
        country: (f.properties?.countrycode || '').toLowerCase(),
        label: photonLabel(f.properties || {}),
        lat: f.geometry?.coordinates?.[1],
        lng: f.geometry?.coordinates?.[0],
      }))
      .filter((f) => Number.isFinite(f.lat) && Number.isFinite(f.lng));
  }

  // DigiCloset is India-first: other countries only when India has nothing.
  async function photonIndia(query, near) {
    const all = await photon(query, near);
    const india = all.filter((f) => f.country === 'in');
    return india.length ? india : all;
  }

  const safe = (promise) => promise.catch(() => null);

  return {
    async geocode(rawQuery) {
      const query = rawQuery.trim().replace(/\s+/g, ' ');
      const typedParts = splitParts(query);
      // A search can land on a shop inside the place ("Starbucks" for
      // "Phoenix Marketcity"): the point is right, but the label then shows
      // what was typed instead.
      const exact = (place) => {
        const [name, ...rest] = place.label.split(',');
        // Parts that only name the city or state ("Jaipur") don't count.
        const restWords = tokens(rest.join(' '));
        const relevant = typedParts.filter((p) => !tokens(p).every((t) => restWords.some((w) => sameWord(t, w))));
        const named = (relevant.length ? relevant : typedParts).some((p) => namesMatch(p, name) || namesMatch(name, p));
        return { ...place, label: named ? place.label : query, approximate: false, unmatched: [] };
      };

      if (googleApiKey) {
        const hit = await safe(google(query));
        if (hit) return exact(hit);
      }

      const whole = await safe(nominatim(query));
      if (whole) return exact(whole);
      let lastNominatim = Date.now();

      // One lookup: Photon, or Nominatim (at most one request a second, as
      // its usage policy asks) if Photon can't be reached.
      let photonDown = false;
      const lookup = async (text, near) => {
        if (!photonDown) {
          try {
            return await photonIndia(text, near);
          } catch {
            photonDown = true;
          }
        }
        const wait = lastNominatim + nominatimGapMs - Date.now();
        if (wait > 0) await new Promise((resolve) => { setTimeout(resolve, wait); });
        lastNominatim = Date.now();
        const place = await safe(nominatim(near ? `${text}, ${near.name}` : text));
        // Nominatim's top answer is trusted as the place typed, even when
        // spelled differently ("bangalore" -> "Bengaluru").
        return place ? [{
          name: place.label.split(',')[0], type: '', country: 'in', label: place.label, lat: place.lat, lng: place.lng, trusted: true,
        }] : [];
      };

      const parts = splitParts(query).slice(0, 6);
      if (parts.length <= 1) {
        // One phrase: the fuzzier search, keeping only real name matches.
        const hit = (await lookup(query)).find((f) => namesMatch(query, f.name));
        return hit ? exact({ label: hit.label || hit.name, lat: hit.lat, lng: hit.lng }) : null;
      }

      // Piece by piece (one at a time, to be gentle on the free services):
      // which parts are a city/area, which are specific?
      const looked = [];
      for (const part of parts) looked.push({ part, results: await lookup(part) });
      const broad = looked
        .map(({ part, results }) => {
          // A city or area: a matching name, or the top result even when it
          // is spelled differently ("bangalore" -> "Bengaluru").
          const top = results.find((r, i) => r.type in BROAD_RANK && (i === 0 || namesMatch(part, r.name)));
          return top ? { part, place: top, rank: BROAD_RANK[top.type] } : null;
        })
        .filter(Boolean)
        .sort((a, b) => b.rank - a.rank); // most local first
      let anchor = broad[0] || null;
      const broadParts = new Set(broad.map((b) => b.part));

      // Without place types (Photon unreachable): city and state answers have
      // short addresses ("Bengaluru, Karnataka", "Karnataka"). The one that
      // sits inside the others (Bengaluru's address names Karnataka) is the
      // most local and steers the search.
      if (!anchor) {
        const found = looked
          // Trust a differently spelled answer only for a city or state.
          .map(({ part, results }) => ({
            part,
            place: results.find((r) => (r.trusted && r.label.split(',').length <= 2) || namesMatch(part, r.name)),
          }))
          .filter((f) => f.place);
        const areas = found.filter((f) => f.place.label.split(',').length <= 2);
        const insideOthers = (f) => areas.filter((o) => o !== f && tokens(f.place.label).includes(tokens(o.place.name)[0])).length;
        const pick = [...areas].sort((a, b) => insideOthers(b) - insideOthers(a)
          || b.place.label.split(',').length - a.place.label.split(',').length)[0] || found[0];
        if (pick) anchor = { part: pick.part, place: pick.place, rank: -1 };
        areas.forEach((a) => broadParts.add(a.part)); // context, not something to find
        if (pick) broadParts.add(pick.part);
      }
      const specific = parts.filter((p) => !broadParts.has(p));

      // Most specific first: the longest, most distinctive phrases.
      const candidates = [];
      for (const part of specific) {
        const near = anchor && anchor.part !== part ? anchor.place : null;
        const matches = (r) => namesMatch(part, r.name)
          && (!near || haversineKm(near, r) <= NEAR_ANCHOR_KM)
          && !(near && r.name === near.name); // not the city itself
        let hit = null;
        if (near) {
          // Photon: with the city in the text first, then just the phrase
          // near it. (The Nominatim fallback adds the city itself.)
          const withCity = photonDown ? [] : await lookup(`${part} ${near.name}`, near);
          hit = withCity.find(matches) || (await lookup(part, near)).find(matches);
        } else {
          hit = (looked.find((l) => l.part === part)?.results || []).find(matches);
        }
        if (hit) candidates.push({ part, hit, weight: tokens(part).filter((t) => !GENERIC.has(t)).length });
      }

      if (candidates.length) {
        // Prefer the part typed with the most distinctive words, then the last one typed.
        const best = candidates.sort((a, b) => b.weight - a.weight)[0];
        const unmatched = specific.filter((p) => !candidates.some((c) => c.part === p));
        const label = [best.hit.name, anchor?.place.name].filter(Boolean).filter((v, i, all) => all.indexOf(v) === i).join(', ');
        return { label, lat: best.hit.lat, lng: best.hit.lng, approximate: unmatched.length > 0, unmatched };
      }

      if (anchor) {
        return {
          label: anchor.place.label || anchor.place.name,
          lat: anchor.place.lat,
          lng: anchor.place.lng,
          approximate: specific.length > 0,
          unmatched: specific,
        };
      }
      return null;
    },
  };
}

module.exports = { createGeocoder, namesMatch, splitParts };
