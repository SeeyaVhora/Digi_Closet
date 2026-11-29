import { useState } from 'react';
import { MapPin, Phone, Navigation, Star, Heart, Footprints, Globe } from 'lucide-react';
import Badge from './Badge';
import Button from './Button';
import { CategoryArt, FashionArt } from './LocationFindsArt';
import { CATEGORY_BY_ID, SEARCH_RADIUS_KM, WALK_KMH } from '../constants/locationFinds';
import { formatDistance, directionsUrl, walkMinutes } from '../utils/location';

const hostname = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
};

/**
 * One store in the Location Finds grid. The store photo comes from the map
 * listing (Google Maps photos with a Places key; OpenStreetMap only when a
 * mapper attached one). Without a photo the category illustration is shown.
 */
export default function StoreCard({
  store, index = 0, categoryLabels, selected, inSpot, closest, shortlisted, surprise,
  onSelect, onOpenDetails, onToggleShortlist, radiusKm = SEARCH_RADIUS_KM,
}) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const category = CATEGORY_BY_ID[store.primaryCategory] || CATEGORY_BY_ID['all-fashion'];
  const otherCategories = store.categories.filter((id) => id !== store.primaryCategory);
  const walkPct = Math.min(100, (store.distanceKm / radiusKm) * 100);
  const site = store.website && hostname(store.website);
  const showPhoto = store.imageUrl && !photoFailed;

  return (
    <article
      id={`lf-store-${store.id}`}
      className={[
        'lf-card',
        selected ? 'lf-card--selected' : '',
        inSpot ? 'lf-card--in-spot' : '',
        surprise ? 'lf-store--surprise' : '',
      ].filter(Boolean).join(' ')}
      style={{ '--pin': category.color, '--i': Math.min(index, 12) }}
    >
      <button
        type="button"
        className="lf-card__media"
        onClick={() => onSelect(store.id)}
        aria-label={`Show ${store.name} on the map`}
      >
        {showPhoto ? (
          <>
            <img src={store.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setPhotoFailed(true)} />
            {store.imageCredit && <span className="lf-card__credit">Photo: {store.imageCredit}</span>}
          </>
        ) : (
          <span className="lf-card__art"><CategoryArt id={category.id} size={72} /></span>
        )}
        <span className="lf-card__category">
          <span className="lf-dot" aria-hidden="true" /> {categoryLabels[store.primaryCategory] || category.short}
        </span>
        {closest && <span className="lf-card__closest"><Footprints size={11} aria-hidden="true" /> Closest</span>}
        {selected && <span className="lf-card__onmap"><MapPin size={11} aria-hidden="true" /> On the map</span>}
      </button>

      <button
        type="button"
        className={`lf-heart lf-card__heart ${shortlisted ? 'lf-heart--on' : ''}`}
        aria-pressed={shortlisted}
        aria-label={shortlisted ? `Remove ${store.name} from shortlist` : `Add ${store.name} to shortlist`}
        onClick={() => onToggleShortlist(store.id)}
      >
        <Heart size={16} fill={shortlisted ? 'currentColor' : 'none'} />
      </button>

      <div className="lf-card__body">
        <button type="button" className="lf-card__name" onClick={() => onSelect(store.id)}>{store.name}</button>

        <div className="lf-card__facts">
          {store.rating != null && (
            <span className="lf-card__rating">
              <Star size={12} fill="currentColor" aria-hidden="true" /> {store.rating.toFixed(1)}
              {store.ratingCount ? <span> ({store.ratingCount})</span> : null}
            </span>
          )}
          {typeof store.openNow === 'boolean' && (
            <span className={store.openNow ? 'lf-card__open' : 'lf-card__closed'}>{store.openNow ? 'Open now' : 'Closed now'}</span>
          )}
        </div>

        {site ? (
          <a className="lf-card__site" href={store.website} target="_blank" rel="noopener noreferrer">
            <Globe size={13} aria-hidden="true" /> {site}
          </a>
        ) : (
          <span className="lf-card__site lf-card__site--none"><Globe size={13} aria-hidden="true" /> No website listed</span>
        )}

        <p className={`lf-card__address ${store.address ? '' : 'lf-card__address--none'}`}>
          <MapPin size={13} aria-hidden="true" /> {store.address || 'Street address not listed'}
        </p>

        {otherCategories.length > 0 && (
          <div className="lf-store__tags">
            {otherCategories.slice(0, 3).map((id) => (
              <Badge key={id} size="sm"><span className="lf-dot" style={{ '--pin': CATEGORY_BY_ID[id]?.color }} aria-hidden="true" /> {CATEGORY_BY_ID[id]?.short || categoryLabels[id]}</Badge>
            ))}
          </div>
        )}

        <div className="lf-walk" title="Straight-line estimate. The real route may be longer.">
          <div className="lf-walk__track">
            <span className="lf-walk__fill" style={{ width: `${walkPct}%` }} />
            <span className="lf-walk__walker" style={{ left: `${walkPct}%` }}><FashionArt name="sneaker" color={category.color} size={22} /></span>
          </div>
          <span className="lf-walk__label">
            <strong>{formatDistance(store.distanceKm)}</strong> · ~{walkMinutes(store.distanceKm, WALK_KMH)} min walk, as the crow flies
          </span>
        </div>

        <div className="lf-card__actions">
          <a className="btn btn--primary btn--sm lf-go" href={directionsUrl(store)} target="_blank" rel="noopener noreferrer" aria-label={`Get directions to ${store.name}`}>
            <Navigation size={13} /> Directions
          </a>
          {store.phone && (
            <a className="btn btn--ghost btn--sm" href={`tel:${store.phone.tel}`} aria-label={`Call ${store.name}`}>
              <Phone size={13} /> Call
            </a>
          )}
          <Button size="sm" variant="outline" onClick={() => onOpenDetails(store)}>Details</Button>
        </div>
      </div>
    </article>
  );
}
