// Phone push subscriptions.
//   GET    -> { publicKey }        VAPID public key for pushManager.subscribe()
//   POST   { subscription, teamIds, matchIds, prefs }  -> save or update
//   DELETE { endpoint }            -> remove
import { redis, SUBS_KEY, subId, vapidConfig, jsonBody, overDailyLimit } from './_lib.js';

// New devices one network can add in a day (a college's Wi-Fi can have hundreds;
// updating an existing subscription, e.g. following a team, doesn't count).
export const NEW_SUBS_PER_IP_DAILY = 200;
import { sanitizeSubscription } from '../../src/ui/pushTick.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const vapid = vapidConfig();
  if (!vapid) return res.status(503).json({ error: 'Push is not configured on the server' });

  try {
    if (req.method === 'GET') {
      return res.status(200).json({ publicKey: vapid.publicKey });
    }

    if (req.method === 'POST') {
      const clean = sanitizeSubscription(await jsonBody(req));
      if (!clean) return res.status(400).json({ error: 'Invalid subscription' });
      const id = subId(clean.subscription.endpoint);
      const known = Number(await redis('HEXISTS', SUBS_KEY, id)) === 1;
      if (!known && await overDailyLimit(req, 'push-sub', NEW_SUBS_PER_IP_DAILY)) {
        return res.status(429).json({ error: 'Too many new devices from this network today' });
      }
      await redis('HSET', SUBS_KEY, id, JSON.stringify({ ...clean, updatedAt: Date.now() }));
      return res.status(200).json({ ok: true, id });
    }

    if (req.method === 'DELETE') {
      const body = await jsonBody(req);
      const endpoint = body?.endpoint;
      if (typeof endpoint !== 'string' || !endpoint.startsWith('https://')) {
        return res.status(400).json({ error: 'Invalid endpoint' });
      }
      await redis('HDEL', SUBS_KEY, subId(endpoint));
      return res.status(200).json({ ok: true });
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('[push/subscription]', err.message);
    return res.status(err.status || 500).json({ error: err.status ? err.message : 'Server error' });
  }
}
