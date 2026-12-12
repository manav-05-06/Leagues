import test from 'node:test';
import assert from 'node:assert/strict';
import { keyMoments, matchClock, matchMinute, frameTime, sampleAt, scoreAt, lineHeight, speedAt, teamInk } from './replay.js';
import { ReplayEngine } from './replayEngine.js';

const meta = {
  fps: 10, pitch_length: 106, total_duration_seconds: 6004, total_chunks: 101,
  home_team: { id: 1 }, away_team: { id: 2 }, home_team_side: ['left_to_right', 'right_to_left'],
  periods: [{ period: 1, start_frame: 1170, duration_seconds: 3055 }, { period: 2, start_frame: 41060, duration_seconds: 2949 }],
  players: [{ id: 10, goal: 1 }, { id: 11, goal: 0 }, { id: 20, goal: 1 }],
  events: [
    { type: 'goal', subtype: 'player_possession', frame: 2479, period: 1, player_id: 21, player_name: 'A', team_id: 2 },
    { type: 'goal', subtype: 'pressure', frame: 2500, period: 1, player_id: 11, player_name: 'D', team_id: 1 },
    { type: 'goal', subtype: 'player_possession', frame: 2534, period: 1, player_id: 20, player_name: 'B', team_id: 2 },
    { type: 'goal', subtype: 'cross_receiver', frame: 12993, period: 1, player_id: 11, player_name: 'D', team_id: 1 },
    { type: 'goal', subtype: 'player_possession', frame: 51105, period: 2, player_id: 10, player_name: 'C', team_id: 1 },
    { type: 'shot', subtype: 'player_possession', frame: 51060, period: 2, player_id: 10, player_name: 'C', team_id: 1 },
    { type: 'shot', subtype: 'player_possession', frame: 60000, period: 2, player_id: 11, player_name: 'D', team_id: 1 },
  ],
};

test('a move that ends in a goal is one goal, at its place in the replay', () => {
  const all = keyMoments(meta);
  assert.deepEqual(all.map((m) => [m.type, m.side, m.player, m.minute, m.score]), [
    ['goal', 'away', 'B', '3\'', '0–1'], ['goal', 'home', '', '20\'', '1–1'], ['goal', 'home', 'C', '62\'', '2–1'], ['shot', 'home', 'D', '77\'', undefined],
  ]);
  // The second half starts 3055 s in, not at 45 minutes.
  assert.equal(all[2].t, 3055 + 1004.5);
  assert.deepEqual(scoreAt(all, 2000), { home: 1, away: 1 });
});

test('the match clock runs on into added time and starts the second half at 45:00', () => {
  assert.equal(matchClock(meta, 130), '02:10');
  assert.equal(matchClock(meta, 45 * 60 + 130), '45+2:10');
  assert.equal(matchClock(meta, 3055), '45:00');
  assert.equal(matchClock(meta, frameTime(meta, 51010, 2)), '61:35');
  assert.equal(matchMinute(meta, 2750), '45+1\'');
});

const frame = (t, x, period = 1) => ({ t, period, ball: x == null ? null : [x, 0, 1], players: x == null ? [] : [[1, x, 0]] });
const chunks = (list) => (n) => list[n];

test('players glide between frames, and through breaks as estimates', () => {
  const at = chunks([{ frames: [frame(0, 0), frame(0.1, 1), frame(0.2, null), frame(5, null), frame(10.1, 11)], shapes: [{ second: 0 }] }]);
  const mid = sampleAt(at, 0.05);
  assert.ok(Math.abs(mid.players[0].x - 0.5) < 1e-9 && mid.tracked && mid.shape);
  const gone = sampleAt(at, 5.1);
  assert.ok(Math.abs(gone.players[0].x - 6) < 1e-9);
  assert.equal(gone.tracked, false);
  assert.equal(gone.resumes, 10.1);
  assert.equal(gone.shape, null);
  assert.equal(sampleAt(at, 70), null);
});

test('a break can run into the next minute, but nobody is moved across half-time', () => {
  const over = chunks([{ frames: [frame(50, 0), frame(59.9, null)] }, { frames: [frame(60, null), frame(70, 20)] }]);
  assert.equal(sampleAt(over, 60).players[0].x, 10);
  const half = chunks([{ frames: [frame(10, -30), frame(11, null), frame(12, null, 2), frame(20, 30, 2)] }]);
  assert.equal(sampleAt(half, 11.5).players[0].x, -30);
  assert.equal(sampleAt(half, 13).players[0].x, 30);
});

test('line height is from the side’s own goal, whichever way it attacks', () => {
  assert.equal(lineHeight(meta, 'home', 1, -18), 35);
  assert.equal(lineHeight(meta, 'home', 2, 18), 35);
  assert.equal(lineHeight(meta, 'away', 1, 13), 40);
  assert.equal(lineHeight(meta, 'home', 1, undefined), null);
});

test('speed, and a label colour that shows on a dark page', () => {
  const run = chunks([{ frames: Array.from({ length: 30 }, (_, i) => frame(i / 10, i * 0.5)) }]);
  assert.ok(Math.abs(speedAt(run, 1, 1) - 18) < 0.01);
  assert.equal(teamInk({ jersey_color: '#001536', number_color: '#ffffff' }), '#ffffff');
  assert.equal(teamInk({ jersey_color: '#239536', number_color: '#ffffff' }), '#239536');
});

function engineWith(frames) {
  let now = 0;
  let next = null;
  const engine = new ReplayEngine({ ...meta, total_chunks: 2, total_duration_seconds: 100 }, async (n) => ({ frames: frames.filter((f) => Math.floor(f.t / 60) === n), shapes: [] }), {
    now: () => now, raf: (fn) => { next = fn; return 1; }, cancel: () => { next = null; },
  });
  return { engine, run: (ms) => { now += ms; next?.(); }, settle: () => new Promise((r) => { setTimeout(r, 5); }) };
}

test('the engine plays at speed, waits for frames, and skips breaks', async () => {
  const { engine, run, settle } = engineWith([...Array.from({ length: 21 }, (_, i) => frame(i / 10, i)), frame(30, 50), frame(40, 60), frame(61, 1), frame(99, 1)]);
  engine.start();
  engine.play();
  run(100);
  assert.equal(engine.t, 0);
  assert.equal(engine.snapshot().waiting, true);
  await settle();
  run(100);
  assert.ok(Math.abs(engine.t - 0.1) < 1e-9);
  engine.set('speed', 2);
  run(200);
  assert.ok(Math.abs(engine.t - 0.5) < 1e-9);
  engine.seek(2);
  run(200);
  assert.equal(engine.t, 29);
  engine.set('skipBreaks', false);
  engine.seek(5);
  run(100);
  assert.ok(Math.abs(engine.t - 5.2) < 1e-9);
  engine.seek(99.9);
  run(200);
  assert.equal(engine.t, 100);
  assert.equal(engine.snapshot().playing, false);
});
