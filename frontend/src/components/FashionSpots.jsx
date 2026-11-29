import { Navigation } from 'lucide-react';
import { FashionArt } from './LocationFindsArt';
import { SPOT_TYPES, CATEGORY_BY_ID } from '../constants/locationFinds';
import { formatDistance, directionsUrl } from '../utils/location';

/**
 * "Fashion streets & markets" strip for Location Finds: markets, malls and
 * streets or clusters with several fashion shops. Picking one highlights it
 * (and its shops) on the map.
 */
export default function FashionSpots({ spots, selectedId, onSelect }) {
  return (
    <section className="lf-spots section" aria-label="Fashion streets and markets">
      <div className="lf-spots__head">
        <span className="eyebrow">Browse a whole street</span>
        <h2 className="lf-spots__title">Fashion streets &amp; markets</h2>
        <p className="lf-spots__text">Local bazaars, malls and streets where clothes and accessory shops sit side by side.</p>
      </div>

      <div className="lf-spots__row" role="list">
        {spots.map((spot, i) => {
          const type = SPOT_TYPES[spot.type] || SPOT_TYPES.market;
          const selected = spot.id === selectedId;
          return (
            <article
              key={spot.id}
              role="listitem"
              className={`lf-spot ${selected ? 'lf-spot--selected' : ''}`}
              style={{ '--pin': type.color, '--i': Math.min(i, 10) }}
            >
              <button
                type="button"
                className="lf-spot__main"
                aria-pressed={selected}
                onClick={() => onSelect(spot.id)}
              >
                <span className="lf-spot__media">
                  {spot.imageUrl
                    ? <img src={spot.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
                    : <FashionArt name={type.art} color={type.color} size={56} />}
                </span>
                <span className="lf-spot__type">{type.label}</span>
                <span className="lf-spot__name">{spot.name}</span>
                {spot.area && <span className="lf-spot__area">{spot.area}</span>}
                <span className="lf-spot__meta">
                  {spot.storeCount ? `${spot.storeCount} fashion shops · ` : ''}{formatDistance(spot.distanceKm)} away
                </span>
                {spot.categories.length > 0 && (
                  <span className="lf-spot__dots" aria-hidden="true">
                    {spot.categories.map((id) => (
                      <span key={id} className="lf-dot" style={{ '--pin': CATEGORY_BY_ID[id]?.color }} />
                    ))}
                  </span>
                )}
              </button>
              <a
                className="lf-spot__go"
                href={directionsUrl({ location: spot.location })}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Directions to ${spot.name}`}
              >
                <Navigation size={13} />
              </a>
            </article>
          );
        })}
      </div>
    </section>
  );
}
