// Community: adding to your world, the placing. A plan (addplan.js) is laid out on the ground where you look,
// facing the way you face: each piece becomes the blocks of its building (towns/plans.js planFor, in the style
// of the nearest town's era where there is one), fitted to the ground. A ghost preview shows where it all goes
// (the outline of every piece over the world, red where something of yours is in the way) on a small screen of
// its own (screens.js ownScreen 'addplace'): move it ◀▲▼▶ (or the d-pad), turn it ⟳ (Y), Place (A), ✕ (B).
// In Creative it goes up at once (a few hundred blocks a frame); in Survival it's a commission for the nearest
// town's builders, paid in coins with planks and stone (or more coins), built block by block (towns/work.js). A
// block only goes where there's air, a plant or bare ground, never over anyone's building. Undo takes the last
// addition back (blocks still as it left them) and, for a commission, gives back what you paid. The recipe's
// community.addWorld turns it off, or keeps it to Creative. A guest's plan goes to the host, who lays it out
// and places it the same way under the guest's name (sync.js).
//
//   layout(plan, anchor, face, rot)    -> [{ piece, L, ops, box, blocked }] (the world is only read)
//   openPreview(plan, anchor, face)    the ghost preview
//   placePlan(plan, anchor, face, rot, who, mode)   the host places it: 'creative' at once, else a commission
//   undoLast(who)                      the last addition taken back

import { S, world, kk, toast, T } from '../state.js';
import { B, I, BLOCKS, DIRS, CHUNK } from '../defs.js';
import { countItem, removeItem, addItem } from '../inventory.js';
import { sitesNear } from '../sites.js';
import { genOf } from '../worldgen.js';
import { ownScreen, openScreen, text } from '../screens.js';
import { left } from '../sched.js';
import { meKey } from '../talk/store.js';
import { addEvent } from '../talk/events.js';
import { TW } from '../towns/store.js';
import { planFor, KINDS } from '../towns/plans.js';
import { startJob, relOps, mayPlace } from '../towns/work.js';
import { lively } from '../towns/places.js';
import { tell } from '../towns/board.js';
import { SIZE } from './addplan.js';
import { GROUPS } from './projects.js';
import { ADDED, UNDO_MAX, settings, isHost, sfx } from './store.js';

export const stats = { laid: 0, placed: 0, skipped: 0, commissions: 0, undone: 0 };
const PER_FRAME = 200;                    // blocks placed a frame at most (Creative), while the frame has time
const MIN_FRAME = 20;                     // …and at least these, however busy the frame
const SLICE_MS = 1;                       // …in about this long
const COMMISSION_REACH = 200;             // a town's builders come this far

// ---- where things go
const rotDir = (face, dx, dz) => { const [fx, fz] = DIRS[face & 3], [rx, rz] = DIRS[(face + 1) & 3]; return [rx * dx + fx * dz, rz * dx + fz * dz]; };
export function faceOf(yaw) { const fx = -Math.sin(yaw), fz = -Math.cos(yaw); return Math.abs(fx) > Math.abs(fz) ? (fx > 0 ? 1 : 3) : fz > 0 ? 2 : 0; }
export function groundAt(x, z, y0) {
  for (let y = Math.min(120, y0 + 14); y >= Math.max(2, y0 - 14); y--) {
    const id = world.get(x, y, z);
    if (id < 0) return null;
    if (id > 0 && (BLOCKS[id]?.solid !== false || id === B.water) && !BLOCKS[id]?.crop && BLOCKS[id]?.shape !== 'cross') return y;
  }
  return null;
}
// which way the water is from (x, z) (0..3: DIRS), or null
export function waterDir(x, z, y0, reach = 24) {
  let best = null, bd = Infinity;
  for (let d = 0; d < 4; d++) {
    const [dx, dz] = DIRS[d];
    for (let k = 2; k <= reach; k += 2) { const y = groundAt(x + dx * k, z + dz * k, y0); if (y != null && world.get(x + dx * k, y, z + dz * k) === B.water) { if (k < bd) { bd = k; best = d; } break; } }
  }
  return best;
}
// The nearest town's site (its era's style), or none
function styleSite(x, z) {
  if ((genOf(S.seed)?.v ?? 1) < 4) return null;
  return sitesNear(S.seed, Math.floor(x / CHUNK), Math.floor(z / CHUNK), 6).filter((s) => s.kind === 'village' && s.era && s.plan)
    .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0] || null;
}
export function layout(plan, anchor, face, rot = 0) {
  const f = (face + rot) & 3, site = styleSite(anchor.x, anchor.z), out = [];
  for (const q of plan.pieces) {
    const [ox, oz] = rotDir(f, q.dx, q.dz), cx = anchor.x + ox, cz = anchor.z + oz;
    const y = groundAt(cx, cz, anchor.y) ?? anchor.y;
    const turn = (q.turn + f) & 3;
    const [w, d] = SIZE(q.piece), sw = turn & 1 ? d : w, sd = turn & 1 ? w : d;
    let L, door = (Math.atan2(anchor.x - cx, -(anchor.z - cz)) / (Math.PI / 2) + 4.5 | 0) & 3, to;
    if (Math.hypot(cx - anchor.x, cz - anchor.z) < 3) door = (f + 2 + q.turn) & 3;     // (at the spot itself: facing you)
    if (q.piece === 'harbour' || q.piece === 'bridge') {
      door = waterDir(cx, cz, y) ?? f;
      const [dx, dz] = DIRS[door], n = q.piece === 'harbour' ? 16 : 1;
      const ex = cx + dx * (n - 1), ez = cz + dz * (n - 1);
      L = { x0: Math.min(cx, ex) - (dz ? 1 : 0), z0: Math.min(cz, ez) - (dx ? 1 : 0), x1: Math.max(cx, ex) + (dz ? 1 : 0), z1: Math.max(cz, ez) + (dx ? 1 : 0), y, door };
      if (q.piece === 'bridge') { L = { x0: cx, z0: cz, x1: cx, z1: cz, y, door }; to = [cx + dx * 25, cz + dz * 25]; }
    } else L = { x0: cx - (sw >> 1), z0: cz - (sd >> 1), x1: cx - (sw >> 1) + sw - 1, z1: cz - (sd >> 1) + sd - 1, y, door };
    const ops = planFor(q.piece, L, { site, style: site?.style, seed: S.seed, get: (a, b, c) => world.get(a, b, c), to });
    let blocked = 0, x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < ops.length; i += 5) {
      const [x, yy, z, id] = [ops[i], ops[i + 1], ops[i + 2], ops[i + 3]];
      if (!mayPlace(world.get(x, yy, z), id, true)) blocked++;
      if (id === 0) continue;
      x0 = Math.min(x0, x); y0 = Math.min(y0, yy); z0 = Math.min(z0, z); x1 = Math.max(x1, x); y1 = Math.max(y1, yy); z1 = Math.max(z1, z);
    }
    out.push({ piece: q.piece, L, ops, blocked, box: Number.isFinite(x0) ? [x0, y0, z0, x1 + 1, y1 + 1, z1 + 1] : [L.x0, y, L.z0, L.x1 + 1, y + 2, L.z1 + 1] });
  }
  stats.laid++;
  return out;
}
export const opsOf = (pieces) => pieces.flatMap((p) => p.ops);
// What a commission costs: coins by the size, planks and stone by what it's made of (or coins for them)
const WOODY = new Set(GROUPS.wood.ids().concat(GROUPS.logs.ids(), [B.plankslab, B.fence, B.gate, B.doorlo, B.ladder].filter((v) => v > 0)));
const STONY = new Set(GROUPS.stone.ids().concat([B.stoneslab, B.mossrubble, B.flagstone, B.plaster, B.marblebrick].filter((v) => v > 0)));
export function priceOf(pieces) {
  let n = 0, wood = 0, stone = 0;
  for (const p of pieces) for (let i = 0; i < p.ops.length; i += 5) { const id = p.ops[i + 3]; if (!id) continue; n++; if (WOODY.has(id)) wood++; else if (STONY.has(id)) stone++; }
  return { coins: 3 + Math.ceil(n / 60), wood: Math.ceil(wood / 2), stone: Math.ceil(stone / 2), blocks: n };
}
export function billOf(price, inv) {
  const wood = Math.min(price.wood, GROUPS.wood.ids().reduce((a, id) => a + countItem(inv, id), 0));
  const stone = Math.min(price.stone, GROUPS.stone.ids().reduce((a, id) => a + countItem(inv, id), 0));
  return { coins: price.coins + Math.ceil((price.wood - wood) / 4) + Math.ceil((price.stone - stone) / 3), wood, stone };
}
export const modeFor = (creative) => { const a = settings().addWorld; return a === 'off' ? null : creative ? 'creative' : a === 'on' ? 'survival' : null; };
export const whyNot = (creative) => { const a = settings().addWorld; return a === 'off' ? 'This world doesn’t allow adding things from the chat' : !creative && a === 'creative' ? 'In this world, only Creative players can add things from the chat' : null; };
export function townFor(x, z) {
  let best = null, bd = COMMISSION_REACH;
  for (const e of lively(0)) { if (e.t.kind === 'ruin') continue; const d = Math.hypot(e.t.x - x, e.t.z - z); if (d < bd) { bd = d; best = e; } }
  return best;
}

// ---- placing (the host's)
const queue = [];
export const net = { send: null };
export function placePlan(plan, anchor, face, rot, who = meKey(), mode = 'creative', paid = null) {
  if (!isHost()) return 'only the host';
  const pieces = layout(plan, anchor, face, rot), ops = opsOf(pieces);
  if (!ops.length) return 'There’s nothing to build there';
  if (ops.length / 5 > UNDO_MAX) return 'That’s too big to add at once';
  const rec = [];
  const name = plan.name || 'something new';
  if (mode === 'creative') {
    queue.push({ ops, i: 0, rec, who, name });
    ADDED()[who] = { ops: rec, what: name, paid: {} };
  } else {
    const e = townFor(anchor.x, anchor.z);
    if (!e) return `No town’s builders within ${COMMISSION_REACH} blocks`;
    const job = { k: 'added', tn: e.key, w: who, by: '', nm: `${e.t.n}'s builders`, what: name, ...relOps(ops) };
    if (!startJob(job)) return 'The builders have too much work on just now';
    for (let i = 0; i < ops.length; i += 5) rec.push(ops[i], ops[i + 1], ops[i + 2], Math.max(0, world.get(ops[i], ops[i + 1], ops[i + 2])), world.getMeta(ops[i], ops[i + 1], ops[i + 2]) | 0, ops[i + 3]);
    ADDED()[who] = { ops: rec, what: name, job: job.i, paid: paid || {} };
    tell(e, 'added', `${e.t.n}'s builders started on ${name} for ${who === 'me' && !T?.active ? 'a traveller' : who === 'me' ? T.nameOf?.(0) || 'the host' : who}`);
    stats.commissions++;
  }
  addEvent('added', { x: anchor.x, z: anchor.z, a: `${name} was added`, w: who });
  return null;
}
export function tickAdd() {
  if (!queue.length || !world) return;
  let n = 0;
  const t0 = performance.now(), ok = () => left() > 0 && performance.now() - t0 < SLICE_MS;
  while (queue.length && n < PER_FRAME && (n < MIN_FRAME || ok())) {
    const q = queue[0];
    for (; q.i < q.ops.length && n < PER_FRAME && (n < MIN_FRAME || n % 10 || ok()); q.i += 5, n++) {
      const [x, y, z, id, meta] = [q.ops[q.i], q.ops[q.i + 1], q.ops[q.i + 2], q.ops[q.i + 3], q.ops[q.i + 4]];
      const cur = world.get(x, y, z);
      if (cur === id || !mayPlace(cur, id, true)) { stats.skipped++; continue; }
      if (q.rec.length < UNDO_MAX * 6) q.rec.push(x, y, z, cur, world.getMeta(x, y, z) | 0, id);
      world.set(x, y, z, id, meta);
      stats.placed++;
    }
    if (q.i >= q.ops.length) { queue.shift(); if (q.who === meKey()) toast(`${q.name} is built`, '#bfe8a0'); }
  }
}
export const placing = () => queue.length > 0;

// ---- undo: the blocks still as it left them go back to what was there; a commission's pay comes back
export function undoLast(who = meKey()) {
  const a = ADDED()[who];
  if (!a) return { why: 'Nothing to take back' };
  if (!isHost()) return { why: 'only the host' };
  for (let i = queue.length - 1; i >= 0; i--) if (queue[i].rec === a.ops) queue.splice(i, 1);
  if (a.job != null) TW().jobs = TW().jobs.filter((j) => j.i !== a.job);
  let n = 0;
  for (let i = a.ops.length - 6; i >= 0; i -= 6) {
    const [x, y, z, old, meta, id] = a.ops.slice(i, i + 6);
    if (world.get(x, y, z) !== id) continue;
    world.set(x, y, z, old, meta); n++;
  }
  delete ADDED()[who];
  stats.undone++;
  return { n, paid: a.paid || {}, what: a.what };
}
export function refund(paid) {
  const inv = S.player.inv;
  for (const [id, n] of Object.entries(paid || {})) if (n > 0) addItem(inv, +id, n);
}

// ---- the ghost preview (this phone's): S.ui 'addplace'
export function openPreview(plan, anchor, face, mode) {
  openScreen(S, 'addplace', { only: true, plan, anchor: { ...anchor }, face, rot: 0, mode, pieces: layout(plan, anchor, face, 0), msg: null });
  return true;
}
const BTN = [
  { id: 'left', label: '◀', x: 8 }, { id: 'up', label: '▲', x: 34 }, { id: 'down', label: '▼', x: 60 }, { id: 'right', label: '▶', x: 86 },
  { id: 'turn', label: '⟳ Turn', x: 116, w: 44 }, { id: 'place', label: 'Place', x: 166, w: 56, main: true }, { id: 'cancel', label: '✕ Cancel', x: 228, w: 56 },
];
const BTN_Y = 195, BTN_H = 18;
const boxOf = (b) => ({ x: b.x, y: BTN_Y, w: b.w || 22, h: BTN_H });
const inBox = (p, b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;
export const previewButtons = () => BTN.map((b) => ({ ...b, b: boxOf(b) }));
function act(ui, id) {
  if (id === 'cancel') { S.ui = null; toast('Nothing was added'); return; }
  if (id === 'turn') { ui.rot = (ui.rot + 1) & 3; ui.pieces = layout(ui.plan, ui.anchor, ui.face, ui.rot); kk?.sound?.play?.('select'); return; }
  if (id === 'place') { confirm(ui); return; }
  // move by 2 blocks, the way the camera looks
  const f = faceOf(S.player.yaw), d = { up: f, right: (f + 1) & 3, down: (f + 2) & 3, left: (f + 3) & 3 }[id];
  if (d == null) return;
  ui.anchor.x += DIRS[d][0] * 2; ui.anchor.z += DIRS[d][1] * 2;
  ui.anchor.y = groundAt(ui.anchor.x, ui.anchor.z, ui.anchor.y) ?? ui.anchor.y;
  ui.pieces = layout(ui.plan, ui.anchor, ui.face, ui.rot);
}
// Place: here at once (Creative), or paid for and handed to the builders (Survival); a guest's to the host
export function confirm(ui) {
  const mode = modeFor(!!S.creative);
  if (!mode) { ui.msg = { text: whyNot(!!S.creative), t: 4 }; return; }
  let paid = null;
  if (mode === 'survival') {
    const e = townFor(ui.anchor.x, ui.anchor.z);
    if (!e && !T?.guest) { ui.msg = { text: `No town’s builders within ${COMMISSION_REACH} blocks: in Survival, a town builds it for you`, t: 4 }; return; }
    const bill = billOf(priceOf(ui.pieces), S.player.inv);
    if (countItem(S.player.inv, I.coin) < bill.coins) { ui.msg = { text: `You need ${bill.coins} Moorcoins (with ${bill.wood} planks and ${bill.stone} stone)`, t: 4 }; return; }
    paid = takePay(bill);
  }
  if (net.send?.({ plan: ui.plan, anchor: ui.anchor, face: ui.face, rot: ui.rot, mode, paid })) { S.ui = null; sfx.place(kk); toast('Sent to the host to build', '#bfe8a0'); return; }
  const why = placePlan(ui.plan, ui.anchor, ui.face, ui.rot, meKey(), mode, paid);
  if (why) { if (paid) refund(paid); ui.msg = { text: why, t: 4 }; return; }
  S.ui = null;
  sfx.place(kk);
  kk?.achieve?.('architect');
  toast(mode === 'creative' ? `Adding ${ui.plan.name}…` : `The builders will put up ${ui.plan.name}: watch it go up`, '#bfe8a0');
}
// paying: what was taken, by item id, so Undo can give it back
function takePay(bill) {
  const inv = S.player.inv, paid = {};
  const take = (id, n) => { const k = Math.min(n, countItem(inv, id)); if (k) { removeItem(inv, id, k); paid[id] = (paid[id] || 0) + k; } return n - k; };
  take(I.coin, bill.coins);
  for (const [g, n0] of [['wood', bill.wood], ['stone', bill.stone]]) { let n = n0; for (const id of GROUPS[g].ids()) if (n > 0) n = take(id, n); }
  return paid;
}
function update(S2, k, dt) {
  const ui = S2.ui, inp = k.input;
  if (ui.msg && (ui.msg.t -= dt) <= 0) ui.msg = null;
  const p = k.ui.menuPoint(inp.pointer());
  if (p?.released) {
    const b = previewButtons().find((q) => inBox(p, q.b));
    if (b) act(ui, b.id);
    else if (p.y < 40) act(ui, 'cancel');
  }
  if (inp.pressed('b')) { act(ui, 'cancel'); return false; }
  if (inp.pressed('a')) act(ui, 'place');
  if (inp.pressed('y')) act(ui, 'turn');
  for (const d of ['left', 'up', 'down', 'right']) if (inp.pressed(d)) act(ui, d);
  return !!S2.ui;
}
// The ghost: each piece's outline over the world (the 3D camera's projection, into the menu's own space)
function project(v, three, x, y, z) {
  v.set(x, y, z).project(three.camera);
  if (v.z > 1 || v.z < -1) return null;
  return [(v.x + 1) / 2 * 320, (1 - v.y) / 2 * 225];
}
function drawGhost(ctx, ui) {
  const three = kk?.three;
  if (!three?.camera || !three.THREE) return 0;
  const v = drawGhost.v ||= new three.THREE.Vector3(), f = kk.ui.menuFit?.();
  const fit = (q) => (f ? [(q[0] - f.ox) / f.s, (q[1] - f.oy) / f.s] : q);
  let drawn = 0;
  for (const pc of ui.pieces) {
    const [x0, y0, z0, x1, y1, z1] = pc.box, bad = pc.blocked > pc.ops.length / 5 * 0.1;
    const P = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]].map(([a, b, c]) => project(v, three, a, b, c));
    const E = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    ctx.strokeStyle = bad ? '#ff7060' : '#8af0ff'; ctx.lineWidth = 1;
    ctx.fillStyle = bad ? '#ff706033' : '#8af0ff2a';
    if (P[0] && P[1] && P[2] && P[3]) { ctx.beginPath(); [0, 1, 2, 3].forEach((i, j) => { const q = fit(P[i]); if (j) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath(); ctx.fill(); }
    ctx.beginPath();
    for (const [a, b] of E) if (P[a] && P[b]) { const qa = fit(P[a]), qb = fit(P[b]); ctx.moveTo(qa[0], qa[1]); ctx.lineTo(qb[0], qb[1]); drawn++; }
    ctx.stroke();
  }
  return drawn;
}
function draw(ctx, S2) {
  const ui = S2.ui;
  ui.drawn = drawGhost(ctx, ui);
  ctx.fillStyle = '#10141cd8'; ctx.fillRect(0, 42, 320, 22); ctx.fillRect(0, 192, 320, 33);
  const mode = modeFor(!!S.creative), names = ui.pieces.map((p) => KINDS[p.piece]?.name.replace(/^an? /, '') || p.piece);
  text(ctx, ui.plan.name, 8, 50, { size: 8, color: '#ffe28a' });
  const price = mode === 'survival' ? billOf(priceOf(ui.pieces), S.player.inv) : null;
  text(ctx, `${names.join(', ').slice(0, 60)}${price ? ` · ${price.coins} coins${price.wood ? `, ${price.wood} planks` : ''}${price.stone ? `, ${price.stone} stone` : ''}` : mode === 'creative' ? ' · Creative: at once' : ''}`, 8, 59, { size: 6, weight: 'normal', color: '#c8d0e0' });
  for (const b of previewButtons()) {
    ctx.fillStyle = b.main ? '#2c4a2a' : b.id === 'cancel' ? '#3a2228' : '#1c2230';
    ctx.fillRect(b.b.x, b.b.y, b.b.w, b.b.h);
    text(ctx, b.label, b.b.x + b.b.w / 2, b.b.y + b.b.h / 2, { size: 7, align: 'center', color: b.id === 'cancel' ? '#ffb0b0' : '#e8ecf2' });
  }
  text(ctx, ui.msg?.text || '◀▲▼▶ move · Y turn · A place · B cancel', 160, 220, { size: 5.5, align: 'center', weight: 'normal', color: ui.msg ? '#ffd08a' : '#7d879a' });
}
ownScreen('addplace', { update, draw });
export const addDebug = { queue, act, drawGhost, update };
