// Cragmoor's Shaders looks, the sums behind them, in plain Node (games/cragmoor/render/lamps.js, looks.js, grass.js,
// mesh.js): each light's colour spreads with its light and mixes between lights; a mesh lit only by torches carries
// no colours; the marks for glass, faces under water and glowing blocks; how deep water is under its surface; the
// grass blocks listed for tufts; which grass gets a tuft or a flower; the levels (Auto by the device's tier); the
// ground wetting in rain and drying after; the moon's phases; what the looks are told each frame. (The pictures and
// their costs: browser/cragmoor-looks.cjs.)
//
//   node tools/tests/bots/cragmoor-looks.mjs

import { check, done, cpuMs } from '../lib/kit-stub.mjs';
import { meshChunk, MARK, DEPTH_STEP, POS_SCALE, POS_OFF } from '../../../games/cragmoor/mesh.js';
import { B, HEIGHT, EMIT } from '../../../games/cragmoor/defs.js';
import { encodeLamp, decodeLamp, lampRGB, lampTable, lampCode, codeRGB, LAMP_BITS, NEUTRAL } from '../../../games/cragmoor/render/lamps.js';
import { lookLevel, effectsFor, EFFECTS, stepWet, moonPhase, swayFor } from '../../../games/cragmoor/render/looks.js';
import { tuftAt } from '../../../games/cragmoor/render/grass.js';
import { startGame, run } from '../lib/cragmoor.mjs';

const N = 16 * 16 * HEIGHT, idx = (x, y, z) => x + z * 16 + y * 256;
const empty = () => Array.from({ length: 9 }, () => new Uint16Array(N));
// the vertices of a mesh: position (blocks, chunk-local), normal, light bytes, light colour (rgb)
function verts(m) {
  const out = [];
  for (let i = 0; i < m.pos.length / 3; i++) {
    out.push({ x: m.pos[i * 3] / POS_SCALE - POS_OFF, y: m.pos[i * 3 + 1] / POS_SCALE - POS_OFF, z: m.pos[i * 3 + 2] / POS_SCALE - POS_OFF,
      ny: m.normal[i * 3 + 1], sky: m.light[i * 4], blk: m.light[i * 4 + 1], ao: m.light[i * 4 + 2], w: m.light[i * 4 + 3], rgb: codeRGB(m.tile[i] >> LAMP_BITS) });
  }
  return out;
}
const near = (vs, x, y, z) => vs.filter((v) => v.ny > 100 && Math.abs(v.y - y) < 0.01).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];

// ---------------------------------------------------------------- colours kept as two numbers
{
  const bad = [];
  for (let id = 0; id < EMIT.length; id++) if (EMIT[id]) {
    const c = lampRGB(id), back = decodeLamp(...encodeLamp(c)), m = Math.max(...c);
    if (c.some((x, i) => Math.abs(x / m - back[i]) > 0.04)) bad.push(`${id}: ${c} -> ${back.map((x) => x.toFixed(2))}`);
  }
  check('every glowing block\'s colour comes back from its two numbers', !bad.length, bad.slice(0, 4).join(' | '));
  // as a vertex keeps it (11 x 11 steps), near enough
  const far = [];
  for (let id = 0; id < EMIT.length; id++) if (EMIT[id]) {
    const c = lampRGB(id), m = Math.max(...c), [a, b] = encodeLamp(c), back = codeRGB(lampCode(a | b << 8));
    if (c.some((x, i) => Math.abs(x / m - back[i]) > 0.16)) far.push(`${id}: ${c} -> ${back.map((x) => x.toFixed(2))}`);
  }
  check('…and from the step a vertex keeps, near enough (a torch exactly)', !far.length && codeRGB(lampCode(NEUTRAL)).every((x, i) => Math.abs(x - lampRGB(20)[i]) < 0.01), far.slice(0, 4).join(' | '));
  const t = lampTable(EMIT);
  check('a torch is the plain colour (128 128), lava red-orange, a crystal blue', t[B.torch] === (128 | 128 << 8) && decodeLamp(t[B.lava] & 255, t[B.lava] >> 8)[1] < 0.4 && decodeLamp(t[B.crystal] & 255, t[B.crystal] >> 8)[2] > 0.95);
}

// ---------------------------------------------------------------- the light's colour in a mesh
{
  const ch = empty(), c = ch[4];
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) c[idx(x, 10, z)] = B.stone;     // a stone floor in the open
  const torchOnly = meshChunk(ch.map((a) => a.slice()), new Uint8Array(N));
  const plain = (mm) => [...mm.solid.tile].every((t) => t >> LAMP_BITS === lampCode(NEUTRAL));
  check('a mesh lit by nothing has a torch\'s colour everywhere (the colour lives in the tile number\'s spare bits: no bigger)', plain(torchOnly) && torchOnly.solid.tile instanceof Uint16Array);
  c[idx(1, 11, 8)] = B.torch;
  const torch = meshChunk(ch.map((a) => a.slice()), new Uint8Array(N));
  check('…and a torch alone too', plain(torch));
  c[idx(1, 11, 8)] = 0;
  c[idx(1, 11, 1)] = B.lava; c[idx(9, 11, 9)] = B.crystal;
  // (the best of three each, alternating: other tests share the CPU)
  let m, ms = Infinity, ms0 = Infinity;
  for (let r = 0; r < 7; r++) {
    // (taken in turn, first one then the other, so a busy machine slows both alike)
    const lit = () => { const t0 = cpuMs(); m = meshChunk(ch.map((a) => a.slice()), new Uint8Array(N)); ms = Math.min(ms, cpuMs() - t0); };
    const torches = () => { const t0 = cpuMs(); meshChunk(torchOnly.__in || ch.map((a, i) => (i === 4 ? a.map((x) => (x === B.lava || x === B.crystal ? B.torch : x)) : a.slice())), new Uint8Array(N)); ms0 = Math.min(ms0, cpuMs() - t0); };
    if (r % 2) { torches(); lit(); } else { lit(); torches(); }
  }
  const vs = verts(m.solid);
  const byLava = near(vs, 2, 11, 3), byCrystal = near(vs, 10, 11, 11), between = near(vs, 6, 11, 6);
  check('beside lava the light is red-orange', byLava.rgb[0] === 1 && byLava.rgb[1] < 0.45 && byLava.rgb[2] < 0.15, byLava.rgb.map((x) => x.toFixed(2)).join(' '));
  check('beside a crystal it is blue', byCrystal.rgb[2] === 1 && byCrystal.rgb[0] < 0.6, byCrystal.rgb.map((x) => x.toFixed(2)).join(' '));
  // (a place takes the colour of the brightest light reaching it; where one light gives way to the other, a face's
  // corners mix them, so the colour shades from one to the other instead of a hard line)
  const mixed = vs.filter((v) => v.ny > 100 && v.blk > 0 && v.rgb[2] > 0.25 && v.rgb[2] < 0.85 && v.rgb[1] > byLava.rgb[1] + 0.1);
  check('where one light gives way to the other, the colours mix', between.blk > 0 && mixed.length >= 4, `${mixed.length} corners mixed; halfway ${between.rgb.map((x) => x.toFixed(2)).join(' ')} (block light ${between.blk})`);
  check('the light\'s strength is what it always was', byLava.blk === Math.round(14 * 17) || byLava.blk > 200, byLava.blk);
  check(`…in about the time of torches' light, which has none (${ms.toFixed(1)} ms, ${ms0.toFixed(1)} ms with torches)`, ms < ms0 * 1.3 + 3);
}

// ---------------------------------------------------------------- marks, water depth, grass listed for tufts
{
  const ch = empty(), c = ch[4];
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) { c[idx(x, 10, z)] = B.stone; c[idx(x, 11, z)] = B.turf; }
  // a pool: 1 deep at x 2, 3 deep at x 4..6
  for (let x = 2; x <= 6; x++) for (let z = 2; z <= 6; z++) { const d = x === 2 ? 1 : 3; for (let h = 0; h < d; h++) c[idx(x, 11 - h, z)] = B.water; c[idx(x, 11 - d, z)] = B.stone; }
  c[idx(10, 12, 10)] = B.glass; c[idx(12, 12, 12)] = B.glowgel; c[idx(8, 12, 8)] = B.stone;
  const m = meshChunk(ch.map((a) => a.slice()), new Uint8Array(N));
  const vs = verts(m.solid), wv = verts(m.water);
  const markOf = (x, y, z) => vs.filter((v) => v.ny > 100 && Math.abs(v.y - y) < 0.01 && v.x >= x && v.x <= x + 1 && v.z >= z && v.z <= z + 1).map((v) => v.w);
  check('glass is marked (lit windows)', markOf(10, 13, 10).every((w) => w === MARK.glass) && markOf(10, 13, 10).length > 0);
  check('a glowing block is marked (it blooms)', markOf(12, 13, 12).every((w) => w === MARK.glow) && markOf(12, 13, 12).length > 0);
  check('the floor under water is marked (caustics)', markOf(5, 9, 5).length > 0 && markOf(5, 9, 5).every((w) => w === MARK.wet));
  check('a plain block isn\'t marked', markOf(8, 13, 8).every((w) => w === 0));
  const surf = wv.filter((v) => v.ny > 100);
  const at = (x, z) => surf.find((v) => Math.abs(v.x - x) < 0.01 && Math.abs(v.z - z) < 0.01)?.ao;
  check('the water\'s surface knows how deep it is under each corner: 3 in the middle, less toward the shore', at(5, 5) === 3 * DEPTH_STEP && at(3, 4) < at(5, 5) && at(2, 2) < at(3, 4), `middle ${at(5, 5)}, near the shallow end ${at(3, 4)}, corner ${at(2, 2)}`);
  const tufts = [];
  for (let i = 0; i < m.tufts.length; i += 8) tufts.push(`${m.tufts[i]},${m.tufts[i + 1]},${m.tufts[i + 2]}`);
  check('grass open to the sky is listed for tufts (with its light), not under a block or water', tufts.includes('0,12,0') && !tufts.includes('8,12,8') && !tufts.includes('4,12,4') && m.tufts[3] === 15, `${tufts.length} listed`);
}

// ---------------------------------------------------------------- tufts and flowers by place
{
  let n = 0, fl = 0, same = true;
  for (let x = 0; x < 100; x++) for (let z = 0; z < 100; z++) { const a = tuftAt(x, z, 0.55), b = tuftAt(x, z, 0.55); if (JSON.stringify(a) !== JSON.stringify(b)) same = false; if (a) { n++; if (a[0]) fl++; } }
  check(`about half the grass has a tuft (${n} of 10000), a few of them flowers (${fl})`, same && n > 4800 && n < 6200 && fl > 200 && fl < 800);
  let l = 0; for (let x = 0; x < 100; x++) for (let z = 0; z < 100; z++) if (tuftAt(x, z, 0.35)) l++;
  check('Light has fewer', l < n * 0.75);
}

// ---------------------------------------------------------------- wind in the leaves and grass
{
  const ws = [0, 0.1, 0.2, 0.35, 0.5, 0.7, 0.85, 1, 1.4], S0 = swayFor(0);
  const sp = ws.map((w) => swayFor(w));
  const maxRatio = Math.max(...sp.map((s) => s.speed / S0.speed));
  let grows = true;
  for (let i = 1; i < sp.length; i++) if (sp[i].amp < sp[i - 1].amp || sp[i].lean < sp[i - 1].lean) grows = false;
  check(`a stronger wind sways the leaves and grass only a little faster (at most ${maxRatio.toFixed(2)}x, from calm to a gale)`, maxRatio <= 1.3 + 1e-9 && sp.every((s) => s.speed >= S0.speed), maxRatio);
  check('…but bends them farther and leans them downwind, more the stronger it blows', grows && swayFor(1).amp >= 1.5 * S0.amp && swayFor(1).lean > 0.25 && swayFor(0.5).lean > swayFor(0.25).lean * 2, JSON.stringify(sp.map((s) => [s.amp.toFixed(2), s.lean.toFixed(2)])));
  check('…and a calm day stays gentle', swayFor(0.15).lean < 0.02 && swayFor(0.15).amp < 0.8, JSON.stringify(swayFor(0.15)));
}

// ---------------------------------------------------------------- levels, wet ground, the moon
{
  check('Auto is Full, or Light on a slow phone; a chosen level stays', lookLevel({}, 'high') === 'full' && lookLevel({}, 'mid') === 'full' && lookLevel({}, 'low') === 'light' && lookLevel({ looks: 'light' }, 'high') === 'light' && lookLevel({ looks: 'full' }, 'low') === 'full');
  const F = effectsFor('full'), L = effectsFor('light');
  check('Full draws every look; Light less of the costly ones and never more', EFFECTS.every((e) => F[e] === 1 && L[e] <= F[e]) && L.grass < 1 && L.fireflies < 1 && L.wet < 1);
  let w = 0; for (let i = 0; i < 40 * 60; i++) w = stepWet(w, 1 / 60, { rain: 1, temp: 12 });
  const soaked = w; let t = 0; while (w > 0.05 && t < 3600) { w = stepWet(w, 1, { rain: 0, temp: 12, sun: 1 }); t++; }
  let w2 = soaked, t2 = 0; while (w2 > 0.05 && t2 < 3600) { w2 = stepWet(w2, 1, { rain: 0, temp: 12, cloud: 1, sun: 0.4 }); t2++; }
  let snow = 0; for (let i = 0; i < 600; i++) snow = stepWet(snow, 1 / 60, { rain: 1, temp: -4 });
  check(`rain soaks the ground in under a minute (${soaked.toFixed(2)}); it dries in a few minutes of sun (${t} s), slower under cloud (${t2} s)`, soaked === 1 && t > 60 && t < 400 && t2 > t);
  check('snow doesn\'t wet it', snow === 0);
  const ph = Array.from({ length: 9 }, (_, d) => moonPhase(d));
  check('the moon goes round its phases in 8 days (full, waning, new, waxing, full); a red or harvest moon is full', ph[0] === 0 && ph[4] === 0.5 && ph[8] === 0 && moonPhase(4, 'red') === 0 && moonPhase(5, 'harvest') === 0);
}

// ---------------------------------------------------------------- what the looks are told, in a running game
{
  const g = await startGame();
  const d = g.debug, looksView = d.looksView;
  run(g, 0.5);
  d.S.time = 0.02; d.setWeather('clear', { now: true });
  const v = looksView().looks;
  check('each frame the looks hear the hour, the ground\'s wetness, the land and the moon', v && typeof v.mist === 'number' && typeof v.groundWet === 'number' && v.level && typeof v.phase === 'number' && typeof v.stars === 'number' && typeof v.temp === 'number', JSON.stringify(v));
  d.S.time = 0.5; const noon = looksView().looks;
  check('…mist only round dawn', noon.mist === 0);
}
done();
