// Kart Rally 3D: the Kart Rally race (same tracks, drivers, physics and laps, from
// ../karts/race.js) drawn in 3D with Three.js, from a chase camera behind your kart.
// Only the world is new here; the HUD, map and menus come from race.js on the kit's
// 2D layer, which sits on top of the 3D view.
//
// World units are the race's: x and y on the track become Three's x and z, up is y.

import { makeRaceGame, HW, DRIVERS, wrapAngle } from '../karts/race.js';

const LOOK = {
  meadow: { sky: '#8fcdf5', hill: '#3c8a47', decor: 'trees' },
  canyon: { sky: '#f2c48d', hill: '#b0683a', decor: 'rocks' },
};

let THREE = null;
let world = null;     // the current track's meshes
let karts = null;     // one Group per driver
let camA = 0;         // smoothed camera heading

// ---------------------------------------------------------------- textures

function canvasTexture(w, h, paint, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Small random flecks so the ground and road show speed.
function speckle(ctx, w, h, base, flecks, n) {
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = flecks[i % flecks.length];
    ctx.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 2 + Math.random() * 2);
  }
}

// ---------------------------------------------------------------- track meshes

// A strip that follows the centre line, from `inner` to `outer` units to the side
// (negative = left). v runs along the track, `vScale` units per texture repeat.
function ribbon(T, inner, outer, y, vScale, material) {
  const N = T.N, pos = [], uv = [], idx = [];
  let along = 0;
  for (let i = 0; i <= N; i++) {
    const p = T.pts[i % N], d = T.dir[i % N];
    if (i > 0) { const q = T.pts[i - 1]; along += Math.hypot(p[0] - q[0], p[1] - q[1]); }
    const nx = -Math.sin(d), nz = Math.cos(d);
    pos.push(p[0] + nx * inner, y, p[1] + nz * inner, p[0] + nx * outer, y, p[1] + nz * outer);
    uv.push(0, along / vScale, 1, along / vScale);
    if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  m.material.side = THREE.DoubleSide;
  return m;
}

function flatPlane(w, h, material) {
  const g = new THREE.PlaneGeometry(w, h);
  g.rotateX(-Math.PI / 2);
  return new THREE.Mesh(g, material);
}

function buildWorld(T, k) {
  const look = LOOK[T.id] || LOOK.meadow;
  const group = new THREE.Group();
  const lambert = (opts) => new THREE.MeshLambertMaterial(opts);

  // ground
  const grass = canvasTexture(128, 128, (c, w, h) => speckle(c, w, h, T.grass, [T.tuft, T.tree], 140));
  const b = T.bounds, size = Math.max(b.x1 - b.x0, b.y1 - b.y0) + 3000;
  grass.repeat.set(size / 60, size / 60);
  const ground = flatPlane(size, size, lambert({ map: grass }));
  ground.position.set((b.x0 + b.x1) / 2, 0, (b.y0 + b.y1) / 2);
  group.add(ground);

  // road: asphalt with a dashed centre line, and red-and-white kerbs
  const asphalt = canvasTexture(64, 64, (c, w, h) => {
    speckle(c, w, h, '#454952', ['#3d4049', '#50545e'], 120);
    c.fillStyle = '#e6e6e6'; c.fillRect(w / 2 - 1.5, 0, 3, h * 0.45);
  });
  group.add(ribbon(T, -HW, HW, 0.3, 40, lambert({ map: asphalt })));
  const kerb = canvasTexture(8, 32, (c, w, h) => { c.fillStyle = '#f2f2f2'; c.fillRect(0, 0, w, h); c.fillStyle = '#e0414f'; c.fillRect(0, 0, w, h / 2); });
  group.add(ribbon(T, HW, HW + 5, 0.35, 20, lambert({ map: kerb })));
  group.add(ribbon(T, -HW - 5, -HW, 0.35, 20, lambert({ map: kerb })));

  // start line
  const checker = canvasTexture(16, 64, (c, w, h) => {
    for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? '#111' : '#fff'; c.fillRect(j * 4, i * 4, 4, 4); }
  }, false);
  const start = flatPlane(8, HW * 2, lambert({ map: checker }));
  start.position.set(T.pts[0][0], 0.4, T.pts[0][1]);
  start.rotation.y = -T.dir[0];
  group.add(start);

  // boost pads: chevrons pointing along the track
  const chevron = canvasTexture(64, 64, (c, w, h) => {
    c.fillStyle = '#ffd34d'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ff9f43';
    for (const o of [8, 34]) { c.beginPath(); c.moveTo(o, 10); c.lineTo(o + 20, 32); c.lineTo(o, 54); c.lineTo(o + 8, 32); c.closePath(); c.fill(); }
  }, false);
  const padMat = new THREE.MeshBasicMaterial({ map: chevron });
  for (const i of T.boosts) {
    const pad = flatPlane(20, 18, padMat);
    pad.position.set(T.pts[i][0], 0.45, T.pts[i][1]);
    pad.rotation.y = -T.dir[i];
    group.add(pad);
  }

  // scenery: trees (meadow) or rocks (canyon), as instanced meshes so it's cheap
  const spots = T.decor.filter((d) => d.tree);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  if (look.decor === 'trees') {
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1.4, 6, 6), lambert({ color: '#6b4a2b' }), spots.length);
    const tops = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 2.6, 7), lambert({ color: T.tree }), spots.length);
    spots.forEach((d, i) => {
      m4.compose(new THREE.Vector3(d.x, 3, d.y), q, new THREE.Vector3(1, 1, 1)); trunks.setMatrixAt(i, m4);
      m4.compose(new THREE.Vector3(d.x, 6 + d.r * 1.3, d.y), q, new THREE.Vector3(d.r, d.r, d.r)); tops.setMatrixAt(i, m4);
    });
    group.add(trunks, tops);
  } else {
    const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), lambert({ color: T.tree, flatShading: true }), spots.length);
    spots.forEach((d, i) => {
      q.setFromAxisAngle(up, d.x * 0.7);
      m4.compose(new THREE.Vector3(d.x, d.r * 0.4, d.y), q, new THREE.Vector3(d.r, d.r * 1.3, d.r));
      rocks.setMatrixAt(i, m4);
    });
    group.add(rocks);
  }

  // hills on the horizon, faded by fog
  const hillMat = lambert({ color: look.hill, flatShading: true });
  const cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2, ring = Math.max(b.x1 - b.x0, b.y1 - b.y0) / 2 + 450;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2, r = ring + (i % 3) * 120, hgt = 90 + ((i * 37) % 5) * 30;
    const hill = new THREE.Mesh(new THREE.ConeGeometry(150 + (i % 4) * 30, hgt, 6), hillMat);
    hill.position.set(cx + Math.cos(a) * r, hgt / 2 - 2, cz + Math.sin(a) * r);
    group.add(hill);
  }

  const scene = k.three.scene;
  scene.background = new THREE.Color(look.sky);
  scene.fog = new THREE.Fog(look.sky, 260, 900);
  return group;
}

// ---------------------------------------------------------------- karts

function buildKart(color) {
  const g = new THREE.Group();
  const lambert = (c) => new THREE.MeshLambertMaterial({ color: c });
  const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); g.add(m); return m; };
  const paint = lambert(color), dark = lambert('#15171c');
  box(12, 2.6, 7, paint, 0, 2.4, 0);                         // body
  box(3.5, 1.6, 6.4, paint, 6.2, 1.9, 0);                    // nose
  box(1.4, 2.4, 4.2, dark, -4.4, 4.6, 0);                    // seat back
  box(1.2, 1.8, 7.6, paint, -6.4, 2, 0);                     // rear bumper
  const wheel = new THREE.CylinderGeometry(1.9, 1.9, 1.8, 12);
  wheel.rotateX(Math.PI / 2);
  for (const [x, z] of [[-4, -4.3], [-4, 4.3], [4, -4.3], [4, 4.3]]) { const w = new THREE.Mesh(wheel, dark); w.position.set(x, 1.9, z); g.add(w); }
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(2.3, 14, 10), lambert('#f4f4f4'));
  helmet.position.set(-2, 6.2, 0); g.add(helmet);
  box(0.6, 1.2, 3, lambert('#222831'), -0.1, 6.4, 0);       // visor
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(7.5, 20), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.28, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.5; shadow.scale.set(1.2, 0.8, 1);
  g.add(shadow);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(1.4, 5, 8), new THREE.MeshBasicMaterial({ color: '#ffb02e' }));
  flame.rotation.z = Math.PI / 2; flame.position.set(-8.5, 2.6, 0); flame.visible = false;
  g.add(flame);
  g.userData.flame = flame;
  return g;
}

// ---------------------------------------------------------------- the game

export default makeRaceGame({
  title: 'Kart Rally 3D',
  color: '#a66cff',
  background: '#8fcdf5',
  renderer: 'three',
  world: {
    // Called whenever the track changes (title screen, loading a save).
    setTrack(T, k) {
      if (!k?.three) return;
      THREE = k.three.THREE;
      const { scene, camera } = k.three;
      if (!karts) {
        scene.add(new THREE.HemisphereLight('#ffffff', '#506040', 1.6));
        const sun = new THREE.DirectionalLight('#ffffff', 1.8);
        sun.position.set(-0.5, 1, 0.4);
        scene.add(sun);
        karts = DRIVERS.map((d) => { const g = buildKart(d.color); scene.add(g); return g; });
        camera.fov = 62;
        camera.updateProjectionMatrix();
      }
      if (world) {
        scene.remove(world);
        world.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose?.(); });
      }
      world = buildWorld(T, k);
      scene.add(world);
      camA = null;
    },

    draw(ctx, k, s) {
      if (!karts) return;
      const t = k.time;
      s.karts.forEach((kt, i) => {
        const g = karts[i];
        // A little bounce on the grass.
        g.position.set(kt.x, kt.off && Math.abs(kt.speed) > 20 ? Math.abs(Math.sin(t * 30 + i)) * 0.8 : 0, kt.y);
        g.rotation.y = -kt.a;
        g.userData.flame.visible = kt.boost > 0;
        g.userData.flame.scale.set(1, 0.8 + Math.random() * 0.5, 1);
      });

      // Chase camera behind your kart, turning a little after it.
      const you = s.karts[0];
      if (camA == null) camA = you.a;
      camA += wrapAngle(you.a - camA) * 0.12;
      const fx = Math.cos(camA), fz = Math.sin(camA);
      const cam = k.three.camera;
      const back = 34 + Math.max(0, you.speed) * 0.04;   // pull back a little at speed
      cam.position.set(you.x - fx * back, 15, you.y - fz * back);
      cam.lookAt(you.x + fx * 26, 3, you.y + fz * 26);
    },
  },
});
