import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { GOAL, PITCH, shotPath } from '../../ui/shotPath.js';
import { textOn } from './teamColors';

const BG = '#0b0b0c';
const DEPTH = 58; // metres of pitch shown in front of the goal
const FLIGHT_MS = 900;

// Where the camera starts: `dir` from `target`, far enough to fit `halfWidth` metres.
const CAMERAS = {
  pitch: { target: [0, 0, 11], dir: [0, 0.5, 0.86], halfWidth: 21, min: 12, max: 110, tilt: 0.45 },
  goal: { target: [0, 1.1, 0], dir: [0.3, 0.14, 1], halfWidth: 4.7, min: 4, max: 40, tilt: 0.49 },
};

const reduceMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

function placeCamera(camera, controls, mode, shots) {
  const { dir } = CAMERAS[mode];
  let { target, halfWidth } = CAMERAS[mode];
  if (mode === 'pitch') {
    // Step back for shots from far out or wide, so every one starts in view.
    const starts = shots.map((s) => shotPath(s).from);
    const far = Math.min(50, Math.max(22, ...starts.map(([, , z]) => z)));
    target = [0, 0, far / 2];
    halfWidth = Math.max(halfWidth, far * 0.8, ...starts.map(([x]) => Math.abs(x) + 3));
  }
  const hHalf = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
  controls.target.set(...target);
  camera.position.set(...dir).normalize().multiplyScalar(halfWidth / Math.tan(hHalf)).add(controls.target);
  controls.update();
}

/** Grass with the markings of the attacking half, goal line at the top edge. */
function grassTexture() {
  const s = 16;
  const c = document.createElement('canvas');
  c.width = PITCH.width * s;
  c.height = DEPTH * s;
  const g = c.getContext('2d');
  const band = 5.5 * s;
  for (let i = 0; i * band < c.height; i += 1) {
    g.fillStyle = i % 2 ? '#1d3a26' : '#21422b';
    g.fillRect(0, i * band, c.width, band + 1);
  }
  const cx = c.width / 2;
  g.strokeStyle = 'rgba(255,255,255,0.75)';
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.lineWidth = 2.5;
  g.strokeRect(1.5, 1.5, c.width - 3, c.height + 10);
  g.strokeRect(cx - 20.16 * s, 1.5, 40.32 * s, 16.5 * s);
  g.strokeRect(cx - 9.16 * s, 1.5, 18.32 * s, 5.5 * s);
  g.beginPath(); g.arc(cx, 11 * s, 4, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(cx, 11 * s, 9.15 * s, 0.645, Math.PI - 0.645); g.stroke();
  g.beginPath(); g.moveTo(0, 52.5 * s); g.lineTo(c.width, 52.5 * s); g.stroke();
  g.beginPath(); g.arc(cx, 52.5 * s, 9.15 * s, 0, Math.PI * 2); g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Posts, crossbar and a net 2 m deep. */
function goalWithNet() {
  const group = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
  const w = GOAL.width / 2;
  const h = GOAL.height;
  const r = 0.06;
  [-w - r, w + r].forEach((x) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h + r, 12), white);
    post.position.set(x, (h + r) / 2, 0);
    group.add(post);
  });
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(r, r, GOAL.width + r * 4, 12), white);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, h + r, 0);
  group.add(bar);

  const pts = [];
  const line = (a, b) => pts.push(...a, ...b);
  const top = -0.9; // the net's roof is shorter than its floor
  const back = -2;
  const n = 24;
  for (let i = 0; i <= n; i += 1) {
    const x = -w + (GOAL.width * i) / n;
    line([x, h, 0], [x, h, top]);
    line([x, h, top], [x, 0, back]);
  }
  const rows = 8;
  for (let j = 0; j <= rows; j += 1) {
    const y = (h * j) / rows;
    const z = back + ((top - back) * j) / rows;
    line([-w, y, z], [w, y, z]);
    [-w, w].forEach((x) => line([x, y, 0], [x, y, z]));
  }
  [0.3, 0.6].forEach((z) => line([-w, h, -z], [w, h, -z]));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  group.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.2 })));
  return group;
}

function disposeTree(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    if (o.material) {
      o.material.map?.dispose();
      o.material.dispose();
    }
  });
}

/**
 * Shots in 3D, turned by dragging.
 * mode 'pitch': every shot's path from where it was hit to where it ended.
 * mode 'goal':  in front of the goal, where each shot on target was heading.
 */
export default function Shots3D({ shots, mode = 'pitch', activeId, onSelect, homeId, colors }) {
  const [failed, setFailed] = useState(false);
  const wrapRef = useRef(null);
  const three = useRef(null);
  const onSelectRef = useRef(onSelect);
  useEffect(() => { onSelectRef.current = onSelect; }, [onSelect]);

  // Scene, camera and controls: once.
  useEffect(() => {
    const wrap = wrapRef.current;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      // No WebGL in this browser. Only known once tried, at most once per mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFailed(true);
      return undefined;
    }
    const canvas = renderer.domElement;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    canvas.className = 'p3d-canvas';
    canvas.setAttribute('aria-hidden', 'true'); // the stage around it is labelled
    wrap.prepend(canvas);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BG);
    scene.add(new THREE.HemisphereLight('#e8eeff', '#1a1a1a', 2));
    const sun = new THREE.DirectionalLight('#ffffff', 1.8);
    sun.position.set(-20, 40, 30);
    scene.add(sun);

    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(PITCH.width, DEPTH),
      new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 0.95 }),
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.z = DEPTH / 2;
    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(PITCH.width + 12, DEPTH + 6),
      new THREE.MeshStandardMaterial({ color: '#16271b', roughness: 1 }),
    );
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(0, -0.05, DEPTH / 2 - 3);
    scene.add(grass, apron, goalWithNet());

    const marks = new THREE.Group();
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(mode === 'goal' ? 0.12 : 0.4, 20, 14),
      new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.35, roughness: 0.4 }),
    );
    ball.visible = false;
    scene.add(marks, ball);

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
    const controls = new OrbitControls(camera, canvas);
    controls.enablePan = false;
    controls.enableDamping = !reduceMotion();
    controls.dampingFactor = 0.08;
    controls.minDistance = CAMERAS[mode].min;
    controls.maxDistance = CAMERAS[mode].max;
    controls.maxPolarAngle = Math.PI * CAMERAS[mode].tilt; // stay above the grass
    // An up or down swipe still scrolls the page; sideways turns the view.
    canvas.style.touchAction = 'pan-y';

    const state = { camera, controls, marks, ball, flight: null, dirty: true, moved: false, shots: [] };
    three.current = state;

    const resize = () => {
      const w = wrap.clientWidth || 600;
      const h = Math.round(Math.min(460, Math.max(260, w * 0.7)));
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (!state.moved) placeCamera(camera, controls, mode, state.shots); // refit until the user turns it
      state.dirty = true;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const onTurn = () => { state.dirty = true; };
    const onTurnStart = () => { state.moved = true; };
    controls.addEventListener('change', onTurn);
    controls.addEventListener('start', onTurnStart);

    let raf = 0;
    const tick = (now) => {
      raf = requestAnimationFrame(tick);
      controls.update();
      if (state.flight) {
        const { curve, start } = state.flight;
        state.flight.start = start ?? now;
        const t = Math.min(1, (now - state.flight.start) / FLIGHT_MS);
        curve.getPoint(t, ball.position);
        if (t === 1) state.flight = null;
        state.dirty = true;
      }
      if (!state.dirty) return;
      marks.children.forEach((m) => { if (m.userData.faceCamera) m.quaternion.copy(camera.quaternion); });
      renderer.render(scene, camera);
      state.dirty = false;
    };
    raf = requestAnimationFrame(tick);

    // A tap (not a drag) picks the shot nearest to the finger.
    let down = null;
    const onDown = (e) => { down = [e.clientX, e.clientY]; };
    const onUp = (e) => {
      const tapped = down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6;
      down = null;
      if (!tapped) return;
      const r = canvas.getBoundingClientRect();
      let best = null;
      let bestDist = 26; // pixels
      const p = new THREE.Vector3();
      marks.children.forEach((m) => {
        if (!m.userData.pick) return;
        p.copy(m.position).project(camera);
        if (p.z > 1) return;
        const d = Math.hypot(((p.x + 1) / 2) * r.width - (e.clientX - r.left), ((1 - p.y) / 2) * r.height - (e.clientY - r.top));
        if (d < bestDist) { bestDist = d; best = m.userData.pick; }
      });
      if (best) onSelectRef.current?.(best);
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerup', onUp);

    // The mouse wheel scrolls the page; a trackpad pinch (or Ctrl + wheel) zooms.
    const onWheel = (e) => { if (!e.ctrlKey) e.stopPropagation(); };
    wrap.addEventListener('wheel', onWheel, { capture: true, passive: true });

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      wrap.removeEventListener('wheel', onWheel, { capture: true });
      controls.removeEventListener('change', onTurn);
      controls.removeEventListener('start', onTurnStart);
      controls.dispose();
      disposeTree(scene);
      renderer.dispose();
      canvas.remove();
      three.current = null;
    };
  }, [mode]);

  // The shots, with the chosen one picked out.
  useEffect(() => {
    const t = three.current;
    if (!t) return;
    const { marks } = t;
    t.shots = shots;
    if (!t.moved) placeCamera(t.camera, t.controls, mode, shots);
    marks.children.slice().forEach((m) => {
      marks.remove(m);
      disposeTree(m);
    });
    const goalMode = mode === 'goal';

    shots.forEach((shot) => {
      const active = shot.id === activeId;
      const outcome = (shot.outcome || '').toLowerCase();
      const faint = outcome !== 'goal' && outcome !== 'saved';
      const colour = String(shot.team_id) === String(homeId) ? colors.home : colors.away;
      const xg = shot.xg || 0;
      const { from, mid, to } = shotPath(shot, { toGoalLine: goalMode });
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(...from), new THREE.Vector3(...mid), new THREE.Vector3(...to),
      );
      const add = (geo, mat, at, data = {}) => {
        const m = new THREE.Mesh(geo, mat);
        if (at) m.position.set(...at);
        Object.assign(m.userData, data);
        marks.add(m);
        return m;
      };
      const flat = (color, opacity = 1) => new THREE.MeshBasicMaterial({
        color, transparent: opacity < 1, opacity, side: THREE.DoubleSide, depthWrite: opacity === 1,
      });

      // In front of the goal, other shots' paths would fly through the camera.
      if (!goalMode || active) {
        const thick = goalMode ? 0.04 : active ? 0.15 : 0.08;
        add(new THREE.TubeGeometry(curve, 28, thick, 6), flat(colour, active ? 0.95 : faint ? 0.22 : 0.5));
      }

      if (!goalMode) {
        const spot = add(new THREE.CircleGeometry(0.5 + xg * 1.5, 24), flat(colour, active || !faint ? 1 : 0.5), [from[0], 0.04, from[2]], { pick: shot });
        spot.rotation.x = -Math.PI / 2;
        if (active) {
          const ring = add(new THREE.RingGeometry(0.75 + xg * 1.5, 1 + xg * 1.5, 32), flat('#ffffff'), [from[0], 0.05, from[2]]);
          ring.rotation.x = -Math.PI / 2;
        }
      }

      // Where it ended: filled = goal, ring = saved, small and faint = the rest.
      const size = goalMode ? 0.15 + xg * 0.16 : 0.42;
      const end = { pick: shot, faceCamera: true };
      if (outcome === 'goal') {
        add(new THREE.CircleGeometry(size, 28), flat(colour), to, end);
        add(new THREE.RingGeometry(size, size * 1.22, 28), flat(textOn(colour)), to, { faceCamera: true });
      } else if (outcome === 'saved') {
        add(new THREE.RingGeometry(size * 0.68, size, 28), flat(colour), to, end);
      } else {
        add(new THREE.CircleGeometry(size * 0.65, 20), flat(colour, active ? 1 : 0.5), to, end);
      }
      if (active && goalMode) {
        add(new THREE.RingGeometry(size * 1.45, size * 1.65, 32), flat('#f5d90a'), to, { faceCamera: true });
      }

      if (active) {
        t.ball.visible = true;
        // Fly once per choice, not again when a live match adds a shot.
        if (!reduceMotion() && t.flown !== shot.id) t.flight = { curve, start: null };
        else if (!t.flight) t.ball.position.set(...to);
        t.flown = shot.id;
      }
    });
    if (!shots.some((s) => s.id === activeId)) {
      t.ball.visible = false;
      t.flight = null;
    }
    t.dirty = true;
  }, [shots, activeId, homeId, colors.home, colors.away, mode]);

  const resetView = () => {
    const t = three.current;
    if (!t) return;
    t.moved = false;
    placeCamera(t.camera, t.controls, mode, t.shots);
    t.dirty = true;
  };

  if (failed) {
    return <p className="p3d-fallback">3D needs WebGL, which this browser has turned off. Switch back to 2D to see the shots.</p>;
  }

  const index = shots.findIndex((s) => s.id === activeId);
  const step = (by) => onSelect?.(shots[(Math.max(0, index) + by + shots.length) % shots.length]);

  return (
    <div className="p3d">
      <div
        ref={wrapRef}
        className="p3d-stage"
        role="img"
        aria-label={mode === 'goal'
          ? '3D goal showing where each shot on target was heading. The chosen shot is described below.'
          : '3D pitch showing the path of each shot towards the goal. The chosen shot is described below.'}
      />
      <div className="p3d-bar shots3d-bar">
        <button type="button" className="p3d-reset" onClick={() => step(-1)} disabled={shots.length < 2} aria-label="Previous shot">
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <span className="shots3d-count">{shots.length ? `Shot ${index + 1} of ${shots.length}` : 'No shots'}</span>
        <button type="button" className="p3d-reset" onClick={() => step(1)} disabled={shots.length < 2} aria-label="Next shot">
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        <button type="button" className="p3d-reset shots3d-reset" onClick={resetView} aria-label="Reset 3D view">
          <RotateCcw size={14} aria-hidden="true" />
        </button>
      </div>
      <p className="p3d-note">
        Drag to turn, pinch to zoom, tap a shot to see it. The curve and exact height are our estimate.
      </p>
    </div>
  );
}
