import { CATEGORY_BY_ID } from '../constants/locationFinds';
import { artMarkup } from '../utils/locationFindsArt';

// React wrappers for the Location Finds illustrations (utils/locationFindsArt.js).

/** One illustration. The artwork is static (utils/locationFindsArt.js), never user data. */
export function FashionArt({ name, color, size = 48, className = '' }) {
  return (
    <span
      className={`lf-art ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: artMarkup(name, color, size) }}
    />
  );
}

/** The illustration for a store category, in that category's colour. */
export function CategoryArt({ id, size = 48, className }) {
  const category = CATEGORY_BY_ID[id] || CATEGORY_BY_ID['all-fashion'];
  return <FashionArt name={category.art} color={category.color} size={size} className={className} />;
}
