export function formatDistance(km) {
  if (km == null) return '';
  return km < 1 ? `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m` : `${km.toFixed(1)} km`;
}

// Straight-line walking minutes; real routes are longer, so the UI always
// says "as the crow flies".
export function walkMinutes(km, kmh = 4.8) {
  return Math.max(1, Math.round((km / kmh) * 60));
}

// Opens turn-by-turn navigation from wherever the user is (Google Maps picks
// up the device's location itself, so ours isn't put in the URL).
export function directionsUrl(store) {
  const { lat, lng } = store.location;
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

// "Open in Google Maps" from the in-app directions: the route from the search
// point to the store is already loaded, in the chosen travel mode.
export function googleMapsDirectionsUrl({ origin, target, mode = 'walk' }) {
  const params = new URLSearchParams({
    api: '1',
    destination: `${target.location.lat},${target.location.lng}`,
    travelmode: mode === 'drive' ? 'driving' : 'walking',
  });
  if (origin) params.set('origin', `${origin.lat},${origin.lng}`);
  // Google-sourced stores open on their own listing (photos, reviews).
  if (target.id?.startsWith('gplace-')) params.set('destination_place_id', target.id.slice(7));
  return `https://www.google.com/maps/dir/?${params}`;
}

export function formatDuration(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${minutes % 60} min`;
}
