// Fashion categories for Location Finds. Ids match the backend classifier
// (backend/src/services/locationFinds/storeClassifier.js); the API also sends
// the full labels. `short` is the filter-chip label, `color` the map marker,
// `art` the 2D illustration
// (components/LocationFindsArt.jsx) used on chips, pins and cards.
export const STORE_CATEGORIES = [
  { id: 'ethnic', short: 'Ethnic Wear', color: '#8C7340', art: 'kurta' },
  { id: 'festive', short: 'Festive Wear', color: '#8A5A6E', art: 'diya' },
  { id: 'formal', short: 'Formal Wear', color: '#1C1B18', art: 'shirt' },
  { id: 'casual', short: 'Casual Wear', color: '#5E6B4E', art: 'tee' },
  { id: 'streetwear', short: 'Streetwear', color: '#55606B', art: 'cap' },
  { id: 'womens', short: "Women's Fashion", color: '#A0705E', art: 'dress' },
  { id: 'mens', short: "Men's Fashion", color: '#4A5868', art: 'blazer' },
  { id: 'bridal', short: 'Bridal Wear', color: '#8E4A3D', art: 'ring' },
  { id: 'accessories', short: 'Accessories & Footwear', color: '#7B6A8C', art: 'watch' },
  { id: 'all-fashion', short: 'All-Fashion', color: '#6D6855', art: 'bag' },
];

export const CATEGORY_BY_ID = Object.fromEntries(STORE_CATEGORIES.map((c) => [c.id, c]));

export const SEARCH_RADIUS_KM = 5;

// "Fashion streets & markets": places to browse many shops at once. Streets
// and clusters are worked out from the stores themselves (backend
// services/locationFinds/index.js); markets and malls are listed on the map.
export const SPOT_TYPES = {
  street: { label: 'Fashion street', art: 'street', color: '#A0705E' },
  cluster: { label: 'Shopping cluster', art: 'street', color: '#8C7340' },
  market: { label: 'Market', art: 'stall', color: '#8E4A3D' },
  mall: { label: 'Mall', art: 'mall', color: '#4A5868' },
};

export const CATEGORY_BASIS_NOTE = {
  listing: "Category from the store's map listing.",
  name: "Category inferred from the store's name.",
  general: "This store's speciality isn't listed, so it's shown as an all-fashion store.",
};

// "What's the occasion?" picks on the intro. Each one pre-selects a filter
// once results arrive (only if such stores exist nearby).
export const OCCASIONS = [
  { id: 'wedding', category: 'bridal', title: 'A wedding', hint: 'Bridal & festive', filter: 'bridal', fallback: 'festive' },
  { id: 'traditional', category: 'ethnic', title: 'Something traditional', hint: 'Sarees, lehengas, kurtas', filter: 'ethnic' },
  { id: 'office', category: 'formal', title: 'Forgot my formals', hint: 'Shirts, suits, blazers', filter: 'formal' },
  { id: 'street', category: 'streetwear', title: 'Streetwear hunt', hint: 'Hoodies, cargos, tees', filter: 'streetwear' },
  { id: 'browse', category: 'all-fashion', title: 'Just browsing', hint: 'Show me everything', filter: 'all' },
];

export const LOCATING_MESSAGES = [
  'Asking your browser nicely…',
  'Finding the little blue dot…',
  'Almost there…',
];

export const SEARCHING_MESSAGES = [
  'Peeking around the block…',
  'Counting hangers nearby…',
  'Checking boutiques and bazaars…',
  'Sorting sarees from sneakers…',
  'Nearly ready…',
];

// Average walking pace, used for the straight-line "as the crow flies" hint.
export const WALK_KMH = 4.8;
