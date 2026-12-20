// Cragmoor: pets and companions. A tamed dog or cat (and a horse, for a name and staying put) is yours: X on
// it with nothing it eats in hand opens its menu (Follow me, Sit, Stay here, Go home to bed, Name…), a dye
// colours its collar, its name floats over its head, and a dog or cat following you now and then digs up
// a small treasure (the recipe's rules.pets: digging, digMinutes). What a pet knows is m.pet (mobs.js
// cleanPet: owner, name, collar, what it was told, its spot and bed), saved with the kept animals and sent
// to guests in 'mobs'; guests ask the host with 'pet' messages. Each pet remembers its owner by player id,
// so in a shared world it follows only them.

import { S, world, T, kk, R, toast } from './state.js';
import { MOBS, cleanPet } from './mobs.js';
import { ITEMS, I, B, BLOCKS, COLORS } from './defs.js';
import { dropLoose } from './farm.js';
import { SPECIMEN, SHELL0, SHELLS, UNKNOWN_FOSSIL, CURIO, RARE_CURIOS } from './collect.js';

export const BED_RANGE = 32;          // how far a pet looks for a pet bed when told to go home
const NAMES = ['Biscuit', 'Bramble', 'Pip', 'Moss', 'Juniper', 'Pebble', 'Clover', 'Sorrel', 'Tansy', 'Rook', 'Fennel', 'Whin'];
const DIG_GROUND = () => new Set([B.turf, B.dirt, B.sand, B.gravel, B.redsand, B.mud, B.snow, B.snowturf].filter(Boolean));

// This phone's player's id (the same one together.js sends as pid): an online account's, else the phone's own.
export function myPid() {
  let id = kk?.online?.account?.()?.id || kk?.store?.get('playerId', null);
  if (!id && kk?.store) { id = Math.random().toString(36).slice(2, 10); kk.store.set('playerId', id); }
  return id || 'me';
}
const ownerOf = (from) => (from == null ? myPid() : T?.players?.get(from)?.pid || String(from));
export const petRules = () => {
  const p = S.recipe?.rules?.pets;
  const on = p === false ? false : p?.digging !== false;
  return { digging: on, digMinutes: Math.max(1, Math.min(30, Number(p?.digMinutes) || 6)) };
};
const canHavePet = (m) => m && m.tame && m.hp > 0 && (MOBS[m.type].pet || MOBS[m.type].rideable) && !MOBS[m.type].boat;
const kind = (m) => MOBS[m.type].name.toLowerCase();
export const petName = (m) => m.pet?.n || `Your ${kind(m)}`;

// The nearest pet bed (block 400) to a point, or null.
export function nearestPetBed(x, y, z, r = BED_RANGE) {
  let best = null, bd = Infinity;
  const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
  for (let dy = -6; dy <= 6; dy++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    if (world.get(bx + dx, by + dy, bz + dz) !== B.petbed) continue;
    const d = dx * dx + dy * dy * 4 + dz * dz;
    if (d < bd) { bd = d; best = [bx + dx + 0.5, by + dy, bz + dz + 0.5]; }
  }
  return best;
}

// The host (or a world of one) does what a pet's owner asked: op follow, sit, stay, home, name (v), collar (v).
// Returns a word for the toast, or null when it can't.
export function applyPet(m, op, v, from = null) {
  if (!canHavePet(m)) return null;
  const who = ownerOf(from);
  const p = m.pet = cleanPet(m.pet || {});
  if (p.o && p.o !== who) return null;               // someone else's pet
  p.o = who;
  m.kept = true;
  if (op === 'sit' || op === 'follow') p.md = op;
  else if (op === 'stay') { p.md = 'stay'; p.sp = [m.x, m.y, m.z]; }
  else if (op === 'home') {
    const bed = nearestPetBed(m.x, m.y, m.z);
    if (!bed) return null;
    p.md = 'home'; p.h = bed;
  } else if (op === 'name' && typeof v === 'string' && v.trim()) p.n = v.trim().slice(0, 20);
  else if (op === 'collar' && Number.isInteger(v) && v >= 0 && v < COLORS.length) p.c = v;
  else if (op !== 'claim') return null;
  m.pet = cleanPet(p);
  return op;
}

// Ask for it: the host does it, a guest sends it (and shows it at once on its own copy).
function ask(m, op, v) {
  if (T?.guest) {
    T.s.send('pet', { id: m.id, op, v }, 0);
    if (op === 'name') m.pet = { ...(m.pet || {}), n: String(v).slice(0, 20) };
    if (op === 'collar') m.pet = { ...(m.pet || {}), c: v };
    if (op === 'sit' || op === 'follow' || op === 'stay' || op === 'home') m.pet = { ...(m.pet || {}), md: op };
    return op;
  }
  return applyPet(m, op, v);
}
export function petMessages(T) {
  T.extra.pet = (d, from) => {
    if (!T.host || !d || typeof d.op !== 'string') return;
    const m = S.mobs.find((o) => o.id === d.id);
    if (m) applyPet(m, d.op, d.v, from);
  };
}

const SAID = {
  follow: (n) => `${n} will follow you`, sit: (n) => `${n} sits and waits`, stay: (n) => `${n} will stay round here`,
  home: (n) => `${n} goes home to its bed`,
};

// X on a creature (player.js, before feeding): true when it was your pet and something happened.
export function usePet(m, slot, k) {
  if (!canHavePet(m)) return false;
  const t = MOBS[m.type], it = slot && ITEMS[slot.id];
  if (it && (t.eats?.includes(slot.id) || slot.id === I.saddle)) return false;   // feeding and saddling as before
  if (t.rideable && m.saddled) return false;          // a saddled horse: X rides it
  if (m.pet?.o && m.pet.o !== myPid()) { toast(`This ${kind(m)} belongs to someone else`); return true; }
  if (it?.dye != null && t.pet) {
    ask(m, 'collar', it.dye);
    toast(`${petName(m)} has a ${COLORS[it.dye][1].toLowerCase()} collar now`, COLORS[it.dye][2]);
    k.sound.play('select');
    return true;
  }
  openPetMenu(m, k);
  return true;
}

export function openPetMenu(m, k) {
  const t = MOBS[m.type], name = petName(m), md = m.pet?.md || 'follow';
  const done = (op, v) => {
    S.reader = null;
    const r = ask(m, op, v);
    if (r && SAID[op]) toast(SAID[op](petName(m)), '#ffd8a0');
    k.sound.play('select');
  };
  const nameIt = async () => {
    S.reader = null;
    const ui = kk?.online?.ui;
    const got = ui?.askName ? await ui.askName({ title: `Name your ${kind(m)}`, value: m.pet?.n || '', help: 'Its name shows over its head.', button: 'Name', placeholder: NAMES[m.id % NAMES.length] || 'Name' })
      : NAMES[Math.floor(Math.random() * NAMES.length)];
    if (got && got.trim()) { ask(m, 'name', got.trim()); toast(`Hello, ${got.trim().slice(0, 20)}!`, '#ffd8a0'); }
  };
  const bed = t.pet && !T?.guest ? nearestPetBed(m.x, m.y, m.z) : true;
  const options = t.pet ? [
    { label: md === 'follow' ? 'Follow me (now)' : 'Follow me', go: () => done('follow') },
    { label: md === 'sit' ? 'Sit (now)' : 'Sit', go: () => done('sit') },
    { label: md === 'stay' ? 'Stay here (now)' : 'Stay here', go: () => done('stay') },
    { label: md === 'home' ? 'Go home to bed (now)' : 'Go home to bed', go: () => done('home'), off: !bed, why: `No pet bed within ${BED_RANGE} blocks: make one at a workbench (2 wool, 1 planks) and put it down.` },
    { label: 'Name…', go: nameIt },
  ] : [
    { label: md === 'stay' ? 'Stay here (now)' : 'Stay here', go: () => done('stay') },
    { label: md === 'stay' ? 'Free to roam' : 'Free to roam (now)', go: () => done('follow') },
    { label: 'Name…', go: nameIt },
  ];
  const doing = { follow: t.pet ? 'following you' : 'roaming', sit: 'sitting', stay: 'staying put', home: 'at home' }[md];
  const line = t.pet ? (t.name === 'Dog' ? 'It wags its tail and looks up at you.' : 'It blinks slowly at you and purrs.')
    : 'It nuzzles your shoulder. Put a saddle on it to ride.';
  S.reader = { mode: 'talk', title: name, sub: `${t.name} · ${doing}${t.pet ? ' · a dye in hand colours its collar' : ''}`, lines: [line], options };
}

// ---------------------------------------------------------------- digging (the host)
// A dog or cat following its owner, on soft ground, now and then digs up a small treasure.
export function treasure(r = Math.random()) {
  if (r < 0.32) return [SPECIMEN, 1, SHELL0 + Math.floor(Math.random() * SHELLS.length)];
  if (r < 0.52) return [SPECIMEN, 1, UNKNOWN_FOSSIL];
  if (r < 0.80) return [I.coin, 1 + Math.floor(Math.random() * 3), 0];
  if (r < 0.95) return [I.flint || I.coin, 1, 0];
  return [CURIO, 1, RARE_CURIOS[Math.floor(Math.random() * RARE_CURIOS.length)]];
}
let ground = null;
export function tickPets(dt) {
  S.pid = myPid();                    // (mobs.js: a pet follows only its owner)
  const rules = petRules();
  if (!rules.digging) return;
  ground ||= DIG_GROUND();
  const all = [S.player, ...(S.others || [])];
  for (const m of S.mobs) {
    const p = m.pet;
    if (!p || !p.o || !m.tame || m.hp <= 0 || !MOBS[m.type].pet || p.md !== 'follow' || m.baby > 0) continue;
    const owner = all.find((o) => !o.dead && (o === S.player ? myPid() : o.pid) === p.o);
    if (!owner || Math.hypot(owner.x - m.x, owner.z - m.z) > 10) continue;
    if (!Number.isFinite(p.dg)) p.dg = rules.digMinutes * 60 * (0.6 + Math.random() * 0.8);
    p.dg -= dt;
    if (p.dg > 0 || !m.onGround) continue;
    const below = world.get(Math.floor(m.x), Math.floor(m.y - 0.5), Math.floor(m.z));
    if (!ground.has(below)) { p.dg = 5; continue; }  // not here: try again in a moment
    p.dg = rules.digMinutes * 60 * (0.6 + Math.random() * 0.8);
    const [id, n, dmg] = treasure();
    dropLoose(id, m.x, m.y + 0.3, m.z, n, { dmg, pop: true });
    R?.burst?.(m.x, m.y + 0.1, m.z, BLOCKS[below].side, 10, 1.5);
    if (owner === S.player) toast(`${petName(m)} dug something up!`, '#ffd8a0');
  }
}

// ---------------------------------------------------------------- names over their heads (the HUD)
export function drawPetNames(ctx) {
  const three = kk?.three, P = S.player;
  if (!three?.camera || !three.THREE) return;
  const list = T?.guest ? [...T.mobs.values()] : S.mobs;
  const v = drawPetNames.v ||= new three.THREE.Vector3();
  let any = false;
  for (const m of list) {
    const n = typeof m.pet?.n === 'string' ? m.pet.n.slice(0, 20) : '';
    if (!n || Math.hypot(m.x - P.x, m.z - P.z) > 24) continue;
    v.set(m.x, m.y + (m.h || 0.8) + 0.4, m.z).project(three.camera);
    if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) continue;
    const x = (v.x + 1) / 2 * 320, y = (1 - v.y) / 2 * 225;
    if (y < 42 || y > 196) continue;                 // not under the status bar or over the hotbar
    if (!any) { ctx.save(); ctx.font = 'bold 7px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; any = true; }
    const w = ctx.measureText(n).width + 8, c = m.pet.c >= 0 ? COLORS[m.pet.c]?.[2] : null;
    ctx.fillStyle = '#00000080'; ctx.fillRect(x - w / 2, y - 5, w, 10);
    if (c) { ctx.fillStyle = c; ctx.fillRect(x - w / 2, y + 4, w, 1); }
    ctx.fillStyle = '#ffffff'; ctx.fillText(n, x, y + 0.5);
  }
  if (any) ctx.restore();
}
