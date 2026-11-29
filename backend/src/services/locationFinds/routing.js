/**
 * In-app directions for Location Finds: a walking or driving route from the
 * search point to a store, drawn on our own map.
 *
 * Routes come from the FOSSGIS OSRM servers (routing.openstreetmap.de; free,
 * no key, OpenStreetMap data). The start point is rounded to ~110 m before it
 * leaves the server, like store searches; the store's position is public.
 * Times are the router's estimates and ignore live traffic.
 */

const env = require('../../config/env');
const { coarsen } = require('./geo');

const TIMEOUT_MS = 15000;
const PROFILES = { walk: 'routed-foot', drive: 'routed-car' };
const MAX_STEPS = 60;

function routingError(message, statusCode = 503) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

const DIRECTIONS = {
  left: 'left',
  right: 'right',
  'slight left': 'slightly left',
  'slight right': 'slightly right',
  'sharp left': 'sharp left',
  'sharp right': 'sharp right',
  straight: 'straight',
  uturn: 'around',
};

/** One OSRM step -> a short English instruction. */
function describeStep(step) {
  const { type, modifier, exit } = step.maneuver || {};
  const road = step.name ? ` onto ${step.name}` : '';
  const along = step.name ? ` along ${step.name}` : '';
  const turn = DIRECTIONS[modifier] || modifier || '';
  switch (type) {
    case 'depart': return `Head out${along}`;
    case 'arrive': return 'Arrive at the store';
    case 'roundabout':
    case 'rotary': return `At the roundabout, take ${exit ? `exit ${exit}` : 'the exit'}${road}`;
    case 'merge': return `Merge${road}`;
    case 'fork': return `Keep ${turn}${road}`;
    case 'end of road': return `At the end of the road, turn ${turn}${road}`;
    case 'continue':
      return modifier === 'uturn' ? `Make a U-turn${road}` : `Continue${along}`;
    case 'new name': return `Continue${along}`;
    case 'turn':
    default:
      if (modifier === 'straight') return `Go straight${along}`;
      if (modifier === 'uturn') return `Make a U-turn${road}`;
      return turn ? `Turn ${turn}${road}` : `Continue${along}`;
  }
}

function createRouter({ fetchImpl = (...args) => globalThis.fetch(...args) } = {}) {
  const cache = new Map();

  return {
    /**
     * @param {{lat:number,lng:number}} from  search point (rounded here)
     * @param {{lat:number,lng:number}} to    store position
     * @param {'walk'|'drive'} mode
     */
    async route({ from, to, mode = 'walk' }) {
      const profile = PROFILES[mode];
      if (!profile) throw routingError('Unknown travel mode.', 400);
      const start = coarsen(from);
      const key = `${mode}:${start.lat},${start.lng}:${to.lat.toFixed(5)},${to.lng.toFixed(5)}`;
      const cached = cache.get(key);
      if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.value;

      const url = `${env.ROUTING_API_URL}/${profile}/route/v1/driving/`
        + `${start.lng},${start.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true`;
      let res;
      try {
        res = await fetchImpl(url, {
          headers: { 'User-Agent': env.OSM_USER_AGENT, Accept: 'application/json' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        throw routingError('Directions took too long. Please try again.', 504);
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) throw routingError('Directions are unavailable right now. Please try again later.');
      if (data.code === 'NoRoute' || !data.routes?.length) {
        throw routingError(`No ${mode === 'walk' ? 'walking' : 'driving'} route was found to this store.`, 404);
      }

      const best = data.routes[0];
      const value = {
        mode,
        distanceM: Math.round(best.distance),
        durationS: Math.round(best.duration),
        // GeoJSON is [lng, lat]; Leaflet wants [lat, lng].
        path: best.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
        steps: (best.legs?.[0]?.steps || [])
          .slice(0, MAX_STEPS)
          .map((step) => ({ instruction: describeStep(step), distanceM: Math.round(step.distance) })),
        start,
      };
      cache.set(key, { value, at: Date.now() });
      if (cache.size > 300) cache.delete(cache.keys().next().value);
      return value;
    },
  };
}

module.exports = { createRouter, describeStep, router: createRouter() };
