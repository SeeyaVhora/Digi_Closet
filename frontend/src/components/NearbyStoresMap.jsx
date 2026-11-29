import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Circle, Marker, Popup, Polyline, ZoomControl, useMap } from 'react-leaflet';
import L from 'leaflet';
import { maplibreGL } from '@maplibre/maplibre-gl-leaflet';
import { MapPin, Crosshair, Search, Globe, Navigation } from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import { loadMapStyle, MAP_ATTRIBUTION } from '../utils/locationFindsMapStyle';
import { CATEGORY_BY_ID, SPOT_TYPES } from '../constants/locationFinds';
import { formatDistance } from '../utils/location';
import { CategoryArt } from './LocationFindsArt';
import { artMarkup } from '../utils/locationFindsArt';

// The basemap is our own recoloured vector style (utils/locationFindsMapStyle.js).
// VITE_MAP_TILE_URL swaps it for any XYZ raster tile service instead. If the
// vector map can't start (no WebGL, style unreachable) Esri's Light Gray
// Canvas raster tiles are used as a fallback.
const CUSTOM_TILE_URL = import.meta.env.VITE_MAP_TILE_URL || '';
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas';
const RASTER_LAYERS = CUSTOM_TILE_URL
  ? [{ url: CUSTOM_TILE_URL, attribution: import.meta.env.VITE_MAP_TILE_ATTRIBUTION || '' }]
  : [
    {
      url: `${ESRI}/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
      attribution: 'Tiles &copy; <a href="https://www.esri.com">Esri</a>, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxNativeZoom: 16,
    },
    { url: `${ESRI}/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, attribution: '', maxNativeZoom: 16 },
  ];

// Shown before the first search: the whole of India.
const DEFAULT_VIEW = { center: [22.6, 79.0], zoom: 4 };

// Adds the vector basemap to the Leaflet map; calls onFail if it can't.
function VectorBasemap({ onFail }) {
  const map = useMap();
  useEffect(() => {
    let layer = null;
    let cancelled = false;
    loadMapStyle()
      .then((style) => {
        if (cancelled) return;
        layer = maplibreGL({ style, attributionControl: false });
        layer.addTo(map);
        map.attributionControl?.addAttribution(MAP_ATTRIBUTION);
        layer.getMaplibreMap()?.on('error', (e) => {
          if (e?.error?.message?.includes('WebGL')) onFail();
        });
      })
      .catch(() => { if (!cancelled) onFail(); });
    return () => {
      cancelled = true;
      map.attributionControl?.removeAttribution(MAP_ATTRIBUTION);
      if (layer) map.removeLayer(layer);
    };
  }, [map, onFail]);
  return null;
}

const webglAvailable = () => {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
};

const iconCache = new Map();
// Pins drop in one after another; `order` staggers the animation. Each pin
// carries the category's 2D illustration on a cream disc.
// `state` is 'selected', 'dim' (outside a picked fashion street) or 'normal'.
function storeIcon(categoryId, state, order) {
  const delay = Math.min(order, 20) * 35;
  const key = `${categoryId}:${state}:${delay}`;
  if (!iconCache.has(key)) {
    const category = CATEGORY_BY_ID[categoryId] || CATEGORY_BY_ID['all-fashion'];
    const selected = state === 'selected';
    const size = selected ? 50 : 38;
    iconCache.set(key, L.divIcon({
      className: `lf-marker lf-marker--${state}`,
      html: `${selected ? '<span class="lf-marker__ring"></span>' : ''}<span class="lf-marker__pin" style="--pin:${category.color};--d:${delay}ms"><span class="lf-marker__art">${artMarkup(category.art, category.color, selected ? 30 : 22)}</span></span>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size],
      popupAnchor: [0, -size + 4],
    }));
  }
  return iconCache.get(key);
}

// Fashion streets, markets and malls: a round badge with their illustration.
function spotIcon(type, selected) {
  const key = `spot:${type}:${selected}`;
  if (!iconCache.has(key)) {
    const spot = SPOT_TYPES[type] || SPOT_TYPES.market;
    const size = selected ? 54 : 42;
    iconCache.set(key, L.divIcon({
      className: `lf-spot-marker${selected ? ' lf-spot-marker--selected' : ''}`,
      html: `${selected ? '<span class="lf-marker__ring"></span>' : ''}<span class="lf-spot-marker__badge" style="--pin:${spot.color}">${artMarkup(spot.art, spot.color, selected ? 38 : 30)}</span>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      popupAnchor: [0, -size / 2],
    }));
  }
  return iconCache.get(key);
}

const youIcon = L.divIcon({
  className: 'lf-you',
  html: '<span class="lf-you__pulse"></span><span class="lf-you__dot"></span>',
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

// Flies to the search circle whenever the search point or radius changes.
function FitRadius({ center, radiusKm }) {
  const map = useMap();
  useEffect(() => {
    map.flyToBounds(L.latLng(center.lat, center.lng).toBounds(radiusKm * 2000), { padding: [12, 12], duration: 1.1 });
  }, [map, center.lat, center.lng, radiusKm]);
  return null;
}

// Pans to the selected store and opens its popup.
function FocusSelected({ store, markerRefs }) {
  const map = useMap();
  const id = store?.id;
  const lat = store?.location.lat;
  const lng = store?.location.lng;
  useEffect(() => {
    if (!id) return undefined;
    map.flyTo([lat, lng], Math.max(map.getZoom(), 15.5), { duration: 0.8 });
    const open = () => markerRefs.current.get(id)?.openPopup();
    map.once('moveend', open);
    return () => { map.off('moveend', open); };
  }, [map, id, lat, lng, markerRefs]);
  return null;
}

// Frames the whole route when directions are opened, leaving room for the
// directions panel on the left.
function FitRoute({ path }) {
  const map = useMap();
  useEffect(() => {
    if (!path?.length) return;
    map.closePopup();
    const wide = map.getSize().x > 760;
    map.flyToBounds(L.latLngBounds(path), {
      paddingTopLeft: [wide ? 360 : 24, 24],
      paddingBottomRight: [24, 24],
      maxZoom: 17,
      duration: 0.9,
    });
  }, [map, path]);
  return null;
}

// Frames a picked fashion street / market with its shops and opens its popup.
function FocusSpot({ spot, stores, spotRefs }) {
  const map = useMap();
  const id = spot?.id;
  useEffect(() => {
    if (!spot) return undefined;
    const points = [spot.location, ...stores.filter((st) => spot.storeIds.includes(st.id)).map((st) => st.location)];
    const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng]));
    if (points.length > 1) map.flyToBounds(bounds.pad(0.35), { maxZoom: 17, duration: 0.9 });
    else map.flyTo([spot.location.lat, spot.location.lng], Math.max(map.getZoom(), 16), { duration: 0.9 });
    const open = () => spotRefs.current.get(spot.id)?.openPopup();
    map.once('moveend', open);
    return () => { map.off('moveend', open); };
    // Only re-run when a different spot is picked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, id]);
  return null;
}

// Floating radius label and a button to frame the search circle again.
// Before a search it shows a hint instead.
function MapOverlay({ center, radiusKm, count, busy }) {
  const map = useMap();
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) L.DomEvent.disableClickPropagation(ref.current);
  }, []);
  const recenter = () => {
    map.flyToBounds(L.latLng(center.lat, center.lng).toBounds(radiusKm * 2000), { padding: [12, 12], duration: 0.6 });
  };
  if (busy || !center) {
    return (
      <div className="lf-map-overlay" ref={ref}>
        <span className={`lf-map-overlay__chip ${busy ? 'lf-map-overlay__chip--busy' : ''}`}>
          {busy
            ? <><span className="lf-map-overlay__dot" aria-hidden="true" /> Finding stores…</>
            : <><Search size={12} aria-hidden="true" /> Search a place to see stores within {radiusKm} km</>}
        </span>
      </div>
    );
  }
  return (
    <div className="lf-map-overlay" ref={ref}>
      <span className="lf-map-overlay__chip"><MapPin size={12} aria-hidden="true" /> {radiusKm} km radius · {count} {count === 1 ? 'pin' : 'pins'}</span>
      <button type="button" className="lf-map-overlay__button" onClick={recenter}><Crosshair size={12} aria-hidden="true" /> Recenter</button>
    </div>
  );
}

/**
 * Our own store map. Without a `center` it shows the default India view and a
 * hint, so it can sit under the search box before anything is searched.
 */
export default function NearbyStoresMap({
  center = null, radiusKm, stores = [], spots = [], selectedId = null, selectedSpot = null, busy = false,
  onSelect = () => {}, onSelectSpot = () => {}, onOpenDetails = () => {}, onDirections = () => {}, categoryLabels = {},
  route = null,
}) {
  const markerRefs = useRef(new Map());
  const spotRefs = useRef(new Map());
  const inSpot = useMemo(() => new Set(selectedSpot?.storeIds || []), [selectedSpot]);
  const pinState = (id) => {
    if (id === selectedId) return 'selected';
    if (selectedSpot && selectedSpot.storeIds.length && !inSpot.has(id)) return 'dim';
    return 'normal';
  };
  const selected = useMemo(() => stores.find((s) => s.id === selectedId) || null, [stores, selectedId]);
  const [useRaster, setUseRaster] = useState(() => Boolean(CUSTOM_TILE_URL) || !webglAvailable());
  const fallBack = useCallback(() => setUseRaster(true), []);

  return (
    <MapContainer
      className="lf-map"
      center={center ? [center.lat, center.lng] : DEFAULT_VIEW.center}
      zoom={center ? 13 : DEFAULT_VIEW.zoom}
      scrollWheelZoom={false}
      zoomControl={false}
      zoomSnap={0.25}
      aria-label="Map of nearby fashion stores"
    >
      {useRaster
        ? RASTER_LAYERS.map((layer) => (
          <TileLayer key={layer.url} url={layer.url} attribution={layer.attribution} maxNativeZoom={layer.maxNativeZoom} maxZoom={19} />
        ))
        : <VectorBasemap onFail={fallBack} />}
      <ZoomControl position="bottomright" />
      {center && <FitRadius center={center} radiusKm={radiusKm} />}
      {/* While directions are open the route framing wins over store focus. */}
      <FocusSelected store={route ? null : selected} markerRefs={markerRefs} />
      <FocusSpot spot={selectedSpot} stores={stores} spotRefs={spotRefs} />
      <MapOverlay center={center} radiusKm={radiusKm} count={stores.length} busy={busy} />

      {center && (
        <>
          <Circle
            center={[center.lat, center.lng]}
            radius={radiusKm * 1000}
            pathOptions={{ color: '#A0705E', weight: 1.5, dashArray: '4 7', lineCap: 'round', fillColor: '#A0705E', fillOpacity: 0.06 }}
          />
          <Marker position={[center.lat, center.lng]} icon={youIcon} keyboard={false} zIndexOffset={-100}>
            <Popup>{center.label ? `Searching around ${center.label}` : 'You are here'}</Popup>
          </Marker>
        </>
      )}

      {stores.map((store, order) => (
        <Marker
          key={store.id}
          position={[store.location.lat, store.location.lng]}
          icon={storeIcon(store.primaryCategory, pinState(store.id), order)}
          zIndexOffset={store.id === selectedId ? 1000 : inSpot.has(store.id) ? 500 : 0}
          title={store.name}
          ref={(marker) => {
            if (marker) markerRefs.current.set(store.id, marker);
            else markerRefs.current.delete(store.id);
          }}
          eventHandlers={{ click: () => onSelect(store.id) }}
        >
          <Popup>
            <div className="lf-popup">
              {store.imageUrl && <img className="lf-popup__photo" src={store.imageUrl} alt="" referrerPolicy="no-referrer" />}
              <span className="lf-popup__category"><CategoryArt id={store.primaryCategory} size={20} /> {categoryLabels[store.primaryCategory]}</span>
              <strong className="lf-popup__name">{store.name}</strong>
              <span className="lf-popup__distance">{formatDistance(store.distanceKm)} away</span>
              {store.website && (
                <a className="lf-popup__link" href={store.website} target="_blank" rel="noopener noreferrer">
                  <Globe size={11} aria-hidden="true" /> Website
                </a>
              )}
              <div className="lf-popup__actions">
                <button type="button" className="lf-popup__action" onClick={() => onDirections(store)}>
                  <Navigation size={11} aria-hidden="true" /> Directions
                </button>
                <button type="button" className="lf-popup__action" onClick={() => onOpenDetails(store)}>
                  Details →
                </button>
              </div>
            </div>
          </Popup>
        </Marker>
      ))}

      {spots.map((spot) => (
        <Marker
          key={spot.id}
          position={[spot.location.lat, spot.location.lng]}
          icon={spotIcon(spot.type, spot.id === selectedSpot?.id)}
          zIndexOffset={spot.id === selectedSpot?.id ? 1200 : -50}
          title={spot.name}
          ref={(marker) => {
            if (marker) spotRefs.current.set(spot.id, marker);
            else spotRefs.current.delete(spot.id);
          }}
          eventHandlers={{ click: () => onSelectSpot(spot.id) }}
        >
          <Popup>
            <div className="lf-popup">
              <span className="lf-popup__category">{(SPOT_TYPES[spot.type] || SPOT_TYPES.market).label}</span>
              <strong className="lf-popup__name">{spot.name}</strong>
              <span className="lf-popup__distance">
                {spot.storeCount ? `${spot.storeCount} fashion shops · ` : ''}{formatDistance(spot.distanceKm)} away
              </span>
              <button type="button" className="lf-popup__action" onClick={() => onDirections(spot)}>
                <Navigation size={11} aria-hidden="true" /> Directions
              </button>
            </div>
          </Popup>
        </Marker>
      ))}

      {route && (
        <>
          <FitRoute path={route.path} />
          {/* A soft halo under the line so it reads on any part of the map. */}
          <Polyline positions={route.path} pathOptions={{ color: '#FFFDF8', weight: 9, opacity: 0.9, lineCap: 'round', lineJoin: 'round' }} />
          <Polyline
            positions={route.path}
            pathOptions={{
              color: '#A0705E', weight: 5, opacity: 0.95, lineCap: 'round', lineJoin: 'round',
              dashArray: route.mode === 'walk' ? '1 9' : null,
            }}
          />
        </>
      )}
    </MapContainer>
  );
}
