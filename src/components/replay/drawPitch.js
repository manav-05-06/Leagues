import { Delaunay } from 'd3-delaunay';
import { rgba, teamInk } from '../../ui/replay.js';

/**
 * Canvas drawing shared by the flat pitch and the 3D one (as the grass and
 * what is painted on it). Places are metres from the centre spot.
 */

/**
 * Where metres land on a canvas.
 * @param upright stands the pitch on end (phones), the home side attacking up first
 * @param margin  metres kept clear around the pitch
 */
export function projection(meta, width, height, { upright = false, margin = 3 } = {}) {
  const L = meta.pitch_length || 105;
  const W = meta.pitch_width || 68;
  const scale = Math.min(width / ((upright ? W : L) + margin * 2), height / ((upright ? L : W) + margin * 2));
  const cx = width / 2;
  const cy = height / 2;
  return {
    L, W, scale, upright,
    at: upright ? (x, y) => [cx - y * scale, cy - x * scale] : (x, y) => [cx + x * scale, cy - y * scale],
  };
}

/** A path through places in metres. */
function path(ctx, p, points, close = false) {
  ctx.beginPath();
  points.forEach(([x, y], i) => { const [a, b] = p.at(x, y); if (i) ctx.lineTo(a, b); else ctx.moveTo(a, b); });
  if (close) ctx.closePath();
}

const arc = (x, y, r, from, to, n = 28) => Array.from({ length: n + 1 }, (_, i) => {
  const a = from + ((to - from) * i) / n;
  return [x + Math.cos(a) * r, y + Math.sin(a) * r];
});

/** Grass in mown bands, and the markings. */
export function drawGrass(ctx, p, { light = '#235432', dark = '#1f4b2d', line = 'rgba(255,255,255,0.72)', width = 0.14, goals = true } = {}) {
  const { L, W, scale } = p;
  const bands = 18;
  for (let i = 0; i < bands; i += 1) {
    const a = -L / 2 + (L / bands) * i;
    path(ctx, p, [[a, -W / 2], [a + L / bands + 0.05, -W / 2], [a + L / bands + 0.05, W / 2], [a, W / 2]], true);
    ctx.fillStyle = i % 2 ? light : dark;
    ctx.fill();
  }
  ctx.strokeStyle = line;
  ctx.fillStyle = line;
  ctx.lineWidth = Math.max(1, width * scale);
  ctx.lineJoin = 'round';
  const rect = (x1, y1, x2, y2) => { path(ctx, p, [[x1, y1], [x2, y1], [x2, y2], [x1, y2]], true); ctx.stroke(); };
  const curve = (...args) => { path(ctx, p, arc(...args)); ctx.stroke(); };
  const spot = (x, y) => { path(ctx, p, arc(x, y, 0.25, 0, Math.PI * 2, 12), true); ctx.fill(); };
  rect(-L / 2, -W / 2, L / 2, W / 2);
  path(ctx, p, [[0, -W / 2], [0, W / 2]]);
  ctx.stroke();
  curve(0, 0, 9.15, 0, Math.PI * 2, 64);
  spot(0, 0);
  // The D starts where the circle round the penalty spot leaves the box.
  const d = Math.acos(5.5 / 9.15);
  for (const s of [-1, 1]) {
    const gx = (s * L) / 2;
    rect(gx, -20.16, gx - s * 16.5, 20.16);
    rect(gx, -9.16, gx - s * 5.5, 9.16);
    spot(gx - s * 11, 0);
    const mid = s === 1 ? Math.PI : 0;
    curve(gx - s * 11, 0, 9.15, mid - d, mid + d);
    curve(gx, -W / 2, 1, s === 1 ? Math.PI / 2 : 0, s === 1 ? Math.PI : Math.PI / 2, 8);
    curve(gx, W / 2, 1, s === 1 ? Math.PI : -Math.PI / 2, s === 1 ? Math.PI * 1.5 : 0, 8);
    if (goals) rect(gx, -3.66, gx + s * 2, 3.66);
  }
}

/** The tactical layers: team shape, back line, who is pressing, centre of each team and the space each side holds. */
export function drawLayers(ctx, p, { sample, meta, layers, sideOf, weight = 1 }) {
  if (!sample) return;
  const { L, W, scale } = p;
  const ink = { home: teamInk(meta.home_team), away: teamInk(meta.away_team) };
  const thin = Math.max(1, 0.18 * scale) * weight;

  if (layers.space && sample.players.length > 3) {
    const pts = sample.players.map((q) => p.at(q.x, q.y));
    const [x1, y1] = p.at(-L / 2, W / 2);
    const [x2, y2] = p.at(L / 2, -W / 2);
    const cells = Delaunay.from(pts).voronoi([Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]);
    sample.players.forEach((q, i) => {
      ctx.beginPath();
      cells.renderCell(i, ctx);
      ctx.fillStyle = rgba(ink[sideOf(q.id)], 0.26);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = Math.max(0.5, thin / 2);
      ctx.stroke();
    });
  }

  const shape = sample.shape;
  for (const side of shape ? ['home', 'away'] : []) {
    const s = shape[side];
    if (!s) continue;
    if (layers.shape && s.hull?.length > 2) {
      path(ctx, p, s.hull, true);
      ctx.fillStyle = rgba(ink[side], 0.16);
      ctx.fill();
      ctx.strokeStyle = rgba(ink[side], 0.8);
      ctx.lineWidth = thin;
      ctx.stroke();
    }
    if (layers.line && typeof s.defensive_line_x === 'number') {
      path(ctx, p, [[s.defensive_line_x, -W / 2], [s.defensive_line_x, W / 2]]);
      ctx.setLineDash([scale * 1.1, scale * 0.9]);
      ctx.strokeStyle = ink[side];
      ctx.lineWidth = thin * 1.2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (layers.centre && s.centroid) {
      const [x, y] = p.at(...s.centroid);
      const r = scale * 1.3;
      ctx.beginPath();
      ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r);
      ctx.strokeStyle = ink[side];
      ctx.lineWidth = thin * 2;
      ctx.stroke();
    }
  }

  if (layers.press && sample.ball && sample.tracked) {
    for (const q of sample.players) {
      if (Math.hypot(q.x - sample.ball[0], q.y - sample.ball[1]) > 5) continue;
      const [x, y] = p.at(q.x, q.y);
      ctx.beginPath();
      ctx.arc(x, y, scale * 2.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
      ctx.fill();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = thin;
      ctx.stroke();
    }
  }
}
