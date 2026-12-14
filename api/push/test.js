// Sends one test notification to the device that asks (Saved page → "Send test
// notification"), through the same path as real alerts: this server → the
// browser's push service → the phone's notification panel.
//   POST { endpoint, delaySeconds? }  (delay 0-10 s, so you can close the app first)
// Only devices already subscribed get one, at most one every 20 seconds.
import { setVapidDetails, sendNotification } from 'web-push';
import { redis, SUBS_KEY, subId, vapidConfig, jsonBody } from './_lib.js';

// Indirection so a test can record sends instead of contacting push services.
export const pushDeps = { send: sendNotification, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };

/** "403 BadJwtToken" from the push service's error, short and free of secrets. */
export function pushErrorDetail(err) {
  let reason;
  try { reason = JSON.parse(err.body || '{}').reason || ''; } catch { reason = String(err.body || '').slice(0, 80); }
  return [err.statusCode, reason || (err.statusCode ? '' : err.message)].filter(Boolean).join(' ').slice(0, 120);
}

function hostOf(endpoint) {
  try { return new URL(endpoint).host; } catch { return ''; }
}

export const TEST_PAYLOAD = {
  title: 'Test notification ✅',
  body: 'Phone notifications are working. Goals, kick-offs and results for your teams will arrive like this.',
  tag: 'matchday-test',
  url: '/saved',
  kind: 'test',
  test: true, // the service worker always shows it, even with the app open
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const vapid = vapidConfig();
  if (!vapid) return res.status(503).json({ error: 'Push is not configured on the server' });

  try {
    const body = await jsonBody(req, 4000);
    const endpoint = body?.endpoint;
    if (typeof endpoint !== 'string' || !endpoint.startsWith('https://') || endpoint.length > 1000) {
      return res.status(400).json({ error: 'Invalid endpoint' });
    }
    const id = subId(endpoint);
    const raw = await redis('HGET', SUBS_KEY, id);
    if (!raw) return res.status(404).json({ error: 'This device is not subscribed' });

    // One test per device every 20 s.
    const ok = await redis('SET', `push:test:${id}`, '1', 'NX', 'EX', 20);
    if (ok !== 'OK') return res.status(429).json({ error: 'Please wait a few seconds before sending another test' });

    const delay = Math.max(0, Math.min(10, Number(body.delaySeconds) || 0));
    if (delay) await pushDeps.sleep(delay * 1000);

    setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
    const record = JSON.parse(raw);
    try {
      await pushDeps.send(record.subscription, JSON.stringify(TEST_PAYLOAD), { TTL: 300, urgency: 'high', topic: 'matchday-test' });
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) {
        await redis('HDEL', SUBS_KEY, id);
        return res.status(410).json({ error: 'This device’s subscription has expired' });
      }
      const detail = pushErrorDetail(err);
      console.error('[push/test] send failed', detail);
      // Say why (e.g. Apple's "403 BadJwtToken"): the push service's answer is the only clue.
      return res.status(502).json({ error: 'The push service refused the notification', detail, host: hostOf(endpoint) });
    }
    return res.status(200).json({ ok: true, delaySeconds: delay });
  } catch (err) {
    console.error('[push/test]', err.message);
    return res.status(err.status || 500).json({ error: err.status ? err.message : 'Server error' });
  }
}
