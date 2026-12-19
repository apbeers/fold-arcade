// Levers, buttons and pressure plates: while one is on, every door and fence gate within 2 blocks of it
// stands open; when the last one near a door goes off, the door shuts again.
//   - a lever flips on and off with X
//   - a button stays on for a moment after X
//   - a pressure plate is on while a player or a creature stands on it
// The on/off state lives in the block's meta (bit 8), so it is saved and shared like any block. The host
// runs the timers and plates, looking around each player a few times a second.
// A castle's levers (sites.js plans where) also work its drawbridge: while any of them is on, the bridge
// lies across the moat; when they are all off, it stands raised against the gatehouse.
// An ancient temple's levers (explore.js plans them) work its vault door: it opens while every lever is set
// as the carvings say (on under a sun, off under a moon) and shuts again otherwise; it can't be pushed open
// by hand, and the vault's chests stay sealed until then.

import { B, CHUNK } from './defs.js';
import { S, world, toast, kk } from './state.js';
import { snd } from './sounds.js';
import { sitesNear } from './sites.js';
import { emberholdNear } from './emberhold.js';

const REACH = 2, LOOK = 10, BUTTON_TIME = 1.5;
const timers = new Map();       // 'x,y,z' -> seconds left for a pressed button (host)
let scanT = 0;

const isSwitch = (id) => id === B.lever || id === B.button || id === B.plate;
const isDoorish = (id) => id === B.doorlo || id === B.gate;

// X on a lever or button.
export function useSwitch(x, y, z, id, k) {
  const m = world.getMeta(x, y, z);
  if (id === B.button && m & 8) return true;
  world.set(x, y, z, id, m ^ 8);
  click(k, !(m & 8));
  if (id === B.button) timers.set(`${x},${y},${z}`, BUTTON_TIME);
  doorsNear(x, y, z, k);
  if (id === B.lever && !drawbridge(x, y, z, k) && !emberGate(x, y, z, k)) templeDoor(x, y, z, k);
  return true;
}

// The temple whose lever is at (x, y, z), or whose vault door or vault chest is there (what: 'lever', 'door'
// or 'vault'), or null.
export function templeAt(x, y, z, what = 'lever') {
  return sitesNear(S.seed, Math.floor(x / CHUNK), Math.floor(z / CHUNK), 1).find((s) => s.kind === 'temple' && (
    what === 'lever' ? s.levers.some(([lx, ly, lz]) => lx === x && ly === y && lz === z)
      : what === 'door' ? s.door[0] === x && s.door[2] === z && (y === s.door[1] || y === s.door[1] + 1)
        : x >= s.vault.x0 && x <= s.vault.x1 && z >= s.vault.z0 && z <= s.vault.z1 && y >= s.vault.y0 && y <= s.vault.y1)) || null;
}
// Are a temple's levers all set right?
export function templeSolved(t) {
  return t.levers.every(([lx, ly, lz], i) => world.get(lx, ly, lz) === B.lever && !!(world.getMeta(lx, ly, lz) & 8) === !!t.pattern[i]);
}
// A temple lever moved: open or shut its vault door to match.
export function templeDoor(x, y, z, k) {
  const t = templeAt(x, y, z);
  if (!t) return false;
  const open = templeSolved(t), [dx, dy, dz] = t.door;
  if (world.get(dx, dy, dz) !== B.doorlo) return true;
  const m = world.getMeta(dx, dy, dz);
  if (!!(m & 4) === open) return true;
  world.set(dx, dy, dz, B.doorlo, m ^ 4);
  world.set(dx, dy + 1, dz, B.doorhi, m ^ 4);
  if (k) { snd.door(k, open); k.sound.tone({ freq: 70, to: open ? 110 : 50, dur: 0.8, type: 'sawtooth', vol: 0.06 }); }
  if (open) {
    toast('Stone grinds on stone: the vault door opens!', '#ffe6a0');
    S.stats.temples = (S.stats.temples || 0) + 1;
    (k || kk)?.achieve?.('puzzler');
  } else toast('The vault door grinds shut');
  return true;
}

// The castle whose lever is at (x, y, z), if any.
export function castleOfLever(x, y, z) {
  return sitesNear(S.seed, Math.floor(x / CHUNK), Math.floor(z / CHUNK), 0)
    .find((s) => s.kind === 'castle' && s.levers.some(([lx, ly, lz]) => lx === x && ly === y && lz === z)) || null;
}
// Lower or raise a castle's drawbridge to match its levers. The bridge's planks move between the two
// places; any a player broke stay broken, and nothing is built over a block someone put there.
export function drawbridge(x, y, z, k) {
  const c = castleOfLever(x, y, z);
  if (!c) return false;
  const down = c.levers.some(([lx, ly, lz]) => world.get(lx, ly, lz) === B.lever && world.getMeta(lx, ly, lz) & 8);
  const [from, to] = down ? [c.bridgeUp, c.bridgeDown] : [c.bridgeDown, c.bridgeUp];
  // the hinge row is in both; the planks that move are the rest (none if it's already that way)
  const hinge = new Set(to.map((c) => c.join()));
  let n = 0;
  for (const [bx, by, bz] of from) if (!hinge.has(`${bx},${by},${bz}`) && world.get(bx, by, bz) === B.pineplanks) { world.set(bx, by, bz, 0); n++; }
  for (const [bx, by, bz] of to) if (n > 0 && world.get(bx, by, bz) === 0) { world.set(bx, by, bz, B.pineplanks); n--; }
  if (k) { snd.door(k, down); k.sound.tone({ freq: 90, to: 60, dur: 0.6, type: 'sawtooth', vol: 0.05 }); }
  toast(down ? 'The drawbridge comes down' : 'The drawbridge goes up');
  return true;
}

// Emberhold's great gate (emberhold.js): while either of its levers is on, the gate's planks are raised into
// the arch above the gateway; both off, they come down again. A gate broken open stays open.
export function emberGate(x, y, z, k) {
  if (S?.seed == null) return false;
  const e = emberholdNear(S.seed, x, z, 60);
  if (!e || !e.levers.some(([lx, ly, lz]) => lx === x && ly === y && lz === z)) return false;
  const up = e.levers.some(([lx, ly, lz]) => world.get(lx, ly, lz) === B.lever && world.getMeta(lx, ly, lz) & 8);
  const [from, to] = up ? [e.gateShut, e.gateUp] : [e.gateUp, e.gateShut];
  let n = 0;
  for (const [bx, by, bz] of from) if (world.get(bx, by, bz) === B.pineplanks) { world.set(bx, by, bz, 0); n++; }
  for (const [bx, by, bz] of to) if (n > 0 && world.get(bx, by, bz) === 0) { world.set(bx, by, bz, B.pineplanks); n--; }
  if (k) { snd.door(k, up); k.sound.tone({ freq: 70, to: 45, dur: 0.9, type: 'sawtooth', vol: 0.06 }); }
  toast(up ? 'The great gate grinds open' : 'The great gate comes down');
  return true;
}

function click(k, on) {
  k.sound.tone({ freq: on ? 900 : 650, to: on ? 1200 : 500, dur: 0.05, type: 'square', vol: 0.05 });
}

// Is anything standing on the plate at (x, y, z)?
function pressed(x, y, z) {
  const on = (e) => e && !e.dead && Math.abs(e.x - (x + 0.5)) < 0.5 + (e.w || 0.3) && Math.abs(e.z - (z + 0.5)) < 0.5 + (e.w || 0.3) && e.y >= y - 0.05 && e.y < y + 0.6;
  return on(S.player) || (S.others || []).some(on) || S.mobs.some((m) => on(m) && !m.ride);
}

// Is a door at (x, y, z) within reach of a switch that is on?
function powered(x, y, z) {
  for (let dy = -REACH; dy <= REACH; dy++) for (let dz = -REACH; dz <= REACH; dz++) for (let dx = -REACH; dx <= REACH; dx++) {
    const id = world.get(x + dx, y + dy, z + dz);
    if (isSwitch(id) && world.getMeta(x + dx, y + dy, z + dz) & 8) return true;
  }
  return false;
}

// Open or shut the doors and gates around a switch that changed, to match every switch near each.
function doorsNear(x, y, z, k) {
  let moved = 0;
  for (let dy = -REACH - 1; dy <= REACH; dy++) for (let dz = -REACH; dz <= REACH; dz++) for (let dx = -REACH; dx <= REACH; dx++) {
    const bx = x + dx, by = y + dy, bz = z + dz, id = world.get(bx, by, bz);
    if (!isDoorish(id)) continue;
    const want = powered(bx, by, bz) || (id === B.doorlo && powered(bx, by + 1, bz));
    const m = world.getMeta(bx, by, bz), open = !!(m & 4);
    if (want === open) continue;
    const nm = m ^ 4;
    world.set(bx, by, bz, id, nm);
    if (id === B.doorlo) world.set(bx, by + 1, bz, B.doorhi, nm);
    moved++;
  }
  if (moved) snd.door(k, true);
}

// Host, every frame: buttons popping back up, plates under feet.
export function tickSwitches(dt, k) {
  for (const [key, t] of timers) {
    if (t - dt > 0) { timers.set(key, t - dt); continue; }
    timers.delete(key);
    const [x, y, z] = key.split(',').map(Number);
    if (world.get(x, y, z) !== B.button) continue;
    world.set(x, y, z, B.button, world.getMeta(x, y, z) & ~8);
    click(k, false);
    doorsNear(x, y, z, k);
  }
  if ((scanT -= dt) > 0) return;
  scanT = 0.15;
  const seen = new Set();
  for (const p of [S.player, ...(S.others || [])]) {
    const px = Math.floor(p.x), py = Math.floor(p.y), pz = Math.floor(p.z);
    for (let y = py - 4; y <= py + 4; y++) for (let z = pz - LOOK; z <= pz + LOOK; z++) for (let x = px - LOOK; x <= px + LOOK; x++) {
      const id = world.get(x, y, z);
      if (id !== B.plate && id !== B.button) continue;
      const key = `${x},${y},${z}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const m = world.getMeta(x, y, z);
      // a guest pressed a button: start its timer here
      if (id === B.button) { if (m & 8 && !timers.has(key)) { timers.set(key, BUTTON_TIME); doorsNear(x, y, z, k); } continue; }
      const on = pressed(x, y, z);
      if (on === !!(m & 8)) continue;
      world.set(x, y, z, B.plate, on ? m | 8 : m & ~8);
      click(k, on);
      doorsNear(x, y, z, k);
    }
  }
}
