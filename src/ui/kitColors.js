import { parseHex, rgbToHex, relativeLuminance, contrastRatio, distance } from '../utils/teamColors.js';

const WHITE = [255, 255, 255];
const NEUTRAL = '#3a3a3e';

/**
 * Background for a team's half of the featured card: the real kit colour,
 * darkened only as much as needed for white text (4.5:1). Near-black kits get
 * a dark grey so the half doesn't vanish into the page.
 */
export function kitBackground(hex) {
  const clean = typeof hex === 'string' ? hex.trim().replace(/^#/, '') : '';
  if (!/^[0-9a-f]{6}$/i.test(clean)) return NEUTRAL;
  let rgb = parseHex(`#${clean}`);
  if (relativeLuminance(rgb) < 0.004) return NEUTRAL;
  let step = 0;
  while (contrastRatio(rgb, WHITE) < 4.5 && step < 12) {
    rgb = rgb.map((c) => Math.round(c * 0.88));
    step += 1;
  }
  return rgbToHex(rgb);
}

const isWhite = (hex) => {
  const clean = String(hex || '').trim().replace(/^#/, '');
  return /^[0-9a-f]{6}$/i.test(clean) && relativeLuminance(parseHex(`#${clean}`)) > 0.8;
};

/** A team's two kit colours, best first: a white kit darkened for white text is only grey, so its other colour leads. */
function kitOrder(team) {
  const alt = team.altColor || team.alt_color;
  return isWhite(team.color) && alt && !isWhite(alt) ? [alt, team.color] : [team.color, alt];
}

/**
 * Both halves of the featured card. If the two kits look alike, the away side
 * tries its other kit, then falls back to neutral grey.
 */
export function featuredKits(home = {}, away = {}) {
  const h = kitBackground(kitOrder(home)[0]);
  const [first, second] = kitOrder(away);
  let a = kitBackground(first);
  if (distance(h, a) < 60) {
    const alt = kitBackground(second);
    a = distance(h, alt) >= 60 ? alt : NEUTRAL;
  }
  if (distance(h, a) < 60) a = NEUTRAL === h ? '#1f1f22' : NEUTRAL;
  return { home: h, away: a };
}
