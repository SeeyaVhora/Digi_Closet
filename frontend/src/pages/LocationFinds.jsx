import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  LocateFixed, MapPin, RefreshCw, Search, ShieldCheck, Heart, Footprints, Sparkles, Star, LayoutGrid, Lightbulb, Dices,
} from 'lucide-react';
import useGeolocation from '../hooks/useGeolocation';
import useNearbyStores from '../hooks/useNearbyStores';
import PageHeader from '../components/PageHeader';
import Card from '../components/Card';
import Button from '../components/Button';
import Input from '../components/Input';
import LoadingSpinner from '../components/LoadingSpinner';
import StoreCard from '../components/StoreCard';
import StoreDetails from '../components/StoreDetails';
import FashionSpots from '../components/FashionSpots';
import { LocationRadar, CyclingText, CountUp, SwingingHanger } from '../components/LocationFindsBits';
import { CategoryArt } from '../components/LocationFindsArt';
import {
  STORE_CATEGORIES, CATEGORY_BY_ID, SEARCH_RADIUS_KM, OCCASIONS, LOCATING_MESSAGES, SEARCHING_MESSAGES, WALK_KMH,
} from '../constants/locationFinds';
import { formatDistance, walkMinutes } from '../utils/location';
import '../styles/location-finds.css';

// Leaflet loads in its own chunk; the map is shown under the search from the start.
const NearbyStoresMap = lazy(() => import('../components/NearbyStoresMap'));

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
  const placeInputRef = useRef(null);
  const mapRef = useRef(null);

  const busy = locating || loading;

  const resetView = () => {
    setFilter('all');
    setSelectedId(null);
    setSelectedSpotId(null);
    setDetailsStore(null);
    setOccasionNote('');
    setShortlist(new Set());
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
  const activeFilter = filter === 'shortlist' && !shortlistCount ? 'all' : filter;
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

  const locationLabel = center?.label ? `Near ${center.label}` : 'Near your current location';
  const radiusKm = result?.radiusKm ?? SEARCH_RADIUS_KM;

  // Before results arrive the intro map can already centre on a shared location.
  const previewCenter = where && !where.q ? { lat: where.lat, lng: where.lng, label: null } : null;
  const sourceLabel = result?.source?.label || 'the map';

  return (
    <div className="animate-fade-in lf-page">
      <PageHeader
        eyebrow="Discover"
        title="The outfit you need, around the corner."
        subtitle={`Clothing stores, boutiques, accessory shops and fashion streets within ${SEARCH_RADIUS_KM} km, for when it can’t wait for delivery.`}
        image="/images/editorial/neutral-rail.jpg"
        variant="reverse"
      />

      {/* The interactive search card stays on top; results build up below it. */}
      <Card className="lf-intro section">
        <LocationRadar active={busy} />
        <h2 className="lf-intro__title" role="status">
          {locating && <CyclingText messages={LOCATING_MESSAGES} />}
          {loading && <CyclingText messages={SEARCHING_MESSAGES} />}
          {!busy && 'Find fashion stores around you.'}
        </h2>
        <p className="lf-intro__text">
          Clothing stores, boutiques, accessory shops and fashion streets within {SEARCH_RADIUS_KM} km of you.
        </p>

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

        <Button size="lg" onClick={handleUseLocation} loading={locating} disabled={busy} className="lf-intro__cta">
          {!locating && <LocateFixed size={16} />} {locating ? 'Finding you…' : 'Use my current location'}
        </Button>

        {locationError && <div className="alert alert--error lf-intro__alert" role="alert">{locationError}</div>}

        <div className="lf-intro__divider"><span>or search a place</span></div>
        <PlaceSearch value={place} onChange={setPlace} onSubmit={handlePlaceSubmit} disabled={busy} inputRef={placeInputRef} />

        <p className="lf-intro__privacy">
          <ShieldCheck size={13} aria-hidden="true" />
          Your location is only used for this search and is never saved. Store lookups send your position rounded to about 100 m.
        </p>
      </Card>

      {error && (
        <div className="alert alert--error section" role="alert">
          {error}
          {where && <button className="link-button" onClick={() => runSearch(where)}>Try again</button>}
        </div>
      )}

      {result && (
        <section className="lf-toolbar section">
          <div className="lf-toolbar__where">
            <span className="eyebrow lf-toolbar__eyebrow"><MapPin size={12} aria-hidden="true" /> {locationLabel}</span>
            <p className="lf-toolbar__radius">
              {result.count > 0
                ? <><CountUp value={result.count} /> fashion {result.count === 1 ? 'store' : 'stores'} within {radiusKm} km</>
                : <>Fashion stores within {radiusKm} km</>}
            </p>
            {closest && (
              <p className="lf-toolbar__closest">
                The closest is <strong>{closest.name}</strong>, {formatDistance(closest.distanceKm)} away
                {' '}(about a {walkMinutes(closest.distanceKm, WALK_KMH)} min walk)
              </p>
            )}
            {result.totalFound > result.count && (
              <p className="lf-toolbar__note">
                {result.totalFound} stores are listed in this area. These are the {result.count} with the clearest details.
              </p>
            )}
          </div>
          <div className="lf-toolbar__actions">
            <Button variant="ghost" onClick={refresh} loading={loading} disabled={busy} aria-label="Refresh results" className="lf-refresh">
              {!loading && <RefreshCw size={15} />} Refresh
            </Button>
          </div>
        </section>
      )}

      {/* One map under the search card: the whole of India (or the shared
          location) before a search, then the stores and fashion streets. */}
      <div className={`lf-map-wrap lf-map-wrap--full section ${loading && result ? 'lf-results--loading' : ''}`} ref={mapRef}>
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
              categoryLabels={categoryLabels}
            />
          ) : (
            <NearbyStoresMap center={previewCenter} radiusKm={SEARCH_RADIUS_KM} busy={busy} />
          )}
        </Suspense>
      </div>

      {result && (
        <>

          {spots.length > 0 && (
            <FashionSpots spots={spots} selectedId={selectedSpotId} onSelect={selectSpot} />
          )}

          {result.count === 0 ? (
            <div className="lf-empty section">
              <SwingingHanger />
              <h3 className="lf-empty__title">Not a single hanger in sight</h3>
              <p className="lf-empty__text">
                {sourceLabel} doesn’t list any clothing stores within {radiusKm} km of {center?.label || 'this spot'}.
                Try a nearby market, area or PIN code.
              </p>
              <Button onClick={() => placeInputRef.current?.focus()}><Search size={15} /> Try another location</Button>
            </div>
          ) : (
            <section className="lf-stores section" aria-label="Stores">
              <div className="lf-stores__head">
                <div>
                  <span className="eyebrow">Stores on the map</span>
                  <h2 className="lf-stores__title">
                    {visibleStores.length} {visibleStores.length === 1 ? 'store' : 'stores'}
                    {activeFilter === 'shortlist' && <> · your shortlist</>}
                    {CATEGORY_BY_ID[activeFilter] && <> · {CATEGORY_BY_ID[activeFilter].short}</>}
                  </h2>
                </div>
                <button type="button" className="lf-surprise" onClick={surpriseMe} disabled={!visibleStores.length}>
                  <Dices size={15} className="lf-surprise__die" aria-hidden="true" /> Surprise me
                </button>
              </div>

              {occasionNote && <p className="lf-occasion-note" role="status"><Lightbulb size={14} aria-hidden="true" /> {occasionNote}</p>}

              <div className="filter-bar lf-filters" role="toolbar" aria-label="Filter by category">
                <button
                  className={`filter-chip ${activeFilter === 'all' ? 'filter-chip--active' : ''}`}
                  aria-pressed={activeFilter === 'all'}
                  onClick={() => chooseFilter('all')}
                >
                  <LayoutGrid size={14} aria-hidden="true" /> All <span className="lf-chip__count">{result.count}</span>
                </button>
                {STORE_CATEGORIES.filter((c) => counts[c.id]).map((c) => (
                  <button
                    key={c.id}
                    className={`filter-chip ${activeFilter === c.id ? 'filter-chip--active' : ''}`}
                    aria-pressed={activeFilter === c.id}
                    onClick={() => chooseFilter(c.id)}
                    style={{ '--pin': c.color }}
                  >
                    <CategoryArt id={c.id} size={22} className="lf-chip__art" /> {c.short} <span className="lf-chip__count">{counts[c.id]}</span>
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

      <StoreDetails
        key={detailsStore?.id || 'none'}
        store={detailsStore}
        categoryLabels={categoryLabels}
        source={result?.source}
        onClose={() => setDetailsStore(null)}
      />
    </div>
  );
}
