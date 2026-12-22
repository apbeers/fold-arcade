// Cragmoor: settled snow. It is never a block and never saved: only two numbers are (weather.js S.weather: lay, how
// much has settled on ordinary land, and cold, on land that stays frozen), and every phone works out from them, the
// place and what is open to the sky how deep it lies where. So it can't replace or destroy anything, plants poke up
// through it, digging or building just changes what it lies on, and friends in a world all see the same.
//
// Here: how cold a place is (climate), how deep it lies there (depthAt), the snow's own small mesh for each chunk
// (snowMesh: the world worker makes it once with the chunk, whatever the weather) and drawing it (the shader raises
// it and lets it cover the ground bit by bit, from two uniforms: nothing is built again as it snows or melts).

import { CHUNK, HEIGHT, SEA, OPAQUE, EMIT, SHAPE, SHAPES, B } from './defs.js';
import { tempAt } from './gen.js';

const R = CHUNK * 3, LAYER = R * R;
const CUBE = SHAPES.indexOf('cube'), CUTOUT = SHAPES.indexOf('cutout');
const THROUGH = ['cross', 'crop', 'torch', 'none'].map((s) => SHAPES.indexOf(s));    // it falls past these to the ground
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// How cold a place is, from its temperature and height: 0 hot (it never snows), 0.5 ordinary (snow melts in the sun),
// 1 frozen (tundra and high mountains: there's always some). In 16ths, so neighbours alike can share a face.
export function climate(temp, y) {
  const warm = 0.5 * (1 - ss(0.24, 0.34, temp)), cold = Math.max(ss(-0.26, -0.34, temp), ss(SEA + 42, SEA + 52, y));
  return Math.round((warm + (1 - warm) * cold) * 16) / 16;
}
export const climateAt = (seed, x, y, z) => climate(tempAt(seed, Math.floor(x), Math.floor(z)), y);

// How much lies at a place (0..1), of what has settled (S.weather's lay and cold). The shader does the same sum.
export function depthAt(c, lay, cold) {
  return c < 0.5 ? lay * c * 2 : lay + (Math.max(lay, cold) - lay) * (c * 2 - 1);
}
// From this much on the ground is all white, and it only gets deeper
export const COVERED = 0.35;
export const BLOCKS_DEEP = 0.34;      // the deepest it lies, in blocks

// The snow lying on a chunk: rb, sky, blk: mesh.js's 48 x 48 region of blocks and their light.
export function snowMesh(rb, sky, blk, seed, cx, cz) {
  const n = CHUNK + 2, top = new Int16Array(n * n).fill(-1), cl = new Float32Array(n * n);
  const at = (x, y, z) => x + CHUNK - 1 + (z + CHUNK - 1) * R + y * LAYER;       // (x, z: 0..17, one round the chunk)
  let most = 0;
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    let y = HEIGHT - 1;
    while (y > 0 && THROUGH.includes(SHAPE[rb[at(x, y, z)]])) y--;
    const id = rb[at(x, y, z)], s = SHAPE[id];
    if ((s !== CUBE && s !== CUTOUT) || EMIT[id] || id === B.magma || y >= HEIGHT - 2 || blk[at(x, y + 1, z)] >= 12) continue;   // (a torch keeps the ground round it clear)
    const c = climate(tempAt(seed, cx * CHUNK + x - 1, cz * CHUNK + z - 1), y);
    if (!c) continue;
    top[x + z * n] = y; cl[x + z * n] = c;
    if (x && z && x <= CHUNK && z <= CHUNK && c > most) most = c;
  }
  const P = [], N = [], L = [], S = [], I = [];
  // a corner (x, z on the grid) at height y in front of cell (ix, iz): its light and shade, as mesh.js cornerLight
  const corner = (ix, y, iz, dx, dz) => {
    const a = at(ix, y, iz), s1 = a + dx, s2 = a + dz * R, d = a + dx + dz * R, o1 = OPAQUE[rb[s1]], o2 = OPAQUE[rb[s2]], od = OPAQUE[rb[d]];
    let s = sky[a], b = blk[a], k = 1;
    if (!o1) { s += sky[s1]; b += blk[s1]; k++; }
    if (!o2) { s += sky[s2]; b += blk[s2]; k++; }
    if (!od && !(o1 && o2)) { s += sky[d]; b += blk[d]; k++; }
    return [Math.round(s / k * 17), Math.round(b / k * 17), (o1 && o2 ? 0 : 3 - o1 - o2 - od) * 85];
  };
  // four corners [x, y, z, raised], in order round the face; light: one for all or one each
  const quad = (pts, nm, light, c, sway) => {
    const b = P.length / 3;
    pts.forEach(([x, y, z, up], k) => {
      P.push(x * 256, y * 256, z * 256); N.push(nm[0] * 127, nm[1] * 127, nm[2] * 127);
      const l = light[k] || light[0];
      L.push(l[0], l[1], l[2], 0); S.push(Math.round(c * 16) * 15, up * 255, sway * 255, 0);
    });
    const [q0, q1, q2, q3] = light;
    if (q1 && q0[2] + q2[2] < q1[2] + q3[2]) I.push(b + 1, b + 2, b + 3, b + 1, b + 3, b); else I.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const key = new Float64Array(CHUNK * CHUNK), lit = [];
  for (let z = 1; z <= CHUNK; z++) for (let x = 1; x <= CHUNK; x++) {
    const i = x + z * n, j = x - 1 + (z - 1) * CHUNK, y = top[i];
    if (y < 0) { key[j] = 0; continue; }
    const sway = SHAPE[rb[at(x, y, z)]] === CUTOUT ? 1 : 0;
    const q = lit[j] = [corner(x, y + 1, z, -1, -1), corner(x, y + 1, z, -1, 1), corner(x, y + 1, z, 1, 1), corner(x, y + 1, z, 1, -1)];
    const flat = !sway && q.every((l) => l[0] === q[0][0] && l[1] === q[0][1] && l[2] === q[0][2]);
    key[j] = flat ? 1 + y + 256 * (Math.round(cl[i] * 16) + 17 * (q[0][0] + 256 * (q[0][1] + 256 * q[0][2]))) : -1;
    // the sides, where the ground beside it is lower or bare
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const o = i + dx + dz * n, nb = at(x + dx, y + 1, z + dz);
      if (top[o] === y || OPAQUE[rb[nb]]) continue;
      const mx = x - 0.5 + dx / 2, mz = z - 0.5 + dz / 2, ax = dz / 2, az = -dx / 2;
      const s = [Math.max(sky[nb], sky[at(x, y + 1, z)]) * 17, Math.max(blk[nb], blk[at(x, y + 1, z)]) * 17, 255];
      quad([[mx - ax, y + 1, mz - az, 0], [mx + ax, y + 1, mz + az, 0], [mx + ax, y + 1, mz + az, 1], [mx - ax, y + 1, mz - az, 1]], [dx, 0, dz], [s], cl[i], sway);
    }
  }
  // the tops, neighbours alike joined into one face
  for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
    const j = x + z * CHUNK, k = key[j];
    if (!k) continue;
    let w = 1, h = 1;
    if (k > 0) {
      while (x + w < CHUNK && key[j + w] === k) w++;
      grow: for (; z + h < CHUNK; h++) for (let a = 0; a < w; a++) if (key[j + a + h * CHUNK] !== k) break grow;
    }
    for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) key[j + a + b * CHUNK] = 0;
    const i = x + 1 + (z + 1) * n, y = top[i] + 1, q = lit[j];
    const sway = SHAPE[rb[at(x + 1, y - 1, z + 1)]] === CUTOUT ? 1 : 0;
    quad([[x, y, z, 1], [x, y, z + h, 1], [x + w, y, z + h, 1], [x + w, y, z, 1]], [0, 1, 0], k > 0 ? [q[0]] : q, cl[i], sway);
  }
  return { pos: new Uint16Array(P), normal: new Int8Array(N), light: new Uint8Array(L), snow: new Uint8Array(S), index: new Uint16Array(I), most };
}

// ---------------------------------------------------------------- drawing it
// uLay: x what has settled on ordinary land, y on frozen land. snowData: climate, raised (a face's upper edge or
// top), on leaves (it sways with them).
const DEPTH_GLSL = `
  float snowDepth(float c) { return c < 0.5 ? uLay.x * c * 2.0 : mix(uLay.x, max(uLay.x, uLay.y), c * 2.0 - 1.0); }`;
export const SNOW_VERT_HEAD = `attribute vec4 lightData; attribute vec4 snowData; uniform vec2 uLay; uniform vec4 uSway; uniform vec3 uWind; varying float vSnow; ${DEPTH_GLSL}`;
export const SNOW_VERT = `
  vLight = lightData;
  float sc = snowData.x * 255.0 / 240.0;
  vSnow = snowDepth(sc);
  transformed.y += snowData.y * (0.05 + ${(BLOCKS_DEEP - 0.05).toFixed(2)} * smoothstep(0.15, 1.0, vSnow)) * 256.0;
  if (snowData.z > 0.5) {      // (as the leaves under it: render.js litMaterial)
    vec3 wp0 = (modelMatrix * vec4(transformed, 1.0)).xyz;
    float gust = 0.7 + 0.3 * sin(uTime * 0.9 + wp0.x * 0.05 + wp0.z * 0.035);
    transformed.x += (sin(uSway.x * 1.6 + wp0.x * 0.7 + wp0.z * 0.4) * 0.045 * uSway.y + uWind.x * uSway.z * gust) * 256.0;
    transformed.z += (cos(uSway.x * 1.2 + wp0.z * 0.6 + wp0.y * 0.3) * 0.035 * uSway.y + uWind.y * uSway.z * gust) * 256.0;
  }`;
export const SNOW_FRAG_HEAD = `varying float vSnow;
  float sh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float snoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(sh(i), sh(i + vec2(1.0, 0.0)), f.x), mix(sh(i + vec2(0.0, 1.0)), sh(i + vec2(1.0, 1.0)), f.x), f.y); }`;
// It covers the ground in patches, a pixel of the block's picture at a time (far away, where those are smaller than
// the screen's, only the patches count, so it doesn't sparkle)
export const SNOW_FRAG = `
  vec2 sp = vWorldP.xz - vWN.xz * 0.01, sq = floor(sp * 16.0);
  float fine = mix(sh(sq), 0.5, smoothstep(0.6, 1.6, max(fwidth(sp.x), fwidth(sp.y)) * 16.0));
  float patchy = snoise(sp * 0.45) * 0.6 + fine * 0.4;
  if (patchy > vSnow * ${(1.02 / COVERED).toFixed(3)}) discard;
  diffuseColor.rgb = vec3(0.86, 0.9, 0.97) * (0.95 + 0.05 * fine);`;

// Renderer's methods (Object.assign onto its prototype in render.js)
export const methods = {
  snowChunk(c, meshes, d) {
    if (!d?.index.length) return;
    const T = this.T, g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(d.pos, 3));
    g.setAttribute('normal', new T.BufferAttribute(d.normal, 3, true));
    g.setAttribute('lightData', new T.BufferAttribute(d.light, 4, true));
    g.setAttribute('snowData', new T.BufferAttribute(d.snow, 4, true));
    g.setIndex(new T.BufferAttribute(d.index, 1));
    g.boundingSphere = this.chunkSphere;
    const m = meshes.snow = new T.Mesh(g, this.snowMat ||= this.litMaterial(new T.MeshLambertMaterial({ color: 0xffffff }), { snow: true }));
    m.position.set(c.cx * CHUNK, 0, c.cz * CHUNK);
    m.scale.setScalar(1 / 256);
    m.receiveShadow = true;
    m.matrixAutoUpdate = false; m.updateMatrix();
    m.userData.most = d.most;
    m.visible = false;                              // (nothing goes to the GPU until snow lies there)
    this.scene.add(m);
  },
  // Each frame: how much lies, and which chunks have any (and aren't hidden: visibility.js)
  drawSnow(v) {
    const lay = v.lay || 0, cold = v.cold || 0;
    this.U.uLay.value.set(lay, cold);
    for (const m of this.chunkMeshes.values()) if (m.snow) m.snow.visible = depthAt(m.snow.userData.most, lay, cold) > 0.01 && !!m.solid && (m.solid.layers.mask & 1) === 1;
  },
};
