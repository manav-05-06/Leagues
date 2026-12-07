/**
 * Installable app support: registers the service worker, keeps the browser's
 * install prompt for an "Install app" button, and shows notifications through
 * the service worker when it can (Android only allows them that way).
 */

let deferredPrompt = null;
let installed = false;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());

if (typeof window !== 'undefined') {
  // The browser fires this once, maybe before React mounts: keep it for later.
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installed = true;
    emit();
  });
}

export function registerServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  // Dev builds change on every save: a caching worker there only gets in the way.
  if (!import.meta.env.PROD) return;
  const go = () => navigator.serviceWorker.register('/sw.js').catch(() => {});
  if (document.readyState === 'complete') go();
  else window.addEventListener('load', go, { once: true });
}

/** Messages from the service worker, e.g. a notification click asking to open a match. */
export function onServiceWorkerMessage(handler) {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return () => {};
  const fn = (e) => handler(e.data || {});
  navigator.serviceWorker.addEventListener('message', fn);
  return () => navigator.serviceWorker.removeEventListener('message', fn);
}

export function isStandalone() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

/** iPhone and iPad have no install prompt: people add it from the Share menu. */
export function isIOS() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/** 'prompt' (browser can install), 'ios' (show Share-menu steps), or null (installed or not possible). */
export function installState() {
  if (installed || isStandalone()) return null;
  if (deferredPrompt) return 'prompt';
  if (isIOS()) return 'ios';
  return null;
}

export function subscribeInstall(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Opens the browser's install dialog. Resolves to true when the person accepted. */
export async function promptInstall() {
  const e = deferredPrompt;
  if (!e) return false;
  deferredPrompt = null;
  emit();
  e.prompt();
  const choice = await e.userChoice.catch(() => null);
  return choice?.outcome === 'accepted';
}

/**
 * Shows a system notification, through the service worker when there is one
 * (required on Android), else with the page's Notification API.
 * Resolves to true when one was shown.
 */
export async function showSystemNotification(title, { body, tag, url } = {}) {
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return false;
  const options = { body, tag, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url } };
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (reg?.active) {
      await reg.showNotification(title, options);
      return true;
    }
  } catch { /* fall through to the page API */ }
  try {
    const n = new Notification(title, options);
    n.onclick = () => {
      window.focus();
      window.dispatchEvent(new CustomEvent('matchday:open-url', { detail: url }));
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}
