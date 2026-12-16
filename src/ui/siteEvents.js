/**
 * What the site counts about how it's used (beyond visits): shares, installs,
 * follows, match tabs, and which match and team pages are opened. Only these
 * exact names are accepted by the server (api/visits.js); each becomes a
 * per-day total. Shared by the browser (src/track.js) and the server.
 */

export const FEATURES = [
  'share:match', 'share:prediction', 'share:player', 'share:team', 'share:tactics', 'share:beat', 'share:guess',
  'arrive:share',
  'install:shown', 'install:accepted', 'install:dismissed',
  'follow:team', 'follow:player', 'follow:match',
  'tab:overview', 'tab:live', 'tab:analytics',
  'beat:pick',
  'guess:player', 'guess:team', 'guess:practice',
];
const FEATURE_SET = new Set(FEATURES);

export const OPEN_KINDS = ['match', 'team'];
export const MAX_EVENTS = 50;

// Drops control characters and angle brackets, squeezes spaces, max 80 characters.
const cleanName = (s) => [...String(s || '')]
  .filter((ch) => ch.charCodeAt(0) >= 32 && ch !== '\u007f' && ch !== '<' && ch !== '>')
  .join('').replace(/\s+/g, ' ').trim().slice(0, 80);

/**
 * A batch from the browser → { features: { 'share:match': 2 }, opens: [{ kind, id, name, count }] }.
 * Unknown names, bad IDs and anything past MAX_EVENTS are dropped.
 */
export function cleanEvents(list) {
  const features = {};
  const opens = new Map();
  for (const ev of (Array.isArray(list) ? list : []).slice(0, MAX_EVENTS)) {
    if (ev?.t === 'feat' && FEATURE_SET.has(ev.k)) {
      features[ev.k] = (features[ev.k] || 0) + 1;
    } else if (ev?.t === 'open' && OPEN_KINDS.includes(ev.kind) && /^\d{1,12}$/.test(String(ev.id ?? ''))) {
      const key = `${ev.kind}:${ev.id}`;
      const prev = opens.get(key);
      const name = cleanName(ev.name) || prev?.name || '';
      opens.set(key, { kind: ev.kind, id: String(ev.id), name, count: (prev?.count || 0) + 1 });
    }
  }
  return { features, opens: [...opens.values()] };
}
