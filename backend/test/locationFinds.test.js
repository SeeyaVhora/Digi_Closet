const { test } = require('node:test');
const assert = require('node:assert/strict');
require('./helpers');

const { haversineKm, coarsen } = require('../src/services/locationFinds/geo');
const { classifyStore } = require('../src/services/locationFinds/storeClassifier');
const { createOsmProvider, normaliseElement, parseImage } = require('../src/services/locationFinds/osmProvider');
const { normalisePlace, createGooglePlacesProvider, withOsmFallback } = require('../src/services/locationFinds/googlePlacesProvider');
const { createLocationFindsService, MAX_RESULTS } = require('../src/services/locationFinds');
const { createRouter, describeStep } = require('../src/services/locationFinds/routing');
const { createGeocoder, namesMatch, splitParts } = require('../src/services/locationFinds/geocoder');

const JAIPUR = { lat: 26.9124, lng: 75.7873 };

// A point `km` kilometres due north of `origin` (1° latitude ≈ 111.195 km).
const north = (origin, km) => ({ lat: origin.lat + km / 111.195, lng: origin.lng });

// --- geo ---------------------------------------------------------------

test('haversine matches known distances', () => {
  assert.equal(haversineKm(JAIPUR, JAIPUR), 0);
  // Jaipur -> Delhi is ~238 km in a straight line.
  const delhi = { lat: 28.6139, lng: 77.209 };
  assert.ok(Math.abs(haversineKm(JAIPUR, delhi) - 238) < 3);
  assert.ok(Math.abs(haversineKm(JAIPUR, north(JAIPUR, 5)) - 5) < 0.01);
});

test('coarsen rounds to 3 decimals', () => {
  assert.deepEqual(coarsen({ lat: 26.912449, lng: 75.787351 }), { lat: 26.912, lng: 75.787 });
});

// --- classifier --------------------------------------------------------

const cats = (store) => classifyStore({ name: '', ...store }).categories;

test('plain clothing store falls back to All-Fashion, never a niche', () => {
  const result = classifyStore({ name: 'Sharma Garments', shop: 'clothes' });
  assert.deepEqual(result.categories, ['all-fashion']);
  assert.equal(result.primaryCategory, 'all-fashion');
  assert.equal(result.categoryBasis, 'general');
});

test('name keywords classify ethnic, bridal, formal and streetwear stores', () => {
  assert.deepEqual(cats({ name: 'Royal Saree Palace' }), ['ethnic', 'womens']);
  assert.deepEqual(cats({ name: 'Dulhan Bridal Studio' }), ['bridal', 'festive']);
  assert.deepEqual(cats({ name: 'The Suit Room' }), ['formal']);
  assert.deepEqual(cats({ name: 'Urban Hype Streetwear' }), ['streetwear']);
  assert.deepEqual(cats({ name: 'Manyavar' }), ['ethnic', 'festive', 'mens']);
});

test("matching is whole-word: 'women' does not imply men, 'Mango' is not men", () => {
  assert.deepEqual(cats({ name: "Women's Corner" }), ['womens']);
  assert.deepEqual(cats({ name: 'Mango' }), ['all-fashion']);
  assert.deepEqual(cats({ name: 'Suitcase World' }), ['all-fashion']);
});

test('OSM listing tags are used and reported as the basis', () => {
  const result = classifyStore({ name: 'Kapoor & Sons', shop: 'clothes', clothes: ['men', 'suits'] });
  assert.deepEqual(result.categories, ['formal', 'mens']);
  assert.equal(result.primaryCategory, 'formal');
  assert.equal(result.categoryBasis, 'listing');
});

test('department stores stay All-Fashion even with other hints', () => {
  const result = classifyStore({ name: 'Shoppers Stop', shop: 'department_store', clothes: ['women', 'men'] });
  assert.ok(result.categories.includes('all-fashion'));
  assert.ok(result.categories.includes('womens'));
});

test('gender alone is the primary category only when nothing more specific exists', () => {
  assert.equal(classifyStore({ name: 'Ladies Kurti Corner' }).primaryCategory, 'ethnic');
  assert.equal(classifyStore({ name: 'Gents Collection' }).primaryCategory, 'mens');
});

// --- OSM normalisation -------------------------------------------------

test('normaliseElement keeps only mapped data and validates contact fields', () => {
  const store = normaliseElement({
    type: 'way',
    id: 42,
    center: { lat: 26.92, lon: 75.79 },
    tags: {
      shop: 'clothes',
      name: 'Rangoli Ethnic',
      'addr:street': 'MI Road',
      'addr:city': 'Jaipur',
      phone: '+91 141 222 3344; +91 98290 00000',
      website: 'rangoli.example.com',
      opening_hours: 'Mo-Sa 10:30-21:00',
      'contact:instagram': '@rangoli.jaipur',
      'payment:upi': 'yes',
    },
  });
  assert.equal(store.id, 'osm-way-42');
  assert.deepEqual(store.location, { lat: 26.92, lng: 75.79 });
  assert.equal(store.address, 'MI Road, Jaipur');
  assert.deepEqual(store.phone, { display: '+91 141 222 3344', tel: '+911412223344' });
  assert.equal(store.website, 'https://rangoli.example.com/');
  assert.equal(store.details.instagram, 'https://www.instagram.com/rangoli.jaipur');
  assert.deepEqual(store.details.payments, ['UPI']);
  assert.equal(store.rating, null);
  assert.equal(store.imageUrl, null);
});

test('normaliseElement drops unnamed shops and bad contact data', () => {
  assert.equal(normaliseElement({ type: 'node', id: 1, lat: 1, lon: 1, tags: { shop: 'clothes' } }), null);
  const store = normaliseElement({
    type: 'node', id: 2, lat: 1, lon: 1,
    tags: { shop: 'clothes', name: 'X', phone: '12', website: 'not a url', 'addr:postcode': '302001' },
  });
  assert.equal(store.phone, null);
  assert.equal(store.website, null);
  assert.equal(store.address, null, 'a lone postcode is not an address');
});

test('OSM provider sends an Overpass query around the point and maps errors', async () => {
  const requests = [];
  const provider = createOsmProvider({
    fetchImpl: async (url, init) => {
      requests.push({ url, init });
      return { ok: true, status: 200, json: async () => ({ elements: [{ type: 'node', id: 7, lat: 26.91, lon: 75.78, tags: { shop: 'boutique', name: 'B' } }] }) };
    },
  });
  const stores = await provider.searchNearby({ lat: 26.912, lng: 75.787, radiusKm: 5.08 });
  assert.equal(stores.length, 1);
  const query = new URLSearchParams(requests[0].init.body).get('data');
  assert.match(query, /around:5080,26\.912,75\.787/);
  assert.match(query, /shop"~"\^\(clothes\|boutique/);
  assert.ok(requests[0].init.headers['User-Agent']);

  const busy = createOsmProvider({ fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({}) }) });
  await assert.rejects(busy.searchNearby({ lat: 1, lng: 1, radiusKm: 5 }), { statusCode: 503 });
});

test('OSM provider queries every Overpass instance at once and uses the first good answer', async () => {
  const urls = [];
  const provider = createOsmProvider({
    fetchImpl: async (url) => {
      urls.push(url);
      return url.includes('overpass-a')
        ? { ok: false, status: 502, json: async () => ({}) }
        : { ok: true, status: 200, json: async () => ({ elements: [] }) };
    },
  });
  assert.deepEqual(await provider.searchNearby({ lat: 1, lng: 1, radiusKm: 5 }), []);
  assert.equal(urls.length, 2, 'both instances are asked in parallel');

  // When every instance fails, the "busy" message wins over a timeout.
  const allDown = createOsmProvider({
    fetchImpl: async (url) => {
      if (url.includes('overpass-a')) throw new Error('timeout');
      return { ok: false, status: 503, json: async () => ({}) };
    },
  });
  await assert.rejects(allDown.searchNearby({ lat: 1, lng: 1, radiusKm: 5 }), /busy/);

  const badRequest = createOsmProvider({
    fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({}) }),
  });
  await assert.rejects(badRequest.searchNearby({ lat: 1, lng: 1, radiusKm: 5 }), /unavailable/);
});

test('OSM search includes accessories, markets and malls', async () => {
  let body = '';
  const provider = createOsmProvider({
    fetchImpl: async (url, init) => {
      body = decodeURIComponent(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          elements: [
            { type: 'node', id: 1, lat: 1, lon: 1, tags: { name: 'Johari Bazaar', amenity: 'marketplace' } },
            { type: 'node', id: 2, lat: 1, lon: 1, tags: { name: 'Shoe Corner', shop: 'shoes', 'addr:street': 'MI Road', image: 'https://example.com/shop.jpg' } },
          ],
        }),
      };
    },
  });
  const [market, shoes] = await provider.searchNearby({ lat: 1, lng: 1, radiusKm: 5 });
  assert.match(body, /shoes\|jewelry/);
  assert.match(body, /"amenity"="marketplace"/);
  assert.match(body, /"shop"="mall"/);
  assert.equal(market.kind, 'market');
  assert.equal(shoes.kind, null);
  assert.equal(shoes.street, 'MI Road');
  assert.equal(shoes.imageUrl, 'https://example.com/shop.jpg');
  assert.deepEqual(classifyStore(shoes).categories, ['accessories']);
});

test('parseImage accepts direct images and Commons files only', () => {
  assert.equal(parseImage({ image: 'https://example.com/a.JPG' }), 'https://example.com/a.JPG');
  assert.equal(parseImage({ image: 'https://example.com/page' }), null);
  assert.match(parseImage({ wikimedia_commons: 'File:Shop front.jpg' }), /Special:FilePath\/Shop%20front\.jpg/);
  assert.equal(parseImage({ wikimedia_commons: 'Category:Shops' }), null);
});

test('Google place is normalised with kind, street and source', () => {
  const store = normalisePlace({
    id: 'ChIJabcdefghij',
    displayName: { text: 'Fab Store' },
    location: { latitude: 26.9, longitude: 75.8 },
    primaryType: 'clothing_store',
    types: ['clothing_store', 'store'],
    addressComponents: [{ longText: 'MI Road', types: ['route'] }, { longText: 'C Scheme', types: ['sublocality_level_1'] }],
    rating: 4.4,
    userRatingCount: 120,
    currentOpeningHours: { openNow: true },
    websiteUri: 'https://fab.example.com',
    photos: [{ name: 'places/ChIJabcdefghij/photos/p1', authorAttributions: [{ displayName: 'Asha' }] }],
  });
  assert.equal(store.id, 'gplace-ChIJabcdefghij');
  assert.equal(store.kind, null);
  assert.equal(store.street, 'MI Road');
  assert.equal(store.area, 'C Scheme');
  assert.equal(store.openNow, true);
  assert.equal(store.imageCredit, 'Asha');
  assert.equal(store.source.label, 'Google Maps');
  assert.equal(normalisePlace({ id: 'x', displayName: { text: 'Mall' }, location: { latitude: 1, longitude: 1 }, primaryType: 'shopping_mall' }).kind, 'mall');
});

test('Google provider resolves photos server-side and falls back to OSM on failure', async () => {
  const google = createGooglePlacesProvider({
    apiKey: 'k',
    fetchImpl: async (url) => {
      if (url.includes('/media?')) return { ok: true, json: async () => ({ photoUri: 'https://lh3.googleusercontent.com/p1' }) };
      return {
        ok: true,
        json: async () => ({
          places: [{ id: 'ChIJabcdefghij', displayName: { text: 'Fab Store' }, location: { latitude: 1, longitude: 1 }, photos: [{ name: 'places/ChIJabcdefghij/photos/p1' }] }],
        }),
      };
    },
  });
  const [store] = await google.searchNearby({ lat: 1, lng: 1, radiusKm: 5 });
  assert.equal(store.imageUrl, 'https://lh3.googleusercontent.com/p1');
  assert.equal(store.photoName, undefined, 'the photo resource name is not sent to the browser');

  const broken = createGooglePlacesProvider({ apiKey: 'k', fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({}) }) });
  const osm = { attribution: {}, searchNearby: async () => ['osm-result'], isValidStoreId: () => false, geocode: async () => null };
  assert.deepEqual(await withOsmFallback(broken, osm).searchNearby({ lat: 1, lng: 1, radiusKm: 5 }), ['osm-result']);
});

test('geocode prefers the Indian match', async () => {
  const provider = createOsmProvider({
    fetchImpl: async () => ({
      ok: true,
      json: async () => ([
        { lat: '40.1', lon: '-75.1', name: 'Jaipur', address: { country_code: 'us', state: 'PA' } },
        { lat: '26.91', lon: '75.78', name: 'Jaipur', address: { country_code: 'in', state: 'Rajasthan' } },
      ]),
    }),
  });
  assert.deepEqual(await provider.geocode('Jaipur'), { label: 'Jaipur, Rajasthan', lat: 26.91, lng: 75.78 });
});

// --- service -----------------------------------------------------------

function stubProvider(stores) {
  const provider = {
    calls: [],
    attribution: { label: 'test', url: 'https://example.com' },
    isValidStoreId: () => true,
    searchNearby: async (args) => { provider.calls.push(args); return stores; },
    getStore: async (id) => stores.find((s) => s.id === id) || null,
    geocode: async () => null,
  };
  return provider;
}

const rawStore = (id, point, extra = {}) => ({
  id, name: `Store ${id}`, location: point, clothes: [], placeTypes: [], ...extra,
});

test('service enforces the radius from the exact point and sorts nearest first', async () => {
  const provider = stubProvider([
    rawStore('far', north(JAIPUR, 5.3)),
    rawStore('mid', north(JAIPUR, 2), { name: 'Bridal House' }),
    rawStore('near', north(JAIPUR, 0.4)),
    rawStore('near', north(JAIPUR, 0.4)), // duplicate id
  ]);
  const service = createLocationFindsService({ provider });
  const result = await service.findNearby({ ...JAIPUR, radiusKm: 5 });

  assert.deepEqual(result.stores.map((s) => s.id), ['near', 'mid']);
  assert.ok(result.stores.every((s) => s.distanceKm <= 5));
  assert.deepEqual(result.stores[1].categories, ['bridal', 'festive']);
  assert.equal(result.hasRatings, false);

  // The provider only saw the rounded point, with a margin on the radius.
  assert.deepEqual(provider.calls[0], { lat: 26.912, lng: 75.787, radiusKm: 5.08 });
});

test('service caches by rounded point and refresh bypasses the cache', async () => {
  const provider = stubProvider([rawStore('a', JAIPUR)]);
  const service = createLocationFindsService({ provider });
  await service.findNearby({ ...JAIPUR, radiusKm: 5 });
  await service.findNearby({ lat: JAIPUR.lat - 0.0003, lng: JAIPUR.lng, radiusKm: 5 });
  assert.equal(provider.calls.length, 1);
  await service.findNearby({ ...JAIPUR, radiusKm: 5, refresh: true });
  assert.equal(provider.calls.length, 2);
});

test('service caps dense areas, keeping the most relevant stores', async () => {
  const plain = Array.from({ length: MAX_RESULTS + 10 }, (_, i) => rawStore(`p${i}`, north(JAIPUR, 0.1)));
  const specialised = rawStore('saree', north(JAIPUR, 4), { name: 'Saree Sadan', address: 'MI Road, Jaipur' });
  const service = createLocationFindsService({ provider: stubProvider([...plain, specialised]) });
  const result = await service.findNearby({ ...JAIPUR, radiusKm: 5 });
  assert.equal(result.count, MAX_RESULTS);
  assert.equal(result.totalFound, MAX_RESULTS + 11);
  assert.ok(result.stores.some((s) => s.id === 'saree'));
});

test('service finds fashion streets, clusters and markets, and keeps markets out of the store list', async () => {
  const onMiRoad = [0.5, 0.55, 0.6].map((km, i) => rawStore(`mi${i}`, north(JAIPUR, km), { street: 'MI Road', area: 'C Scheme' }));
  // Five shops close together with no street tag: a cluster, named by area.
  const cluster = [0, 1, 2, 3, 4].map((i) => rawStore(`c${i}`, { lat: 26.9301 + i * 0.0001, lng: 75.8101 }, { area: 'Bapu Bazaar' }));
  const market = rawStore('johari', north(JAIPUR, 1), { name: 'Johari Bazaar', kind: 'market' });
  const lone = rawStore('lone', north(JAIPUR, 3), { street: 'Quiet Lane' });

  const service = createLocationFindsService({ provider: stubProvider([...onMiRoad, ...cluster, market, lone]) });
  const result = await service.findNearby({ ...JAIPUR, radiusKm: 5 });

  assert.ok(!result.stores.some((s) => s.id === 'johari'), 'markets are spots, not stores');
  const [first, second, third] = result.spots;
  assert.equal(first.type, 'cluster');
  assert.equal(first.name, 'Bapu Bazaar');
  assert.equal(first.storeCount, 5);
  assert.equal(second.type, 'street');
  assert.equal(second.name, 'MI Road');
  assert.deepEqual(second.storeIds.sort(), ['mi0', 'mi1', 'mi2']);
  assert.equal(third.type, 'market');
  assert.equal(third.name, 'Johari Bazaar');
  assert.ok(!result.spots.some((s) => s.name === 'Quiet Lane'), 'one shop does not make a fashion street');
});

// --- directions ----------------------------------------------------------

test('route steps read as plain instructions', () => {
  assert.equal(describeStep({ maneuver: { type: 'depart' }, name: 'MI Road' }), 'Head out along MI Road');
  assert.equal(describeStep({ maneuver: { type: 'turn', modifier: 'left' }, name: 'Station Road' }), 'Turn left onto Station Road');
  assert.equal(describeStep({ maneuver: { type: 'turn', modifier: 'slight right' }, name: '' }), 'Turn slightly right');
  assert.equal(describeStep({ maneuver: { type: 'roundabout', exit: 2 }, name: 'Tonk Road' }), 'At the roundabout, take exit 2 onto Tonk Road');
  assert.equal(describeStep({ maneuver: { type: 'arrive' }, name: '' }), 'Arrive at the store');
});

test('router rounds the start, converts the path for Leaflet and reports no-route', async () => {
  let calledUrl = '';
  const router = createRouter({
    fetchImpl: async (url) => {
      calledUrl = url;
      return {
        ok: true,
        json: async () => ({
          code: 'Ok',
          routes: [{
            distance: 1234.4,
            duration: 900.6,
            geometry: { coordinates: [[75.7873, 26.9124], [75.79, 26.92]] },
            legs: [{ steps: [{ maneuver: { type: 'depart' }, name: 'MI Road', distance: 1234.4 }] }],
          }],
        }),
      };
    },
  });
  const route = await router.route({ from: { lat: 26.91237, lng: 75.78731 }, to: { lat: 26.92, lng: 75.79 }, mode: 'walk' });
  assert.match(calledUrl, /routed-foot\/route\/v1\/driving\/75\.787,26\.912;75\.79,26\.92/);
  assert.equal(route.distanceM, 1234);
  assert.equal(route.durationS, 901);
  assert.deepEqual(route.path[0], [26.9124, 75.7873]);
  assert.equal(route.steps[0].instruction, 'Head out along MI Road');

  const none = createRouter({ fetchImpl: async () => ({ ok: true, json: async () => ({ code: 'NoRoute', routes: [] }) }) });
  await assert.rejects(none.route({ from: JAIPUR, to: JAIPUR, mode: 'drive' }), /No driving route/);
});

// --- place search ----------------------------------------------------------

test('place names match on distinctive words, allowing small spelling slips', () => {
  assert.equal(namesMatch('divyasree technopark', 'Divyashree Technopark'), true);
  assert.equal(namesMatch('polaris school of technology', 'School of Engineering and Technology'), false);
  assert.equal(namesMatch('Koramangala', 'Koramangala'), true);
  assert.deepEqual(splitParts('bangalore , karnataka, , Bangalore, polaris school'), ['bangalore', 'karnataka', 'polaris school']);
});

// Photon features for a fake search service.
const feature = (name, type, lat, lng, countrycode = 'IN') => ({
  properties: { name, type, countrycode }, geometry: { coordinates: [lng, lat] },
});

function fakePhoton(table) {
  return async (url) => {
    const q = new URL(url).searchParams.get('q').toLowerCase();
    const key = Object.keys(table).find((k) => q === k) ?? Object.keys(table).find((k) => q.startsWith(k));
    return { ok: true, json: async () => ({ features: key ? table[key] : [] }) };
  };
}

test('place search finds the specific part near the city and says what it could not place', async () => {
  const geocoder = createGeocoder({
    nominatim: async () => null,
    googleApiKey: '',
    photonUrl: 'https://photon.test',
    fetchImpl: fakePhoton({
      bangalore: [feature('Bengaluru', 'city', 12.97, 77.59)],
      karnataka: [feature('Karnataka', 'state', 14.95, 75.79)],
      'divyashree bengaluru': [feature('Divyashree Technopark', 'locality', 12.968, 77.724)],
      divyashree: [feature('Divyashree', 'locality', 9.96, 76.3)],
      'polaris school of technology': [feature('School of Engineering and Technology', 'house', 12.64, 77.44)],
    }),
  });
  const place = await geocoder.geocode('bangalore , karnataka, divyashree, polaris school of technology');
  assert.equal(place.label, 'Divyashree Technopark, Bengaluru');
  assert.equal(place.lat, 12.968);
  assert.equal(place.approximate, true);
  assert.deepEqual(place.unmatched, ['polaris school of technology']);
});

test('place search prefers India and keeps the typed text as the label for a nearby hit', async () => {
  const india = createGeocoder({
    nominatim: async () => ({ label: 'Starbucks, Bengaluru, Karnataka', lat: 12.99, lng: 77.69 }),
    googleApiKey: '',
    fetchImpl: async () => { throw new Error('not used'); },
  });
  const mall = await india.geocode('Phoenix Marketcity Bangalore');
  assert.equal(mall.label, 'Phoenix Marketcity Bangalore');
  assert.equal(mall.approximate, false);

  const abroad = createGeocoder({
    nominatim: async () => null,
    googleApiKey: '',
    photonUrl: 'https://photon.test',
    fetchImpl: fakePhoton({ whitefield: [feature('Whitefield', 'city', 44.37, -71.61, 'US'), feature('Whitefield', 'district', 12.97, 77.75)] }),
  });
  const area = await abroad.geocode('Whitefield');
  assert.equal(area.lat, 12.97);
});

test('place search falls back to OpenStreetMap search when Photon is unreachable', async () => {
  const answers = {
    bangalore: { label: 'Bengaluru, Karnataka', lat: 12.97, lng: 77.59 },
    karnataka: { label: 'Karnataka', lat: 14.95, lng: 75.79 },
    'divyashree, bengaluru': { label: 'Divyashree Technopark, Bengaluru, Karnataka', lat: 12.968, lng: 77.724 },
  };
  const geocoder = createGeocoder({
    nominatim: async (q) => answers[q.toLowerCase()] || null,
    nominatimGapMs: 0,
    googleApiKey: '',
    photonUrl: 'https://photon.test',
    fetchImpl: async () => { throw new TypeError('fetch failed'); },
  });
  const place = await geocoder.geocode('bangalore, karnataka, divyashree');
  assert.equal(place.lat, 12.968);
  assert.equal(place.approximate, false);
});
