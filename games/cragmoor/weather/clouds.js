// Cragmoor weather: the blocky clouds' plan, kept on every phone that draws (render/clouds.js draws it).
// A field of cells round you (n x n cells of 12 blocks, fewer on small phones: limits()), worked out a few rows
// a frame by the scheduler ('clouds', deferrable) from weather/sky.js: the weather here, the front coming down
// the wind, the weather systems drifting across the map. When a field is done it becomes boxes: runs of
// cells merged into one box, anvils on thunderheads, rain curtains under distant storms, and the shade they
// cast (a small texture the ground's shader reads). The pattern drifts with the wind between builds.

import { S, R, T } from '../state.js';
import { system, left, tier } from '../sched.js';
import { fieldRows, cellsNear, styleOf, mixStyle, LAYER, BASE_Y } from './sky.js';
import { skyNow } from '../weather.js';
import { ecoOn } from '../eco.js';

const SIZE = 14;
const SIDE = { low: 60, mid: 80, high: 100 };     // cells a side: 840 to 1400 blocks across
const C = { F: null, row: 0, ready: null, drift: [0, 0], buildT: 0, cellsT: 0, cells: [], ver: 0, busy: false };

function fresh(n) {
  const N = n * n;
  return { n, size: SIZE, h: new Uint8Array(N), base: new Uint8Array(N), dark: new Uint8Array(N), rain: new Uint8Array(N), snow: new Uint8Array(N), tower: new Uint8Array(N) };
}

// Start a new field round the player, from the sky as it is now.
function begin() {
  const n = SIDE[tier()] || 80;
  if (!C.F || C.F.n !== n) C.F = fresh(n);
  const F = C.F, P = S.player, sk = skyNow();
  F.ox = Math.floor((P.x - C.drift[0]) / SIZE) - (n >> 1);
  F.oz = Math.floor((P.z - C.drift[1]) / SIZE) - (n >> 1);
  F.drift = [C.drift[0], C.drift[1]]; F.px = P.x; F.pz = P.z;
  F.here = sk.here; F.next = sk.next; F.prog = sk.prog; F.wind = sk.wind;
  F.tallK = sk.tallK;
  F.cells = C.cells.map((c) => ({ ...c, look: c.look }));
  C.row = 0; C.busy = true;
}

// The finished field as boxes: [x0, z0, w, d] and [y0, height, dark, kind] each, in cloud space (add the drift).
// (Written into reused scratch arrays, copied out once: a field makes no garbage beyond its result.)
let BX = new Float32Array(8192), SH = new Float32Array(2048), nb = 0, ns = 0;
function grow(a, need) { if (need <= a.length) return a; const b = new Float32Array(Math.max(need, a.length * 2)); b.set(a); return b; }
function box(a, b, c, d, e, f, g, h) { if (nb + 8 > BX.length) BX = grow(BX, nb + 8); BX[nb++] = a; BX[nb++] = b; BX[nb++] = c; BX[nb++] = d; BX[nb++] = e; BX[nb++] = f; BX[nb++] = g; BX[nb++] = h; }
function shaft(a, b, c, d, e, f, g, h) { if (ns + 8 > SH.length) SH = grow(SH, ns + 8); SH[ns++] = a; SH[ns++] = b; SH[ns++] = c; SH[ns++] = d; SH[ns++] = e; SH[ns++] = f; SH[ns++] = g; SH[ns++] = h; }
function emit() {
  const F = C.F, n = F.n;
  nb = 0; ns = 0;
  const shade = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) {
    let i = 0;
    while (i < n) {
      const o = j * n + i, h = F.h[o];
      if (!h) { i++; continue; }
      const b = F.base[o], dk = F.dark[o] >> 4;
      let e = i + 1;
      while (e < n && F.h[j * n + e] === h && F.base[j * n + e] === b && (F.dark[j * n + e] >> 4) === dk && !F.tower[j * n + e] && !F.tower[o]) e++;
      const y0 = BASE_Y - b, top = y0 + h * LAYER;
      box((F.ox + i) * SIZE, (F.oz + j) * SIZE, (e - i) * SIZE, SIZE, y0, h * LAYER, F.dark[o] / 255, F.snow[o]);
      for (let q = i; q < e; q++) shade[j * n + q] = Math.min(255, 110 + F.dark[o] * 0.55 + h * 4);
      if (F.tower[o]) {
        // an anvil: a wide flat top blown downwind
        const [wx, wz] = F.wind, w = SIZE * 5;
        box((F.ox + i) * SIZE + wx * SIZE * 2 - w / 2 + SIZE / 2, (F.oz + j) * SIZE + wz * SIZE * 2 - w / 2 + SIZE / 2, w, w, top - LAYER, LAYER * 1.5, F.dark[o] / 400, 0);
      }
      i = e;
    }
    // rain curtains: under rainy cells, every other one (they're soft and wide)
    for (let i2 = (j & 1); i2 < n; i2 += 2) {
      const o = j * n + i2;
      if (F.rain[o] > 60 && F.h[o]) shaft((F.ox + i2) * SIZE - 3, (F.oz + j) * SIZE - 3, SIZE * 2.4, SIZE * 2.4, 40, BASE_Y - F.base[o] - 40, F.rain[o] / 255, F.snow[o]);
    }
  }
  C.ready = { boxes: BX.slice(0, nb), shafts: SH.slice(0, ns), shade, n, size: SIZE, ox: F.ox, oz: F.oz, ver: ++C.ver };
}

// Each frame: drift with the wind, the systems near every 3 s, a few rows of the field, a new field every 1.5 s.
export function tickClouds(dt) {
  if (!S?.player || S.phase === 'title' && !S.player) return;
  const sk = skyNow();
  const [wx, wz, ws] = sk.wind, sp = 1.2 + ws * 9;
  C.drift[0] += wx * sp * dt; C.drift[1] += wz * sp * dt;
  if ((C.cellsT -= dt) <= 0) {
    C.cellsT = 3;
    const n = SIDE[tier()] || 80;
    C.cells = (sk.systems || []).filter((c) => c.d < n * SIZE * 0.75).map((c) => ({ ...c, look: styleOf(c.form) }));
  }
  C.buildT -= dt;
  if (!C.busy && C.buildT <= 0) { begin(); C.buildT = ecoOn() ? 4 : 1.5; }   // (battery saver: rebuilt less often)
  if (!C.busy) return;
  const F = C.F, per = Math.max(6, F.n >> 3);
  let did = false;
  while (C.row < F.n) {
    const to = Math.min(F.n, C.row + per);
    fieldRows(F, C.row, to);
    C.row = to; did = true;
    if (left() <= 0) break;
  }
  // the boxes in a frame of their own when this one is spent
  if (C.row >= F.n && (!did || left() > 0)) { emit(); C.busy = false; }
}
// Bots and the perf test: a whole field at once; or frame by frame as a phone builds it (each step's cost,
// timed by `time`, is what a frame pays: outside a frame the scheduler has no time left, so one slice a step).
export function buildCloudsNow() { C.buildT = 0; C.busy = false; tickClouds(0); while (C.busy) tickClouds(0); return cloudsView(); }
export function buildCloudsSliced(time) {
  C.buildT = 0; C.busy = false;
  const steps = [];
  do steps.push(time(() => tickClouds(0))); while (C.busy);
  return steps;
}

// What render/clouds.js draws: the latest boxes, the drift now, and the cloud's shade over a spot (0..1).
export function cloudsView() { return C.ready ? { ...C.ready, drift: C.drift } : null; }
export function cloudShadeAt(x, z) {
  const r = C.ready;
  if (!r) return 0;
  const i = Math.floor((x - C.drift[0]) / r.size) - r.ox, j = Math.floor((z - C.drift[1]) / r.size) - r.oz;
  if (i < 0 || j < 0 || i >= r.n || j >= r.n) return 0;
  return r.shade[j * r.n + i] / 255;
}

system('clouds', { phase: 'frame', eco: 'slower', order: 212, budget: 0.6, defer: true, when: () => !!R && !T?.dedicated, tick: (dt) => tickClouds(dt) });
