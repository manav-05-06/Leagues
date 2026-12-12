import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { projection, drawGrass, drawLayers } from './drawPitch.js';

/**
 * The pitch in 3D: players who run as fast as they really did, the ball at
 * its real height, and the tactical layers painted on the grass. Metres
 * throughout: x goal to goal, z across (the data's y, turned round), y up.
 */

const PX = 12; // texture pixels a metre
const TALL = 1.75; // players stand this much over life size, or they'd be specks
const BG = '#0b0b0c';

const FOV = 36;
const FOV_TAN = Math.tan((FOV / 2) * (Math.PI / 180));

const still = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

function canvasTexture(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { c, g: c.getContext('2d'), tex };
}

/** A shirt number (or, when followed, the name) above a head. */
function tag(text, { back, ink, wide = false }) {
  const { c, g, tex } = canvasTexture(wide ? 320 : 96, 96);
  g.font = `700 ${wide ? 44 : 56}px Barlow, system-ui, sans-serif`;
  const w = wide ? Math.min(316, g.measureText(text).width + 36) : 92;
  g.fillStyle = back;
  g.beginPath();
  g.roundRect((c.width - w) / 2, 10, w, 76, wide ? 12 : 38);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 4;
  g.stroke();
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, c.width / 2, 50, c.width - 24);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set((c.width / 96) * 2.1, 2.1, 1);
  return sprite;
}

/** Goal frame and net, standing on the line at x = 0 with the net towards +x. */
function goal() {
  const group = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35 });
  const bar = (len, at, turn) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, len, 10), white);
    m.position.set(...at);
    if (turn) m.rotation.x = Math.PI / 2;
    m.castShadow = true;
    group.add(m);
  };
  bar(2.44, [0, 1.22, -3.66]);
  bar(2.44, [0, 1.22, 3.66]);
  bar(7.32, [0, 2.44, 0], true);
  const pts = [];
  const line = (...p) => pts.push(...p);
  for (let z = -3.66; z <= 3.67; z += 0.61) {
    line(0, 2.44, z, 0.9, 2.44, z, 0.9, 2.44, z, 2, 0, z);
  }
  for (let i = 0; i <= 5; i += 1) {
    const y = 2.44 * (1 - i / 5);
    const x = 0.9 + 1.1 * (i / 5);
    line(x, y, -3.66, x, y, 3.66, 0, y, -3.66, x, y, -3.66, 0, y, 3.66, x, y, 3.66);
  }
  const net = new THREE.BufferGeometry();
  net.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  group.add(new THREE.LineSegments(net, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35 })));
  return group;
}

/** Stands on all four sides, dotted with a crowd. */
function stands(L, W) {
  const group = new THREE.Group();
  const { c, g, tex } = canvasTexture(512, 128);
  g.fillStyle = '#17171a';
  g.fillRect(0, 0, c.width, c.height);
  // The same crowd every time (a small fixed random sequence).
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const coats = ['#3a3a40', '#2c2c31', '#4a4a52', '#55504a', '#5b5b64', '#6d6a5a'];
  for (let y = 5; y < 128; y += 8) {
    for (let x = 2; x < 512; x += 6) {
      if (rand() < 0.22) continue;
      g.fillStyle = coats[Math.floor(rand() * coats.length)];
      g.fillRect(x + rand(), y + rand(), 3.4, 4.6);
    }
  }
  tex.wrapS = THREE.RepeatWrapping;
  const side = (len, x, z, turn) => {
    const t = tex.clone();
    t.repeat.set(len / 36, 1);
    t.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 17), new THREE.MeshStandardMaterial({ map: t, roughness: 1 }));
    m.rotation.order = 'YXZ';
    m.rotation.set(-Math.PI / 3.1, turn, 0);
    m.position.set(x, 5.4, z);
    group.add(m);
    // Boards along the foot of the stand.
    const board = new THREE.Mesh(new THREE.BoxGeometry(len - 6, 0.9, 0.15), new THREE.MeshStandardMaterial({ color: '#1d1d20', emissive: '#f5d90a', emissiveIntensity: 0.1, roughness: 0.6 }));
    board.position.set(x - Math.sin(turn) * -8.3, 0.45, z + Math.cos(turn) * 8.3);
    board.rotation.y = turn;
    group.add(board);
  };
  side(L + 20, 0, -(W / 2 + 14), 0);
  side(W + 20, -(L / 2 + 14), 0, Math.PI / 2);
  side(W + 20, L / 2 + 14, 0, -Math.PI / 2);
  side(L + 20, 0, W / 2 + 14, Math.PI);
  return group;
}

// Shapes every player shares.
function bodyParts() {
  const leg = new THREE.CapsuleGeometry(0.085, 0.62, 3, 8);
  leg.translate(0, -0.4, 0); // swings from the hip
  const arm = new THREE.CapsuleGeometry(0.06, 0.46, 3, 8);
  arm.translate(0, -0.26, 0);
  return {
    torso: new THREE.CapsuleGeometry(0.2, 0.36, 4, 12),
    hips: new THREE.CapsuleGeometry(0.17, 0.1, 4, 10),
    head: new THREE.SphereGeometry(0.13, 14, 12),
    leg, arm,
    ring: new THREE.RingGeometry(0.5, 0.64, 32),
  };
}

const SKIN = ['#8d5a3c', '#c68d63', '#e0ac85', '#6b4430', '#d69b72'];

/** One player: kit colours, limbs that swing, number overhead. */
function figure(parts, who, team, keeper) {
  const g = new THREE.Group();
  const kit = new THREE.MeshStandardMaterial({ color: keeper ? '#f59e0b' : team.jersey_color || '#888888', roughness: 0.75 });
  const dark = new THREE.MeshStandardMaterial({ color: keeper ? '#2b2b2f' : team.number_color || '#ffffff', roughness: 0.8 });
  // Any tone, the same one each time: the data says nothing about it.
  const skin = new THREE.MeshStandardMaterial({ color: SKIN[(who?.id || 0) % SKIN.length], roughness: 0.8 });
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  add(parts.torso, kit, 0, 1.2, 0);
  add(parts.hips, dark, 0, 0.88, 0);
  add(parts.head, skin, 0, 1.68, 0);
  const limbs = [add(parts.leg, skin, 0, 0.85, 0.1), add(parts.leg, skin, 0, 0.85, -0.1), add(parts.arm, kit, 0, 1.42, 0.26), add(parts.arm, kit, 0, 1.42, -0.26)];
  const ring = new THREE.Mesh(parts.ring, new THREE.MeshBasicMaterial({ color: '#f5d90a', side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  ring.visible = false;
  g.add(ring);
  const kitColour = { back: keeper ? '#b45309' : team.jersey_color || '#888888', ink: keeper ? '#ffffff' : team.number_color || '#ffffff' };
  const number = tag(String(who?.number ?? ''), kitColour);
  const name = tag(who?.name || '', { back: 'rgba(11,11,12,0.92)', ink: '#f5d90a', wide: true });
  for (const s of [number, name]) { s.position.y = 2.6; s.scale.multiplyScalar(1 / TALL); s.userData.size = s.scale.clone(); g.add(s); }
  name.visible = false;
  g.scale.setScalar(TALL);
  g.userData = { limbs, ring, number, name, stride: 0, turn: null, speed: 0, at: null };
  return g;
}

/** Where each camera sits and looks, given the play. */
function shotOf(kind, { ball, player, end, L, W, aspect }) {
  const wide = Math.max(1, 1.5 / aspect);
  if (kind === 'top') {
    // The whole pitch in view. A little off vertical, so up the screen is always across the pitch.
    const high = Math.max((W / 2 + 6) / FOV_TAN, (L / 2 + 5) / (FOV_TAN * aspect));
    return { eye: [0, high, high * 0.12], look: [0, 0, 0] };
  }
  // Behind the goal the play is nearer to.
  if (kind === 'goal') return { eye: [end * (L / 2 + 10 * wide), 8.5 * wide, ball.z * 0.15], look: [end * (L / 2 - 17), 0, ball.z * 0.45] };
  if (kind === 'follow') {
    const p = player || ball;
    const back = p.face == null ? [0, 1] : [-Math.cos(p.face), Math.sin(p.face)];
    return { eye: [p.x + back[0] * 17 * wide, 8.5 * wide, p.z + back[1] * 17 * wide], look: [p.x - back[0] * 5, 1.4, p.z - back[1] * 5] };
  }
  // TV: from the main stand, panning with the ball.
  const x = Math.max(-L / 2 + 22, Math.min(L / 2 - 22, ball.x));
  return { eye: [x * 0.75, 27 * wide, W / 2 + 25 * wide], look: [x * 0.92, 0, ball.z * 0.35 - 1] };
}

export default function Pitch3D({ engine, meta, cast, layers, selectedId, onSelect, camera, onCamera, label }) {
  const wrapRef = useRef(null);
  const world = useRef(null);
  const props = useRef(null);
  const [failed, setFailed] = useState(false);
  // What the drawing loop needs of the latest render.
  useEffect(() => {
    props.current = { layers, selectedId, onSelect, camera, onCamera };
    world.current?.wake();
  }, [layers, selectedId, onSelect, camera, onCamera]);

  useEffect(() => {
    const wrap = wrapRef.current;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      // No WebGL here: only known once tried, once per mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFailed(true);
      return undefined;
    }
    const calm = still();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.className = 'rp-canvas';
    wrap.prepend(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BG);
    scene.fog = new THREE.Fog(BG, 210, 420);
    const cam = new THREE.PerspectiveCamera(FOV, 1, 0.5, 500);
    const orbit = new OrbitControls(cam, renderer.domElement);
    orbit.enableDamping = !calm;
    orbit.dampingFactor = 0.08;
    orbit.minDistance = 6;
    orbit.maxDistance = 190;
    orbit.maxPolarAngle = Math.PI * 0.49;

    const L = meta.pitch_length || 105;
    const W = meta.pitch_width || 68;
    scene.add(new THREE.HemisphereLight('#eaf1ff', '#223326', 1.7));
    const sun = new THREE.DirectionalLight('#ffffff', 2.3);
    sun.position.set(-35, 70, 40);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 46, bottom: -46, near: 10, far: 160 });
    scene.add(sun);

    // The ground, and over it a see-through sheet the layers are drawn on.
    const margin = 5;
    const size = [(L + margin * 2) * PX, (W + margin * 2) * PX];
    const p = projection(meta, size[0], size[1], { margin });
    const ground = canvasTexture(...size);
    ground.g.fillStyle = '#1b4027';
    ground.g.fillRect(0, 0, ...size);
    drawGrass(ground.g, p, { light: '#2c6a3d', dark: '#275f37', line: 'rgba(255,255,255,0.92)', width: 0.15, goals: false });
    const flat = new THREE.PlaneGeometry(L + margin * 2, W + margin * 2);
    const grass = new THREE.Mesh(flat, new THREE.MeshStandardMaterial({ map: ground.tex, roughness: 0.95 }));
    grass.rotation.x = -Math.PI / 2;
    grass.receiveShadow = true;
    const paint = canvasTexture(...size);
    const sheet = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: paint.tex, transparent: true, depthWrite: false }));
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.y = 0.02;
    const around = new THREE.Mesh(new THREE.PlaneGeometry(L + 80, W + 80), new THREE.MeshStandardMaterial({ color: '#141416', roughness: 1 }));
    around.rotation.x = -Math.PI / 2;
    around.position.y = -0.06;
    scene.add(grass, sheet, around, stands(L, W));
    for (const s of [-1, 1]) {
      const g = goal();
      g.position.x = (s * L) / 2;
      if (s < 0) g.rotation.y = Math.PI;
      scene.add(g);
    }

    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 16), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.35, roughness: 0.3 }));
    ball.castShadow = true;
    ball.visible = false;
    const spot = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 28), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, side: THREE.DoubleSide }));
    spot.rotation.x = -Math.PI / 2;
    spot.visible = false;
    scene.add(ball, spot);

    const parts = bodyParts();
    const people = new Map();
    const person = (id) => {
      if (!people.has(id)) {
        const who = cast.byId.get(id);
        const f = figure(parts, who || { id }, cast.sideOf(id) === 'home' ? meta.home_team : meta.away_team, Boolean(who?.is_gk));
        people.set(id, f);
        scene.add(f);
      }
      return people.get(id);
    };

    let dirty = true;
    let lastT = null;
    let lastPaint = -1;
    let painted = null;
    let handle = 0;
    let cut = true; // go straight to the shot (a new camera eases there instead)
    let kind = null;
    let end = 1;
    const eye = new THREE.Vector3();
    const look = new THREE.Vector3();
    const spotAt = new THREE.Vector3();

    /** Moves everyone to the sample; they turn and stride by how far they went. */
    const pose = (sample) => {
      const dt = lastT == null ? 0 : sample.t - lastT;
      const jump = dt < 0 || dt > 1;
      lastT = sample.t;
      const seen = new Set();
      const { selectedId: chosen } = props.current;
      for (const q of sample.players) {
        const f = person(q.id);
        const u = f.userData;
        const x = q.x;
        const z = -q.y;
        seen.add(q.id);
        f.visible = true;
        if (u.at && !jump && dt > 0) {
          const dx = x - u.at[0];
          const dz = z - u.at[1];
          const speed = Math.min(10, Math.hypot(dx, dz) / dt);
          u.speed += (speed - u.speed) * 0.25;
          if (u.speed > 0.6) {
            const want = Math.atan2(-dz, dx);
            const off = Math.atan2(Math.sin(want - (u.turn ?? want)), Math.cos(want - (u.turn ?? want)));
            u.turn = (u.turn ?? want) + off * 0.18;
          }
          // About one stride every 1.6 m.
          u.stride += (u.speed * dt * Math.PI * 2) / 3.2;
        } else if (jump) u.speed = 0;
        if (u.turn == null && sample.ball) u.turn = Math.atan2(-(-sample.ball[1] - z), sample.ball[0] - x);
        u.at = [x, z];
        f.position.set(x, 0, z);
        f.rotation.y = u.turn || 0;
        const swing = Math.min(1, u.speed / 7) * 0.95;
        const s = Math.sin(u.stride) * swing;
        [s, -s, -s * 0.8, s * 0.8].forEach((a, i) => { u.limbs[i].rotation.z = a; });
        const on = q.id === chosen;
        u.ring.visible = on;
        u.name.visible = on;
        u.number.visible = !on;
        u.number.material.opacity = sample.tracked ? 1 : 0.5;
      }
      people.forEach((f, id) => { if (!seen.has(id)) f.visible = false; });
      ball.visible = Boolean(sample.ball) && sample.tracked;
      spot.visible = ball.visible;
      if (sample.ball) {
        const [x, y, z] = sample.ball;
        ball.position.set(x, Math.max(0.34, z), -y);
        spot.position.set(x, 0.04, -y);
      }
    };

    const tick = () => {
      handle = requestAnimationFrame(tick);
      const now = props.current;
      const sample = engine.sample();
      if (dirty && sample) {
        pose(sample);
        // Ten times a second is plenty for what's painted on the grass.
        const when = performance.now();
        if (painted !== now.layers || when - lastPaint > 100 || !engine.playing) {
          lastPaint = when;
          painted = now.layers;
          paint.g.clearRect(0, 0, ...size);
          drawLayers(paint.g, p, { sample, meta, layers: now.layers, sideOf: cast.sideOf, weight: 1.4 });
          paint.tex.needsUpdate = true;
        }
      }
      let moving = false;
      if (kind !== now.camera) {
        kind = now.camera;
        // The wheel scrolls the page until the camera is the viewer's own.
        orbit.enableZoom = kind === 'free';
        dirty = true;
      }
      if (kind !== 'free') {
        const chosen = now.selectedId != null ? people.get(now.selectedId) : null;
        // Past the middle third, so it doesn't flip with every pass.
        if (sample?.ball && Math.abs(sample.ball[0]) > L / 6) end = Math.sign(sample.ball[0]);
        const shot = shotOf(kind, {
          end,
          ball: sample?.ball ? { x: sample.ball[0], z: -sample.ball[1] } : { x: 0, z: 0 },
          player: chosen?.visible ? { x: chosen.position.x, z: chosen.position.z, face: chosen.rotation.y } : null,
          L, W, aspect: cam.aspect,
        });
        eye.set(...shot.eye);
        look.set(...shot.look);
        const k = cut || calm ? 1 : 0.055;
        moving = cam.position.distanceTo(eye) > 0.05 || orbit.target.distanceTo(look) > 0.05;
        if (moving) {
          cam.position.lerp(eye, k);
          orbit.target.lerp(look, k);
          cam.lookAt(orbit.target);
        }
        cut = false;
      } else if (orbit.update()) moving = true;
      if (dirty || moving) {
        dirty = false;
        // Numbers stay about one size on screen when the camera is close.
        people.forEach((f) => {
          const k = Math.min(2.2, Math.max(0.2, cam.position.distanceTo(f.position) / 55));
          for (const s of [f.userData.number, f.userData.name]) s.scale.copy(s.userData.size).multiplyScalar(k);
        });
        renderer.render(scene, cam);
      }
    };

    const wake = () => { dirty = true; };
    const resize = () => {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      cut = true;
      dirty = true;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    const unwatch = engine.watch(wake);
    // A swipe up or down still scrolls the page on a phone.
    renderer.domElement.style.touchAction = 'pan-y';

    // A tap (not a drag) picks the player nearest to it on screen.
    let down = null;
    // Dragging takes the camera over.
    const onMove = (e) => {
      if (down && props.current.camera !== 'free' && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) props.current.onCamera('free');
    };
    const onDown = (e) => { down = [e.clientX, e.clientY]; };
    const onUp = (e) => {
      const from = down;
      down = null;
      if (!from || Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 6) return;
      const box = renderer.domElement.getBoundingClientRect();
      let id = null;
      let near = 26;
      people.forEach((f, who) => {
        if (!f.visible) return;
        // Anywhere from the boots to the number counts.
        for (const y of [0.3, 1.6, 3, 4.6]) {
          spotAt.set(f.position.x, y, f.position.z).project(cam);
          if (spotAt.z > 1) continue;
          const d = Math.hypot(((spotAt.x + 1) / 2) * box.width + box.left - e.clientX, ((1 - spotAt.y) / 2) * box.height + box.top - e.clientY);
          if (d < near) { near = d; id = who; }
        }
      });
      props.current.onSelect(id === props.current.selectedId ? null : id);
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointermove', onMove);
    world.current = { wake };
    tick();

    return () => {
      cancelAnimationFrame(handle);
      ro.disconnect();
      unwatch();
      orbit.dispose();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointermove', onMove);
      scene.traverse((o) => {
        o.geometry?.dispose();
        for (const m of [o.material].flat().filter(Boolean)) { m.map?.dispose(); m.dispose(); }
      });
      renderer.dispose();
      renderer.domElement.remove();
      world.current = null;
    };
  }, [engine, meta, cast]);

  if (failed) return <p className="rp-nogl">3D needs WebGL, which this browser has turned off. The 2D view shows the same play.</p>;
  return <div ref={wrapRef} className="rp-3d" role="img" aria-label={label} />;
}
