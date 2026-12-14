/**
 * Phone push notifications: alerts for followed teams and starred matches that
 * arrive in the phone's notification panel even when the app is closed.
 * The server (api/push/tick.js) watches the matches; this file subscribes the
 * device and keeps the server's copy of what it should watch up to date.
 *
 * Works on Android (Chrome, installed or not) and desktop browsers. On iPhone
 * and iPad it works only from the installed app (Add to Home Screen), iOS 16.4+.
 */
import { isIOS, isStandalone } from './pwa.js';

const API = '/api/push/subscription';

export function isPushSupported() {
  return typeof window !== 'undefined'
    && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** iPhone/iPad in Safari: push needs the app installed to the Home Screen first. */
export function pushNeedsInstall() {
  return isIOS() && !isStandalone();
}

function keyBytes(base64url) {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/**
 * The service worker once it is active (subscribing needs an active worker;
 * getRegistration() can return one that is still installing). Waits briefly,
 * since the worker registers on page load (production builds only).
 */
/** Whether a subscription was made with this public key (unknown: assume it was). */
export function sameKey(sub, publicKey) {
  const used = sub?.options?.applicationServerKey;
  if (!used) return true;
  const a = new Uint8Array(used);
  const b = keyBytes(publicKey);
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

async function registration() {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise((resolve) => setTimeout(() => resolve(null), 6000)),
  ]);
}

let keyRequest = null;

/**
 * The server's public push key: { key } or { error: 'not-configured'|'server' }.
 * Fetched once and reused, so the tap goes straight from the permission dialog
 * to subscribing (iOS is strict about how long ago the tap was).
 */
export function preloadPushKey() {
  if (!keyRequest) {
    keyRequest = fetch(API)
      .then(async (res) => {
        if (res.status === 503) return { error: 'not-configured' };
        if (!res.ok) return { error: 'server' };
        const { publicKey } = await res.json();
        return publicKey ? { key: publicKey } : { error: 'server' };
      })
      .catch(() => ({ error: 'server' }))
      .then((result) => {
        if (result.error) keyRequest = null; // try again next time
        return result;
      });
  }
  return keyRequest;
}

async function currentSubscription() {
  if (!isPushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

/** What the server should watch for this device. */
export function watchPayload({ followedTeams = [], favorites = [], alertPrefs = {} }) {
  return {
    teamIds: followedTeams.map((t) => String(t.id)),
    matchIds: favorites.map(String),
    prefs: alertPrefs,
  };
}

async function save(subscription, watch) {
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription: subscription.toJSON(), ...watch }),
  });
  if (!res.ok) throw new Error(`Saving the subscription failed (${res.status})`);
}

/**
 * Turns phone notifications on. Call it straight from a tap (browsers only show
 * the permission dialog for a user action).
 * @returns {{ ok: true } | { ok: false, reason: 'unsupported'|'install'|'denied'|'no-worker'|'not-configured'|'server' }}
 */
export async function enablePush(watch) {
  if (!isPushSupported()) return { ok: false, reason: 'unsupported' };
  if (pushNeedsInstall()) return { ok: false, reason: 'install' };
  const keyReady = preloadPushKey(); // starts now if not already loaded; don't await before the dialog
  // First thing after the tap: iOS only shows the permission dialog for a user action.
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return { ok: false, reason: 'denied' };
  const reg = await registration();
  if (!reg) return { ok: false, reason: 'no-worker' };
  try {
    const key = await keyReady;
    if (key.error) return { ok: false, reason: key.error };
    let sub = await reg.pushManager.getSubscription();
    // Made with an older server key (keys were changed): the push service refuses
    // every send to it, so replace it.
    if (sub && !sameKey(sub, key.key)) {
      await sub.unsubscribe().catch(() => {});
      sub = null;
    }
    if (!sub) {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key.key) });
    }
    await save(sub, watch);
    return { ok: true };
  } catch {
    return { ok: false, reason: 'server' };
  }
}

/** Sends the latest followed teams, starred matches and preferences to the server. */
export async function syncPush(watch) {
  const sub = await currentSubscription();
  if (!sub) return false;
  await save(sub, watch);
  return true;
}

/** Turns phone notifications off for this device. */
export async function disablePush() {
  const sub = await currentSubscription();
  if (!sub) return;
  const { endpoint } = sub;
  await sub.unsubscribe().catch(() => {});
  await fetch(API, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint }),
  }).catch(() => {});
}

/**
 * Asks the server to send this device a test notification through the real
 * push path. delaySeconds (0-10) gives time to close the app first.
 * @returns {{ ok: true } | { ok: false, reason: 'not-subscribed'|'expired'|'wait'|'refused'|'server', detail? }}
 */
export async function sendTestPush(delaySeconds = 0) {
  const sub = await currentSubscription();
  if (!sub) return { ok: false, reason: 'not-subscribed' };
  try {
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: sub.endpoint, delaySeconds }),
      keepalive: true, // keep going if the app is closed during the delay
    });
    if (res.ok) return { ok: true };
    if (res.status === 404) return { ok: false, reason: 'not-subscribed' };
    if (res.status === 410) return { ok: false, reason: 'expired' };
    if (res.status === 429) return { ok: false, reason: 'wait' };
    if (res.status === 502) {
      const data = await res.json().catch(() => ({}));
      return { ok: false, reason: 'refused', detail: [data.host, data.detail].filter(Boolean).join(': ') };
    }
    return { ok: false, reason: 'server' };
  } catch {
    return { ok: false, reason: 'server' };
  }
}
