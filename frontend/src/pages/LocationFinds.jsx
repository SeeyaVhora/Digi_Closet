import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  LocateFixed, MapPin, RefreshCw, Search, ShieldCheck, Heart, Footprints, Sparkles, Star, LayoutGrid, Lightbulb, Dices,
} from 'lucide-react';
import useGeolocation from '../hooks/useGeolocation';
import useNearbyStores from '../hooks/useNearbyStores';
import Button from '../components/Button';
import Input from '../components/Input';
import LoadingSpinner from '../components/LoadingSpinner';
import StoreCard from '../components/StoreCard';
import StoreDetails from '../components/StoreDetails';
import FashionSpots from '../components/FashionSpots';
import RoutePanel from '../components/RoutePanel';
import api, { getErrorMessage } from '../services/api';
import { LocationRadar, CyclingText, CountUp, SwingingHanger } from '../components/LocationFindsBits';
import { CategoryArt } from '../components/LocationFindsArt';
import {
  STORE_CATEGORIES, CATEGORY_BY_ID, SEARCH_RADIUS_KM, OCCASIONS, LOCATING_MESSAGES, SEARCHING_MESSAGES, WALK_KMH,
} from '../constants/locationFinds';
import { formatDistance, walkMinutes } from '../utils/location';
import '../styles/location-finds.css';

// Leaflet loads in its own chunk; the map is shown under the search from the start.
const NearbyStoresMap = lazy(() => import('../components/NearbyStoresMap'));
// three.js wallpaper, loaded on its own; a CSS photo shows until it's ready.
const LocationWallpaper = lazy(() => import('../components/LocationWallpaper'));
const HERO_PHOTO = '/images/location-finds/hero.jpg';

// Shown over the hero photo: the moments this page is for.
const HERO_MOMENTS = [
  'Online order didn’t arrive in time for the occasion?',
  'Last-minute shopping?',
  'Want to explore the shopping streets around you?',
  'Spilled coffee on your shirt right before an interview, and don’t know where to look?',
];

const SORTS = [
  { id: 'nearest', label: 'Nearest first', icon: Footprints },
  { id: 'relevant', label: 'Most relevant', icon: Sparkles },
  { id: 'rating', label: 'Highest rated', icon: Star, needsRatings: true },
];

const SORTERS = {
  nearest: (a, b) => a.distanceKm - b.distanceKm,
  relevant: (a, b) => b.relevance - a.relevance || a.distanceKm - b.distanceKm,
  rating: (a, b) => (b.rating ?? -1) - (a.rating ?? -1) || a.distanceKm - b.distanceKm,
};

function PlaceSearch({ value, onChange, onSubmit, disabled, inputRef, compact = false }) {
  return (
    <form className={`lf-place ${compact ? 'lf-place--compact' : ''}`} onSubmit={onSubmit}>
      <Input
        ref={inputRef}
        icon={MapPin}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="City, area, landmark or PIN code"
        aria-label="City, area, landmark or PIN code"
        maxLength={120}
      />
      <Button type="submit" variant="outline" disabled={disabled || value.trim().length < 2}>
        <Search size={15} /> Search
      </Button>
    </form>
  );
}

const scrollToStore = (id) => requestAnimationFrame(() => {
  document.getElementById(`lf-store-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
});

// Brings the map back into view when something is picked further down.
const revealMap = (el) => requestAnimationFrame(() => {
  if (!el) return;
  const { top, bottom } = el.getBoundingClientRect();
  if (top < 0 || bottom > window.innerHeight) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

export default function LocationFinds() {
  const { locate, locating, error: locationError, clearError } = useGeolocation();
  const { result, center, loading, error, search, refresh } = useNearbyStores();

  const [place, setPlace] = useState('');
  // The last search point, so the intro map can centre before results arrive.
  const [where, setWhere] = useState(null);
  const [occasion, setOccasion] = useState(null);
  const [occasionNote, setOccasionNote] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('nearest');
  const [selectedId, setSelectedId] = useState(null);
  const [selectedSpotId, setSelectedSpotId] = useState(null);
  const [surpriseId, setSurpriseId] = useState(null);
  const [shortlist, setShortlist] = useState(() => new Set());
  const [detailsStore, setDetailsStore] = useState(null);
  // In-app directions: { target, mode, route, loading, error } or null.
  const [directions, setDirections] = useState(null);
  const routeRequest = useRef(0);
  const placeInputRef = useRef(null);
  const mapRef = useRef(null);

  const busy = locating || loading;

  const resetView = () => {
    setSelectedId(null);
    setSelectedSpotId(null);
    setDetailsStore(null);
    setOccasionNote('');
    setShortlist(new Set());
    setDirections(null);
  };

  // Pre-select the filter for the chosen occasion, but only if such stores exist.
  const applyOccasion = (data) => {
    const picked = OCCASIONS.find((o) => o.id === occasion);
    if (!data || !data.stores.length || !picked || picked.filter === 'all') return;
    const has = (id) => data.stores.some((s) => s.categories.includes(id));
    const label = (id) => CATEGORY_BY_ID[id].short.toLowerCase();
    if (has(picked.filter)) {
      setFilter(picked.filter);
    } else if (picked.fallback && has(picked.fallback)) {
      setFilter(picked.fallback);
      setOccasionNote(`No ${label(picked.filter)} stores nearby, so here’s ${label(picked.fallback)} instead.`);
    } else {
      setOccasionNote(`No ${label(picked.filter)} stores within ${data.radiusKm} km. Here’s everything nearby instead.`);
    }
  };

  const runSearch = async (query) => {
    const point = query.q ? { q: query.q } : { lat: query.lat, lng: query.lng };
    setWhere(point);
    resetView();
    applyOccasion(await search(point));
  };

  // `auto` is the request made when the page opens: on failure it leaves
  // the focus alone instead of jumping to the place search.
  const handleUseLocation = async (options) => {
    const point = await locate();
    if (point) runSearch(point);
    else if (options?.auto !== true) placeInputRef.current?.focus();
  };

  // Open the map on the person's location: ask once when the page opens,
  // unless they have already blocked location for this site.
  useEffect(() => {
    if (!navigator.geolocation || !window.isSecureContext) return undefined;
    let cancelled = false;
    const start = () => { if (!cancelled) handleUseLocation({ auto: true }); };
    const permission = navigator.permissions?.query({ name: 'geolocation' });
    if (permission) permission.then((p) => { if (p.state !== 'denied') start(); }, start);
    else Promise.resolve().then(start);
    return () => { cancelled = true; };
    // Runs once on open; later searches are started by the person.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePlaceSubmit = (e) => {
    e.preventDefault();
    const q = place.trim();
    if (q.length < 2) return;
    clearError();
    runSearch({ q });
  };

  const categoryLabels = useMemo(
    () => Object.fromEntries((result?.categories || []).map((c) => [c.id, c.label])),
    [result],
  );

  const counts = useMemo(() => {
    const tally = {};
    (result?.stores || []).forEach((s) => s.categories.forEach((id) => { tally[id] = (tally[id] || 0) + 1; }));
    return tally;
  }, [result]);

  const sorts = SORTS.filter((s) => !s.needsRatings || result?.hasRatings);
  const activeSort = sorts.some((s) => s.id === sort) ? sort : 'nearest';
  const shortlistCount = (result?.stores || []).filter((s) => shortlist.has(s.id)).length;
  // Falls back to "All" when the picked category has no stores here.
  const activeFilter = (filter === 'shortlist' && !shortlistCount) || (result && CATEGORY_BY_ID[filter] && !counts[filter])
    ? 'all'
    : filter;
  const spots = result?.spots || [];
  const selectedSpot = spots.find((s) => s.id === selectedSpotId) || null;

  const visibleStores = useMemo(() => {
    const stores = (result?.stores || []).filter((s) => {
      if (activeFilter === 'all') return true;
      if (activeFilter === 'shortlist') return shortlist.has(s.id);
      return s.categories.includes(activeFilter);
    });
    return stores.sort(SORTERS[activeSort]);
  }, [result, activeFilter, activeSort, shortlist]);

  const closest = result?.stores?.[0] || null;

  const chooseFilter = (id) => {
    setFilter(id);
    setSelectedId(null);
    setOccasionNote('');
  };

  // Picked on the map: show the card in the list.
  const selectFromMap = (id) => {
    setSelectedId(id);
    setSelectedSpotId(null);
    scrollToStore(id);
  };

  // Picked in the list: highlight it on the map.
  const selectFromList = (id) => {
    setSelectedId(id);
    setSelectedSpotId(null);
    revealMap(mapRef.current);
  };

  const selectSpot = (id) => {
    setSelectedSpotId((cur) => (cur === id ? null : id));
    setSelectedId(null);
    revealMap(mapRef.current);
  };

  const toggleShortlist = (id) => setShortlist((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  const surpriseMe = () => {
    const pool = visibleStores.length > 1 ? visibleStores.filter((s) => s.id !== selectedId) : visibleStores;
    if (!pool.length) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    setSelectedId(pick.id);
    setSelectedSpotId(null);
    setSurpriseId(pick.id);
    scrollToStore(pick.id);
    setTimeout(() => setSurpriseId((id) => (id === pick.id ? null : id)), 1400);
  };

  // Route from the search point to a store or fashion spot, drawn on our map.
  const loadRoute = async (target, mode) => {
    if (!center) return;
    const id = ++routeRequest.current;
    setDirections({ target, mode, route: null, loading: true, error: '' });
    try {
      const { data } = await api.get('/location-finds/route', {
        params: {
          fromLat: center.lat, fromLng: center.lng, toLat: target.location.lat, toLng: target.location.lng, mode,
        },
      });
      if (id === routeRequest.current) setDirections({ target, mode, route: data.data.route, loading: false, error: '' });
    } catch (err) {
      if (id === routeRequest.current) {
        setDirections({ target, mode, route: null, loading: false, error: getErrorMessage(err, 'Could not load directions. Please try again.') });
      }
    }
  };

  const openDirections = (target) => {
    setDetailsStore(null);
    if (target.primaryCategory) {
      setSelectedId(target.id);
      setSelectedSpotId(null);
    } else {
      setSelectedSpotId(null);
      setSelectedId(null);
    }
    // Short trips default to walking, longer ones to driving.
    loadRoute(target, (target.distanceKm ?? 0) > 2 ? 'drive' : 'walk');
    revealMap(mapRef.current);
  };

  const locationLabel = center?.label ? `Near ${center.label}` : 'Near your current location';
  const radiusKm = result?.radiusKm ?? SEARCH_RADIUS_KM;

  // Before results arrive the intro map can already centre on a shared location.
  const previewCenter = where && !where.q ? { lat: where.lat, lng: where.lng, label: null } : null;
  const sourceLabel = result?.source?.label || 'the map';

  return (
    <div className="animate-fade-in lf-page">
      {/* The photo is the page's wallpaper: pinned behind everything, animated
          with three.js. The hero text sits on it; the rest scrolls up over it
          on a frosted sheet. */}
      <div className="lf-wallpaper" aria-hidden="true">
        <div className="lf-wallpaper__photo" style={{ backgroundImage: `url(${HERO_PHOTO})` }} />
        <Suspense fallback={null}>
          <LocationWallpaper src={HERO_PHOTO} />
        </Suspense>
        <div className="lf-wallpaper__veil" />
      </div>

      <header className="lf-hero">
        <span className="lf-hero__eyebrow">Location Finds</span>
        <h1 className="lf-hero__title">Fashion is closer than you think.</h1>
        <p className="lf-hero__text">Discover fashion stores around you. Find your style wherever life takes you.</p>
        <ul className="lf-hero__moments" aria-label="When Location Finds helps">
          {HERO_MOMENTS.map((moment, i) => (
            <li key={moment} style={{ '--i': i }}>{moment}</li>
          ))}
        </ul>
        <p className="lf-hero__tagline">Fashion, right around you.</p>
      </header>

      <div className="lf-sheet">
        {/* One continuous finder under the hero: the search (heading, stores
            near you with category chips, occasion, location or place), then the
            map, fashion streets and stores. */}
        <section className="lf-block lf-search" aria-label="Search for stores">
          <div className="lf-search__head">
            <LocationRadar active={busy} size="lg" />
            <div className="lf-search__intro">
              <span className="eyebrow">Search</span>
              <h2 className="lf-block__title" role="status">
                {locating && <CyclingText messages={LOCATING_MESSAGES} />}
                {loading && <CyclingText messages={SEARCHING_MESSAGES} />}
                {!busy && 'Find fashion stores around you.'}
              </h2>
              <p className="lf-block__text">
                Clothing stores, boutiques, accessory shops and fashion streets within {SEARCH_RADIUS_KM} km of you.
              </p>
            </div>
          </div>

          <div className="lf-filterbar" role="group" aria-label="Stores near you">
              <div className="lf-block__head">
                <div>
                  <span className="eyebrow lf-toolbar__eyebrow">
                    <MapPin size={12} aria-hidden="true" /> {result ? locationLabel : 'Stores on the map'}
                  </span>
                  <h2 className="lf-block__title">
                    {result && result.count > 0
                      ? <><CountUp value={result.count} /> fashion {result.count === 1 ? 'store' : 'stores'} within {radiusKm} km</>
                      : <>Fashion stores within {radiusKm} km</>}
                  </h2>
                  {closest ? (
                    <p className="lf-block__text">
                      The closest is <strong>{closest.name}</strong>, {formatDistance(closest.distanceKm)} away
                      {' '}(about a {walkMinutes(closest.distanceKm, WALK_KMH)} min walk)
                    </p>
                  ) : (
                    <p className="lf-block__text">Pick what you’re after, then search below. Matching stores show up on the map.</p>
                  )}
                  {result && result.totalFound > result.count && (
                    <p className="lf-toolbar__note">
                      {result.totalFound} stores are listed in this area. These are the {result.count} with the clearest details.
                    </p>
                  )}
                </div>
                {result && (
                  <div className="lf-block__actions">
                    <button type="button" className="lf-surprise" onClick={surpriseMe} disabled={!visibleStores.length}>
                      <Dices size={15} className="lf-surprise__die" aria-hidden="true" /> Surprise me
                    </button>
                    <Button variant="ghost" onClick={refresh} loading={loading} disabled={busy} aria-label="Refresh results" className="lf-refresh">
                      {!loading && <RefreshCw size={15} />} Refresh
                    </Button>
                  </div>
                )}
              </div>

              {result && center?.approximate && center.unmatched.length > 0 && (
                <p className="lf-occasion-note lf-place-note" role="status">
                  <MapPin size={14} aria-hidden="true" />
                  We couldn’t pin {center.unmatched.map((p) => `“${p}”`).join(", ")} exactly, so the map is centred on the closest
                  match: {center.label}.
                </p>
              )}
              {occasionNote && <p className="lf-occasion-note" role="status"><Lightbulb size={14} aria-hidden="true" /> {occasionNote}</p>}

              <div className="filter-bar lf-filters" role="toolbar" aria-label="Filter by category">
                <button
                  className={`filter-chip ${activeFilter === 'all' ? 'filter-chip--active' : ''}`}
                  aria-pressed={activeFilter === 'all'}
                  onClick={() => chooseFilter('all')}
                >
                  <LayoutGrid size={14} aria-hidden="true" /> All {result && <span className="lf-chip__count">{result.count}</span>}
                </button>
                {STORE_CATEGORIES.filter((c) => !result || counts[c.id]).map((c) => (
                  <button
                    key={c.id}
                    className={`filter-chip ${activeFilter === c.id ? 'filter-chip--active' : ''}`}
                    aria-pressed={activeFilter === c.id}
                    onClick={() => chooseFilter(c.id)}
                    style={{ '--pin': c.color }}
                  >
                    <CategoryArt id={c.id} size={22} className="lf-chip__art" /> {c.short}
                    {result && <span className="lf-chip__count">{counts[c.id]}</span>}
                  </button>
                ))}
                {shortlistCount > 0 && (
                  <button
                    className={`filter-chip lf-chip--shortlist ${activeFilter === 'shortlist' ? 'filter-chip--active' : ''}`}
                    aria-pressed={activeFilter === 'shortlist'}
                    onClick={() => chooseFilter('shortlist')}
                  >
                    <Heart size={13} fill="currentColor" /> Shortlist <span className="lf-chip__count" key={shortlistCount}>{shortlistCount}</span>
                  </button>
                )}
              </div>
          </div>

          <div className="lf-occasions" role="radiogroup" aria-label="What's the occasion? (optional)">
            <p className="lf-occasions__label">What’s the occasion? <span>(optional)</span></p>
            <div className="lf-occasions__grid">
              {OCCASIONS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={occasion === o.id}
                  className={`lf-occasion ${occasion === o.id ? 'lf-occasion--on' : ''}`}
                  onClick={() => setOccasion((cur) => (cur === o.id ? null : o.id))}
                  disabled={busy}
                >
                  <CategoryArt id={o.category} size={44} className="lf-occasion__art" />
                  <span className="lf-occasion__title">{o.title}</span>
                  <span className="lf-occasion__hint">{o.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="lf-search__actions">
            <Button size="lg" onClick={handleUseLocation} loading={locating} disabled={busy} className="lf-intro__cta">
              {!locating && <LocateFixed size={16} />} {locating ? 'Finding you…' : 'Use my current location'}
            </Button>
            <span className="lf-search__or">or</span>
            <PlaceSearch value={place} onChange={setPlace} onSubmit={handlePlaceSubmit} disabled={busy} inputRef={placeInputRef} />
          </div>

          {locationError && <div className="alert alert--error lf-intro__alert" role="alert">{locationError}</div>}

          <p className="lf-intro__privacy">
            <ShieldCheck size={13} aria-hidden="true" />
            Your location is only used for this search and is never saved. Store lookups send your position rounded to about 100 m.
          </p>
        </section>

        {error && (
          <div className="alert alert--error section" role="alert">
            {error}
            {where && <button className="link-button" onClick={() => runSearch(where)}>Try again</button>}
          </div>
        )}

        {/* One map under the search card: the whole of India (or the shared
            location) before a search, then the stores and fashion streets. */}
        <div className={`lf-block lf-map-wrap lf-map-wrap--full ${loading && result ? 'lf-results--loading' : ''}`} ref={mapRef}>
          <Suspense fallback={<div className="lf-map lf-map--loading"><LoadingSpinner size="sm" /></div>}>
            {result ? (
              <NearbyStoresMap
                center={center}
                radiusKm={radiusKm}
                stores={visibleStores}
                spots={spots}
                selectedId={selectedId}
                selectedSpot={selectedSpot}
                busy={loading}
                onSelect={selectFromMap}
                onSelectSpot={selectSpot}
                onOpenDetails={setDetailsStore}
                onDirections={openDirections}
                route={directions?.route || null}
                categoryLabels={categoryLabels}
              />
            ) : (
              <NearbyStoresMap center={previewCenter} radiusKm={SEARCH_RADIUS_KM} busy={busy} />
            )}
          </Suspense>
          {result && directions && (
            <RoutePanel
              target={directions.target}
              origin={center}
              mode={directions.mode}
              route={directions.route}
              loading={directions.loading}
              error={directions.error}
              onModeChange={(mode) => loadRoute(directions.target, mode)}
              onRetry={() => loadRoute(directions.target, directions.mode)}
              onClose={() => { routeRequest.current += 1; setDirections(null); }}
            />
          )}
        </div>

        {result && (
          <>

            {spots.length > 0 && (
              <FashionSpots spots={spots} selectedId={selectedSpotId} onSelect={selectSpot} onDirections={openDirections} />
            )}

            {result.count === 0 ? (
              <div className="lf-block lf-empty">
                <SwingingHanger />
                <h3 className="lf-empty__title">Not a single hanger in sight</h3>
                <p className="lf-empty__text">
                  {sourceLabel} doesn’t list any clothing stores within {radiusKm} km of {center?.label || 'this spot'}.
                  Try a nearby market, area or PIN code.
                </p>
                <Button onClick={() => placeInputRef.current?.focus()}><Search size={15} /> Try another location</Button>
              </div>
            ) : (
              <section className="lf-block lf-stores" aria-label="Stores">
                <div className="lf-block__head">
                  <div>
                    <span className="eyebrow">Stores</span>
                    <h2 className="lf-block__title">
                      {visibleStores.length} {visibleStores.length === 1 ? 'store' : 'stores'}
                      {activeFilter === 'shortlist' && <> · your shortlist</>}
                      {CATEGORY_BY_ID[activeFilter] && <> · {CATEGORY_BY_ID[activeFilter].short}</>}
                    </h2>
                  </div>
                  {sorts.length > 1 && (
                    <div className="filter-bar filter-bar--compact lf-sorts" role="radiogroup" aria-label="Sort stores">
                      {sorts.map((s) => (
                        <button
                          key={s.id}
                          role="radio"
                          aria-checked={activeSort === s.id}
                          className={`filter-chip ${activeSort === s.id ? 'filter-chip--active' : ''}`}
                          onClick={() => setSort(s.id)}
                        >
                          <s.icon size={13} aria-hidden="true" /> {s.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Keyed so the cards deal in again when the filter or sort changes. */}
                <div className={`lf-grid ${loading ? 'lf-results--loading' : ''}`} key={`${activeFilter}:${activeSort}`}>
                  {visibleStores.map((store, index) => (
                    <StoreCard
                      key={store.id}
                      store={store}
                      index={index}
                      radiusKm={radiusKm}
                      categoryLabels={categoryLabels}
                      selected={store.id === selectedId}
                      inSpot={Boolean(selectedSpot?.storeIds.includes(store.id))}
                      closest={store.id === closest?.id}
                      shortlisted={shortlist.has(store.id)}
                      surprise={store.id === surpriseId}
                      onSelect={selectFromList}
                      onOpenDetails={setDetailsStore}
                      onToggleShortlist={toggleShortlist}
                      onDirections={openDirections}
                    />
                  ))}
                </div>

                {result.source && (
                  <p className="lf-list__source">
                    Store data <a href={result.source.url} target="_blank" rel="noopener noreferrer">{result.source.label}</a>.
                    Categories are worked out from each store’s listing and name. Fashion streets are streets and clusters with
                    several fashion shops. Walking times are straight-line estimates.
                  </p>
                )}
              </section>
            )}
          </>
        )}

      </div>

      <StoreDetails
        key={detailsStore?.id || 'none'}
        store={detailsStore}
        categoryLabels={categoryLabels}
        source={result?.source}
        onClose={() => setDetailsStore(null)}
        onDirections={openDirections}
      />
    </div>
  );
}
