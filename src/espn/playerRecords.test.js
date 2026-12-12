import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fetchPlayerRecords } from './players.js';

const CORE = 'https://sports.core.api.espn.com/v2/sports/soccer';
const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });

const answer = (o) => ({ splits: { categories: [{ stats: Object.entries(o).map(([name, value]) => ({ name, value })) }] } });
const entry = (slug, stage) => ({ slug, year: '2016', teamId: '367', url: `${CORE}/${slug}/stage${stage}` });
const item = (slug, event) => ({
  event: { $ref: `${CORE}/leagues/${slug}/events/${event}` },
  teamId: '367',
  played: true,
  statistics: { $ref: `${CORE}/match/${event}?lang=en` },
});

/** Answers each URL from the table (404 otherwise), and keeps what was asked. */
function serve(table) {
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(url);
    return url in table ? new Response(JSON.stringify(table[url])) : new Response('{}', { status: 404 });
  };
  return asked;
}

test('fetchPlayerRecords: stages added up, unplayed left out, an over-counted cup counted again', async () => {
  const eventlog = `${CORE}/leagues/all/seasons/2016/athletes/1/eventlog?limit=500`;
  const asked = serve({
    [`${CORE}/eng.fa/stage1`]: answer({ appearances: 3, totalGoals: 4, goalAssists: 1, totalShots: 9 }),
    [`${CORE}/eng.fa/stage5`]: answer({ appearances: 2, totalGoals: 2, goalAssists: 1, totalShots: 4 }),
    [`${CORE}/eng.1/stage1`]: answer({ appearances: 30, totalGoals: 29, goalAssists: 7, totalShots: 110 }),
    [`${CORE}/eng.league_cup/stage1`]: answer({ appearances: 0, totalGoals: 0 }),
    [eventlog]: { events: { items: [item('eng.fa', 1), item('eng.fa', 2), item('eng.fa', 3), item('eng.1', 4)] } },
    [`${CORE}/match/1`]: answer({ appearances: 1, totalGoals: 3, goalAssists: 0, totalShots: 5 }),
    [`${CORE}/match/2`]: answer({ appearances: 1, totalGoals: 1, goalAssists: 1, totalShots: 2 }),
    [`${CORE}/match/3`]: answer({ appearances: 1, totalGoals: 0, goalAssists: 0, totalShots: 1 }),
  });
  const { records, failed } = await fetchPlayerRecords('1', [
    entry('eng.fa', 1), entry('eng.fa', 5), entry('eng.1', 1), entry('eng.league_cup', 1), entry('uefa.europa', 1),
  ]);
  assert.equal(failed, 1, 'the Europa League answer is a 404');
  assert.deepEqual(records.map((r) => [r.name, r.numbers.apps, r.numbers.goals, r.numbers.assists]), [
    ['FA Cup', 3, 4, 1],
    ['Premier League', 30, 29, 7],
  ]);
  assert.equal(asked.filter((u) => u === eventlog).length, 1);
});

test('fetchPlayerRecords: keeps ESPN’s figure when the matches can’t be read; throws when nothing loads', async () => {
  serve({
    [`${CORE}/eng.fa/stage1`]: answer({ appearances: 8, totalGoals: 2 }),
    [`${CORE}/leagues/all/seasons/2016/athletes/1/eventlog?limit=500`]: { events: { items: [item('eng.fa', 1), item('eng.fa', 2)] } },
    [`${CORE}/match/1`]: answer({ appearances: 1 }),
  });
  const { records } = await fetchPlayerRecords('1', [entry('eng.fa', 1)]);
  assert.equal(records[0].numbers.apps, 8);
  await assert.rejects(() => fetchPlayerRecords('1', [entry('uefa.europa', 1)]));
  assert.deepEqual(await fetchPlayerRecords('1', []), { records: [], failed: 0 });
});
