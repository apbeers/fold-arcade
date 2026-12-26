// Shardfront drawn in 3D: the land, the units, sparks, and the camera, which is either over the battle or in a unit.
// Reads the battle (sim.js), never changes it. Every kind of piece is one InstancedMesh, so sixty units are a few dozen
// draws. The models and what they are made of come from art.js, a moment after the land.
//
// The look is our own on purpose (the owner's rule: no picture of it may bring another game to mind): crews in
// patched white and orange, six-wheeled buggies, foes of sea-green glass round a warm core.

import { HX, HZ, PAD, ROCKS, height, firstRock } from './map.js';
import { KINDS, dirOf } from './sim.js';
import { closeStone, groundMaterial, loadArt } from './art.js';

let THREE = null, V = null;
const HAZE = '#e3c6a6', NEAR = 15;       // NEAR: metres from the eye that a model has all its triangles

// The graphics levels, best first (k.quality).
// fx: 2 glow and shade in corners, 1 glow, 0 the plain picture.
export const LEVELS = [
  { name: 'Ultra', scale: 1, shadows: 2048, fx: 2 }, { name: 'High', scale: 1, shadows: 2048, fx: 1 }, { name: 'High (80%)', scale: 0.8, shadows: 1024, fx: 1 },
  { name: 'Medium', scale: 0.8, shadows: 1024, fx: 0 }, { name: 'Low', scale: 0.7, shadows: 0, fx: 0 }, { name: 'Lowest', scale: 0.55, shadows: 0, fx: 0 },
];
export const PRESET = { ultra: 0, high: 1, medium: 3, low: 4 };

// ---------------------------------------------------------------- the land

let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function soft(size, paint) {        // a soft round picture
  const c = new OffscreenCanvas(size, size);
  paint(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function land(art) {
  const g = new THREE.Group();
  const W = 240, D = 210, geo = new THREE.PlaneGeometry(W, D, 160, 140);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, col = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = height(x, z);
    p.setY(i, y);
    // shade where a rock or the pad meets the ground, paler on the mounds, redder in patches
    let d = 1;
    for (const o of ROCKS) d = Math.min(d, 0.5 + 0.5 * Math.min(1, Math.max(0, (Math.hypot(o.x - x, o.z - z) - o.r * 0.9) / 1.6)));
    const n = Math.sin(x * 0.21 + Math.sin(z * 0.17) * 2) * Math.sin(z * 0.19 + 1) * 0.5 + 0.5, up = Math.max(0, Math.min(1, (y - 0.7) * 0.5));
    col.push(d * (1.02 + up * 0.12), d * (1 - n * 0.14 + up * 0.12), d * (1 - n * 0.24 + up * 0.1));
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, groundMaterial(THREE, art.land));
  ground.receiveShadow = true;
  g.add(ground);

  // rocks, too tall to see over: three kinds, turned each its own way, with a smaller one leaning on some
  closeStone(THREE, art.mats.rocks, art.land);
  const stones = [[], [], []], cliffs = [[], [], []];
  ROCKS.forEach((o, i) => { stones[i % 3].push([o.x, height(o.x, o.z) - 0.4, o.z, o.r, Math.max(o.r, 4.2), i * 1.9]); });
  for (let i = 0; i < 70; i++) {       // and a ring of them along the cliffs
    const a = i / 70 * 6.283, x = Math.max(-1, Math.min(1, Math.cos(a) * 1.35)) * (HX + 7 + rand() * 9), z = Math.max(-1, Math.min(1, Math.sin(a) * 1.35)) * (HZ + 7 + rand() * 9);
    cliffs[i % 3].push([x, height(x, z) - 2, z, 3 + rand() * 5, 3 + rand() * 7, i]);
  }
  stones.forEach((list, i) => g.add(many(art.shapes[`rocks.rock${i}`], art.mats.rocks, list, true)));

  cliffs.forEach((list, i) => g.add(many(art.shapes[`rocks.rock${i}-low`], art.mats.rocks, list, true)));

  // dry grass and loose stones, for the eye only
  const blade = [], bcol = [], bn = [];
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4, r = 0.05 + (i % 5) * 0.035, lean = 0.12 + (i % 4) * 0.11, h = 0.45 + (i * 7 % 5) * 0.13, w = 0.022, x = Math.cos(a) * r, z = Math.sin(a) * r, sx = -Math.sin(a) * w, sz = Math.cos(a) * w;
    blade.push(x - sx, 0, z - sz, x + sx, 0, z + sz, x + Math.cos(a) * lean, h, z + Math.sin(a) * lean);
    bcol.push(0.16, 0.15, 0.07, 0.16, 0.15, 0.07, 0.62, 0.55, 0.27); bn.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
  }
  const tuft = new THREE.BufferGeometry();
  tuft.setAttribute('position', new THREE.Float32BufferAttribute(blade, 3)); tuft.setAttribute('color', new THREE.Float32BufferAttribute(bcol, 3)); tuft.setAttribute('normal', new THREE.Float32BufferAttribute(bn, 3));
  const grass = new THREE.MeshStandardNodeMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 });
  const { positionLocal, positionWorld, time, vec3 } = THREE.TSL;
  grass.positionNode = positionLocal.add(vec3(time.mul(1.6).add(positionWorld.x.mul(0.5)).sin().mul(positionLocal.y).mul(positionLocal.y).mul(0.12), 0, 0));
  const tufts = [], pebbles = [];
  for (let i = 0; i < 900; i++) {
    const c = i % 9 ? tufts[tufts.length - 1] : null;         // in clumps
    const x = c ? c[0] + (rand() - 0.5) * 2.4 : (rand() * 2 - 1) * (HX + 3), z = c ? c[2] + (rand() - 0.5) * 2.4 : (rand() * 2 - 1) * (HZ + 3);
    if (ROCKS.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.2) || Math.hypot(PAD.x - x, PAD.z - z) < 7.5) { if (!tufts.length) tufts.push([HX, 0, HZ, 0.1, 0.1, 0]); continue; }
    if (i % 5) tufts.push([x, height(x, z) - 0.03, z, 0.8 + rand() * 1.1, 0.7 + rand() * 0.8, rand() * 6]);
    else pebbles.push([x, height(x, z) - 0.05, z, 0.12 + rand() ** 3 * 0.75, 0.12 + rand() ** 3 * 0.5, rand() * 6]);
  }
  g.add(many(tuft, grass, tufts), many(new THREE.DodecahedronGeometry(1), new THREE.MeshStandardNodeMaterial({ color: '#8d5f45', roughness: 0.95 }), pebbles));

  const pad = new THREE.Mesh(art.shapes['base.body'], art.mats.base);
  pad.position.set(PAD.x, height(PAD.x, PAD.z), PAD.z);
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

// ---------------------------------------------------------------- everything that moves

// A pool of one shape, filled anew each frame: put(...) for each, then done().
function pool(geo, mat, max, { shadow = false } = {}) {
  const m = new THREE.InstancedMesh(geo, mat, max), white = new THREE.Color(1, 1, 1);
  for (let i = 0; i < max; i++) m.setColorAt(i, white);
  m.frustumCulled = false; m.castShadow = m.receiveShadow = shadow; m.count = 0; m.visible = false;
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
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.35;
  scene.background = new THREE.Color(HAZE);
  scene.fog = new THREE.Fog(HAZE, 45, 330);
  const sun = new THREE.DirectionalLight('#ffe3bd', 4.6);
  Object.assign(sun.shadow.camera, { near: 10, far: 220 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
  const flash = new THREE.PointLight('#ffb066', 0, 14);       // of the gun you hold (always there: a new light means new shaders)
  scene.add(sun, sun.target, flash);
  camera.near = 0.08; camera.far = 700;

  const flat = (o) => new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, ...o }), glow = flat({ transparent: false, depthWrite: true });
  // a core: nearly white where you look into it, deep orange at its rim
  const hot = new THREE.MeshBasicNodeMaterial(), { color, mix: blend, normalView: nv, positionViewDirection: toEye, time: now } = THREE.TSL;
  hot.colorNode = blend(color('#d63a00').mul(1.1), color('#ffb428').mul(1.7), nv.dot(toEye).max(0).pow(2.2).mul(now.mul(3).sin().mul(0.08).add(0.92)));
  const gem = new THREE.OctahedronGeometry(1), box = new THREE.BoxGeometry(1, 1, 1), card = new THREE.PlaneGeometry(1, 1);
  const ringGeo = new THREE.RingGeometry(0.9, 1, 40).rotateX(-Math.PI / 2), discGeo = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
  const round = (a, b) => (c) => { const g = c.createRadialGradient(32, 32, 1, 32, 32, 32); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(0, 0, 64, 64); };
  const P = {
    core: pool(new THREE.IcosahedronGeometry(1, 3), hot, 100), spark: pool(gem, glow, 260), bolt: pool(gem, glow, 90), tracer: pool(box, flat({ opacity: 0.85, blending: THREE.AdditiveBlending }), 60),
    ring: pool(ringGeo, flat({ opacity: 0.9, depthTest: false }), 50), blob: pool(discGeo, flat({ map: soft(64, round('#000000aa', '#00000000')) }), 130),
    puff: pool(card, flat({ map: soft(64, round('#ffffff88', '#ffffff00')), opacity: 0.55 }), 160), halo: pool(card, flat({ map: soft(64, round('#ffffffcc', '#ffffff00')), opacity: 0.38, blending: THREE.AdditiveBlending }), 160),
  };
  P.blob.m.renderOrder = 1; P.ring.m.renderOrder = 2; P.puff.m.renderOrder = 3; P.halo.m.renderOrder = 4;

  // The models: [pool, piece, how many at most]. `near` pools have all their triangles, the others few.
  let gun = null;
  V.ready = loadArt(k.three).then((art) => {
    const { shapes: G, mats: M } = art, solid = { shadow: true };
    for (const [name, model, list] of [
      ['body', 'trooper', 130], ['thigh', 'trooper', 260], ['shin', 'trooper', 260], ['buggy', 'buggy.body', 40], ['wheel', 'buggy', 240], ['gun', 'buggy', 40]]) {
      const [m, piece] = model.includes('.') ? model.split('.') : [model, name];
      P[name] = pool(G[`${m}.${piece}-low`], M[m], list, solid); P[`${name}Near`] = pool(G[`${m}.${piece}`], M[m], Math.ceil(list / 5), solid);
    }
    for (const [name, model, max] of [['skitter', 'skitter.body', 50], ['skitThigh', 'skitter.thigh', 300], ['claw', 'skitter.claw', 300], ['lancer', 'lancer.body', 40], ['lance', 'lancer.lance', 80], ['splinter', 'lancer.splinter', 200], ['nest', 'nest.body', 6]]) P[name] = pool(G[model], M[model.split('.')[0]], max, solid);
    gun = new THREE.Mesh(G['gunview.body'], M.gunview);
    gun.visible = false; gun.scale.setScalar(0.5); scene.add(gun);
    scene.environment = new THREE.PMREMGenerator(renderer).fromEquirectangular(art.sky).texture; scene.environmentIntensity = 0.85;
    scene.background = art.sky; scene.backgroundIntensity = 1.1;
    scene.add(land(art));
    V.loaded = true;
  }).catch((e) => { console.error('Shardfront art', e); V.failed = true; });

  // ---- over the picture: light that glows, shade in corners, darker edges
  const { pass, vec3, vec4, screenUV, mrt, output, normalView, float } = THREE.TSL, pipes = {};
  const pipe = (fx) => {
    if (pipes[fx]) return pipes[fx];
    const sc = pass(scene, camera), line = new THREE.RenderPipeline(renderer);
    if (fx > 1) sc.setMRT(mrt({ output, normal: normalView }));
    let c = sc.getTextureNode('output').rgb;
    if (fx > 1) { const dark = THREE.ao(sc.getTextureNode('depth'), sc.getTextureNode('normal'), camera); dark.resolutionScale = 0.5; dark.radius.value = 0.9; c = c.mul(dark.getTextureNode().r); }
    c = c.add(THREE.bloom(sc.getTextureNode('output'), 0.32, 0.55, 1.6).rgb);
    const edge = screenUV.sub(0.5).length().smoothstep(0.35, 0.95).mul(0.38).oneMinus();
    line.outputNode = vec4(c.mul(vec3(1.03, 1, 0.97)).mul(edge), float(1));
    return (pipes[fx] = line);
  };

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
  const warm = new THREE.Color('#ff9a2e').multiplyScalar(1.9), amber = new THREE.Color('#c86a1c'), sea = new THREE.Color('#1f9e8c'), teal = new THREE.Color('#5ff0d6').multiplyScalar(2.2), orange = new THREE.Color('#ff9a45').multiplyScalar(2.6), dustCol = new THREE.Color('#c79c72'), smoke = new THREE.Color('#5c5048');
  const face = (into, x, y, z, size, color) => into.put(m4.compose(v.set(x, y, z), camera.quaternion, sc.set(size, size, size)), color);
  let puffs = [];
  const puff = (x, y, z, n, color, size = 1, life = 1.2, speed = 1.2) => { for (let i = 0; i < n && puffs.length < 150; i++) puffs.push({ x, y, z, vx: (Math.random() - 0.5) * speed * 2, vy: Math.random() * speed, vz: (Math.random() - 0.5) * speed * 2, size: size * (0.7 + Math.random() * 0.6), life, t: life, color }); };
  // a piece hung from another: at, turned, from its parent's matrix
  const M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), M3 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
  const hang = (out, parent, x, y, z, ry, rz, rx) => { out.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), one); return parent ? out.premultiply(parent) : out; };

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
      if (n.dead) puff(n.at.x, n.at.y, n.at.z, n.kind === 'nest' ? 26 : 5, n.side ? teal : smoke, n.kind === 'nest' ? 4 : 1.6, n.kind === 'nest' ? 2.2 : 1.1, n.kind === 'nest' ? 5 : 1.8);
      if (n.dead) spark(n.at.x, n.at.y, n.at.z, n.kind === 'nest' ? 70 : 16, n.side ? teal : orange, n.kind === 'nest' ? 15 : 8, n.kind === 'nest' ? 0.6 : 0.32, n.kind === 'nest' ? 1.5 : 0.8);
    } else if (n.what === 'help') spark(PAD.x, height(PAD.x, PAD.z) + 1, PAD.z, 20, orange, 7, 0.25, 0.7);
  };
  V.mark = (x, z, foe) => marks.push({ x, z, t: 0.6, foe });
  V.dust = (u, n) => puff(u.x - Math.cos(u.a) * 2.2, u.y + 0.4, u.z - Math.sin(u.a) * 2.2, n, dustCol, 1.5, 1.3, 1.1);
  V.clear = () => { sparks = []; lines = []; marks = []; puffs = []; };

  let level = null;
  V.setLevel = (l) => {
    if (l === level) return;
    level = l; k.renderScale = l.scale;
    k.three.render = l.fx ? () => pipe(l.fx).render() : null;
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
    const near = s.me && s.blend > 0.5 ? s.me : s.cam, wide = s.me && s.blend > 0.5 ? 34 : s.cam.dist * 1.05 + 6, sh = sun.shadow.camera;
    sun.target.position.set(near.x, 0, near.z); sun.position.set(near.x - 45, 80, near.z + 38);
    if (Math.abs(sh.right - wide) > 0.5) { sh.left = sh.bottom = -wide; sh.right = sh.top = wide; sh.updateProjectionMatrix(); }

    if (V.loaded) for (const u of S.units) {
      const K = KINDS[u.kind], close = camera.position.distanceTo(v.set(u.x, u.y, u.z)) < NEAR, mineNow = s.me === u && s.blend > 0.85, hurt = u.hurt > 0 ? HURT : undefined;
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
const up = height(x, z) + (u.by ? u.y - height(u.x, u.z) : 0) * (i ? 0 : 1) + Math.abs(Math.cos(st)) * 0.05 * run;
          hang(M1, null, x, up + 0.93 - run * 0.05, z, -look, 0, 0);
          (close ? P.bodyNear : P.body).put(hang(M2, M1, 0, 0, 0, Math.sin(st) * 0.1 * run, -0.05 - 0.15 * run + Math.sin(t * 1.7 + i) * 0.012, 0), hurt);
          const way = Math.cos(Math.atan2(u.vz || 0, u.vx || 0) - look) < -0.3 ? -1 : 1;       // (walking backwards)
          for (const side of [1, -1]) {
            const sw = Math.sin(st) * side * way * run, back = Math.max(0, -Math.cos(st) * side) * run;
            hang(M2, M1, 0, 0, side * 0.1, side * -0.12 * (1 - run), sw * 0.62 + 0.1 + (side > 0 ? 0.1 : -0.12) * (1 - run), side * -0.05);
            (close ? P.thighNear : P.thigh).put(M2, hurt);
            (close ? P.shinNear : P.shin).put(hang(M3, M2, 0, -0.43, 0, 0, -0.12 - back * 1.15, 0), hurt);
          }
        }
      } else if (u.kind === 'buggy') {
        // sits on its wheels: nose and side from the ground under it, smoothed (springs)
        const c = Math.cos(u.a), n = Math.sin(u.a), h = (f2, s2) => height(u.x + c * f2 - n * s2, u.z + n * f2 + c * s2), air = u.y - height(u.x, u.z) > 0.25;
        const nose = air ? Math.max(-0.35, Math.min(0.35, (u.vy || 0) * 0.04)) : Math.atan2(h(1.8, 0) - h(-1.8, 0), 3.6), side = air ? 0 : Math.atan2(h(0, 0.9) - h(0, -0.9), 1.8);
        const soft = 1 - Math.exp(-dt * 11), da = Math.atan2(Math.sin(u.a - w.a), Math.cos(u.a - w.a));
        w.pitch += (nose - w.pitch) * soft; w.lean += (-side + (dt ? da / dt : 0) * Math.min(0.05, v2 * 0.004) - w.lean) * soft; w.a = u.a;
        w.roll -= (u.vx * c + u.vz * n || 0) * dt / 0.56;
        const aim = u.aim ?? u.face ?? u.a; w.gun += Math.atan2(Math.sin(aim - w.gun), Math.cos(aim - w.gun)) * (1 - Math.exp(-dt * 14));
        const B2 = close ? [P.buggyNear, P.wheelNear, P.gunNear] : [P.buggy, P.wheel, P.gun];
        put(B2[0], u.x, u.y + 0.05, u.z, -u.a, w.pitch, w.lean, 1, 1, 1, hurt);
        for (const f2 of [1.5, 0, -1.5]) for (const s2 of [0.95, -0.95]) {
          const x = u.x + c * f2 - n * s2, z = u.z + n * f2 + c * s2;
          put(B2[1], x, Math.max(air ? -99 : height(x, z), u.y + f2 * Math.sin(w.pitch) - 0.25) + 0.56, z, -u.a + (f2 > 1 ? -Math.max(-0.4, Math.min(0.4, da * 12)) : 0), w.roll, 0, 1, 1, 1, hurt);
        }
        put(B2[2], u.x - c * 0.75, u.y + 2.4, u.z - n * 0.75, -w.gun, mineNow ? s.pitch * 0.8 : 0, 0, 1, 1, 1, hurt);
      } else if (u.kind === 'skitter') {
const st = w.step * 1.6, y = u.y + 0.8 + Math.sin(st * 2) * 0.05;
        P.skitter.put(hang(M1, null, u.x, y, u.z, -u.a, Math.sin(st) * 0.05, Math.sin(st * 2) * 0.06), hurt);
        for (const side of [1, -1]) for (let i = 0; i < 3; i++) {       // three legs at a time
          const go = st + ((i + (side > 0 ? 0 : 1)) % 2) * Math.PI, out = (i - 1) * 0.6 + Math.sin(go) * 0.32, lift = Math.max(0, Math.cos(go)) * 0.35 * Math.min(1, v2 / 2);
          P.skitThigh.put(hang(M2, M1, 0.35 - i * 0.35, 0, side * 0.2, side < 0 ? -out : Math.PI + out, 0, lift), hurt);
          P.claw.put(hang(M3, M2, 0, 0.36, -0.5, 0, 0, -lift * 0.6), hurt);
        }
        put(P.core, u.x + Math.cos(u.a) * 0.25, u.y + 1.02, u.z + Math.sin(u.a) * 0.25, 0, 0, 0, 0.2, 0.2, 0.2, undefined); face(P.halo, u.x + Math.cos(u.a) * 0.4, u.y + 1.05, u.z + Math.sin(u.a) * 0.4, 1.1, amber);
      } else if (u.kind === 'lancer') {
        const y = u.y + Math.sin(t * 2 + u.id) * 0.18;
const look = u.face ?? u.a, ready = Math.max(0, 1 - u.cool / 0.5);
        P.lancer.put(hang(M1, null, u.x, y + 2.3, u.z, -look, -Math.min(0.2, v2 * 0.04), Math.sin(t * 1.3 + u.id) * 0.04), hurt);
        for (const side of [1, -1]) P.lance.put(hang(M2, M1, 0.45 - ready * 0.35, Math.sin(t * 2.2 + side) * 0.07, side * (0.75 - ready * 0.2), side * ready * 0.12, 0, t * side), hurt);
        for (let i = 0; i < 4; i++) { const a = t * 0.9 + i * 1.571 + u.id; P.splinter.put(hang(M2, M1, Math.cos(a) * 0.95, Math.sin(t * 1.4 + i * 2) * 0.5, Math.sin(a) * 0.95, a, 0.3, 0.2), hurt); }
        put(P.core, u.x + Math.cos(u.face ?? u.a) * 0.15, y + 2.3, u.z + Math.sin(u.face ?? u.a) * 0.15, 0, 0, 0, u.cool < 0.35 ? 0.42 : 0.3, undefined, undefined, undefined); face(P.halo, u.x + Math.cos(look) * 0.5, y + 2.3, u.z + Math.sin(look) * 0.5, 1.7 + ready, amber);
      } else {
        face(P.halo, u.x, u.y + 3, u.z, 5 + Math.sin(t * 4) * 0.5, amber);
        put(P.nest, u.x, u.y - 0.1, u.z, u.id, 0, 0, 1, 1, 1, hurt);
        put(P.core, u.x, u.y + 3 + Math.sin(t * 1.5 + u.id) * 0.15, u.z, t, 0, 0, 0.85 + Math.sin(t * 4) * 0.06, undefined, undefined, undefined);
      }
    }
    if (seen.size > S.units.length + 30) for (const [id, w] of seen) if (w.on !== t) seen.delete(id);

    for (const b of S.bolts) put(P.bolt, b.x, b.y, b.z, -Math.atan2(b.vz, b.vx), Math.atan2(b.vy, Math.hypot(b.vx, b.vz)), 0, b.side ? 0.6 : 0.9, b.side ? 0.26 : 0.09, b.side ? 0.26 : 0.09, b.side ? teal : orange);
    lines = lines.filter((l) => (l.t -= dt) > 0);
    for (const { from: a, to: b } of lines) { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dz); put(P.tracer, a.x + dx / 2, a.y + dy / 2, a.z + dz / 2, -Math.atan2(dz, dx), Math.atan2(dy, d), 0, Math.hypot(d, dy), 0.045, 0.045, orange); }
    sparks = sparks.filter((p) => (p.t -= dt) > 0);
    for (const p of sparks) { p.vy -= 14 * dt; p.x += p.vx * dt; p.y = Math.max(p.y + p.vy * dt, height(p.x, p.z) + 0.05); p.z += p.vz * dt; put(P.spark, p.x, p.y, p.z, p.t * 9, p.t * 7, 0, p.size * p.t / p.life * Math.min(1, Math.max(0, camera.position.distanceTo(p) - 0.8) / 9), undefined, undefined, p.color); }
    puffs = puffs.filter((p) => (p.t -= dt) > 0);
    for (const p of puffs) { const a = 1 - p.t / p.life; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vx *= 1 - dt; p.vz *= 1 - dt; face(P.puff, p.x, p.y, p.z, p.size * (0.5 + a * 1.6) * Math.min(1, p.t / p.life * 2.5), p.color); }
    for (const b of S.bolts) face(P.halo, b.x, b.y, b.z, b.side ? 1.7 : 1.1, b.side ? sea : amber);
    marks = marks.filter((p) => (p.t -= dt) > 0);
    for (const p of marks) { const r = 0.8 + p.t * 4; put(P.ring, p.x, height(p.x, p.z) + 0.2, p.z, 0, 0, 0, r, 1, r, p.foe ? FOE : teal); }

    // the gun in your hands
    kick = Math.max(0, kick - dt * 9);
    const hold = !!gun && s.me?.kind === 'rifle' && s.blend > 0.97;
    if (gun) gun.visible = hold;
    flash.intensity = s.me && s.blend > 0.97 ? Math.max(0, kick - 0.45) * 60 : 0;
    if (hold) {
      const run = Math.min(1, Math.hypot(s.me.vx, s.me.vz) / 5), st = seen.get(s.me.id)?.step || 0;
      gun.quaternion.copy(camera.quaternion).multiply(q.setFromEuler(e.set(0, Math.PI / 2 + 0.05, 0.02 + kick * 0.05)));
      gun.position.set(0.19 + Math.sin(st) * 0.01 * run, -0.2 + Math.abs(Math.cos(st)) * 0.012 * run, -0.42 + kick * 0.04).applyQuaternion(camera.quaternion).add(camera.position);
      V.muzzle = v.set(0.18, -0.155, -0.83).applyQuaternion(camera.quaternion).add(camera.position).clone();
      flash.position.copy(V.muzzle);
      if (kick > 0.55) face(P.halo, V.muzzle.x, V.muzzle.y, V.muzzle.z, 0.35 + Math.random() * 0.2, orange);
    } else { V.muzzle = null; if (s.me) flash.position.set(s.me.x, s.me.y + 3, s.me.z); }
    for (const p of Object.values(P)) p.done();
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
