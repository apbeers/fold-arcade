// Cragmoor's chunk meshes (games/cragmoor/mesh.js): faces joined into bigger quads (greedy meshing) draw exactly
// what the faces one by one drew (at every block face's middle the same tile, the same place in it, the same light,
// and shade; no face lost or added; everything else untouched), with far fewer triangles; the packed vertices are
// smaller; the triangles are kept by section of height; and each section's open sides (cave culling,
// visibility.js) are right for solid rock, open air and a tunnel; and the culling search, in a cave and on the
// land, leaves out no section that a ray from the eye can reach (thousands of rays through the blocks), skips
// many, and is quick. On seed 12345's land (hamlets, hills, lakes, caves).
//
//   node tools/tests/bots/cragmoor-mesh.mjs

import { check, done, timeInTurns } from '../lib/kit-stub.mjs';
import { generateChunk } from '../../../games/cragmoor/gen.js';
import { meshChunk, sectionVis, buildRegion, POS_SCALE, POS_OFF, UV_OFF, SECTIONS, SECTION } from '../../../games/cragmoor/mesh.js';
import { CHUNK, HEIGHT, B } from '../../../games/cragmoor/defs.js';
import { PAIR, methods as cullMethods } from '../../../games/cragmoor/visibility.js';
import { OPAQUE } from '../../../games/cragmoor/defs.js';

const cpuMs = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
const SEED = 12345;
// chunks: the spawn, a hamlet, hills, plains, lakes, caves
const SPOTS = [[0, 0], [-20, -42], [3, 3], [40, -20], [5, 9], [-7, 2], [-19, -44], [13, 11]];
function input(cx, cz) {
  const around = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) around.push(generateChunk(SEED, cx + dx, cz + dz).blocks);
  return { around, meta: generateChunk(SEED, cx, cz).meta };
}
const mesh = (inp, greedy) => meshChunk(inp.around.map((b) => b.slice()), inp.meta, { greedy });

// Every axis-aligned quad with whole-block corners (block faces, joined or not), sampled at each block face's middle:
// the triangle holding the point, its corners' values mixed by where it is in it.
function faces(m, cells, others) {
  const P = m.pos, I = m.index, n = I.length / 6;
  // (a joined face reaches 1/256 of a block past its edges, mesh.js OVERLAP, so no hairline shows between it and
  // the faces that meet it part way along: the corners count as the whole number they sit next to)
  const pos = (v, a) => { const x = P[v * 3 + a] / POS_SCALE - POS_OFF, r = Math.round(x); return Math.abs(x - r) <= 1 / POS_SCALE + 1e-9 ? r : x; };
  for (let q = 0; q < n; q++) {
    const tri = [[I[q * 6], I[q * 6 + 1], I[q * 6 + 2]], [I[q * 6 + 3], I[q * 6 + 4], I[q * 6 + 5]]];
    const vs = [...new Set([...tri[0], ...tri[1]])];
    const ax = [0, 1, 2].find((a) => vs.every((v) => pos(v, a) === pos(vs[0], a)));
    const whole = vs.every((v) => [0, 1, 2].every((a) => Number.isInteger(pos(v, a))));
    const key = vs.map((v) => [0, 1, 2].map((a) => pos(v, a)).join(',')).sort().join(';');
    if (ax === undefined || !whole) { others.push(`${key}|${vs.map((v) => m.tile[v]).join(',')}`); continue; }
    const ua = (ax + 1) % 3, va = (ax + 2) % 3, nrm = m.normal[vs[0] * 3 + ax];
    const us = vs.map((v) => pos(v, ua)), wv = vs.map((v) => pos(v, va));
    const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...wv), v1 = Math.max(...wv);
    const sec = Math.floor(Math.min(...vs.map((v) => pos(v, 1))) / SECTION);
    for (let u = u0; u < u1; u++) for (let v = v0; v < v1; v++) {
      const pu = u + 0.5, pv = v + 0.5;
      let val = null;
      for (const t of tri) {
        const [a, b, c] = t.map((i) => [pos(i, ua), pos(i, va)]);
        const det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
        const l1 = ((b[1] - c[1]) * (pu - c[0]) + (c[0] - b[0]) * (pv - c[1])) / det, l2 = ((c[1] - a[1]) * (pu - c[0]) + (a[0] - c[0]) * (pv - c[1])) / det, l3 = 1 - l1 - l2;
        if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
        const mix = (arr, k, j) => l1 * arr[t[0] * k + j] + l2 * arr[t[1] * k + j] + l3 * arr[t[2] * k + j];
        const fr = (x) => ((x % 1) + 1) % 1;
        val = [mix(m.light, 4, 0), mix(m.light, 4, 1), mix(m.light, 4, 2), mix(m.light, 4, 3),
          fr(mix(m.uv, 2, 0) / POS_SCALE - UV_OFF), fr(mix(m.uv, 2, 1) / POS_SCALE - UV_OFF), m.tile[t[0]]];
        break;
      }
      const cell = [0, 0, 0]; cell[ax] = pos(vs[0], ax); cell[ua] = u; cell[va] = v;
      const k = `${ax}${nrm > 0 ? '+' : '-'}${cell.join(',')}`;
      if (cells.has(k)) cells.get(k).dup = true;
      cells.set(k, { val, sec });
    }
  }
}

// ---------------------------------------------------------------- greedy meshing draws the same
{
  let trisA = 0, trisB = 0, bytesA = 0, bytesB = 0, cellsN = 0;
  const bad = [];
  for (const [cx, cz] of SPOTS) {
    const inp = input(cx, cz);
    const a = mesh(inp, false), b = mesh(inp, true);
    for (const k of ['solid', 'water']) {
      trisA += a[k].index.length / 3; trisB += b[k].index.length / 3;
      bytesA += a[k].tile.length * 27 + a[k].index.byteLength;     // as they were before: float positions and atlas uvs, 27 bytes a vertex
      for (const x of Object.values(b[k])) if (x?.byteLength) bytesB += x.byteLength;
    }
    const ca = new Map(), cb = new Map(), oa = [], ob = [];
    faces(a.solid, ca, oa); faces(b.solid, cb, ob);
    cellsN += ca.size;
    if (ca.size !== cb.size) bad.push(`${cx},${cz}: ${ca.size} faces one by one, ${cb.size} joined`);
    for (const [k, A] of ca) {
      const Bv = cb.get(k);
      if (!Bv || Bv.dup || !Bv.val) { bad.push(`${cx},${cz} ${k}: ${Bv ? 'drawn twice' : 'missing'}`); continue; }
      const d = A.val.map((x, i) => Math.abs(x - Bv.val[i]));
      if (d.some((x, i) => x > (i >= 4 && i < 6 ? 1e-3 : 1e-3 * 255)) || A.sec !== Bv.sec) bad.push(`${cx},${cz} ${k}: ${A.val.map((x) => +x.toFixed(3))} vs ${Bv.val.map((x) => +x.toFixed(3))}`);
      if (bad.length > 6) break;
    }
    if (oa.sort().join('|') !== ob.sort().join('|')) bad.push(`${cx},${cz}: other shapes changed (${oa.length} vs ${ob.length})`);
    if (bad.length > 6) break;
  }
  const mid = (x) => [...x].sort((p, q) => p - q)[x.length >> 1];
  // The cost, timed once both ways are warm (the first few chunks are mostly the JIT compiler's time), in turns,
  // each chunk's fastest of eight: other work on the machine only ever adds time.
  const inputs = SPOTS.map(([cx, cz]) => input(cx, cz));
  const ways = [(i) => mesh(inputs[i], false), (i) => mesh(inputs[i], true)];
  timeInTurns(ways, SPOTS.length, 2);
  const [tA, tB] = timeInTurns(ways, SPOTS.length, 8);
  check(`joined faces draw exactly what the faces one by one drew (${cellsN} block faces in ${SPOTS.length} chunks)`, !bad.length, bad.slice(0, 6).join(' | '));
  check(`…with fewer triangles: ${trisB} for ${trisA} (${Math.round(100 - trisB / trisA * 100)}% fewer)`, trisB < trisA * 0.92);
  check(`…and smaller, packed: ${(bytesB / 1024) | 0} KB for ${(bytesA / 1024) | 0} KB as faces one by one in floats`, bytesB < bytesA * 0.7);
  check(`joining costs little time in the worker (${mid(tB).toFixed(1)} ms a chunk, ${mid(tA).toFixed(1)} ms without)`, mid(tB) < mid(tA) * 1.6 + 3);
}

// ---------------------------------------------------------------- sections
{
  const inp = input(0, 0), m = mesh(inp, true);
  const s = m.solid.sections;
  const order = [...Array(SECTIONS).keys()].every((i) => s[i] <= s[i + 1]) && s[SECTIONS] === m.solid.index.length;
  let inSec = true;
  const P = m.solid.pos, I = m.solid.index;
  for (let sec = 0; sec < SECTIONS && inSec; sec++) for (let i = s[sec]; i < s[sec + 1]; i++) {
    const y = P[I[i] * 3 + 1] / POS_SCALE - POS_OFF;
    if (y < sec * SECTION - 1e-6 || y > (sec + 1) * SECTION + 1 + 1e-6) { inSec = false; break; }
  }
  check('the triangles are kept by section of height, in order, each inside its section', order && inSec, [...s].join(','));
  // open sides: solid rock sees nothing, open air sees everything, a straight tunnel joins its two ends only
  const fill = (fn) => { const chunks = []; for (let i = 0; i < 9; i++) { const c = new Uint16Array(CHUNK * CHUNK * HEIGHT); for (let y = 0; y < HEIGHT; y++) for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) c[x + z * CHUNK + y * CHUNK * CHUNK] = fn(i, x, y, z); chunks.push(c); } return chunks; };
  const rock = sectionVis(buildRegion(fill(() => B.stone)));
  const air = sectionVis(buildRegion(fill(() => 0)));
  const tunnel = sectionVis(buildRegion(fill((i, x, y, z) => (i === 4 && y >= 20 && y < 22 && z >= 7 && z < 9 ? 0 : B.stone))));
  const bit = (a, b) => 1 << PAIR[a * 6 + b];
  check('section sides: rock joins none, air joins all, an east-west tunnel joins east and west only', rock.every((v) => v === 0) && air.every((v) => v === 0x7fff)
    && tunnel[1] === bit(0, 1) && tunnel[0] === 0 && tunnel[2] === 0, `${[...tunnel].slice(0, 3)}`);
}

// ---------------------------------------------------------------- cave culling never hides what can be seen
{
  const R0 = 4;                                  // chunks meshed round the middle one (9 x 9)
  const scene = (mx, mz) => {
    const blocks = new Map(), get = (cx, cz) => { const k = cx + ',' + cz; if (!blocks.has(k)) blocks.set(k, generateChunk(SEED, cx, cz)); return blocks.get(k); };
    const sectionsSeen = Object.assign({ camera: { fov: 70, aspect: 320 / 265 }, rich: false }, cullMethods);
    const stub = () => ({ userData: {}, layers: { set() {} }, geometry: { setDrawRange() {} } });
    for (let dz = -R0; dz <= R0; dz++) for (let dx = -R0; dx <= R0; dx++) {
      const cx = mx + dx, cz = mz + dz, around = [];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) around.push(get(cx + b, cz + a).blocks.slice());
      const m = meshChunk(around, get(cx, cz).meta);
      sectionsSeen.sectionsOf({ cx, cz }, { solid: stub(), water: stub() }, m);
    }
    const block = (x, y, z) => { if (y < 0 || y >= HEIGHT) return 0; const c = get(Math.floor(x / CHUNK), Math.floor(z / CHUNK)); return c.blocks[(x - Math.floor(x / CHUNK) * CHUNK) + (z - Math.floor(z / CHUNK) * CHUNK) * CHUNK + y * CHUNK * CHUNK]; };
    return { R: sectionsSeen, block };
  };
  // the sections a ray from the eye meets (every block with something drawn, to the first solid one)
  function rays(sc, eye, yaw, pitch, n = 3000) {
    const need = new Set(), cam = sc.R.camera, half = Math.atan(Math.tan(cam.fov * Math.PI / 360) * Math.hypot(1, cam.aspect));
    const cp = Math.cos(pitch), fw = [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
    const up0 = Math.abs(fw[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nz = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
    const r1 = nz(cr(fw, up0)), r2 = cr(r1, fw);
    const lim = R0 * CHUNK - 2;
    for (let i = 0; i < n; i++) {
      const th = Math.acos(1 - Math.random() * (1 - Math.cos(half))), ph = Math.random() * Math.PI * 2;
      const d = [0, 1, 2].map((k) => fw[k] * Math.cos(th) + (r1[k] * Math.cos(ph) + r2[k] * Math.sin(ph)) * Math.sin(th));
      let x = Math.floor(eye[0]), y = Math.floor(eye[1]), z = Math.floor(eye[2]);
      const st = d.map((v) => (v > 0 ? 1 : -1)), td = d.map((v) => Math.abs(1 / v));
      const tm = [0, 1, 2].map((k) => { const p = eye[k], c = Math.floor(p); return (d[k] > 0 ? c + 1 - p : p - c) * td[k]; });
      for (let s = 0; s < 400; s++) {
        const k = tm[0] < tm[1] ? (tm[0] < tm[2] ? 0 : 2) : (tm[1] < tm[2] ? 1 : 2);
        if (k === 0) x += st[0]; else if (k === 1) y += st[1]; else z += st[2];
        tm[k] += td[k];
        if (y < 0 || y >= HEIGHT || Math.abs(x - eye[0]) > lim || Math.abs(z - eye[2]) > lim) break;
        const id = sc.block(x, y, z);
        if (id) need.add(`${Math.floor(x / CHUNK)},${Math.floor(y / SECTION)},${Math.floor(z / CHUNK)}`);
        if (OPAQUE[id]) break;
      }
    }
    return need;
  }
  const missing = (sc, need) => [...need].filter((k) => { const [cx, sy, cz] = k.split(',').map(Number); const s = [...sc.R.secInfo.values()].find((q) => q.cx === cx && q.cz === cz); return !(s.seen === sc.R.cullGen && s.mask & (1 << sy)); });
  // a cave: an open block deep under the land with open blocks round it
  const cave = scene(5, 9);
  let eye = null;
  for (let y = 12; y < 45 && !eye; y++) for (let z = -14; z < 30 && !eye; z++) for (let x = -14; x < 30 && !eye; x++) {
    const wx = 5 * CHUNK + x, wz = 9 * CHUNK + z;
    if ([[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]].every(([a, b, c]) => !OPAQUE[cave.block(wx + a, y + b, wz + c)]) && OPAQUE[cave.block(wx, y + 12, wz)]) eye = [wx + 0.5, y + 0.6, wz + 0.5];
  }
  const out = [];
  let bad = [], tms = [];
  check('a cave to look from', !!eye);
  for (const [name, sc, e] of [['cave', cave, eye], ['land', scene(40, -20), null]]) {
    let at = e;
    if (!at && name === 'cave') continue;
    if (!at) { const x = 40 * CHUNK + 8, z = -20 * CHUNK + 8; let y = HEIGHT - 1; while (y > 0 && !OPAQUE[sc.block(x, y, z)]) y--; at = [x + 0.5, y + 2.6, z + 0.5]; }
    let total = 0, seen = 0;
    for (const [yaw, pitch] of [[0, 0], [1.6, -0.4], [3.1, 0.3], [4.7, -0.9], [0.8, 0.8]]) {
      sc.R.cullDirty = true;
      const t0 = cpuMs(); seen += sc.R.cullSections(at[0], at[1], at[2], yaw, pitch); tms.push(cpuMs() - t0);
      total += sc.R.secInfo.size * SECTIONS;
      const lost = missing(sc, rays(sc, at, yaw, pitch));
      if (lost.length) bad.push(`${name} looking ${yaw},${pitch}: ${lost.slice(0, 4).join(' ')}`);
    }
    out.push(`${name}: ${Math.round(seen / total * 100)}% of sections searched as seen`);
  }
  const mid = (x) => [...x].sort((p, q) => p - q)[x.length >> 1];
  check(`cave culling leaves out nothing a ray from the eye meets (in a cave and on the land, 5 views each)`, !bad.length, bad.slice(0, 3).join(' | '));
  check(`…and leaves out much: ${out.join(', ')}`, out.every((l) => +l.match(/(\d+)%/)[1] < 60));
  check(`…in little time: ${mid(tms).toFixed(2)} ms a search (81 chunks)`, mid(tms) < 4);
}
done();
