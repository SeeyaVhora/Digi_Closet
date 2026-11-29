import { X, Footprints, Car, ExternalLink, Navigation } from 'lucide-react';
import LoadingSpinner from './LoadingSpinner';
import { formatDistance, formatDuration, googleMapsDirectionsUrl } from '../utils/location';

const MODES = [
  { id: 'walk', label: 'Walk', icon: Footprints },
  { id: 'drive', label: 'Drive', icon: Car },
];

/**
 * In-app directions for Location Finds, shown over the map: the route is
 * drawn on our map, with the turn-by-turn steps here. "Open in Google Maps"
 * hands the same route to Google Maps.
 */
export default function RoutePanel({ target, origin, mode, route, loading, error, onModeChange, onRetry, onClose }) {
  return (
    <aside className="lf-route" aria-label={`Directions to ${target.name}`}>
      <div className="lf-route__head">
        <span className="lf-route__icon"><Navigation size={15} /></span>
        <div className="lf-route__titles">
          <span className="lf-route__eyebrow">Directions to</span>
          <strong className="lf-route__name">{target.name}</strong>
        </div>
        <button type="button" className="lf-route__close" onClick={onClose} aria-label="Close directions">
          <X size={16} />
        </button>
      </div>

      <div className="lf-route__modes" role="radiogroup" aria-label="Travel mode">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={mode === m.id}
            className={`lf-route__mode ${mode === m.id ? 'lf-route__mode--on' : ''}`}
            onClick={() => onModeChange(m.id)}
            disabled={loading}
          >
            <m.icon size={14} aria-hidden="true" /> {m.label}
          </button>
        ))}
      </div>

      {loading && <div className="lf-route__status"><LoadingSpinner size="sm" /> Finding the best route…</div>}

      {!loading && error && (
        <div className="lf-route__status lf-route__status--error" role="alert">
          {error}
          <button type="button" className="link-button" onClick={onRetry}>Try again</button>
        </div>
      )}

      {!loading && route && (
        <>
          <div className="lf-route__summary">
            <span className="lf-route__time">{formatDuration(route.durationS)}</span>
            <span className="lf-route__dist">{formatDistance(route.distanceM / 1000)}</span>
          </div>
          <p className="lf-route__note">
            {mode === 'drive' ? 'Estimated without live traffic.' : 'Estimated walking time.'} Starts from your search point.
          </p>
          <ol className="lf-route__steps">
            {route.steps.map((step, i) => (
              // Steps never reorder, so the index is a stable key.
              // eslint-disable-next-line react/no-array-index-key
              <li key={i} className="lf-route__step" style={{ '--i': Math.min(i, 12) }}>
                <span>{step.instruction}</span>
                {step.distanceM > 0 && <span className="lf-route__step-dist">{formatDistance(step.distanceM / 1000)}</span>}
              </li>
            ))}
          </ol>
        </>
      )}

      <a
        className="btn btn--outline btn--sm lf-route__google"
        href={googleMapsDirectionsUrl({ origin, target, mode })}
        target="_blank"
        rel="noopener noreferrer"
      >
        Open in Google Maps <ExternalLink size={13} />
      </a>
    </aside>
  );
}
