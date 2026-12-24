// Shardfront drawn in 3D: the land, the units, sparks, and the camera, which is either over the battle or in a unit.
// Reads the battle (sim.js), never changes it. Every kind of thing is one InstancedMesh, so sixty units are a couple of
// dozen draws. All shapes are made here, from boxes, cones and crystals.
//
// The look is our own on purpose (the owner's rule: no picture of it may bring another game to mind): crews in
// patched white and orange, six-wheeled buggies, foes of sea-green glass round a warm core.

import { HX, HZ, PAD, ROCKS, height, firstRock } from './map.js';
import { KINDS, dirOf } from './sim.js';

let THREE = null, V = null;
const C = { white: '#ece6d8', orange: '#e8752a', dark: '#3a3f4a', grey: '#8b8f98', glass: '#3fc9b4', glassDark: '#1c7f86', glassLight: '#a5f2de', core: '#ffd27a', tire: '#23262d' };
const SKY = { top: '#4a86a8', low: '#f3dcc0' };

// The graphics levels, best first (k.quality).
export const LEVELS = [
  { name: 'Ultra', scale: 1, shadows: 2048 }, { name: 'High', scale: 1, shadows: 1024 }, { name: 'High (85%)', scale: 0.85, shadows: 1024 },
  { name: 'Medium', scale: 0.85, shadows: 0 }, { name: 'Low', scale: 0.7, shadows: 0 }, { name: 'Lowest', scale: 0.55, shadows: 0 },
];
export const PRESET = { ultra: 0, high: 1, medium: 3, low: 4 };

// ---------------------------------------------------------------- shapes

let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// One shape out of parts [geometry, colour, [x, y, z], [rx, ry, rz], [sx, sy, sz]], flat-sided, coloured by corner.
function join(parts) {
  const pos = [], col = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  for (const [geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m.compose(new THREE.Vector3(...p), q.setFromEuler(e.set(...r)), new THREE.Vector3(...s)));
    pos.push(...g.attributes.position.array);
    c.set(color);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeVertexNormals();
  return out;
}

// All face +x, feet at 0.
function shapes() {
  const box = new THREE.BoxGeometry(1, 1, 1), ball = new THREE.IcosahedronGeometry(1, 1), gem = new THREE.OctahedronGeometry(1), tube = new THREE.CylinderGeometry(1, 1, 1, 10);
  const spike = new THREE.ConeGeometry(1, 1, 5);
  return {
    soldier: join([
      [box, C.dark, [0.05, 0.35, -0.2], [0, 0, 0.12], [0.3, 0.7, 0.26]], [box, C.dark, [-0.05, 0.35, 0.2], [0, 0, -0.12], [0.3, 0.7, 0.26]],
      [box, C.orange, [0.09, 0.1, -0.2], [0, 0, 0], [0.42, 0.2, 0.3]], [box, C.orange, [0, 0.1, 0.2], [0, 0, 0], [0.42, 0.2, 0.3]],
      [box, C.white, [0, 1.02, 0], [0, 0, -0.05], [0.5, 0.66, 0.68]], [box, C.orange, [0.02, 0.86, 0], [0, 0, 0], [0.54, 0.14, 0.72]],
      [tube, C.grey, [-0.36, 1.08, -0.17], [0, 0, 0], [0.15, 0.62, 0.15]], [tube, C.orange, [-0.36, 1.08, 0.17], [0, 0, 0], [0.15, 0.62, 0.15]],
      [ball, C.white, [0.02, 1.58, 0], [0, 0, 0], [0.33, 0.31, 0.33]], [box, '#20414f', [0.24, 1.58, 0], [0, 0, 0], [0.2, 0.16, 0.44]], [box, C.orange, [-0.02, 1.88, 0], [0, 0, 0], [0.36, 0.07, 0.1]],
      [box, C.white, [0.22, 1.08, 0.42], [0, 0, -0.5], [0.52, 0.2, 0.2]], [box, C.white, [0.22, 1.08, -0.42], [0, 0, -0.5], [0.52, 0.2, 0.2]],
      [box, C.dark, [0.62, 1.04, 0.2], [0, 0, 0], [0.95, 0.15, 0.13]], [box, C.orange, [0.45, 1.14, 0.2], [0, 0, 0], [0.3, 0.1, 0.1]],
    ]),
    buggy: join([
      [box, C.white, [0.2, 1.0, 0], [0, 0, 0], [4.1, 0.46, 1.5]], [box, C.orange, [1.75, 1.12, 0], [0, 0, -0.22], [1.3, 0.34, 1.56]], [box, C.dark, [0, 0.74, 0], [0, 0, 0], [3.8, 0.22, 1.2]],
      [box, '#20414f', [0.75, 1.52, 0], [0, 0, 0.5], [0.12, 0.72, 1.3]], [box, C.dark, [0.05, 1.4, 0], [0, 0, 0], [0.9, 0.36, 1.1]],
      [box, C.orange, [-0.55, 1.75, 0.7], [0, 0, 0], [0.12, 1.1, 0.12]], [box, C.orange, [-0.55, 1.75, -0.7], [0, 0, 0], [0.12, 1.1, 0.12]], [box, C.orange, [-0.55, 2.3, 0], [0, 0, 0], [0.12, 0.12, 1.52]],
      [tube, C.grey, [-1.55, 1.5, 0.38], [0, 0, 0], [0.32, 0.62, 0.32]], [tube, C.orange, [-1.55, 1.5, -0.38], [0, 0, 0], [0.32, 0.62, 0.32]],
      [box, C.grey, [2.45, 0.92, 0], [0, 0, 0], [0.16, 0.3, 1.7]], [ball, '#fff6cf', [2.42, 1.2, 0.5], [0, 0, 0], [0.13, 0.13, 0.13]], [ball, '#fff6cf', [2.42, 1.2, -0.5], [0, 0, 0], [0.13, 0.13, 0.13]],
    ]),
    wheel: join([[tube, C.tire, [0, 0, 0], [Math.PI / 2, 0, 0], [0.56, 0.44, 0.56]], [box, C.orange, [0, 0, 0], [0, 0, 0], [0.62, 0.2, 0.48]], [box, C.white, [0, 0, 0], [0, 0, 0], [0.2, 0.62, 0.47]]]),
    gun: join([[box, C.dark, [0, 0, 0], [0, 0, 0], [0.7, 0.36, 0.42]], [tube, C.grey, [0.9, 0.04, 0], [0, 0, Math.PI / 2], [0.09, 1.4, 0.09]], [spike, C.orange, [1.75, 0.04, 0], [0, 0, -Math.PI / 2], [0.16, 0.46, 0.16]], [tube, C.orange, [-0.2, 0.05, 0], [Math.PI / 2, 0, 0], [0.25, 0.6, 0.25]]]),
    // the first-person gun, seen from behind
    hands: join([
      [box, C.dark, [0.35, 0, 0], [0, 0, 0], [0.9, 0.13, 0.11]], [box, C.white, [0.1, 0.05, 0], [0, 0, 0], [0.5, 0.12, 0.14]], [box, C.orange, [0.22, 0.13, 0], [0, 0, 0], [0.2, 0.05, 0.06]],
      [tube, C.orange, [-0.02, -0.14, 0], [0, 0, 0.2], [0.05, 0.22, 0.05]], [box, C.white, [-0.12, -0.12, 0.08], [0, 0.3, 0.5], [0.4, 0.13, 0.13]], [box, C.orange, [0.45, -0.09, -0.05], [0, 0, 0], [0.16, 0.12, 0.16]],
    ]),
    skitter: join([
      [gem, C.glass, [0.1, 0.75, 0], [0, 0, 0], [0.85, 0.34, 0.45]], [gem, C.glassLight, [-0.35, 0.98, 0], [0, 0, 0.6], [0.45, 0.22, 0.2]],
      ...[-1, 1].flatMap((z) => [-0.4, 0.1, 0.6].map((x) => [spike, C.glassDark, [x, 0.36, z * 0.62], [z * 2.5, 0, 0], [0.11, 0.95, 0.11]])),
      [spike, C.glassLight, [0.98, 0.62, 0.2], [0, 0, -1.9], [0.09, 0.5, 0.09]], [spike, C.glassLight, [0.98, 0.62, -0.2], [0, 0, -1.9], [0.09, 0.5, 0.09]],
    ]),
    lancer: join([
      [gem, C.glass, [-0.35, 2.3, 0], [0, 0, 0], [0.3, 1.45, 0.62]], [gem, C.glassLight, [-0.2, 3.1, 0], [0, 0, 0.2], [0.18, 0.8, 0.2]],
      [spike, C.glassDark, [0.55, 2.35, 0.75], [0, 0, -Math.PI / 2], [0.13, 1.7, 0.13]], [spike, C.glassDark, [0.55, 2.35, -0.75], [0, 0, -Math.PI / 2], [0.13, 1.7, 0.13]],
    ]),
    nest: join([
      ...Array.from({ length: 9 }, (_, i) => { const a = i / 9 * 6.283, h = 2.6 + (i * 37 % 10) * 0.28; return [spike, i % 3 ? C.glass : C.glassLight, [Math.cos(a) * 2.1, h * 0.42, Math.sin(a) * 2.1], [Math.sin(a) * 0.32, 0, -Math.cos(a) * 0.32], [0.62, h, 0.62]]; }),
      ...Array.from({ length: 12 }, (_, i) => { const a = i / 12 * 6.283 + 0.2; return [spike, C.glassDark, [Math.cos(a) * 3.1, 0.4, Math.sin(a) * 3.1], [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9], [0.4, 1.9, 0.4]]; }),
    ]),
    ball, gem, box,
  };
}

function canvas(w, h, paint) {
  const c = new OffscreenCanvas(w, h);
  paint(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------- the land

function land(G) {
  const g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const W = 220, D = 190, geo = new THREE.PlaneGeometry(W, D, 110, 95);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, col = [], c = new THREE.Color();
  const sand = new THREE.Color('#c9a072'), rust = new THREE.Color('#ad7450'), pale = new THREE.Color('#e0c496'), cliff = new THREE.Color('#8a5a48');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = height(x, z);
    p.setY(i, y);
    const n = Math.sin(x * 0.21 + Math.sin(z * 0.17) * 2) * Math.sin(z * 0.19 + 1) * 0.5 + 0.5;
    c.copy(sand).lerp(rust, n * 0.75).lerp(pale, Math.max(0, Math.min(1, (y - 0.7) * 0.6)));
    if (Math.max(Math.abs(x) - HX, Math.abs(z) - HZ) > 1) c.lerp(cliff, 0.8);
    c.offsetHSL(0, 0, (rand() - 0.5) * 0.035);
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, mat);
  ground.receiveShadow = true;
  g.add(ground);

  // rocks: stacked slabs, too tall to see over
  const slab = new THREE.CylinderGeometry(0.86, 1, 1, 7).toNonIndexed();
  slab.computeVertexNormals();
  const stones = [];
  ROCKS.forEach((o, i) => {
    let y = height(o.x, o.z) - 1.2, r = o.r;
    for (let j = 0; j < 3; j++) { const h = [3.4, 2.4, 1.7][j] + rand(); stones.push([o.x + (rand() - 0.5) * j * 0.7, y + h / 2, o.z + (rand() - 0.5) * j * 0.7, r, h, i + j * 0.9, ['#a5664a', '#bd7b55', '#cf9566'][j]]); y += h; r *= 0.84; }
  });
  g.add(many(slab, new THREE.MeshLambertMaterial(), stones, true));

  // plants and pebbles, for the eye only
  const fan = join([0, 1, 2, 3, 4].map((i) => [new THREE.ConeGeometry(0.16, 1, 4), i % 2 ? '#4f8f7a' : '#7cb08a', [Math.cos(i * 1.26) * 0.25, 0.42, Math.sin(i * 1.26) * 0.25], [Math.sin(i * 1.26) * 0.6, 0, -Math.cos(i * 1.26) * 0.6]]));
  const plants = [], pebbles = [];
  for (let i = 0; i < 260; i++) {
    const x = (rand() * 2 - 1) * (HX + 4), z = (rand() * 2 - 1) * (HZ + 4);
    if (ROCKS.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.5) || Math.hypot(PAD.x - x, PAD.z - z) < 7) continue;
    if (i % 3) plants.push([x, height(x, z), z, 0.7 + rand() * 0.8, 0.6 + rand() * 0.9, rand() * 6]);
    else pebbles.push([x, height(x, z), z, 0.2 + rand() * 0.45, 0.2 + rand() * 0.3, rand() * 6, '#b98a68']);
  }
  g.add(many(fan, mat, plants), many(G.gem, new THREE.MeshLambertMaterial(), pebbles));

  // the landing pad, and the crew's mast beside it
  const y = height(PAD.x, PAD.z);
  const disc = new THREE.CylinderGeometry(1, 1.06, 1, 20), cube = new THREE.BoxGeometry(1, 1, 1);
  const pad = new THREE.Mesh(join([
    [disc, C.grey, [0, 0, 0], [0, 0, 0], [5.4, 0.5, 5.4]], [disc, C.orange, [0, 0.06, 0], [0, 0, 0], [4.6, 0.5, 4.6]], [disc, '#6f747e', [0, 0.12, 0], [0, 0, 0], [4, 0.5, 4]],
    [cube, C.white, [0, 0.3, 0], [0, 0.4, 0], [3.4, 0.2, 0.7]], [cube, C.white, [0, 0.3, 0], [0, 0.4 + Math.PI / 2, 0], [3.4, 0.2, 0.7]],
    [cube, C.white, [-6.4, 1.1, -2], [0, 0.3, 0], [2, 2.2, 3.2]], [cube, C.orange, [-6.4, 1.5, -2], [0, 0.3, 0], [2.05, 0.5, 3.25]], [cube, C.dark, [-6.4, 4.4, -2], [0, 0, 0], [0.18, 5, 0.18]], [cube, C.orange, [-6.1, 6.4, -1.5], [0, 0.3, 0], [0.08, 0.9, 1.5]],
    [cube, C.orange, [-4.6, 0.7, 4.6], [0, 0.7, 0], [1.5, 1.4, 1.5]], [cube, C.white, [-6.2, 0.6, 3.6], [0, 0.2, 0], [1.3, 1.2, 1.6]],
  ]), mat);
  pad.position.set(PAD.x, y, PAD.z);
  pad.castShadow = pad.receiveShadow = true;
  g.add(pad);
  return g;
}
// items: [x, y, z, width, height, turned, colour]
function many(geo, mat, items, shadow = false) {
  const m = new THREE.InstancedMesh(geo, mat, items.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  items.forEach(([x, y, z, w, h, a, color], i) => {
    m.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, a), new THREE.Vector3(w, h, w)));
    if (color) m.setColorAt(i, c.set(color).offsetHSL(0, 0, (rand() - 0.5) * 0.05));
  });
  m.castShadow = m.receiveShadow = shadow;
  m.frustumCulled = false;
  return m;
}

function sky() {
  const geo = new THREE.SphereGeometry(320, 24, 12), top = new THREE.Color(SKY.top), low = new THREE.Color(SKY.low), col = [], p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const c = low.clone().lerp(top, Math.pow(Math.max(0, p.getY(i) / 320), 0.6)); col.push(c.r, c.g, c.b); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const g = new THREE.Group(), basic = (o) => new THREE.MeshBasicMaterial({ fog: false, depthWrite: false, ...o });
  g.add(new THREE.Mesh(geo, basic({ vertexColors: true, side: THREE.BackSide })));
  // two small moons, low over the cliffs
  for (const [x, y, z, r, color] of [[210, 95, -170, 20, '#f8ead2'], [165, 125, -215, 8, '#d9b9a0']]) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), basic({ color })); m.position.set(x, y, z); g.add(m); }
  g.renderOrder = -1;
  return g;
}

// ---------------------------------------------------------------- everything that moves

// A pool of one shape, filled anew each frame: put(...) for each, then done().
function pool(geo, mat, max, { shadow = false } = {}) {
  const m = new THREE.InstancedMesh(geo, mat, max), white = new THREE.Color(1, 1, 1);
  for (let i = 0; i < max; i++) m.setColorAt(i, white);
  m.frustumCulled = false; m.castShadow = shadow; m.count = 0;
  V.scene.add(m);
  let n = 0;
  return {
    m,
    put(matrix, color = white) { if (n >= max) return; m.setMatrixAt(n, matrix); m.setColorAt(n++, color); },
    done() { m.count = n; m.visible = n > 0; n = 0; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; },
  };
}

export function createView(k) {
  if (V) return V;
  THREE = k.three.THREE;
  const { scene, camera, renderer } = k.three;
  V = { scene, camera };
  const G = shapes();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  scene.background = new THREE.Color(SKY.low);
  scene.fog = new THREE.Fog('#ecd3b8', 75, 230);
  scene.add(new THREE.HemisphereLight('#dff0ff', '#a87a58', 1.7));
  const sun = new THREE.DirectionalLight('#fff0d4', 2.5);
  Object.assign(sun.shadow.camera, { near: 10, far: 220 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06;
  scene.add(sun, sun.target);
  const dome = sky();
  scene.add(land(G), dome);
  camera.near = 0.12; camera.far = 700;

  const lit = new THREE.MeshLambertMaterial({ vertexColors: true });
  const glass = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#0d5b58', emissiveIntensity: 0.7 });
  const glow = new THREE.MeshBasicMaterial();
  const flat = (o) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, ...o });
  const ringGeo = new THREE.RingGeometry(0.84, 1, 28).rotateX(-Math.PI / 2), discGeo = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
  const shade = canvas(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, '#000000aa'); g.addColorStop(1, '#00000000'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });
  const P = {
    soldier: pool(G.soldier, lit, 130, { shadow: true }), buggy: pool(G.buggy, lit, 40, { shadow: true }), wheel: pool(G.wheel, lit, 240, { shadow: true }), gun: pool(G.gun, lit, 40),
    skitter: pool(G.skitter, glass, 50, { shadow: true }), lancer: pool(G.lancer, glass, 40, { shadow: true }), nest: pool(G.nest, glass, 6, { shadow: true }),
    core: pool(G.ball, glow, 100), spark: pool(G.gem, glow, 260), bolt: pool(G.gem, glow, 90), tracer: pool(G.box, flat({ opacity: 0.8 }), 60),
    ring: pool(ringGeo, flat({ opacity: 0.9, depthTest: false }), 50), blob: pool(discGeo, flat({ map: shade }), 130),
  };
  P.blob.m.renderOrder = 1; P.ring.m.renderOrder = 2;
  const gun = new THREE.Mesh(G.hands, lit);
  gun.visible = false; gun.scale.setScalar(0.42);
  scene.add(gun);

  // ---- the camera: two places it can be, and how far it is from one to the other
  const at = (pos, dir) => { const m = new THREE.Matrix4().lookAt(pos, pos.clone().add(dir), new THREE.Vector3(0, 1, 0)); return { pos, q: new THREE.Quaternion().setFromRotationMatrix(m) }; };
  const TILT = 0.94;
  const over = (c) => {
    const flatd = Math.cos(TILT) * c.dist, d = new THREE.Vector3(Math.cos(c.yaw) * Math.cos(TILT), -Math.sin(TILT), Math.sin(c.yaw) * Math.cos(TILT));
    return at(new THREE.Vector3(c.x - Math.cos(c.yaw) * flatd, Math.sin(TILT) * c.dist, c.z - Math.sin(c.yaw) * flatd), d);
  };
  // Where the eye of someone in u is; for a buggy it is behind it, nearer when a rock is in the way.
  V.eye = (u, yaw, pitch) => {
    const K = KINDS[u.kind], d = dirOf(yaw, pitch);
    if (!K.bolt) return { x: u.x, y: u.y + 1.72, z: u.z, back: 0 };
    const far = 8.5, t = firstRock(u.x, u.z, u.x - d.x * far, u.z - d.z * far, 0.5), back = far * Math.max(0.35, t);
    const e = { x: u.x - d.x * back, y: u.y + 3.4 - d.y * back, z: u.z - d.z * back, back };
    e.y = Math.max(e.y, height(e.x, e.z) + 0.7);
    return e;
  };

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YZX'), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  const put = (into, x, y, z, ry = 0, rz = 0, rx = 0, sx = 1, sy = sx, sz = sx, color) => into.put(m4.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), sc.set(sx, sy, sz)), color);
  const HURT = new THREE.Color(2.2, 1.7, 1.5), SEL = new THREE.Color('#ffffff'), FOE = new THREE.Color('#ff7a4d'), LEAD = new THREE.Color('#ffd34d');
  const warm = new THREE.Color(C.core), teal = new THREE.Color('#7df0dc'), orange = new THREE.Color('#ffb066'), dustCol = new THREE.Color('#d9b48a');

  // ---- sparks and lines, set off by what happened (news)
  let sparks = [], lines = [], marks = [];
  const spark = (x, y, z, n, color, speed = 6, size = 0.2, life = 0.5) => { for (let i = 0; i < n && sparks.length < 250; i++) { const a = Math.random() * 6.28, up = Math.random() * speed; sparks.push({ x, y, z, vx: Math.cos(a) * speed * Math.random(), vy: up, vz: Math.sin(a) * speed * Math.random(), size: size * (0.6 + Math.random() * 0.8), life, t: life, color }); } };
  let kick = 0;
  V.news = (n, me) => {
    if (n.what === 'shot') { if (lines.length < 55) lines.push({ from: n.by === me && me ? V.muzzle || n.from : n.from, to: n.to, t: 0.07 }); if (n.by === me && me) kick = 1; }
    else if (n.what === 'launch') { spark(n.from.x, n.from.y, n.from.z, 2, n.side ? teal : orange, 2, 0.16, 0.2); if (n.by === me && me) kick = 1; }
    else if (n.what === 'burst') spark(n.at.x, n.at.y, n.at.z, 5, n.side ? teal : orange, 5, 0.2, 0.35);
    else if (n.what === 'hit') {
      spark(n.at.x, n.at.y, n.at.z, n.core ? 6 : 2, n.core ? warm : n.side ? teal : orange, 5, 0.14, 0.35);
      if (n.dead) spark(n.at.x, n.at.y, n.at.z, n.kind === 'nest' ? 70 : 16, n.side ? teal : orange, n.kind === 'nest' ? 15 : 8, n.kind === 'nest' ? 0.6 : 0.32, n.kind === 'nest' ? 1.5 : 0.8);
    } else if (n.what === 'help') spark(PAD.x, height(PAD.x, PAD.z) + 1, PAD.z, 20, orange, 7, 0.25, 0.7);
  };
  V.mark = (x, z, foe) => marks.push({ x, z, t: 0.6, foe });
  V.dust = (u, n) => spark(u.x - Math.cos(u.a) * 1.8, u.y + 0.2, u.z - Math.sin(u.a) * 1.8, n, dustCol, 2.6, 0.3, 0.6);
  V.clear = () => { sparks = []; lines = []; marks = []; };

  let level = null;
  V.setLevel = (l) => {
    if (l === level) return;
    level = l; k.renderScale = l.scale;
    sun.castShadow = !!l.shadows;
    if (l.shadows && sun.shadow.mapSize.x !== l.shadows) { sun.shadow.mapSize.set(l.shadows, l.shadows); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  };

  const seen = new Map();          // unit -> what only the eye keeps of it: wheels' turn, lean, height on its springs
  // s: { S, cam, blend (0 over the battle … 1 in the unit), eye, yaw, pitch, me: the unit you're in, sel: Set, dt }
  V.draw = (s) => {
    const { S, dt } = s, t = k.time;
    const A = over(s.cam), B = s.eye ? at(new THREE.Vector3(s.eye.x, s.eye.y, s.eye.z), new THREE.Vector3(...Object.values(dirOf(s.yaw, s.pitch)))) : A;
    const f = s.blend * s.blend * (3 - 2 * s.blend);
    camera.position.lerpVectors(A.pos, B.pos, f);
    camera.quaternion.slerpQuaternions(A.q, B.q, f);
    const fov = 52 + f * (s.me?.kind === 'buggy' ? 14 + Math.hypot(s.me.vx || 0, s.me.vz || 0) * 0.35 : 18);
    if (Math.abs(camera.fov - fov) > 0.02) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    dome.position.copy(camera.position);
    const near = s.me && s.blend > 0.5 ? s.me : s.cam, wide = s.me && s.blend > 0.5 ? 34 : s.cam.dist * 1.05 + 6, sh = sun.shadow.camera;
    sun.target.position.set(near.x, 0, near.z); sun.position.set(near.x - 45, 80, near.z + 38);
    if (Math.abs(sh.right - wide) > 0.5) { sh.left = sh.bottom = -wide; sh.right = sh.top = wide; sh.updateProjectionMatrix(); }

    for (const u of S.units) {
      const K = KINDS[u.kind], mineNow = s.me === u && s.blend > 0.85, hurt = u.hurt > 0 ? HURT : undefined;
      let w = seen.get(u.id);
      if (!w) seen.set(u.id, w = { roll: 0, step: Math.random() * 6, pitch: 0, lean: 0, a: u.a, gun: u.a });
      w.on = t;
      const v2 = Math.hypot(u.vx || 0, u.vz || 0);
      w.step += v2 * dt * 1.7;
      if (!level?.shadows && !mineNow) put(P.blob, u.x, height(u.x, u.z) + 0.09, u.z, 0, 0, 0, K.r * 1.25);
      if (s.sel.has(u.id) && s.blend < 0.5) put(P.ring, u.x, u.y + 0.15, u.z, 0, 0, 0, K.r + 0.5, 1, K.r + 0.5, SEL);
      if (s.me && u.order?.do === 'follow' && u.order.who === s.me.id) put(P.ring, u.x, u.y + 0.15, u.z, 0, 0, 0, 0.6, 1, 0.6, LEAD);
      if (u.kind === 'rifle') {
        const n = Math.max(1, Math.ceil(u.hp / K.hp * 3)), ca = Math.cos(u.a), sa = Math.sin(u.a), look = u.face ?? u.a;
        for (let i = mineNow ? 1 : 0; i < n; i++) {
          const ox = i ? -1.1 : 0, oz = i ? (i === 1 ? 1.05 : -1.05) : 0, x = u.x + ca * ox - sa * oz, z = u.z + sa * ox + ca * oz, st = w.step + i * 2;
          const run = Math.min(1, v2 / 3);
          put(P.soldier, x, height(x, z) + (u.by ? u.y - height(u.x, u.z) : 0) * (i ? 0 : 1) + Math.abs(Math.sin(st)) * 0.16 * run, z, -look, -0.12 * run, Math.sin(st) * 0.09 * run, 1, 1, 1, hurt);
        }
      } else if (u.kind === 'buggy') {
        // sits on its wheels: nose and side from the ground under it, smoothed (springs)
        const c = Math.cos(u.a), n = Math.sin(u.a), h = (f2, s2) => height(u.x + c * f2 - n * s2, u.z + n * f2 + c * s2), air = u.y - height(u.x, u.z) > 0.25;
        const nose = air ? Math.max(-0.35, Math.min(0.35, (u.vy || 0) * 0.04)) : Math.atan2(h(1.8, 0) - h(-1.8, 0), 3.6), side = air ? 0 : Math.atan2(h(0, 0.9) - h(0, -0.9), 1.8);
        const soft = 1 - Math.exp(-dt * 11), da = Math.atan2(Math.sin(u.a - w.a), Math.cos(u.a - w.a));
        w.pitch += (nose - w.pitch) * soft; w.lean += (-side + (dt ? da / dt : 0) * Math.min(0.05, v2 * 0.004) - w.lean) * soft; w.a = u.a;
        w.roll -= (u.vx * c + u.vz * n || 0) * dt / 0.56;
        const aim = u.aim ?? u.face ?? u.a; w.gun += Math.atan2(Math.sin(aim - w.gun), Math.cos(aim - w.gun)) * (1 - Math.exp(-dt * 14));
        put(P.buggy, u.x, u.y + 0.05, u.z, -u.a, w.pitch, w.lean, 1, 1, 1, hurt);
        for (const f2 of [1.5, 0, -1.5]) for (const s2 of [0.95, -0.95]) {
          const x = u.x + c * f2 - n * s2, z = u.z + n * f2 + c * s2;
          put(P.wheel, x, Math.max(air ? -99 : height(x, z), u.y + f2 * Math.sin(w.pitch) - 0.25) + 0.56, z, -u.a + (f2 > 1 ? -Math.max(-0.4, Math.min(0.4, da * 12)) : 0), w.roll, 0, 1, 1, 1, hurt);
        }
        put(P.gun, u.x - c * 0.75, u.y + 2.55, u.z - n * 0.75, -w.gun, mineNow ? s.pitch * 0.8 : 0, 0, 1, 1, 1, hurt);
      } else if (u.kind === 'skitter') {
        put(P.skitter, u.x, u.y + Math.abs(Math.sin(w.step * 1.6)) * 0.2, u.z, -u.a, 0, Math.sin(w.step * 1.6) * 0.14, 1, 1, 1, hurt);
        put(P.core, u.x + Math.cos(u.a) * 0.25, u.y + 1.02, u.z + Math.sin(u.a) * 0.25, 0, 0, 0, 0.24, 0.24, 0.24, warm);
      } else if (u.kind === 'lancer') {
        const y = u.y + Math.sin(t * 2 + u.id) * 0.18;
        put(P.lancer, u.x, y, u.z, -(u.face ?? u.a), 0, 0, 1, 1, 1, hurt);
        put(P.core, u.x + Math.cos(u.face ?? u.a) * 0.15, y + 2.3, u.z + Math.sin(u.face ?? u.a) * 0.15, 0, 0, 0, u.cool < 0.35 ? 0.42 : 0.3, undefined, undefined, warm);
      } else {
        put(P.nest, u.x, u.y - 0.2, u.z, u.id, 0, 0, 1, 1, 1, hurt);
        put(P.core, u.x, u.y + 3 + Math.sin(t * 1.5 + u.id) * 0.15, u.z, t, 0, 0, 0.85 + Math.sin(t * 4) * 0.06, undefined, undefined, warm);
      }
    }
    if (seen.size > S.units.length + 30) for (const [id, w] of seen) if (w.on !== t) seen.delete(id);

    for (const b of S.bolts) put(P.bolt, b.x, b.y, b.z, -Math.atan2(b.vz, b.vx), Math.atan2(b.vy, Math.hypot(b.vx, b.vz)), 0, b.side ? 0.6 : 0.9, b.side ? 0.26 : 0.09, b.side ? 0.26 : 0.09, b.side ? teal : orange);
    lines = lines.filter((l) => (l.t -= dt) > 0);
    for (const { from: a, to: b } of lines) { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dz); put(P.tracer, a.x + dx / 2, a.y + dy / 2, a.z + dz / 2, -Math.atan2(dz, dx), Math.atan2(dy, d), 0, Math.hypot(d, dy), 0.045, 0.045, orange); }
    sparks = sparks.filter((p) => (p.t -= dt) > 0);
    for (const p of sparks) { p.vy -= 14 * dt; p.x += p.vx * dt; p.y = Math.max(p.y + p.vy * dt, height(p.x, p.z) + 0.05); p.z += p.vz * dt; put(P.spark, p.x, p.y, p.z, p.t * 9, p.t * 7, 0, p.size * p.t / p.life * Math.min(1, camera.position.distanceTo(p) / 9), undefined, undefined, p.color); }
    marks = marks.filter((p) => (p.t -= dt) > 0);
    for (const p of marks) { const r = 0.8 + p.t * 4; put(P.ring, p.x, height(p.x, p.z) + 0.2, p.z, 0, 0, 0, r, 1, r, p.foe ? FOE : teal); }
    for (const p of Object.values(P)) p.done();

    // the gun in your hands
    kick = Math.max(0, kick - dt * 9);
    gun.visible = s.me?.kind === 'rifle' && s.blend > 0.97;
    if (gun.visible) {
      const run = Math.min(1, Math.hypot(s.me.vx, s.me.vz) / 5), st = seen.get(s.me.id)?.step || 0;
      gun.quaternion.copy(camera.quaternion).multiply(q.setFromEuler(e.set(0, Math.PI / 2 + 0.05, 0.02 + kick * 0.04)));
      gun.position.set(0.22 + Math.sin(st) * 0.01 * run, -0.2 + Math.abs(Math.cos(st)) * 0.012 * run, -0.5 + kick * 0.04).applyQuaternion(camera.quaternion).add(camera.position);
      V.muzzle = v.set(0.21, -0.18, -0.95).applyQuaternion(camera.quaternion).add(camera.position).clone();
    } else V.muzzle = null;
  };

  // ---- between the game's 320 x 225 and the world
  V.onScreen = (x, y, z) => { v.set(x, y, z).project(camera); return v.z > 1 || v.z < -1 ? null : { x: k.view.x + (v.x + 1) / 2 * k.view.w, y: k.view.y + (1 - v.y) / 2 * k.view.h }; };
  V.ground = (px, py) => {
    v.set((px - k.view.x) / k.view.w * 2 - 1, 1 - (py - k.view.y) / k.view.h * 2, 0.5).unproject(camera).sub(camera.position).normalize();
    if (v.y > -0.05) return null;
    let y = 0, x = 0, z = 0;
    for (let i = 0; i < 4; i++) { const d = (camera.position.y - y) / -v.y; x = camera.position.x + v.x * d; z = camera.position.z + v.z * d; y = Math.min(3, height(x, z)); }
    return { x: Math.max(-HX, Math.min(HX, x)), z: Math.max(-HZ, Math.min(HZ, z)) };
  };
  return V;
}
