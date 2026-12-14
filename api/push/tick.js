// One push check, run every 2 minutes by an Upstash QStash schedule (or any
// scheduler sending "Authorization: Bearer $CRON_SECRET"). Reads the current
// scoreboard from the site's shared scores cache (/api/scores/day, the same
// copy visitors get), works out each phone's alerts (src/ui/pushTick.js, the
// same rules as the in-app alerts) and sends them as web push notifications.
import { setVapidDetails, sendNotification } from 'web-push';
import { redis, SUBS_KEY, STATE_KEY, vapidConfig, rawBody, isAuthorizedTick } from './_lib.js';
import { planPushTick, pushPayload, pushDayKeys, cacheOrigin } from '../../src/ui/pushTick.js';
import { fetchDayMatchesViaCache, mapLimit } from '../../src/api.js';

// Indirection so a test can record sends instead of contacting push services.
export const pushDeps = { send: sendNotification, fetchDay: fetchDayMatchesViaCache };

/** Matches that can raise an alert now: late games still on, today's, and the next kick-offs. */
async function currentMatches(origin, now = new Date()) {
  const days = await Promise.all(pushDayKeys(now).map((key) => pushDeps.fetchDay(origin, key).catch(() => null)));
  const seen = new Set();
  const out = [];
  for (const day of days) {
    for (const m of day?.matches || []) {
      if (!seen.has(m.id)) { seen.add(m.id); out.push(m); }
    }
  }
  return out;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const body = await rawBody(req).catch(() => '');
  if (!isAuthorizedTick(req, body)) return res.status(401).json({ error: 'Unauthorized' });

  const vapid = vapidConfig();
  if (!vapid) return res.status(503).json({ error: 'Push is not configured on the server' });

  try {
    const flat = (await redis('HGETALL', SUBS_KEY)) || [];
    const subs = [];
    for (let i = 0; i < flat.length; i += 2) {
      try { subs.push({ id: flat[i], ...JSON.parse(flat[i + 1]) }); } catch { /* skip a bad record */ }
    }
    const watching = subs.filter((s) => s.teamIds?.length || s.matchIds?.length);
    if (!watching.length) return res.status(200).json({ subs: subs.length, sent: 0 });

    const next = await currentMatches(cacheOrigin(process.env, req.headers || {}));
    if (!next.length) return res.status(200).json({ subs: subs.length, sent: 0, note: 'no matches loaded' });

    const state = JSON.parse((await redis('GET', STATE_KEY)) || '{}');
    const plan = planPushTick({ subs: watching, state, next });

    setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
    const byId = new Map(watching.map((s) => [s.id, s]));
    const gone = new Set();
    let sent = 0;
    await mapLimit(plan.sends, 10, async ({ subId, alert }) => {
      const sub = byId.get(subId);
      try {
        // Urgent so Android shows a goal now, not at the next battery-saving window.
        await pushDeps.send(sub.subscription, JSON.stringify(pushPayload(alert)), {
          TTL: alert.kind === 'soon' || alert.kind === 'kickoff' ? 900 : 3600,
          urgency: 'high',
          topic: alert.key.replace(/[^A-Za-z0-9_-]/g, '').slice(-32),
        });
        sent += 1;
      } catch (err) {
        // 404/410: the phone unsubscribed or uninstalled the app.
        if (err.statusCode === 404 || err.statusCode === 410) gone.add(subId);
        else console.error('[push/tick] send failed', err.statusCode, String(err.body || err.message).slice(0, 120));
      }
    });

    await redis('SET', STATE_KEY, JSON.stringify(plan.state), 'EX', 2 * 24 * 60 * 60);
    if (gone.size) await redis('HDEL', SUBS_KEY, ...gone);

    return res.status(200).json({ subs: subs.length, matches: next.length, alerts: plan.sends.length, sent, removed: gone.size });
  } catch (err) {
    console.error('[push/tick]', err.message);
    return res.status(500).json({ error: 'Push check failed' });
  }
}
