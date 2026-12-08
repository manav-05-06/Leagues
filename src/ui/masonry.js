/**
 * Row-first masonry for the day view's league groups. CSS `columns` fills
 * top-to-bottom, so the 4th-ranked league ended up at the top of column 2 and
 * looked 2nd. Here each group, in rank order, goes to the currently shortest
 * column (leftmost on ties): ranks 1..n make the top row, left to right, and
 * the columns stay balanced.
 * @param items   groups in rank order
 * @param n       number of columns
 * @param sizeOf  estimated height of an item (any unit)
 * @returns n arrays of items
 */
export function masonryColumns(items = [], n = 1, sizeOf = () => 1) {
  const count = Math.max(1, Math.floor(n) || 1);
  const cols = Array.from({ length: count }, () => []);
  const heights = new Array(count).fill(0);
  for (const item of items) {
    let best = 0;
    for (let i = 1; i < count; i++) if (heights[i] < heights[best]) best = i;
    cols[best].push(item);
    heights[best] += sizeOf(item);
  }
  return cols;
}

/** Estimated height of a league group in match rows: header plus its rows (header only when collapsed). */
export function groupSize(group, collapsed = false) {
  const header = 1.3;
  return collapsed ? header : header + (group?.matches?.length || 0);
}
