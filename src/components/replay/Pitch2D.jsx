import { useEffect, useRef } from 'react';
import { projection, drawGrass, drawLayers } from './drawPitch.js';

const FONT = '"Barlow", system-ui, sans-serif';

/**
 * The flat pitch. Drawn at the screen's own resolution, and stood on end
 * where the stage is taller than it is wide (phones).
 * @param engine ReplayEngine
 * @param cast   { byId: Map, sideOf(id) } the players
 */
export default function Pitch2D({ engine, meta, cast, layers, selectedId, onSelect, label }) {
  const canvasRef = useRef(null);
  const view = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    const grass = document.createElement('canvas');
    let p = null;
    let ratio = 1;
    const trail = [];

    const draw = () => {
      if (!p) return;
      const sample = engine.sample();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(grass, 0, 0);
      if (!sample) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      drawLayers(ctx, p, { sample, meta, layers, sideOf: cast.sideOf });

      // Dots big enough to read a number in, whatever the size of the pitch.
      const r = Math.max(6.5, Math.min(13, p.scale * 1.45));
      // Estimated places (the cameras were off the play) are faded.
      ctx.globalAlpha = sample.tracked ? 1 : 0.45;
      const players = [...sample.players].sort((a, b) => (a.id === selectedId) - (b.id === selectedId));
      for (const q of players) {
        const who = cast.byId.get(q.id);
        const team = cast.sideOf(q.id) === 'home' ? meta.home_team : meta.away_team;
        const [x, y] = p.at(q.x, q.y);
        const on = q.id === selectedId;
        ctx.beginPath();
        ctx.ellipse(x, y + r * 0.55, r, r * 0.75, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fill();
        if (on) {
          ctx.beginPath();
          ctx.arc(x, y, r + 5, 0, Math.PI * 2);
          ctx.strokeStyle = '#f5d90a';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = team.jersey_color || '#888888';
        ctx.fill();
        ctx.lineWidth = who?.is_gk ? 2.5 : 1.5;
        ctx.strokeStyle = who?.is_gk ? '#f59e0b' : 'rgba(255,255,255,0.9)';
        ctx.stroke();
        ctx.fillStyle = team.number_color || '#ffffff';
        ctx.font = `700 ${Math.round(r * 1.15)}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(who?.number ?? '', x, y + 0.5);
        if (on && who) {
          ctx.font = `700 13px ${FONT}`;
          const w = ctx.measureText(who.name).width + 14;
          const above = y - r - 32 > 0;
          const bx = Math.max(2, Math.min(canvas.width / ratio - w - 2, x - w / 2));
          const by = above ? y - r - 30 : y + r + 9;
          ctx.fillStyle = 'rgba(11,11,12,0.88)';
          ctx.fillRect(bx, by, w, 21);
          ctx.fillStyle = '#f5d90a';
          ctx.fillText(who.name, bx + w / 2, by + 11);
        }
      }

      if (sample.ball) {
        const [bx, by, bz] = sample.ball;
        // The last second of the ball's path.
        const t = sample.t;
        if (trail.length && (t < trail[trail.length - 1][2] || t - trail[trail.length - 1][2] > 0.6)) trail.length = 0;
        if (sample.tracked && (!trail.length || t > trail[trail.length - 1][2])) trail.push([bx, by, t]);
        while (trail.length && t - trail[0][2] > 1) trail.shift();
        for (let i = 1; i < trail.length; i += 1) {
          ctx.beginPath();
          ctx.moveTo(...p.at(trail[i - 1][0], trail[i - 1][1]));
          ctx.lineTo(...p.at(trail[i][0], trail[i][1]));
          ctx.strokeStyle = `rgba(255,255,255,${(0.45 * i) / trail.length})`;
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
        // In the air it lifts off its shadow and grows.
        const [x, y] = p.at(bx, by);
        const up = Math.max(0, bz);
        const size = Math.max(3.5, p.scale * 0.5) * (1 + Math.min(up, 12) * 0.06);
        ctx.beginPath();
        ctx.arc(x, y, size * 0.9, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y - up * p.scale * 0.6, size, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#0b0b0c';
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };

    const resize = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      ratio = Math.min(window.devicePixelRatio || 1, 2);
      for (const c of [canvas, grass]) { c.width = Math.round(w * ratio); c.height = Math.round(h * ratio); }
      p = projection(meta, w, h, { upright: h > w, margin: h > w ? 2.6 : 3 });
      view.current = p;
      const g = grass.getContext('2d');
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.fillStyle = '#183a23';
      g.fillRect(0, 0, w, h);
      drawGrass(g, p);
      draw();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const unwatch = engine.watch(draw);
    return () => { ro.disconnect(); unwatch(); };
  }, [engine, meta, cast, layers, selectedId]);

  const pick = (e) => {
    const sample = engine.sample();
    if (!sample || !view.current) return;
    const box = canvasRef.current.getBoundingClientRect();
    let best = null;
    let near = 24; // a fingertip
    for (const q of sample.players) {
      const [x, y] = view.current.at(q.x, q.y);
      const d = Math.hypot(e.clientX - box.left - x, e.clientY - box.top - y);
      if (d < near) { near = d; best = q.id; }
    }
    onSelect(best === selectedId ? null : best);
  };

  return <canvas ref={canvasRef} className="rp-canvas" role="img" aria-label={label} onClick={pick} />;
}
