// Basemap for Location Finds: OpenFreeMap's free, keyless vector "Positron"
// style (OpenStreetMap data), recoloured here to the app's cream palette.
// Positron has no shop or business layers, so our store pins are the only
// markers. Change the colours below to restyle the map.

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

export const MAP_ATTRIBUTION = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> '
  + '&copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> '
  + 'Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

const CREAM = '#F6F1E7';
const SAND = '#EFE8DA';
const SAGE = '#E2E7D3';
const WATER = '#D2DFDB';
const ROAD = '#FFFDF8';
const CASING = '#E4DCCB';
const INK = '#3E3A32';
const MUTED = '#7A7365';

// Paint overrides by Positron layer id.
const PAINT = {
  background: { 'background-color': CREAM },
  park: { 'fill-color': SAGE },
  landcover_wood: { 'fill-color': SAGE },
  landuse_residential: { 'fill-color': SAND },
  water: { 'fill-color': WATER },
  waterway: { 'line-color': WATER },
  building: { 'fill-color': '#EAE2D3' },
  road_area_pier: { 'fill-color': CREAM },
  road_pier: { 'line-color': CREAM },
  highway_path: { 'line-color': '#EDE5D6' },
  highway_minor: { 'line-color': ROAD },
  highway_major_casing: { 'line-color': CASING },
  highway_major_inner: { 'line-color': ROAD },
  highway_major_subtle: { 'line-color': CASING },
  highway_motorway_casing: { 'line-color': '#DCCFB6' },
  highway_motorway_inner: { 'line-color': '#FBF1DC' },
  highway_motorway_subtle: { 'line-color': CASING },
  highway_motorway_bridge_casing: { 'line-color': '#DCCFB6' },
  highway_motorway_bridge_inner: { 'line-color': '#FBF1DC' },
  railway: { 'line-color': CASING },
  railway_transit: { 'line-color': CASING },
  railway_service: { 'line-color': CASING },
  boundary_2: { 'line-color': '#C4B9A4' },
  boundary_3: { 'line-color': '#C4B9A4' },
  boundary_disputed: { 'line-color': '#C4B9A4' },
  water_name_point_label: { 'text-color': '#6A8783' },
  water_name_line_label: { 'text-color': '#6A8783' },
  waterway_line_label: { 'text-color': '#6A8783' },
  'highway-name-path': { 'text-color': MUTED },
  'highway-name-minor': { 'text-color': MUTED },
  'highway-name-major': { 'text-color': MUTED },
  airport: { 'text-color': MUTED },
  label_other: { 'text-color': MUTED },
  label_village: { 'text-color': '#5C564A' },
  label_town: { 'text-color': '#4D483E' },
  label_state: { 'text-color': MUTED },
  label_city: { 'text-color': INK },
  label_city_capital: { 'text-color': INK },
  label_country_1: { 'text-color': INK },
  label_country_2: { 'text-color': INK },
  label_country_3: { 'text-color': INK },
};

let stylePromise = null;

/** The recoloured style, fetched once per page load. */
export function loadMapStyle() {
  if (!stylePromise) {
    stylePromise = fetch(STYLE_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`Map style failed (${res.status})`);
        return res.json();
      })
      .then((style) => ({
        ...style,
        layers: style.layers.map((layer) => (PAINT[layer.id]
          ? { ...layer, paint: { ...layer.paint, ...PAINT[layer.id] } }
          : layer)),
      }))
      .catch((err) => {
        stylePromise = null; // allow a retry on the next map
        throw err;
      });
  }
  return stylePromise;
}
