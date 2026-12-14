/**
 * Tells the server "a device opened the site today", at most once a day, and
 * whether it's this device's first visit ever (api/visits.js adds these up).
 * Nothing that identifies the device is created or sent: the device only
 * remembers the last day it was counted.
 */

import { classifySource } from './ui/trafficSource.js';
import { isStandalone } from './pwa.js';

export const VISIT_KEY = 'matchday-counted';

/**
 * How this page load arrived: its source (src/ui/trafficSource.js) and
 * whether it came from one of our share links. Read once, before the app
 * starts, then ?via=share is taken out of the address so a refresh or a
 * bookmark doesn't count it again.
 */
export function readArrival(win = window) {
  const { search, host, pathname, hash } = win.location;
  const source = classifySource({ referrer: win.document.referrer, search, ownHost: host, standalone: isStandalone() });
  const params = new URLSearchParams(search);
  const viaShare = params.get('via') === 'share';
  if (viaShare) {
    params.delete('via');
    const rest = params.toString();
    win.history.replaceState(win.history.state, '', `${pathname}${rest ? `?${rest}` : ''}${hash}`);
  }
  return { source, viaShare };
}

/** What to send today, or null when this device was already counted today. */
export function visitToSend(saved, today, source) {
  if (saved?.day === today) return null;
  return source ? { first: !saved?.day, source } : { first: !saved?.day };
}

function localDay(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Sends today's visit if it's due. The day is saved only once the server has
 * it, so a failed request is retried on the next page load.
 * send(visit) resolves to true when counted.
 */
export async function countThisDevice({ storage = globalThis.localStorage, now = new Date(), source, send } = {}) {
  // Without storage (some private windows) every page load would count: skip those.
  try {
    storage.setItem(`${VISIT_KEY}-test`, '1');
    storage.removeItem(`${VISIT_KEY}-test`);
  } catch {
    return null;
  }
  let saved = null;
  try { saved = JSON.parse(storage.getItem(VISIT_KEY) || 'null'); } catch { /* unreadable: count as new */ }
  const today = localDay(now);
  const visit = visitToSend(saved, today, source);
  if (!visit) return null;
  if (!(await send(visit))) return null;
  try { storage.setItem(VISIT_KEY, JSON.stringify({ day: today })); } catch { /* counted; can't remember it */ }
  return visit;
}

/** Production only; not for automated browsers (tests, crawlers that run scripts). */
export function startVisitCount(source) {
  if (!import.meta.env.PROD || typeof window === 'undefined' || navigator.webdriver) return;
  const go = () => countThisDevice({
    source,
    send: (visit) => fetch('/api/visits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(visit),
      keepalive: true,
    }).then((res) => res.ok, () => false),
  });
  if (document.readyState === 'complete') go();
  else window.addEventListener('load', go, { once: true });
}
