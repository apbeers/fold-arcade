// Kart Rally 3D: the Kart Rally race (same tracks, drivers, physics and laps, from
// ../karts/race.js) drawn in 3D with Three.js, from a chase camera behind your kart.
// Only the world is new here; the HUD, map, menus and online races come from race.js on the kit's
// 2D layer, which sits on top of the 3D view.
//
// World units are the race's: x and y on the track become Three's x and z, up is y.

import { makeRaceGame, HW, DRIVERS, wrapAngle, W, H } from '../karts/race.js';
export { _debug } from '../karts/race.js';

const LOOK = {
  meadow: {
    skyTop: '#3d8ee0', horizon: '#cfe8f7', ground: ['#3f9446', '#2e7a37', '#58a84c'], hemiGround: '#4a6a3a', dust: '#cbb98d',
    sun: '#fff3dc', sunDir: [-0.45, 0.62, 0.35], decor: 'trees', hill: '#4d9a52', fence: true, pond: true,
  },
  canyon: {
    skyTop: '#d9824a', horizon: '#f8dcb0', ground: ['#b5703f', '#9c5c32', '#c98652'], hemiGround: '#7a4a2a', dust: '#e0a774',
    sun: '#ffe0b0', sunDir: [0.5, 0.45, -0.4], decor: 'rocks', hill: '#a95c33', fence: false, pond: false,
  },
};

let THREE = null;
let world = null;     // the current track's meshes
let sky = null;       // sky dome, sun and clouds: follows the camera
let karts = null;     // one Group per driver
let sun = null;       // shadow-casting light, follows your kart
let dust = null;      // 3D particles
let camA = null, fov = 60, lastT = 0;
let look = LOOK.meadow;

// ---------------------------------------------------------------- helpers

const rand = (() => { let seed = 1; return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); })();

function canvasTexture(w, h, paint, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function flecks(ctx, w, h, colors, n, size = 3) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(rand() * w, rand() * h, 1 + rand() * size, 1 + rand() * size);
  }
}

// Smooth random hills of value 0..1, for colour patches on the ground.
function noise(x, y) {
  const h = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y) => noise(x, y) * 0.6 + noise(x * 2.3, y * 2.3) * 0.3 + noise(x * 5.1, y * 5.1) * 0.1;

const std = (opts) => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...opts });
const lambert = (opts) => new THREE.MeshLambertMaterial(opts);

function shadows(obj, cast = true, receive = false) {
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = receive; } });
  return obj;
}

// ---------------------------------------------------------------- track geometry

// A flat strip following the centre line, from `inner` to `outer` units to the side
// (negative = left). v runs along the track, one texture repeat per `vScale` units.
function ribbon(T, inner, outer, y, vScale, material) {
  const N = T.N, pos = [], uv = [], idx = [];
  let along = 0;
  for (let i = 0; i <= N; i++) {
    const p = T.pts[i % N], d = T.dir[i % N];
    if (i > 0) { const q = T.pts[i - 1]; along += Math.hypot(p[0] - q[0], p[1] - q[1]); }
    const nx = -Math.sin(d), nz = Math.cos(d);
    pos.push(p[0] + nx * inner, y, p[1] + nz * inner, p[0] + nx * outer, y, p[1] + nz * outer);
    uv.push(0, along / vScale, 1, along / vScale);
    if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  return mesh(pos, uv, idx, material);
}

// An upright strip at `offset` units to the side, from height y0 to y1.
function wall(T, offset, y0, y1, vScale, material) {
  const N = T.N, pos = [], uv = [], idx = [];
  let along = 0;
  for (let i = 0; i <= N; i++) {
    const p = T.pts[i % N], d = T.dir[i % N];
    if (i > 0) { const q = T.pts[i - 1]; along += Math.hypot(p[0] - q[0], p[1] - q[1]); }
    const x = p[0] - Math.sin(d) * offset, z = p[1] + Math.cos(d) * offset;
    pos.push(x, y0, z, x, y1, z);
    uv.push(along / vScale, 0, along / vScale, 1);
    if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  return mesh(pos, uv, idx, material);
}

function mesh(pos, uv, idx, material) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  material.side = THREE.DoubleSide;
  return new THREE.Mesh(g, material);
}

function flatPlane(w, h, material) {
  const g = new THREE.PlaneGeometry(w, h);
  g.rotateX(-Math.PI / 2);
  return new THREE.Mesh(g, material);
}

// Distance from (x, z) to the road's centre line.
function roadDistance(T, x, z) {
  let d = Infinity;
  for (let j = 0; j < T.N; j += 2) d = Math.min(d, Math.hypot(T.pts[j][0] - x, T.pts[j][1] - z));
  return d;
}

// Fill an InstancedMesh from a list of { x, y, z, s, sy, r, color }.
function instanced(geo, mat, items) {
  const m = new THREE.InstancedMesh(geo, mat, items.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const c = new THREE.Color();
  items.forEach((it, i) => {
    q.setFromAxisAngle(up, it.r || 0);
    m4.compose(new THREE.Vector3(it.x, it.y || 0, it.z), q, new THREE.Vector3(it.sx ?? it.s, it.sy ?? it.s, it.sz ?? it.s));
    m.setMatrixAt(i, m4);
    if (it.color) m.setColorAt(i, c.set(it.color));
  });
  return m;
}

// Scenery that fades out (dithered) when the camera gets close, so trees and rocks
// never block the view when you run wide.
function seeThrough(material) {
  material.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      float camDist = length(vViewPosition);
      float keep = smoothstep(16.0, 34.0, camDist);
      float dither = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
      if (keep < dither) discard;`);
  };
  return material;
}

function shade(hex, amount) {
  return '#' + new THREE.Color(hex).offsetHSL(0, 0, amount).getHexString();
}

// ---------------------------------------------------------------- sky

function buildSky() {
  const group = new THREE.Group();
  const dome = new THREE.SphereGeometry(1500, 32, 16);
  const top = new THREE.Color(look.skyTop), hor = new THREE.Color(look.horizon), col = [];
  const p = dome.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = Math.max(0, p.getY(i) / 1500);
    const c = hor.clone().lerp(top, Math.pow(t, 0.55));
    col.push(c.r, c.g, c.b);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  group.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));

  // sun glow
  const glow = canvasTexture(128, 128, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.12, '#fffbe8'); g.addColorStop(0.3, '#fff3c066'); g.addColorStop(1, '#fff3c000');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }, false);
  const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
  const sd = new THREE.Vector3(...look.sunDir).normalize();
  sunSprite.position.copy(sd.multiplyScalar(1300));
  sunSprite.scale.set(420, 420, 1);
  group.add(sunSprite);

  // clouds: soft white puffs
  const puff = canvasTexture(256, 128, (c, w, h) => {
    for (let i = 0; i < 14; i++) {
      const x = 40 + rand() * (w - 80), y = 50 + rand() * 40, r = 22 + rand() * 30;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, '#ffffffee'); g.addColorStop(1, '#ffffff00');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    }
  }, false);
  for (let i = 0; i < 16; i++) {
    const a = rand() * Math.PI * 2, r = 900 + rand() * 350, ht = 230 + rand() * 260;
    const cl = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, fog: false, depthWrite: false, transparent: true, opacity: 0.85 }));
    cl.position.set(Math.cos(a) * r, ht, Math.sin(a) * r);
    cl.scale.set(380 + rand() * 260, 150 + rand() * 80, 1);
    group.add(cl);
  }
  return group;
}

// Reflections for shiny paint: a small copy of the sky, baked into an environment map.
function bakeEnvironment(renderer) {
  const envScene = new THREE.Scene();
  const dome = new THREE.SphereGeometry(50, 32, 16), col = [];
  const top = new THREE.Color(look.skyTop), hor = new THREE.Color(look.horizon), gr = new THREE.Color(look.ground[1]);
  const p = dome.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / 50;
    const c = t >= 0 ? hor.clone().lerp(top, Math.pow(t, 0.55)) : hor.clone().lerp(gr, Math.min(1, -t * 4));
    col.push(c.r, c.g, c.b);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  envScene.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(envScene, 0.02).texture;
  pm.dispose();
  return env;
}

// ---------------------------------------------------------------- the world

function buildWorld(T) {
  const group = new THREE.Group();
  const b = T.bounds, cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2;
  const span = Math.max(b.x1 - b.x0, b.y1 - b.y0);

  // Ground: large colour patches (vertex colours) times a fine detail texture.
  const size = span + 3200, segs = 110;
  const groundGeo = new THREE.PlaneGeometry(size, size, segs, segs);
  groundGeo.rotateX(-Math.PI / 2);
  const gp = groundGeo.attributes.position, gc = [];
  const [g0, g1, g2] = look.ground.map((c) => new THREE.Color(c));
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i) + cx, z = gp.getZ(i) + cz;
    const n = fbm(x / 160, z / 160);
    const c = g1.clone().lerp(g0, Math.min(1, n * 1.6)).lerp(g2, Math.max(0, n - 0.62) * 2.2);
    gc.push(c.r, c.g, c.b);
  }
  groundGeo.setAttribute('color', new THREE.Float32BufferAttribute(gc, 3));
  const detail = canvasTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#f2f2f2'; c.fillRect(0, 0, w, h);
    flecks(c, w, h, ['#d4d4d4', '#c2c2c2', '#ffffff', '#e0e0e0'], 1400, 3);
  });
  detail.repeat.set(size / 70, size / 70);
  const ground = new THREE.Mesh(groundGeo, lambert({ map: detail, vertexColors: true }));
  ground.position.set(cx, 0, cz);
  ground.receiveShadow = true;
  group.add(ground);

  // Road: asphalt with edge lines and a dashed centre line.
  const asphalt = canvasTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#4a4e57'; c.fillRect(0, 0, w, h);
    flecks(c, w, h, ['#40444c', '#555963', '#3a3d45', '#5e626b'], 2600, 2);
    c.fillStyle = '#00000018'; c.fillRect(w * 0.18, 0, w * 0.14, h); c.fillRect(w * 0.68, 0, w * 0.14, h);   // tyre wear
    c.fillStyle = '#f0f0f0'; c.fillRect(w * 0.035, 0, 5, h); c.fillRect(w * 0.965 - 5, 0, 5, h);           // edge lines
    c.fillRect(w / 2 - 3, 0, 6, h * 0.45);                                                                   // centre dash
  });
  const road = ribbon(T, -HW, HW, 0.3, 50, std({ map: asphalt, roughness: 0.85 }));
  road.receiveShadow = true;
  group.add(road);

  // Raised kerbs: red and white, with a little wall on the outside.
  const kerbTex = canvasTexture(8, 64, (c, w, h) => { c.fillStyle = '#f4f4f4'; c.fillRect(0, 0, w, h); c.fillStyle = '#e23b4a'; c.fillRect(0, 0, w, h / 2); });
  const kerbMat = std({ map: kerbTex, roughness: 0.6 });
  for (const side of [1, -1]) {
    const top = ribbon(T, side * HW, side * (HW + 5), 0.9, 16, kerbMat.clone());
    const edge = wall(T, side * (HW + 5), 0, 0.9, 16, kerbMat.clone());
    top.receiveShadow = edge.receiveShadow = true;
    group.add(top, edge);
  }

  // Start / finish gantry over the line.
  const p0 = T.pts[0], d0 = T.dir[0];
  const checker = canvasTexture(16, 64, (c, w, h) => {
    for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? '#111' : '#fff'; c.fillRect(j * 4, i * 4, 4, 4); }
  }, false);
  const line = flatPlane(8, HW * 2, std({ map: checker }));
  line.position.set(p0[0], 0.4, p0[1]);
  line.rotation.y = -d0;
  line.receiveShadow = true;
  group.add(line);
  const gantry = new THREE.Group();
  const postMat = std({ color: '#d7dbe2', roughness: 0.4, metalness: 0.6 });
  for (const z of [-(HW + 9), HW + 9]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(2.4, 26, 2.4), postMat);
    post.position.set(0, 13, z);
    gantry.add(post);
  }
  const banner = canvasTexture(512, 64, (c, w, h) => {
    c.fillStyle = '#16181d'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 64; i++) { c.fillStyle = i % 2 ? '#111' : '#fff'; c.fillRect(i * 8, 0, 8, 8); c.fillStyle = i % 2 ? '#fff' : '#111'; c.fillRect(i * 8, h - 8, 8, 8); }
    c.fillStyle = '#ffd34d'; c.font = 'bold 32px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('START  ·  FINISH', w / 2, h / 2 + 1);
  }, false);
  // The road runs along the gantry's x axis, so the banner goes on the box's +x and -x faces.
  const bannerMat = std({ map: banner });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(2, 7, HW * 2 + 20), [bannerMat, bannerMat, postMat, postMat, postMat, postMat]);
  beam.position.set(0, 24, 0);
  gantry.add(beam);
  gantry.position.set(p0[0], 0, p0[1]);
  gantry.rotation.y = -d0;
  group.add(shadows(gantry));

  // Boost pads: glowing chevrons.
  const chevron = canvasTexture(64, 64, (c, w, h) => {
    c.fillStyle = '#ffcf3a'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ff7a1a';
    for (const o of [6, 32]) { c.beginPath(); c.moveTo(o, 8); c.lineTo(o + 22, 32); c.lineTo(o, 56); c.lineTo(o + 9, 32); c.closePath(); c.fill(); }
  }, false);
  const padMat = std({ map: chevron, emissive: '#ffb020', emissiveIntensity: 0.35, emissiveMap: chevron });
  for (const i of T.boosts) {
    const pad = flatPlane(22, 20, padMat);
    pad.position.set(T.pts[i][0], 0.45, T.pts[i][1]);
    pad.rotation.y = -T.dir[i];
    group.add(pad);
  }

  // Tyre walls on the outside of sharp corners.
  const tyres = [];
  for (let i = 0; i < T.N; i += 4) {
    const turn = wrapAngle(T.dir[(i + 8) % T.N] - T.dir[(i - 8 + T.N) % T.N]);
    if (Math.abs(turn) < 0.55) continue;
    const side = turn > 0 ? -1 : 1;           // the outside of the bend
    const off = side * (HW + 22), d = T.dir[i];
    const x = T.pts[i][0] - Math.sin(d) * off, z = T.pts[i][1] + Math.cos(d) * off;
    for (let k = 0; k < 3; k++) tyres.push({ x, y: 1 + k * 1.9, z, s: 1, color: k === 1 ? '#e23b4a' : '#1d1f24' });
  }
  if (tyres.length) {
    const tg = new THREE.TorusGeometry(2.3, 1.05, 8, 14);
    tg.rotateX(Math.PI / 2);
    group.add(shadows(instanced(tg, std({ roughness: 0.75 }), tyres)));
  }

  // Scenery off the road.
  const spots = T.decor.filter((d) => d.tree);
  const near = [];
  for (let i = 0; i < 1600; i++) {
    const a = rand() * T.N | 0, d = T.dir[a], off = (rand() < 0.5 ? -1 : 1) * (HW + 10 + rand() * 90);
    near.push({ x: T.pts[a][0] - Math.sin(d) * off + (rand() - 0.5) * 12, z: T.pts[a][1] + Math.cos(d) * off + (rand() - 0.5) * 12 });
  }
  if (look.decor === 'trees') {
    const items = (y, s, sy) => spots.map((d) => ({ x: d.x, y: y(d), z: d.y, s: s(d), sy: sy?.(d), r: d.x, color: shade(T.tree, (fbm(d.x / 50, d.y / 50) - 0.5) * 0.16) }));
    const trunk = new THREE.CylinderGeometry(0.9, 1.4, 7, 6);
    group.add(shadows(instanced(trunk, seeThrough(std({ color: '#6b4a2b' })), spots.map((d) => ({ x: d.x, y: 3.5, z: d.y, s: 1 + d.r * 0.05 })))));
    for (const [lift, width] of [[7, 1.15], [11, 0.9], [15, 0.6]]) {
      const cone = new THREE.ConeGeometry(1, 1, 8);
      group.add(shadows(instanced(cone, seeThrough(std({ color: '#ffffff', flatShading: true })), items((d) => lift + d.r * 0.7 * (lift / 10), (d) => d.r * width, (d) => d.r * 1.1))));
    }
    // grass tufts and flowers near the road
    const tuft = new THREE.ConeGeometry(0.7, 2.2, 4);
    group.add(instanced(tuft, std({ color: '#ffffff', flatShading: true }), near.map((n, i) => ({
      x: n.x, y: 1, z: n.z, s: 0.8 + rand() * 0.8, r: rand() * 6,
      color: i % 9 === 0 ? ['#ffe04d', '#ffffff', '#ff8fb5', '#b08cff'][i % 4] : shade(look.ground[i % 3], -0.04 + rand() * 0.08),
    }))));
  } else {
    const rock = new THREE.DodecahedronGeometry(1, 0);
    group.add(shadows(instanced(rock, seeThrough(std({ color: '#ffffff', flatShading: true })), spots.map((d) => ({
      x: d.x, y: d.r * 0.35, z: d.y, s: d.r, sy: d.r * (0.8 + (d.x % 7) / 7), r: d.x, color: shade(T.tree, ((d.y % 11) / 11 - 0.5) * 0.12),
    })))));
    // pebbles and dry bushes
    group.add(instanced(rock, std({ color: '#ffffff', flatShading: true }), near.map((n, i) => ({
      x: n.x, y: 0.3, z: n.z, s: 0.5 + rand() * 1.1, r: rand() * 6, color: i % 5 === 0 ? '#7d6a3a' : shade(look.ground[i % 3], -0.08 + rand() * 0.06),
    }))));
  }

  // Wooden fence along both sides (meadow), well back from the road. Any stretch
  // that would come near another part of the track is left out.
  if (look.fence) {
    const wood = std({ color: '#efe6d4', roughness: 0.8 });
    const posts = [], rails = [];
    for (const side of [-1, 1]) {
      let prev = null;
      for (let i = 0; i < T.N; i += 3) {
        const d = T.dir[i], off = side * (HW + 55);
        const x = T.pts[i][0] - Math.sin(d) * off, z = T.pts[i][1] + Math.cos(d) * off;
        const ok = roadDistance(T, x, z) > HW + 45;
        if (ok) posts.push({ x, y: 2.4, z, s: 1 });
        if (ok && prev) {
          const len = Math.hypot(x - prev.x, z - prev.z);
          if (len < 40) for (const y of [2.1, 3.9]) rails.push({ x: (x + prev.x) / 2, y, z: (z + prev.z) / 2, s: 1, sx: len, r: -Math.atan2(z - prev.z, x - prev.x) });
        }
        prev = ok ? { x, z } : null;
      }
    }
    group.add(shadows(instanced(new THREE.BoxGeometry(0.8, 4.8, 0.8), wood, posts)));
    group.add(shadows(instanced(new THREE.BoxGeometry(1, 0.7, 0.5), wood, rails)));
  }

  // A pond in the biggest open space (meadow).
  if (look.pond) {
    let best = null;
    for (let x = b.x0; x < b.x1; x += 25) for (let z = b.y0; z < b.y1; z += 25) {
      const d = roadDistance(T, x, z);
      if (!best || d > best.d) best = { x, z, d };
    }
    if (best && best.d > HW + 70) {
      const r = Math.min(110, best.d - HW - 40);
      const sand = new THREE.Mesh(new THREE.CircleGeometry(r + 9, 40), std({ color: '#d9c48f' }));
      sand.rotation.x = -Math.PI / 2; sand.position.set(best.x, 0.15, best.z); sand.receiveShadow = true;
      const water = new THREE.Mesh(new THREE.CircleGeometry(r, 40), std({ color: '#2f7fc4', roughness: 0.08, metalness: 0.2 }));
      water.rotation.x = -Math.PI / 2; water.position.set(best.x, 0.25, best.z);
      group.add(sand, water);
    }
  }

  // Distant scenery: soft hills (meadow) or striped mesas (canyon).
  const ring = span / 2 + 420;
  if (look.decor === 'trees') {
    const hillMat = std({ color: look.hill, flatShading: true });
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + rand() * 0.2, r = ring + rand() * 260, rad = 140 + rand() * 120;
      const hill = new THREE.Mesh(new THREE.SphereGeometry(rad, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), hillMat);
      hill.scale.y = 0.35 + rand() * 0.35;
      hill.position.set(cx + Math.cos(a) * r, -2, cz + Math.sin(a) * r);
      group.add(hill);
    }
  } else {
    const bands = canvasTexture(16, 128, (c, w, h) => {
      for (let y = 0; y < h; y += 4) { c.fillStyle = shade(look.hill, Math.sin(y * 0.37) * 0.06 + (y % 12 === 0 ? -0.05 : 0)); c.fillRect(0, y, w, 4); }
    });
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + rand() * 0.2, r = ring + rand() * 300, rad = 70 + rand() * 90, ht = 70 + rand() * 120;
      const tex = bands.clone(); tex.repeat.set(3, 1); tex.needsUpdate = true;
      const mesa = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.85, rad, ht, 9), [std({ map: tex, flatShading: true }), std({ color: shade(look.hill, 0.05) }), std({ color: look.hill })]);
      mesa.position.set(cx + Math.cos(a) * r, ht / 2 - 1, cz + Math.sin(a) * r);
      group.add(mesa);
    }
  }
  return group;
}

// ---------------------------------------------------------------- karts

function buildKart(color) {
  const kart = new THREE.Group();
  const body = new THREE.Group();          // leans in corners
  kart.add(body);
  const paint = std({ color, roughness: 0.3, metalness: 0.35 });
  const trim = std({ color: shade(color, -0.18), roughness: 0.4, metalness: 0.3 });
  const dark = std({ color: '#1b1d22', roughness: 0.7 });
  const chrome = std({ color: '#c8ccd4', roughness: 0.25, metalness: 0.9 });
  const add = (parent, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };

  add(body, new THREE.BoxGeometry(14, 0.9, 7.2), dark, 0, 1.4, 0);              // chassis tray
  add(body, new THREE.BoxGeometry(8.5, 2, 4.6), paint, -0.4, 2.6, 0);          // body tub
  const nose = add(body, new THREE.CylinderGeometry(1.4, 2.4, 5.5, 4), paint, 5.6, 2.2, 0);
  nose.rotation.z = Math.PI / 2; nose.rotation.x = Math.PI / 4; nose.scale.set(1, 1, 1.4);
  add(body, new THREE.BoxGeometry(1.2, 1.2, 7.6), dark, 8.2, 1.6, 0);          // front bumper
  for (const z of [-3.6, 3.6]) add(body, new THREE.BoxGeometry(6, 1.6, 1.4), trim, -0.6, 2.2, z);   // side pods
  add(body, new THREE.BoxGeometry(1.1, 1.5, 8), trim, -6.6, 2, 0);             // rear bumper
  // spoiler
  for (const z of [-2, 2]) add(body, new THREE.BoxGeometry(0.5, 2.4, 0.5), dark, -6.3, 4, z);
  add(body, new THREE.BoxGeometry(2.2, 0.4, 7.4), paint, -6.6, 5.3, 0);
  // exhausts
  const pipe = new THREE.CylinderGeometry(0.45, 0.45, 2.2, 8); pipe.rotateZ(Math.PI / 2);
  for (const z of [-1.4, 1.4]) add(body, pipe, chrome, -7.4, 2.8, z);

  // driver: seat, torso, arms on the wheel, helmet
  add(body, new THREE.BoxGeometry(1.2, 3, 4), dark, -3.9, 4, 0);
  add(body, new THREE.BoxGeometry(2.4, 3.2, 3.2), trim, -2.4, 4.6, 0);
  const wheelRing = new THREE.TorusGeometry(1.1, 0.22, 6, 16); wheelRing.rotateY(Math.PI / 2);
  const sw = add(body, wheelRing, dark, 0.6, 4.6, 0); sw.rotation.z = -0.5;
  for (const z of [-1.1, 1.1]) { const arm = add(body, new THREE.BoxGeometry(3, 0.8, 0.8), trim, -0.8, 4.8, z); arm.rotation.z = -0.3; }
  const helmet = add(body, new THREE.SphereGeometry(2.1, 18, 12), std({ color: '#f5f5f5', roughness: 0.25, metalness: 0.1 }), -2.2, 7.4, 0);
  add(helmet, new THREE.BoxGeometry(0.4, 4.25, 0.8), paint, 0, 0.1, 0).scale.set(1, 1, 1);           // stripe
  add(helmet, new THREE.BoxGeometry(1.4, 1.1, 2.6), std({ color: '#151820', roughness: 0.1, metalness: 0.6 }), 1.4, 0.1, 0);  // visor

  // wheels: front ones steer, all spin
  const tyreGeo = new THREE.CylinderGeometry(2, 2, 1.9, 16); tyreGeo.rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.9, 0.9, 2, 10); hubGeo.rotateX(Math.PI / 2);
  const wheels = [], steer = [];
  for (const [x, z] of [[-4.6, -4.4], [-4.6, 4.4], [4.6, -4.2], [4.6, 4.2]]) {
    const pivot = new THREE.Group(); pivot.position.set(x, 2, z); kart.add(pivot);
    const w = new THREE.Group(); pivot.add(w);
    add(w, tyreGeo, dark, 0, 0, 0);
    add(w, hubGeo, chrome, 0, 0, 0);
    add(w, new THREE.BoxGeometry(0.5, 2.2, 2.05), std({ color: '#3a3d45' }), 0, 0, 0);   // tread mark so spin shows
    wheels.push(w);
    if (x > 0) steer.push(pivot);
  }
  shadows(kart);

  // boost flames
  const flameMat = new THREE.MeshBasicMaterial({ color: '#ffb02e', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const flames = [-1.4, 1.4].map((z) => { const f = add(body, new THREE.ConeGeometry(0.9, 4.5, 10), flameMat, -10, 2.8, z); f.rotation.z = Math.PI / 2; f.visible = false; return f; });

  // soft contact shadow under the kart (the real shadow does the rest)
  const blob = new THREE.Mesh(new THREE.CircleGeometry(7, 20), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.2, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.5; blob.scale.set(1.3, 0.75, 1);
  kart.add(blob);

  kart.userData = { body, wheels, steer, flames, spin: 0, lastA: null, lean: 0, pitch: 0, lastSpeed: 0 };
  return kart;
}

// ---------------------------------------------------------------- particles (dust, smoke, sparks)

const MAX_PARTS = 400;

function buildDust() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(MAX_PARTS * 3), 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(MAX_PARTS * 3), 3));
  geo.setAttribute('alpha', new THREE.Float32BufferAttribute(new Float32Array(MAX_PARTS), 1));
  geo.setAttribute('size', new THREE.Float32BufferAttribute(new Float32Array(MAX_PARTS), 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { scale: { value: 400 } },
    vertexShader: `
      attribute float alpha; attribute float size; attribute vec3 color;
      varying float vAlpha; varying vec3 vColor; uniform float scale;
      void main() {
        vAlpha = alpha; vColor = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * scale / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vAlpha; varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        gl_FragColor = vec4(vColor, vAlpha * smoothstep(0.5, 0.15, d));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, parts: [], color: new THREE.Color() };
}

function emit(x, y, z, vx, vy, vz, color, size, life) {
  if (dust.parts.length >= MAX_PARTS) dust.parts.shift();
  dust.parts.push({ x, y, z, vx, vy, vz, color, size, life, max: life });
}

function updateDust(dt) {
  const g = dust.points.geometry, pos = g.attributes.position.array, col = g.attributes.color.array;
  const al = g.attributes.alpha.array, sz = g.attributes.size.array;
  dust.parts = dust.parts.filter((p) => (p.life -= dt) > 0);
  for (let i = 0; i < MAX_PARTS; i++) {
    const p = dust.parts[i];
    if (!p) { al[i] = 0; continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vx *= 0.96; p.vz *= 0.96; p.vy *= 0.98;
    const t = p.life / p.max;
    pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
    dust.color.set(p.color);
    col[i * 3] = dust.color.r; col[i * 3 + 1] = dust.color.g; col[i * 3 + 2] = dust.color.b;
    al[i] = Math.min(1, t * 1.6) * 0.75;
    sz[i] = p.size * (1.8 - t);
  }
  for (const a of ['position', 'color', 'alpha', 'size']) g.attributes[a].needsUpdate = true;
}

// ---------------------------------------------------------------- frame-rate guard

// If the phone can't keep up (under ~45 fps for 4 seconds of racing), drop the
// most expensive effect: real shadows. The blob shadow under each kart stays.
let slow = 0, lastFrame = 0;
function watchFrameRate(renderer) {
  const now = performance.now(), ms = now - lastFrame;
  lastFrame = now;
  if (!renderer.shadowMap.enabled || ms > 200) return;   // paused or tab hidden
  slow = ms > 22 ? slow + ms : Math.max(0, slow - ms * 0.5);
  if (slow > 4000) {
    renderer.shadowMap.enabled = false;
    sun.castShadow = false;
    sun.parent.traverse((o) => { [].concat(o.material || []).forEach((m) => { m.needsUpdate = true; }); });
    console.info('Kart Rally 3D: shadows off to keep the frame rate up');
  }
}

// ---------------------------------------------------------------- the game

export default makeRaceGame({
  title: 'Kart Rally 3D',
  chat: true,
  color: '#a66cff',
  background: '#8fcdf5',
  renderer: 'three',
  dust: false,
  hudBand: true,
  world: {
    // Called whenever the track changes (title screen, loading a save).
    setTrack(T, k) {
      if (!k?.three) return;
      THREE = k.three.THREE;
      const { scene, camera, renderer } = k.three;
      look = LOOK[T.id] || LOOK.meadow;
      if (!karts) {
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        scene.add(scene.userData.hemi = new THREE.HemisphereLight('#ffffff', '#506040', 1.1));
        sun = new THREE.DirectionalLight('#ffffff', 2.6);
        sun.castShadow = true;
        sun.shadow.mapSize.set(1024, 1024);
        Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 10, far: 700 });
        sun.shadow.bias = -0.0004;
        sun.shadow.normalBias = 0.4;
        scene.add(sun, sun.target);
        karts = DRIVERS.map((d) => { const g = buildKart(d.color); scene.add(g); return g; });
        dust = buildDust();
        scene.add(dust.points);
        camera.far = 3200;
        camera.updateProjectionMatrix();
      }
      for (const old of [world, sky]) {
        if (!old) continue;
        scene.remove(old);
        old.traverse((o) => { o.geometry?.dispose(); [].concat(o.material || []).forEach((m) => { m.map?.dispose(); m.dispose(); }); });
      }
      scene.environment?.dispose();
      world = buildWorld(T);
      sky = buildSky();
      scene.add(world, sky);
      scene.environment = bakeEnvironment(renderer);
      scene.fog = new THREE.Fog(look.horizon, 300, 1400);
      scene.background = new THREE.Color(look.horizon);
      scene.userData.hemi.color.set(look.skyTop).lerp(new THREE.Color('#ffffff'), 0.5);
      scene.userData.hemi.groundColor.set(look.hemiGround);
      sun.color.set(look.sun);
      dust.parts = [];
      camA = null;
    },

    draw(ctx, k, s, T) {
      if (!karts) return;
      const dt = Math.min(0.05, Math.max(0, k.time - lastT)) || 0;
      lastT = k.time;
      watchFrameRate(k.three.renderer);
      const racing = s.state === 'race' || s.state === 'finish';

      s.karts.forEach((kt, i) => {
        const g = karts[i], u = g.userData;
        g.position.set(kt.x, kt.off && Math.abs(kt.speed) > 20 ? Math.abs(Math.sin(k.time * 28 + i)) * 0.7 : 0, kt.y);
        g.rotation.y = -kt.a;
        // turn rate and acceleration drive the lean, the pitch and the front wheels
        const yaw = u.lastA == null || !dt ? 0 : wrapAngle(kt.a - u.lastA) / dt;
        const accel = !dt ? 0 : (kt.speed - u.lastSpeed) / dt;
        u.lastA = kt.a; u.lastSpeed = kt.speed;
        u.lean += (Math.max(-0.12, Math.min(0.12, -yaw * kt.speed * 0.0009)) - u.lean) * 0.2;
        u.pitch += (Math.max(-0.05, Math.min(0.05, -accel * 0.0004)) - u.pitch) * 0.15;
        u.body.rotation.x = u.lean;
        u.body.rotation.z = u.pitch;
        u.steer.forEach((p) => { p.rotation.y += (Math.max(-0.45, Math.min(0.45, -yaw * 0.35)) - p.rotation.y) * 0.3; });
        u.spin -= kt.speed * dt / 2;
        u.wheels.forEach((w) => { w.rotation.z = u.spin; });
        const boosting = kt.boost > 0;
        u.flames.forEach((f) => { f.visible = boosting; f.scale.set(1, 0.7 + Math.random() * 0.6, 1); });

        if (!racing || !dt) return;
        // particles from the back wheels
        const fx = Math.cos(kt.a), fz = Math.sin(kt.a), sx = -fz, sz = fx;
        const rear = (side) => [kt.x - fx * 6 + sx * side * 4.4, kt.y - fz * 6 + sz * side * 4.4];
        const sp = Math.abs(kt.speed);
        if (kt.off && sp > 25 && Math.random() < 0.7) {
          for (const side of [-1, 1]) { const [x, z] = rear(side); emit(x, 1, z, -fx * 8 + (Math.random() - 0.5) * 10, 6 + Math.random() * 6, -fz * 8 + (Math.random() - 0.5) * 10, look.dust, 5, 0.7); }
        } else if (Math.abs(yaw) > 1.3 && sp > 100 && Math.random() < 0.6) {
          const [x, z] = rear(yaw > 0 ? 1 : -1);
          emit(x, 1, z, (Math.random() - 0.5) * 6, 4, (Math.random() - 0.5) * 6, '#e8e8ec', 4.5, 0.6);   // tyre smoke
        }
        if (boosting && Math.random() < 0.8) emit(kt.x - fx * 10, 2.8, kt.y - fz * 10, -fx * 20, 3, -fz * 20, Math.random() < 0.5 ? '#ffd34d' : '#ff7a1a', 2.2, 0.35);
      });
      updateDust(dt);

      // Chase camera behind your kart: swings round after it, pulls back and widens with speed.
      const you = s.karts[s.me];
      if (camA == null) camA = you.a;
      camA += wrapAngle(you.a - camA) * 0.12;
      const fx = Math.cos(camA), fz = Math.sin(camA);
      const cam = k.three.camera;
      const speed = Math.max(0, you.speed);
      const back = 33 + speed * 0.045;
      cam.position.set(you.x - fx * back, 14.5, you.y - fz * back);
      cam.lookAt(you.x + fx * 26, 3, you.y + fz * 26);
      const wantFov = 58 + Math.max(0, speed - 90) * 0.09 + (you.boost > 0 ? 6 : 0);
      fov += (wantFov - fov) * 0.1;
      if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
      dust.points.material.uniforms.scale.value = k.three.renderer.domElement.height / (2 * Math.tan((cam.fov * Math.PI) / 360));

      // The sky follows the camera; the sun's shadow box follows your kart.
      sky.position.copy(cam.position);
      const sd = look.sunDir;
      sun.position.set(you.x + sd[0] * 400, sd[1] * 400, you.y + sd[2] * 400);
      sun.target.position.set(you.x + fx * 40, 0, you.y + fz * 40);

      // Speed lines while boosting, on the 2D layer.
      if (you.boost > 0 && racing) {
        ctx.save();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 0.8;
        for (let i = 0; i < 16; i++) {
          const a = Math.random() * Math.PI * 2, r0 = 70 + Math.random() * 40, r1 = r0 + 30 + Math.random() * 40;
          ctx.globalAlpha = 0.25 + Math.random() * 0.25;
          ctx.beginPath();
          ctx.moveTo(W / 2 + Math.cos(a) * r0 * 1.4, H * 0.55 + Math.sin(a) * r0);
          ctx.lineTo(W / 2 + Math.cos(a) * r1 * 1.4, H * 0.55 + Math.sin(a) * r1);
          ctx.stroke();
        }
        ctx.restore();
      }
    },
  },
});
