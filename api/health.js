// GET /api/health: are visitors getting fresh scores? 200 when yes, 503 with
// the reason when not. Asks the site's own caches the way a visitor does (so
// it goes through Vercel's CDN, not straight to ESPN). A scheduled GitHub
// workflow (.github/workflows/health.yml) calls this and emails you on 503.
import { cacheOrigin } from '../src/ui/pushTick.js';
import { healthDayKey, healthTableUrl, judgeDay, judgeEspn } from '../src/espn/health.js';

export const healthDeps = { fetch: (...a) => globalThis.fetch(...a), now: () => new Date() };

async function ask(url) {
  try {
    const res = await healthDeps.fetch(url, { headers: { accept: 'application/json' } });
    const body = await res.json().catch(() => null);
    return { status: res.status, headers: res.headers, body };
  } catch (err) {
    return { status: 0, headers: null, body: { error: err?.message || 'request failed' } };
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const origin = cacheOrigin(process.env, req.headers || {});
  if (!origin) return res.status(500).json({ ok: false, error: 'Unknown host' });

  const now = healthDeps.now();
  const [day, table] = await Promise.all([
    ask(`${origin}/api/scores/day?date=${healthDayKey(now)}`),
    ask(`${origin}/api/espn?url=${encodeURIComponent(healthTableUrl(now))}`),
  ]);
  const checks = [judgeDay(day, now), judgeEspn(table)];
  const ok = checks.every((c) => c.ok);
  return res.status(ok ? 200 : 503).json({ ok, checkedAt: now.toISOString(), checks });
}
