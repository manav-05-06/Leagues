/** May things move? Not when the visitor asked for reduced motion, nor where the browser can't animate (tests). */
export function canAnimate() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && typeof Element.prototype.animate === 'function'
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
