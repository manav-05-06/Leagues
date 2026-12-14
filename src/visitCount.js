/**
 * Tells the server "a device opened the site today", at most once a day, and
 * whether it's this device's first visit ever (api/visits.js adds these up).
 * Nothing that identifies the device is created or sent: the device only
 * remembers the last day it was counted.
 */

export const VISIT_KEY = 'matchday-counted';

/** What to send today, or null when this device was already counted today. */
export function visitToSend(saved, today) {
  if (saved?.day === today) return null;
  return { first: !saved?.day };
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
export async function countThisDevice({ storage = globalThis.localStorage, now = new Date(), send } = {}) {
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
  const visit = visitToSend(saved, today);
  if (!visit) return null;
  if (!(await send(visit))) return null;
  try { storage.setItem(VISIT_KEY, JSON.stringify({ day: today })); } catch { /* counted; can't remember it */ }
  return visit;
}

/** Production only; not for automated browsers (tests, crawlers that run scripts). */
export function startVisitCount() {
  if (!import.meta.env.PROD || typeof window === 'undefined' || navigator.webdriver) return;
  const go = () => countThisDevice({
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
