// Small helpers shared by the ESPN modules.
// ESPN's public soccer API; src/api.js re-exports everything here.

/** ESPN core links come as http://; the browser blocks those on an https page. */
export function httpsUrl(url) {
  return String(url || '').replace(/^http:\/\//, 'https://');
}

/** Run `fn` over `items` with at most `limit` at once; failed items become null. */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try { out[i] = await fn(items[i], i); } catch { out[i] = null; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
