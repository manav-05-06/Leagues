import { canAnimate } from './motion.js';

/**
 * Opening a match: both badges and the score fly from the row (or card) that
 * was tapped to their places in the match page's header.
 * Both ends mark the moving parts with data-fly="home" | "away" | "score".
 */
const MS = 380;
// The match page may still be downloading: after this long, it just opens.
const PATIENCE_MS = 1000;

let pending = null;

const parts = (root) => new Map([...root.querySelectorAll('[data-fly]')].map((el) => [el.dataset.fly, el]));

/** Call when a match is tapped, with the element that shows it. */
export function rememberFlight(matchId, root) {
  pending = null;
  if (!root || !canAnimate()) return;
  const from = new Map();
  parts(root).forEach((el, name) => {
    const rect = el.getBoundingClientRect();
    if (rect.width && rect.height) from.set(name, { rect, el });
  });
  pending = { id: String(matchId), at: performance.now(), from };
}

/** Call once the match page's header is on the page. Does nothing without a fresh tap on that match. */
export function landFlight(matchId, root) {
  const flight = pending;
  pending = null;
  if (!flight || !root || flight.id !== String(matchId) || performance.now() - flight.at > PATIENCE_MS) return;

  // Measure the popup where it will rest, not where its own opening animation starts.
  const popup = root.closest('.modal-content');
  const overlay = root.closest('.modal-overlay');
  if (popup) popup.style.animation = 'none';
  const landings = [...parts(root)].map(([name, el]) => ({ el, from: flight.from.get(name), to: el.getBoundingClientRect() }));
  if (popup) popup.style.animation = '';

  for (const { el, from, to } of landings) {
    if (!from || !to.width || !to.height) continue;
    const isImage = from.el.tagName === 'IMG';
    const flyer = (isImage ? from.el : el).cloneNode(true);
    flyer.removeAttribute('data-fly');
    flyer.setAttribute('aria-hidden', 'true');
    if (!isImage) {
      const { font, color, display, gap } = getComputedStyle(el);
      Object.assign(flyer.style, { font, color, display, gap });
    }
    Object.assign(flyer.style, {
      position: 'fixed', margin: 0, left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px`,
      objectFit: 'contain', transformOrigin: '0 0', pointerEvents: 'none',
      zIndex: (Number(overlay && getComputedStyle(overlay).zIndex) || 1000) + 1,
    });
    document.body.append(flyer);
    el.style.opacity = 0;
    const scale = from.rect.height / to.height;
    const done = () => { flyer.remove(); el.style.opacity = ''; };
    const flying = flyer.animate(
      [
        // Centred on the part it came from.
        { transform: `translate(${from.rect.left + from.rect.width / 2 - (to.width * scale) / 2 - to.left}px, ${from.rect.top - to.top}px) scale(${scale})` },
        { transform: 'none' },
      ],
      { duration: MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'both' },
    );
    flying.onfinish = done;
    flying.oncancel = done;
  }
}
