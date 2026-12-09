import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RotateCcw } from 'lucide-react';
import { pressureGrid, describeCell, GRID_COLS, GRID_ROWS } from '../../ui/pressureGrid.js';

// Pitch in metres; scene units are metres. x runs goal to goal, z across.
const L = 105;
const WID = 68;
const MAX_H = 22; // tallest column
const BG = '#0b0b0c';
const CAMERA_DIR = new THREE.Vector3(0, 0.62, 0.78).normalize();
const FIT_HALF_WIDTH = L / 2 + 14; // pitch plus room for the labels

/** Camera distance that fits the pitch's width at this aspect ratio. */
function fitDistance(camera) {
  const vHalf = THREE.MathUtils.degToRad(camera.fov / 2);
  const hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
  return Math.min(260, FIT_HALF_WIDTH / Math.tan(hHalf) + WID * 0.35);
}
const placeCamera = (camera) => camera.position.copy(CAMERA_DIR).multiplyScalar(fitDistance(camera));

const reduceMotion = () => typeof window !== 'undefined'
  && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Pitch markings on a canvas, used as the grass texture. 10 px per metre. */
function pitchTexture() {
  const s = 10;
  const c = document.createElement('canvas');
  c.width = L * s;
  c.height = WID * s;
  const g = c.getContext('2d');
  for (let i = 0; i < 14; i += 1) {
    g.fillStyle = i % 2 ? '#1d3a26' : '#21422b';
    g.fillRect((i * L * s) / 14, 0, (L * s) / 14 + 1, WID * s);
  }
  g.strokeStyle = 'rgba(255,255,255,0.75)';
  g.lineWidth = 3;
  const line = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x * s, y * s) : g.moveTo(x * s, y * s))); g.stroke(); };
  g.strokeRect(1.5, 1.5, L * s - 3, WID * s - 3);
  line([[L / 2, 0], [L / 2, WID]]);
  g.beginPath(); g.arc((L / 2) * s, (WID / 2) * s, 9.15 * s, 0, Math.PI * 2); g.stroke();
  [0, L].forEach((gx) => {
    const d = gx === 0 ? 1 : -1;
    g.strokeRect(Math.min(gx, gx + d * 16.5) * s, (WID / 2 - 20.16) * s, 16.5 * s, 40.32 * s);
    g.strokeRect(Math.min(gx, gx + d * 5.5) * s, (WID / 2 - 9.16) * s, 5.5 * s, 18.32 * s);
    g.beginPath(); g.arc((gx + d * 11) * s, (WID / 2) * s, 4, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.75)'; g.fill();
    g.beginPath();
    g.arc((gx + d * 11) * s, (WID / 2) * s, 9.15 * s, d > 0 ? -0.93 : Math.PI - 0.93, d > 0 ? 0.93 : Math.PI + 0.93);
    g.stroke();
  });
  g.beginPath(); g.arc((L / 2) * s, (WID / 2) * s, 4, 0, Math.PI * 2); g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** A text label that always faces the camera. */
function textSprite(text, { size = 34, colour = '#b8b8bc', scale = 0.09 } = {}) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  g.font = `600 ${size}px Barlow, system-ui, sans-serif`;
  c.width = Math.ceil(g.measureText(text).width) + 16;
  c.height = size + 16;
  g.font = `600 ${size}px Barlow, system-ui, sans-serif`;
  g.fillStyle = colour;
  g.textBaseline = 'middle';
  g.fillText(text, 8, c.height / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
  sprite.scale.set(c.width * scale, c.height * scale, 1);
  return sprite;
}

function goalFrame() {
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
  const group = new THREE.Group();
  const post = new THREE.CylinderGeometry(0.12, 0.12, 2.44, 8);
  const bar = new THREE.CylinderGeometry(0.12, 0.12, 7.32, 8);
  [-3.66, 3.66].forEach((z) => {
    const m = new THREE.Mesh(post, mat);
    m.position.set(0, 1.22, z);
    group.add(m);
  });
  const top = new THREE.Mesh(bar, mat);
  top.rotation.x = Math.PI / 2;
  top.position.set(0, 2.44, 0);
  group.add(top);
  return group;
}

// Display frame (0–100, home attacks right) to scene x/z.
const toX = (x) => (x / 100) * L - L / 2;
const toZ = (y) => ((50 - y) / 100) * WID;

/**
 * 3D momentum on a pitch, following the replay:
 * "Where" grows a column from each zone a team attacked from (height = danger);
 * "When" stands the 5-minute momentum bars along the pitch, kick-off to full time.
 */
export default function Pitch3D({ events, shown, buckets, kits, home, away, currentMinute }) {
  const [view, setView] = useState('where');
  const [tip, setTip] = useState(null);
  const [failed, setFailed] = useState(false);
  const wrapRef = useRef(null);
  const three = useRef(null);

  const grid = useMemo(() => pressureGrid(events, shown), [events, shown]);
  const current = shown >= 0 ? events[shown] : null;

  // Scene, camera, controls: once.
  useEffect(() => {
    const wrap = wrapRef.current;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      // No WebGL in this browser: show the flat fallback. Only known once the
      // renderer is tried, and happens at most once per mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFailed(true);
      return undefined;
    }
    const still = reduceMotion();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.className = 'p3d-canvas';
    renderer.domElement.setAttribute('role', 'img');
    wrap.prepend(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BG);
    scene.fog = new THREE.Fog(BG, 160, 320);

    const camera = new THREE.PerspectiveCamera(38, 1, 1, 600);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !still;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 45;
    controls.maxDistance = 280;
    controls.maxPolarAngle = Math.PI * 0.46; // stay above the grass
    controls.target.set(0, 0, 0);

    scene.add(new THREE.HemisphereLight('#dfe8ff', '#1a1a1a', 1.6));
    const sun = new THREE.DirectionalLight('#ffffff', 2.2);
    sun.position.set(-40, 90, 50);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 50, bottom: -50, near: 10, far: 250 });
    scene.add(sun);

    const grassTex = pitchTexture();
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(L, WID), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.95 }));
    grass.rotation.x = -Math.PI / 2;
    grass.receiveShadow = true;
    scene.add(grass);
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(L + 16, WID + 16), new THREE.MeshStandardMaterial({ color: '#16271b', roughness: 1 }));
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = -0.05;
    apron.receiveShadow = true;
    scene.add(apron);
    [-1, 1].forEach((d) => {
      const gf = goalFrame();
      gf.position.x = d * (L / 2);
      scene.add(gf);
    });

    const bars = new THREE.Group();
    const labels = new THREE.Group();
    scene.add(bars, labels);

    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.9, 20, 14), new THREE.MeshStandardMaterial({ color: '#f5d90a', emissive: '#f5d90a', emissiveIntensity: 0.4, roughness: 0.3 }));
    ball.castShadow = true;
    ball.visible = false;
    scene.add(ball);

    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0); // grow from the grass up

    const state = { renderer, scene, camera, controls, bars, labels, ball, box, grassTex, still, dirty: true, raf: 0, moved: false };
    three.current = state;

    const resize = () => {
      const w = wrap.clientWidth || 600;
      const h = Math.round(Math.min(440, Math.max(230, w * 0.56)));
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (!state.moved) placeCamera(camera); // refit until the user turns it
      state.dirty = true;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const onControlsChange = () => { state.dirty = true; };
    const onControlsStart = () => { state.moved = true; };
    controls.addEventListener('change', onControlsChange);
    controls.addEventListener('start', onControlsStart);

    // Grow bars towards their target height; render only when something moved.
    const tick = () => {
      state.raf = requestAnimationFrame(tick);
      controls.update();
      bars.children.forEach((m) => {
        const target = m.userData.h;
        if (target == null) return;
        const cur = m.scale.y;
        if (Math.abs(cur - target) > 0.02) {
          m.scale.y = still ? target : cur + (target - cur) * 0.14;
          state.dirty = true;
        } else if (cur !== target) {
          m.scale.y = target;
          state.dirty = true;
        }
        if (m.userData.cap) m.userData.cap.position.y = m.scale.y + 1.1;
      });
      if (state.dirty) {
        renderer.render(scene, camera);
        state.dirty = false;
      }
    };
    tick();

    // Hover / tap tooltips on bars.
    const ray = new THREE.Raycaster();
    const ptr = new THREE.Vector2();
    const pick = (ev) => {
      const r = renderer.domElement.getBoundingClientRect();
      ptr.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ptr, camera);
      const hit = ray.intersectObjects(bars.children, false).find((h) => h.object.userData.tip);
      bars.children.forEach((m) => {
        if (!m.material.emissive) return;
        const on = hit && hit.object === m;
        m.material.emissiveIntensity = on ? 0.35 : m.userData.glow || 0;
      });
      state.dirty = true;
      setTip(hit ? { text: hit.object.userData.tip, x: ev.clientX - r.left, y: ev.clientY - r.top } : null);
    };
    const leave = () => { setTip(null); };
    renderer.domElement.addEventListener('pointermove', pick);
    renderer.domElement.addEventListener('pointerdown', pick);
    renderer.domElement.addEventListener('pointerleave', leave);

    return () => {
      cancelAnimationFrame(state.raf);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointermove', pick);
      renderer.domElement.removeEventListener('pointerdown', pick);
      renderer.domElement.removeEventListener('pointerleave', leave);
      controls.removeEventListener('change', onControlsChange);
      controls.removeEventListener('start', onControlsStart);
      controls.dispose();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        mats.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
      });
      grassTex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      three.current = null;
    };
  }, []);

  // Bars and labels for the current view and replay point.
  useEffect(() => {
    const t = three.current;
    if (!t) return;
    const { bars, labels, box, ball } = t;
    const colour = { home: kits.home, away: kits.away };
    const name = { home: home.short || home.name, away: away.short || away.name };

    // Reuse a bar by key so it grows from its old height instead of popping.
    const old = new Map(bars.children.map((m) => [m.userData.key, m]));
    const keep = new Set();
    const bar = (key, { x, z, w, d, h, side, tip, goals = 0, glow = 0 }) => {
      let m = old.get(key);
      if (!m) {
        m = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: colour[side], roughness: 0.55, metalness: 0.05, emissive: '#ffffff', emissiveIntensity: 0 }));
        m.castShadow = true;
        m.receiveShadow = true;
        m.scale.set(w, 0.001, d);
        m.userData.key = key;
        bars.add(m);
      }
      m.material.color.set(colour[side]);
      m.material.emissiveIntensity = glow;
      m.position.set(x, 0, z);
      m.scale.x = w;
      m.scale.z = d;
      m.userData.h = Math.max(0.15, h);
      m.userData.tip = tip;
      m.userData.glow = glow;
      if (goals > 0 && !m.userData.cap) {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.85, 16, 12), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 }));
        cap.castShadow = true;
        cap.position.set(0, 0, 0);
        bars.add(cap);
        m.userData.cap = cap;
      }
      if (m.userData.cap) {
        m.userData.cap.visible = goals > 0;
        m.userData.cap.position.x = x;
        m.userData.cap.position.z = z;
        keep.add(m.userData.cap);
      }
      keep.add(m);
    };

    labels.children.slice().forEach((s) => {
      labels.remove(s);
      s.material.map?.dispose();
      s.material.dispose();
    });
    const label = (text, x, y, z, opts) => {
      const s = textSprite(text, opts);
      s.position.set(x, y, z);
      labels.add(s);
    };

    if (view === 'where') {
      const cw = L / GRID_COLS;
      const ch = WID / GRID_ROWS;
      const top = Math.max(grid.max, 8);
      const both = new Set();
      const seen = new Map();
      grid.cells.forEach((c) => {
        const k = `${c.col}:${c.row}`;
        if (seen.has(k)) both.add(k);
        seen.set(k, true);
      });
      grid.cells.forEach((c) => {
        const k = `${c.col}:${c.row}`;
        const shared = both.has(k);
        const cx = toX(((c.col + 0.5) / GRID_COLS) * 100);
        const cz = toZ(((c.row + 0.5) / GRID_ROWS) * 100);
        bar(`w:${c.side}:${k}`, {
          x: shared ? cx + (c.side === 'home' ? -cw * 0.2 : cw * 0.2) : cx,
          z: cz,
          w: shared ? cw * 0.36 : cw * 0.7,
          d: ch * 0.7,
          h: (c.weight / top) * MAX_H,
          side: c.side,
          goals: c.goals,
          tip: `${name[c.side]}: ${describeCell(c)}`,
        });
      });
      label(`${name.home} attack →`, L / 2 - 6, 1.5, WID / 2 + 5, { colour: '#ffffff' });
      label(`← ${name.away} attack`, -L / 2 + 6, 1.5, WID / 2 + 5, { colour: '#ffffff' });
      const pos = current?.pos;
      ball.visible = Boolean(pos);
      if (pos) ball.position.set(toX(pos.x), 0.9, toZ(pos.y));
    } else {
      ball.visible = false;
      const n = buckets.length || 18;
      const step = L / n;
      const top = Math.max(4, ...buckets.map((b) => Math.max(b.home, b.away)));
      const curIdx = currentMinute != null ? Math.min(n - 1, Math.floor(Math.max(0, currentMinute - 1) / 5)) : -1;
      buckets.forEach((b, i) => {
        const x = -L / 2 + (i + 0.5) * step;
        const span = `${b.start}–${b.start + 5}'`;
        ['home', 'away'].forEach((side) => {
          bar(`t:${side}:${i}`, {
            x,
            z: side === 'home' ? WID * 0.22 : -WID * 0.22,
            w: step * 0.72,
            d: WID * 0.3,
            h: (b[side] / top) * MAX_H,
            side,
            glow: i === curIdx ? 0.18 : 0,
            tip: `${span} ${name[side]}: pressure ${b[side].toFixed(1)}`,
          });
        });
      });
      label("0'", -L / 2, 1.5, WID / 2 + 5);
      // Half-time falls at the 45' block edge, wherever stoppage time puts it.
      const htIdx = buckets.findIndex((b) => b.start >= 45);
      if (htIdx > 0) label('HT', -L / 2 + htIdx * step, 1.5, WID / 2 + 5);
      label('FT', L / 2, 1.5, WID / 2 + 5);
      label(name.home, -L / 2 - 9, 2, WID * 0.22, { colour: '#ffffff' });
      label(name.away, -L / 2 - 9, 2, -WID * 0.22, { colour: '#ffffff' });
    }

    bars.children.slice().forEach((m) => {
      if (keep.has(m)) return;
      bars.remove(m);
      m.material.dispose();
      if (m.geometry !== box) m.geometry.dispose();
    });
    bars.children.forEach((m) => { if (m.userData.h == null) m.scale.setScalar(1); });
    t.dirty = true;
  }, [view, grid, buckets, kits, home, away, current, currentMinute]);

  const resetView = () => {
    const t = three.current;
    if (!t) return;
    placeCamera(t.camera);
    t.moved = false;
    t.controls.target.set(0, 0, 0);
    t.controls.update();
    t.dirty = true;
  };

  const topZones = useMemo(
    () => [...grid.cells].sort((a, b) => b.weight - a.weight).slice(0, 6),
    [grid],
  );

  if (failed) {
    return <p className="p3d-fallback">3D needs WebGL, which this browser has turned off. The chart above shows the same momentum.</p>;
  }

  const hName = home.short || home.name;
  const aName = away.short || away.name;
  return (
    <div className="p3d">
      <div className="p3d-bar">
        <div className="mc-seg" role="group" aria-label="3D view">
          <button type="button" aria-pressed={view === 'where'} onClick={() => setView('where')}>Where</button>
          <button type="button" aria-pressed={view === 'when'} onClick={() => setView('when')}>When</button>
        </div>
        <span className="p3d-legend">
          <i style={{ background: kits.home }} /> {hName}
          <i style={{ background: kits.away }} /> {aName}
        </span>
        <button type="button" className="p3d-reset" onClick={resetView} aria-label="Reset 3D view">
          <RotateCcw size={14} aria-hidden="true" />
        </button>
      </div>
      <div ref={wrapRef} className="p3d-stage"
        aria-label={view === 'where'
          ? `3D pitch: columns rise where each team attacked from, taller for more danger. ${hName} attack right, ${aName} attack left.`
          : `3D momentum: attacking pressure per 5 minutes along the pitch, kick-off on the left. ${hName} near side, ${aName} far side.`}>
        {tip && (
          <span className="p3d-tip" style={{ left: tip.x, top: tip.y }} role="status">{tip.text}</span>
        )}
      </div>
      <p className="p3d-note">
        {view === 'where'
          ? 'Columns grow from where shots, corners and dangerous free kicks came from; taller means more danger, a white ball on top marks a goal and the yellow ball is the current play. Follows the replay.'
          : 'Pressure per 5 minutes, kick-off on the left, full time on the right. Follows the replay.'}
        {' '}Drag to turn, scroll or pinch to zoom.
      </p>
      <table className="sr-only">
        <caption>Zones with the most attacking pressure so far</caption>
        <thead><tr><th>Team</th><th>Zone</th><th>What happened</th></tr></thead>
        <tbody>
          {topZones.map((c) => (
            <tr key={`${c.side}-${c.col}-${c.row}`}>
              <td>{c.side === 'home' ? hName : aName}</td>
              <td>{Math.round(((c.col + 0.5) / GRID_COLS) * 100)}% up the pitch</td>
              <td>{describeCell(c)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
