// Flat 2D illustrations for Location Finds, drawn on a 64x64 grid in the
// app's warm palette. Each one is a plain SVG string so the same artwork can
// be used in React and inside Leaflet map markers (which take raw HTML).

const INK = '#2B2A26';
const CREAM = '#F7F3EA';
const PAPER = '#FFFDF8';
const GOLD = '#C9A45C';
const FLAME = '#E3A04A';
const FLAME_CORE = '#F6D58A';

const line = (w = 1.6) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
const shadow = (rx = 16) => `<ellipse cx="32" cy="57.5" rx="${rx}" ry="2.4" fill="${INK}" opacity=".1"/>`;
// Four-point sparkle centred on (x, y).
const sparkle = (x, y, r, fill = GOLD) => {
  const k = r * 0.28;
  return `<path d="M${x} ${y - r}L${x + k} ${y - k}L${x + r} ${y}L${x + k} ${y + k}L${x} ${y + r}L${x - k} ${y + k}L${x - r} ${y}L${x - k} ${y - k}Z" fill="${fill}"/>`;
};

const ART = {
  // Ethnic: kurta with an embroidered yoke and hem.
  kurta: (c) => `${shadow(15)}
    <path d="M24 12H40L50 18L54 31L47 33L45 27V52H19V27L17 33L10 31L14 18Z" fill="${c}" ${line()}/>
    <path d="M27 12Q32 21 37 12" fill="${CREAM}" ${line()}/>
    <path d="M32 18V31" stroke="${GOLD}" stroke-width="1.6" stroke-linecap="round"/>
    <circle cx="32" cy="23" r="1.3" fill="${GOLD}"/><circle cx="32" cy="27.5" r="1.3" fill="${GOLD}"/>
    <path d="M20 47H44" stroke="${GOLD}" stroke-width="2.6" stroke-linecap="round" stroke-dasharray=".1 3.4"/>`,

  // Festive: a lit diya with sparkles.
  diya: (c) => `${shadow(17)}
    ${sparkle(15, 19, 5)}${sparkle(49, 14, 3.6)}${sparkle(52, 28, 2.4, c)}
    <path d="M32 18C38.5 26 37.5 35 32 38C26.5 35 25.5 26 32 18Z" fill="${FLAME}" ${line()}/>
    <path d="M32 27C34.3 30.5 34 34.2 32 35.6C30 34.2 29.7 30.5 32 27Z" fill="${FLAME_CORE}"/>
    <path d="M12 40H52Q50 54 32 54Q14 54 12 40Z" fill="${c}" ${line()}/>
    <circle cx="23" cy="46" r="1.5" fill="${CREAM}"/><circle cx="32" cy="48" r="1.5" fill="${CREAM}"/><circle cx="41" cy="46" r="1.5" fill="${CREAM}"/>`,

  // Formal: crisp shirt and tie.
  shirt: (c) => `${shadow(17)}
    <path d="M20 12H44L52 20L48 52H16L12 20Z" fill="${PAPER}" ${line()}/>
    <path d="M29 20H35L36 25L38 42L32 49L26 42L28 25Z" fill="${c}" ${line()}/>
    <path d="M25 11L32 20L21 23Z" fill="${CREAM}" ${line()}/>
    <path d="M39 11L32 20L43 23Z" fill="${CREAM}" ${line()}/>
    <path d="M38.5 31H45" ${line(1.2)}/>`,

  // Casual: relaxed tee with a pocket.
  tee: (c) => `${shadow(17)}
    <path d="M23 12Q32 19 41 12L54 20L49 30L44 27V52H20V27L15 30L10 20Z" fill="${c}" ${line()}/>
    <path d="M26 13.5Q32 19.5 38 13.5" fill="none" stroke="${CREAM}" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M35 31H41V37Q38 39 35 37Z" fill="none" stroke="${CREAM}" stroke-width="1.5" stroke-linejoin="round"/>`,

  // Streetwear: baseball cap.
  cap: (c) => `${shadow(19)}
    <path d="M40 40L58 41.5C59.5 44.5 56.5 47 52 47L40 44.5Z" fill="${c}" ${line()}/>
    <path d="M40 40L58 41.5C59.5 44.5 56.5 47 52 47L40 44.5Z" fill="${INK}" opacity=".22"/>
    <path d="M10 40C10 26 20 18 31 18C42 18 50 26 50 40Z" fill="${c}" ${line()}/>
    <path d="M31 19C26.5 26 25.5 33 26.5 40M31 19C36 26 38.5 33 39 40" fill="none" stroke="${CREAM}" stroke-width="1.2" opacity=".8"/>
    <path d="M10 40H50" ${line(2)}/>
    <circle cx="31" cy="18" r="2.2" fill="${CREAM}" ${line(1.2)}/>`,

  // Women's: A-line dress with a belt.
  dress: (c) => `${shadow(16)}
    <path d="M26.5 9L27.5 18M37.5 9L36.5 18" ${line()}/>
    <path d="M27 28H37L49 52Q32 56.5 15 52Z" fill="${c}" ${line()}/>
    <path d="M26 17H38L36.5 28H27.5Z" fill="${c}" ${line()}/>
    <path d="M27.5 28H36.5" stroke="${CREAM}" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M32 32V53M27 33L22 51M37 33L42 51" stroke="${INK}" stroke-width="1" opacity=".22" stroke-linecap="round"/>`,

  // Men's: blazer over a shirt.
  blazer: (c) => `${shadow(18)}
    <path d="M22 12H42L52 18L54 52H10L12 18Z" fill="${c}" ${line()}/>
    <path d="M26 12L32 29L38 12Z" fill="${PAPER}" ${line()}/>
    <path d="M26 12L21.5 22L27.5 25.5L32 33Z" fill="${c}" ${line()}/>
    <path d="M38 12L42.5 22L36.5 25.5L32 33Z" fill="${c}" ${line()}/>
    <path d="M32 33V52" stroke="${INK}" stroke-width="1" opacity=".35"/>
    <circle cx="32" cy="39" r="1.4" fill="${CREAM}"/><circle cx="32" cy="45" r="1.4" fill="${CREAM}"/>
    <path d="M40 30.5L45.5 29.5V32.5H40Z" fill="${GOLD}"/>`,

  // Bridal: solitaire ring.
  ring: (c) => `${shadow(13)}
    ${sparkle(14, 20, 4.4)}${sparkle(50, 16, 3.2)}
    <circle cx="32" cy="41" r="12.5" fill="none" stroke="${INK}" stroke-width="7.6"/>
    <circle cx="32" cy="41" r="12.5" fill="none" stroke="${GOLD}" stroke-width="4.4"/>
    <path d="M26 19H38L42.5 24.5L32 34L21.5 24.5Z" fill="${PAPER}" ${line()}/>
    <path d="M26 19H38L42.5 24.5L32 34L21.5 24.5Z" fill="${c}" opacity=".3"/>
    <path d="M21.5 24.5H42.5M28 19L26.5 24.5L32 34L37.5 24.5L36 19" fill="none" ${line(1)}/>`,

  // All-fashion: shopping bag with a tag.
  bag: (c) => `${shadow(17)}
    <path d="M24 25V20A8 8 0 0 1 40 20V25" fill="none" ${line(2.4)}/>
    <path d="M14 24H50L47 54H17Z" fill="${c}" ${line()}/>
    <circle cx="24" cy="29" r="1.6" fill="${CREAM}"/><circle cx="40" cy="29" r="1.6" fill="${CREAM}"/>
    <rect x="25" y="36" width="14" height="9" rx="1.5" fill="${CREAM}" ${line(1.2)}/>
    <path d="M28.5 40.5H35.5" ${line(1.2)}/>`,

  // Sneaker, for the walk meter and the radar orbit.
  sneaker: (c) => `${shadow(24)}
    <path d="M8 44L10 30Q12 26 16.5 28.5L24 33Q30 36 38 36.5L50 38Q58 40 58 46V48H8Z" fill="${PAPER}" ${line()}/>
    <path d="M10 30Q12 26 16.5 28.5L24 33Q30 36 38 36.5L40.5 44H9Z" fill="${c}"/>
    <path d="M8 44H58V48Q58 51 55 51H11Q8 51 8 48Z" fill="${CREAM}" ${line()}/>
    <path d="M19 31.5L22 28.5M24.5 34.5L27.5 31.5M30 36L33 33" ${line(1.3)}/>`,

  // Accessories & footwear: wrist watch.
  watch: (c) => `${shadow(12)}
    <path d="M25 8H39L37 20H27Z" fill="${c}" ${line()}/>
    <path d="M27 44H37L39 56H25Z" fill="${c}" ${line()}/>
    <circle cx="32" cy="32" r="13" fill="${GOLD}" ${line()}/>
    <circle cx="32" cy="32" r="9.5" fill="${PAPER}" ${line(1.2)}/>
    <path d="M32 26V32L36 34.5" ${line(1.6)}/>
    <path d="M45 30.5H47.5V33.5H45" fill="${GOLD}" ${line(1.2)}/>
    ${sparkle(51, 16, 3.2)}`,

  // Fashion street: a street sign on a post.
  street: (c) => `${shadow(10)}
    <path d="M31 24V55" ${line(2.4)}/>
    <path d="M14 12H44L50 18L44 24H14Z" fill="${c}" ${line()}/>
    <path d="M19 18H38" stroke="${CREAM}" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M48 28H22L17 33L22 38H48Z" fill="${PAPER}" ${line()}/>
    <path d="M26 33H43" stroke="${c}" stroke-width="2" stroke-linecap="round" opacity=".7"/>`,

  // Market / bazaar: a stall with a striped awning.
  stall: (c) => `${shadow(19)}
    <path d="M15 30V53H49V30" fill="${PAPER}" ${line()}/>
    <path d="M10 18H54L56 28Q56 32 51.5 32Q47 32 47 28Q47 32 42.5 32Q38 32 38 28Q38 32 33.5 32Q29 32 29 28Q29 32 24.5 32Q20 32 20 28Q20 32 15.5 32Q11 32 11 28Z" fill="${CREAM}" ${line()}/>
    <path d="M20 18V28M29 18V28M38 18V28M47 18V28" stroke="${c}" stroke-width="4.5"/>
    <path d="M10 18H54L56 28Q56 32 51.5 32Q47 32 47 28Q47 32 42.5 32Q38 32 38 28Q38 32 33.5 32Q29 32 29 28Q29 32 24.5 32Q20 32 20 28Q20 32 15.5 32Q11 32 11 28Z" fill="none" ${line()}/>
    <path d="M22 53V41H31V53" fill="${c}" opacity=".85" ${line(1.3)}/>
    <path d="M36 39H45V46H36Z" fill="${GOLD}" ${line(1.2)}/>
    <path d="M32 9V18" ${line(1.4)}/><circle cx="32" cy="8" r="2" fill="${GOLD}" ${line(1.2)}/>`,

  // Mall: a building with glass panels and a canopy.
  mall: (c) => `${shadow(20)}
    <path d="M12 22H52V53H12Z" fill="${PAPER}" ${line()}/>
    <path d="M18 27H26V35H18ZM28 27H36V35H28ZM38 27H46V35H38Z" fill="${c}" opacity=".35" ${line(1.1)}/>
    <path d="M26 53V42H38V53" fill="${c}" ${line(1.3)}/>
    <path d="M32 42V53" stroke="${CREAM}" stroke-width="1.2"/>
    <path d="M9 22L14 12H50L55 22Z" fill="${c}" ${line()}/>
    <path d="M22 17H42" stroke="${CREAM}" stroke-width="2" stroke-linecap="round"/>
    <path d="M20 42H44" ${line(1.4)}/>`,

  // Map pin.
  pin: (c) => `${shadow(10)}
    <path d="M32 7C21 7 14 15 14 25.5C14 38.5 32 54 32 54S50 38.5 50 25.5C50 15 43 7 32 7Z" fill="${c}" ${line()}/>
    <circle cx="32" cy="25.5" r="7" fill="${CREAM}" ${line()}/>
    <path d="M24 15Q27 11.5 31 11" fill="none" stroke="${PAPER}" stroke-width="2" stroke-linecap="round" opacity=".55"/>`,
};

export const ART_ACCENT = '#A0705E';

/** SVG markup for one illustration (for Leaflet's HTML icons). */
export function artMarkup(name, color = ART_ACCENT, size = 48) {
  const draw = ART[name] || ART.bag;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true" focusable="false">${draw(color)}</svg>`;
}
