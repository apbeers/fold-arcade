// Cragmoor: an endless block world to explore, dig, build in and survive. Days are
// bright and calm; at night, and down in the caves, creatures come out of the dark.
// Mine wood and stone, craft tools and torches, build a shelter with a bedroll, find
// copper, iron and sunstone deep below, and forge armor.
//
// Controls ('fps' controller): left stick moves (push all the way to sprint); drag the
// look pad to look; on the pad, hold your thumb still to mine and tap to use / place.
// A jump (and swim up), B mine / attack, X use / place / eat, Y bag, L / R change the
// held item, SELECT crafting, START pause.
//
// Pieces: gen.js (terrain), mesh.js (light + meshes), worker.js, world.js (chunks,
// edits, saves), physics.js, mobs.js, inventory.js, defs.js (blocks, items, recipes),
// render.js (Three.js view), textures.js (art), screens.js (HUD and menus).

import { World } from './world.js';
import { step, GRAVITY, blockHitsEntity } from './physics.js';
import { BLOCKS, ITEMS, B, I, SEA, HEIGHT, CHUNK, DIRS, breakInfo, SOLID, isFuel, dropsOf } from './defs.js';
import { column, BIOMES, ruinLoot } from './gen.js';
import { MOBS, updateMobs, trySpawn, damageMob, spawnMob, feed, wants, alertPets, packAnimals, unpackAnimals } from './mobs.js';
import { newBag, addItem, removeItem, wear, armorPoints, isBlockItem } from './inventory.js';
import { drawHUD, drawScreen, updateScreen, openScreen, closeScreen, text } from './screens.js';
import { Renderer } from './render.js';
import { createTogether } from './together.js';

const DAY = 720;                    // seconds for a full day and night
const EYE = 1.62;
const REACH = 5;
const VIEW_RADIUS = [3, 4, 6];      // chunks, by the View distance option
let S = null;                       // everything that is saved (and some that isn't)
let world = null;
let R = null;                       // the Renderer (3D only)
let kk = null;
let T = null;                       // playing together (together.js), made once
let quietDrops = false;             // the host applying a guest's digging: what falls is theirs

// What together.js gets to use.
const G = {
  get S() { return S; }, get world() { return world; }, get k() { return kk; }, get R() { return R; },
  give: (id, n) => give(id, n), toast: (t, c) => toast(t, c),
  hurtPlayer: (dmg, from) => hurtPlayer(dmg, from, kk),
  copyOf: (id) => copyOf(id), enterShared: (w, m, copy) => enterShared(w, m, copy), applyMerge: (m) => applyMerge(m),
  markChest: (key) => markChest(key), listWorld: () => listWorld(),
  worlds: () => worldList(), switchWorld: (id) => switchWorld(id), deleteWorld: (id) => deleteWorld(id),
  playerState: () => playerState(), applyMode: (m) => applyMode(m),
  closeMenu: () => closeScreen(S), mobHooks: () => mobHooks(kk),
  plantGrower: (x, y, z) => plantGrower(x, y, z), hearts: (m) => hearts(m), logGone: (x, y, z) => logGone(x, y, z),
  set quietDrops(v) { quietDrops = v; },
};

// Hooks the screens use, set on every new S.
function wire() {
  S.setMode = setMode;
  S.isGuest = () => !!T?.guest;
  S.togetherRows = () => T.rows();
  S.togetherHelp = () => T.help();
}

const DEFAULT_OPTS = { shadows: true, view: 1, sens: 5, invert: false, autoJump: true, debug: false, shaders: true, track: true, growAway: false, v: 4 };

function newState(seed) {
  return {
    phase: 'title', seed, worldId: 'w' + Math.floor(Math.random() * 36 ** 6).toString(36),
    time: 0.04, day: 0,
    player: newPlayer(),
    spawn: null,
    mobs: [], spits: [], loose: [], eggs: [], ui: null, toast: null,
    chests: {}, growers: {},
    stats: { mined: 0, placed: 0, kills: 0, crafted: 0 },
    creative: false,      // Creative mode: no harm, no hunger, any item, flying, instant mining
    peaceful: false,      // Peaceful: no monsters, no hunger, health comes back
    timeLock: false,      // Creative: the day stands still
    opts: { ...DEFAULT_OPTS },
    daylight: 1,
  };
}

function newPlayer() {
  return {
    x: 0.5, y: 80, z: 0.5, vx: 0, vy: 0, vz: 0, w: 0.3, h: 1.8,
    yaw: 0, pitch: -0.1, hp: 20, food: 20, exhaust: 0, air: 10,
    inv: newBag(), armor: [null, null, null, null], hand: 0,
    hurtT: 0, regenT: 0, starveT: 0, drownT: 0, burnT: 0,
    onGround: false, fallPeak: null, frozen: true,
    mine: null, useT: 0, attackT: 0, bob: 0, stepDist: 0,
  };
}

// ---------------------------------------------------------------- world setup

function findSpawn(seed) {
  for (let r = 0; r < 4000; r += 16) {
    for (let a = 0; a < 8; a++) {
      const x = Math.round(Math.cos(a * 0.785) * r), z = Math.round(Math.sin(a * 0.785) * r);
      const c = column(seed, x, z);
      if (c.h > SEA + 1 && c.h < SEA + 30 && (c.biome === 0 || c.biome === 1)) return [x + 0.5, c.h + 1, z + 0.5];
    }
  }
  return [0.5, 90, 0.5];
}

// Rendered frames per second (draw() runs once per frame the browser paints), averaged over
// half a second, plus the slowest frame in that window.
const fpsMeter = { last: 0, n: 0, t0: 0, worst: 0 };
function countFrame() {
  const now = performance.now(), m = fpsMeter;
  if (now - m.last > 1000) { m.n = 0; m.t0 = 0; m.worst = 0; }   // back from the pause menu
  else m.worst = Math.max(m.worst, now - m.last);
  m.last = now; m.n++;
  if (!m.t0) m.t0 = now;
  else if (now - m.t0 >= 500) {
    S.fps = { fps: m.n * 1000 / (now - m.t0), worst: m.worst };
    m.n = 0; m.t0 = now; m.worst = 0;
  }
}

// The direction with the longest clear view at eye level, so a new game doesn't start facing a hill.
function openYaw(P) {
  let best = 0, bestD = -1;
  for (let a = 0; a < 8; a++) {
    const yaw = a * Math.PI / 4, dx = -Math.sin(yaw), dz = -Math.cos(yaw);
    let d = 0;
    while (d < 24 && !world.isSolid(P.x + dx * d, P.y + EYE, P.z + dz * d) && !world.isSolid(P.x + dx * d, P.y + EYE + 1, P.z + dz * d)) d += 0.5;
    if (d > bestD) { bestD = d; best = yaw; }
  }
  return best;
}

function startWorld(k, { freshChanges = false } = {}) {   // freshChanges: a copy just merged
  if (world) stopWorld();
  S.name ||= worldName(S.seed);
  world = new World({
    seed: S.seed, worldId: S.worldId, db: k.db, freshChanges, radius: VIEW_RADIUS[S.opts.view], workers: !!R,
    chests: S.chests, growers: S.growers,
    onMesh: (c, data) => R?.setChunk(c, data),
    onUnload: (c) => R?.removeChunk(c),
    onPop: (x, y, z, id) => popDrop(x, y, z, id),
  });
  if (!S.spawn) S.spawn = findSpawn(S.seed);
  world.track = !!S.shared;
  T?.attach(world);
  if (S.phase !== 'title') listWorld();
  setTimeout(() => world?.prune?.(worldList().map((w) => w.id)), 4000);
}

// ---------------------------------------------------------------- worlds on this phone
// The world being played is the kit's save; the others wait in k.db ("save:<id>"), listed in
// k.store 'worlds'. A shared world has the same id on every phone that has a copy.
const NAME_A = ['Amber', 'Mossy', 'Frost', 'Hollow', 'Copper', 'Misty', 'Sunken', 'Bramble', 'Ember', 'Silver', 'Windy', 'Quiet'];
const NAME_B = ['Moor', 'Vale', 'Reach', 'Fen', 'Crag', 'Glen', 'Downs', 'Barrow', 'Heath', 'Tor', 'Mere', 'Hollows'];
function worldName(seed) { return `${NAME_A[seed % 12]} ${NAME_B[Math.floor(seed / 12) % 12]}`; }
const memVault = new Map();          // no IndexedDB (Node): kept in memory
const vault = {
  get: (key) => (kk.db ? kk.db.get(key) : Promise.resolve(memVault.get(key))),
  set: (key, v) => (kk.db ? kk.db.set(key, v) : Promise.resolve(memVault.set(key, structuredClone(v)))),
  del: (key) => (kk.db ? kk.db.del(key) : Promise.resolve(memVault.delete(key))),
};
function worldList() { return kk?.store.get('worlds', []) || []; }
function listWorld() {
  if (!S || S.phase === 'title') return;
  const list = worldList().filter((w) => w.id !== S.worldId);
  list.unshift({ id: S.worldId, name: S.name || worldName(S.seed), seed: S.seed, shared: !!S.shared });
  kk.store.set('worlds', list);
}
// Put the world being played away (it stays in the list).
function stashWorld() {
  if (!S || S.phase === 'title' || !world) return Promise.resolve();
  const d = game.save(kk);
  listWorld();
  return vault.set(`save:${S.worldId}`, d);
}
async function switchWorld(id) {
  if (T.active || id === S.worldId) return;
  const d = await vault.get(`save:${id}`);
  if (!d) { toast('That world isn’t on this phone any more', '#ff9a8a'); return; }
  await stashWorld();
  game.load(d, kk);
  toast(S.name);
}
async function deleteWorld(id) {
  if (id === S.worldId) return;
  kk.store.set('worlds', worldList().filter((w) => w.id !== id));
  await vault.del(`save:${id}`);
  world?.prune(worldList().map((w) => w.id));
}

// ---------------------------------------------------------------- shared worlds
// A chest's contents changed (since the copies last met).
function markChest(key) { if (world?.track) (S.chestChanged ||= {})[key] = 1; }

// What this phone's copy of a shared world has changed since it last met the others: { save,
// changes: [x, y, z, id, meta, ...], chests: { key: slots | null } }, or null if there's no copy.
async function copyOf(id) {
  let save, changes;
  if (S.worldId === id && world && S.phase !== 'title') { save = game.save(kk); changes = world.changeList(); }
  else {
    if (!worldList().some((w) => w.id === id)) return null;
    save = await vault.get(`save:${id}`);
    if (!save) return null;
    changes = (kk.db ? await kk.db.get(`${id}:changes`) : null) || [];
  }
  const chests = {};
  for (const key of Object.keys(save.chestChanged || {})) chests[key] = save.chests?.[key] || null;
  return { save, changes: Array.from(changes), chests };
}

// The host: another copy's changes come in. Where both changed the same block or chest, ours stays.
async function applyMerge(m) {
  const keep = [];
  const list = m.changes || [];
  for (let i = 0; i < list.length; i += 5) if (!world.changes.has(`${list[i]},${list[i + 1]},${list[i + 2]}`)) keep.push(...list.slice(i, i + 5));
  quietDrops = true;
  try { await world.editAnywhere(keep); } finally { quietDrops = false; }
  let chests = 0;
  for (const [key, slots] of Object.entries(m.chests || {})) {
    if (S.chestChanged?.[key]) continue;
    if (slots) S.chests[key] = slots; else delete S.chests[key];
    markChest(key); chests++;
  }
  return { blocks: keep.length / 5, conflicts: (list.length - keep.length) / 5, chests };
}

// A guest: into the shared world, as the host has it. Our copy (if any) gives our bag; the
// world it held is now merged and comes over from the host.
function enterShared(w, m, copy) {
  if (S.worldId !== w.worldId) stashWorld();
  stopWorld();
  const opts = S.opts;
  S = newState(w.seed);
  wire();
  S.opts = opts;
  Object.assign(S, { worldId: w.worldId, name: w.name, shared: true, time: m.time, day: m.day, spawn: m.spawn, chests: m.chests || {}, growers: m.growers || {}, chestChanged: {} });
  applyMode(m.mode);
  const P = S.player;
  const mine = copy?.save?.player || m.you;
  if (mine) { const { bed, ...rest } = mine; Object.assign(P, rest); }
  S.bed = copy?.save ? copy.save.bed || null : m.you?.bed || null;
  if (copy?.save?.stats) S.stats = copy.save.stats;
  [P.x, P.y, P.z] = w.at;
  Object.assign(P, { frozen: true, vx: 0, vy: 0, vz: 0, flying: false });
  S.phase = 'play';
  startWorld(kk, { freshChanges: true });
}

// ---------------------------------------------------------------- playing together
// What a guest's host keeps for them.
function playerState() {
  const P = S.player;
  return { x: P.x, y: P.y, z: P.z, yaw: P.yaw, pitch: P.pitch, hp: P.hp, food: P.food, exhaust: P.exhaust, air: P.air, inv: P.inv, armor: P.armor, hand: P.hand, bed: S.bed || null };
}

function applyMode(m) {
  S.creative = !!m.creative; S.peaceful = !!m.peaceful; S.timeLock = !!m.timeLock;
  if (!S.creative) S.player.flying = false;
  if (S.peaceful) clearMonsters();
}

function stopWorld() {
  if (!world) return;
  world.flush();
  for (const c of world.chunks.values()) R?.removeChunk(c);
  world.stop();
  world = null;
}

// A block that fell off (its support went): give it back if it's near.
function popDrop(x, y, z, id) {
  if (quietDrops) return;
  const P = S.player;
  if (Math.hypot(x - P.x, y - P.y, z - P.z) > 8) return;
  for (const [gid, n] of dropsOf(id)) give(gid, n);
  R?.burst(x + 0.5, y + 0.5, z + 0.5, BLOCKS[id].side, 6);
}

function give(id, n, dmg = 0) {
  const left = addItem(S.player.inv, id, n, dmg);
  if (left) toast('Bag full', '#ff9a8a');
  return left;
}

function toast(textS, color) { S.toast = { text: textS, t: 1.6, color }; }

// ---------------------------------------------------------------- sounds
const snd = {
  dig: (k, id) => k.sound.noise({ dur: 0.05, vol: BLOCKS[id]?.tool === 'pick' ? 0.05 : 0.035 }),
  break: (k) => { k.sound.noise({ dur: 0.12, vol: 0.08 }); k.sound.tone({ freq: 140, to: 70, dur: 0.1, type: 'triangle', vol: 0.08 }); },
  place: (k) => k.sound.tone({ freq: 200, to: 120, dur: 0.06, type: 'triangle', vol: 0.12 }),
  step: (k) => k.sound.noise({ dur: 0.03, vol: 0.018 }),
  hurt: (k) => k.sound.tone({ freq: 420, to: 200, dur: 0.14, type: 'sawtooth', vol: 0.1 }),
  eat: (k) => [0, 0.1, 0.2].forEach((d) => k.sound.noise({ dur: 0.05, vol: 0.06, delay: d })),
  pickup: (k) => k.sound.tone({ freq: 1100, to: 1500, dur: 0.05, vol: 0.05 }),
  splash: (k) => k.sound.noise({ dur: 0.3, vol: 0.06 }),
  swing: (k) => k.sound.noise({ dur: 0.04, vol: 0.02 }),
  mob: (k, name, m) => {
    const t = m.type;
    if (name === 'mobdie') { k.sound.tone({ freq: t === 'skitter' ? 900 : 160, to: 50, dur: 0.35, type: 'sawtooth', vol: 0.09 }); return; }
    if (t === 'shambler') k.sound.tone({ freq: 110, to: 80, dur: 0.25, type: 'sawtooth', vol: 0.09 });
    else if (t === 'skitter') k.sound.tone({ freq: 1400, to: 900, dur: 0.08, type: 'square', vol: 0.05 });
    else if (t === 'spitter') k.sound.tone({ freq: 300, to: 500, dur: 0.12, type: 'triangle', vol: 0.08 });
    else k.sound.tone({ freq: t === 'hopper' ? 900 : 260, to: t === 'hopper' ? 600 : 180, dur: 0.12, type: 'square', vol: 0.07 });
  },
};

// ---------------------------------------------------------------- damage
function hurtPlayer(dmg, from, k, { armor = true } = {}) {
  const P = S.player;
  if (S.phase !== 'play' || S.creative || P.hurtT > 0 || P.hp <= 0 || dmg <= 0) return;
  if (kk?.net?.pairing) return;      // nobody gets hurt while scanning codes
  if (armor) {
    const pts = armorPoints(P.armor);
    dmg *= 1 - Math.min(0.8, pts * 0.04);
    for (let i = 0; i < 4; i++) if (P.armor[i] && wear(P.armor, i)) toast('Your armor broke', '#ff9a8a');
  }
  P.hp = Math.max(0, P.hp - dmg);
  P.hurtT = 0.5;
  if (from?.type && !T.guest) alertPets(S, from);      // your dog or cat goes for it
  P.exhaust += 0.1;
  if (from) {
    const dx = P.x - from.x, dz = P.z - from.z, d = Math.hypot(dx, dz) || 1;
    P.vx += dx / d * 6; P.vz += dz / d * 6; P.vy = Math.max(P.vy, 4.5);
  }
  k.shake(3);
  snd.hurt(k);
  if (P.hp <= 0) die(k);
}

function die(k) {
  S.phase = 'dead';
  S.player.dead = true;
  S.deadT = 0;
  closeScreen(S);
  k.sound.play('die');
}

function respawn() {
  const P = S.player;
  const [x, y, z] = S.bed || S.spawn;
  Object.assign(P, { x, y, z, vx: 0, vy: 0, vz: 0, hp: 20, food: 20, exhaust: 0, air: 10, fallPeak: null, frozen: true, hurtT: 0, mine: null, dead: false });
  S.phase = 'play';
}

// ---------------------------------------------------------------- view helpers
function lookDir(P) {
  const cp = Math.cos(P.pitch);
  return [-Math.sin(P.yaw) * cp, Math.sin(P.pitch), -Math.cos(P.yaw) * cp];
}

// The creature under the crosshair, if it's nearer than the block.
// Hit a creature and keep B (or the look pad) held: the view turns to follow it, so you can
// chase it with the stick and keep swinging. Let go, kill it, or let it get away to stop.
function trackFoe(P, inp, dt) {
  const m = P.foe;
  if (!m) return;
  if (!(inp.held('b') || inp.held('zr')) || m.hp <= 0 || !S.mobs.includes(m)) { P.foe = null; return; }
  const tx = m.x - P.x, ty = m.y + m.h * 0.55 - (P.y + EYE), tz = m.z - P.z;
  const flat = Math.hypot(tx, tz);
  if (Math.hypot(flat, ty) > 12) { P.foe = null; return; }
  if (flat < 0.3) return;
  const f = 1 - Math.exp(-10 * dt);
  let dyaw = Math.atan2(-tx, -tz) - P.yaw;
  dyaw = ((dyaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  P.yaw += dyaw * f;
  P.pitch += (Math.max(-1.2, Math.min(1.2, Math.atan2(ty, flat))) - P.pitch) * f;
}

function mobUnderCrosshair(P, maxT) {
  const [dx, dy, dz] = lookDir(P);
  const ox = P.x, oy = P.y + EYE, oz = P.z;
  let best = null, bestT = maxT;
  for (const m of S.mobs) {
    if (m === P.riding) continue;
    const min = [m.x - m.w - 0.1, m.y, m.z - m.w - 0.1], max = [m.x + m.w + 0.1, m.y + m.h, m.z + m.w + 0.1];
    let t0 = 0, t1 = bestT;
    const o = [ox, oy, oz], d = [dx, dy, dz];
    let ok = true;
    for (let a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-9) { if (o[a] < min[a] || o[a] > max[a]) { ok = false; break; } continue; }
      let ta = (min[a] - o[a]) / d[a], tb = (max[a] - o[a]) / d[a];
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      if (t0 > t1) { ok = false; break; }
    }
    if (ok && t0 < bestT) { bestT = t0; best = m; }
  }
  return best;
}

function nearStations(P) {
  const st = new Set();
  for (let y = -3; y <= 3; y++) for (let z = -4; z <= 4; z++) for (let x = -4; x <= 4; x++) {
    const b = world.get(P.x + x, P.y + 1 + y, P.z + z);
    if (b === B.workbench) st.add('bench');
    else if (b === B.forge) st.add('forge');
  }
  return st;
}

// ---------------------------------------------------------------- actions

function heldSlot() { return S.player.inv[S.player.hand]; }

function breakBlock(t, k) {
  const P = S.player;
  const held = heldSlot();
  const { drops } = breakInfo(t.id, held?.id ?? null);
  const def = BLOCKS[t.id];
  if (S.creative) {
    if (t.id === B.chest) { delete S.chests[`${t.x},${t.y},${t.z}`]; markChest(`${t.x},${t.y},${t.z}`); }
    if (t.id === B.doorlo || t.id === B.doorhi) world.set(t.x, t.id === B.doorlo ? t.y + 1 : t.y - 1, t.z, 0, 0);
    world.set(t.x, t.y, t.z, 0, 0);
    if (t.id === B.ashlog || t.id === B.pinelog) logGone(t.x, t.y, t.z);
    R?.burst(t.x + 0.5, t.y + 0.5, t.z + 0.5, def.side, 16);
    snd.break(k);
    return;
  }
  if (drops) {
    const got = dropsOf(t.id);
    for (const [gid, n] of got) give(gid, n);
    if (got.length) snd.pickup(k);
  }
  if (held && ITEMS[held.id].tool && def.hardness > 0) if (wear(P.inv, P.hand)) toast('Your tool broke', '#ff9a8a');
  if (t.id === B.chest) {
    const key = `${t.x},${t.y},${t.z}`;
    for (const s of S.chests[key] || []) if (s) give(s.id, s.n, s.dmg);
    delete S.chests[key];
    markChest(key);
  }
  world.set(t.x, t.y, t.z, 0, 0);
  if (t.id === B.ashlog || t.id === B.pinelog) logGone(t.x, t.y, t.z);
  P.exhaust += 0.005;
  S.stats.mined++;
  R?.burst(t.x + 0.5, t.y + 0.5, t.z + 0.5, def.side, 16);
  snd.break(k);
}

// Use what's under the crosshair (doors, chests, stations, bedrolls, bushes).
function interact(t, k) {
  const P = S.player;
  const { id, x, y, z } = t;
  if (id === B.doorlo || id === B.doorhi) {
    const by = id === B.doorlo ? y : y - 1;
    const m = world.getMeta(x, by, z) ^ 4;
    world.set(x, by, z, B.doorlo, m);
    world.set(x, by + 1, z, B.doorhi, m);
    k.sound.tone({ freq: m & 4 ? 330 : 240, dur: 0.07, type: 'triangle', vol: 0.1 });
    return true;
  }
  if (id === B.gate) {
    const m = world.getMeta(x, y, z) ^ 4;
    world.set(x, y, z, B.gate, m);
    k.sound.tone({ freq: m & 4 ? 330 : 240, dur: 0.07, type: 'triangle', vol: 0.1 });
    return true;
  }
  if (BLOCKS[id].crop && BLOCKS[id].crop.next == null) {
    // tap a ripe crop: pick it and plant it again with one of what it gave
    const seed = id === B.grain3 ? I.seeds : I.sweetroot;
    const got = dropsOf(id);
    for (const g of got) if (g[0] === seed) { g[1]--; break; }
    for (const [gid, n] of got) if (n > 0) { give(gid, n); toast(`+${n} ${ITEMS[gid].name}`, '#c8f0a0'); }
    world.set(x, y, z, id === B.grain3 ? B.grain0 : B.root0, 0);
    plantGrower(x, y, z);
    R?.burst(x + 0.5, y + 0.4, z + 0.5, BLOCKS[id].side, 8);
    snd.pickup(k);
    return true;
  }
  if (id === B.chest) {
    const key = `${x},${y},${z}`;
    // Chests you build start empty (see place); the ones in ruins hold something.
    if (!S.chests[key]) S.chests[key] = ruinLoot(S.seed, x, y, z);
    const json = JSON.stringify(S.chests[key]);
    openScreen(S, 'chest', { chest: { slots: S.chests[key], title: 'Chest', key, base: json, orig: json } });
    k.sound.tone({ freq: 180, to: 260, dur: 0.12, type: 'triangle', vol: 0.1 });
    return true;
  }
  if (id === B.workbench || id === B.forge) {
    S.stations = nearStations(P);
    openScreen(S, 'craft');
    return true;
  }
  if (id === B.bedroll) {
    S.bed = [x + 0.5, y + 1, z + 0.5];
    if (T.guest) { toast('Spawn point set. The host rests for everyone.'); return true; }
    if (S.daylight < 0.35) {
      const threat = S.mobs.some((m) => MOBS[m.type].hostile && Math.hypot(m.x - P.x, m.z - P.z) < 10);
      if (threat) toast('You can’t rest with creatures nearby', '#ff9a8a');
      else { S.sleepT = 0.01; toast('Resting until morning…'); }
    } else toast('Spawn point set. You can rest at night.');
    return true;
  }
  if (id === B.berrybush) {
    give(I.berries, 1 + (Math.random() < 0.5 ? 1 : 0));
    world.set(x, y, z, B.bush, 0);
    S.growers[`${x},${y},${z}`] = 60 + Math.random() * 120;
    snd.pickup(k);
    return true;
  }
  return false;
}

function eat(slot, k) {
  const P = S.player;
  const food = ITEMS[slot.id].food;
  if (P.food >= 20) { toast('You’re full'); return false; }
  P.food = Math.min(20, P.food + food);
  P.exhaust = Math.max(0, P.exhaust - food * 0.5);
  removeItem(P.inv, slot.id, 1);
  toast(`${ITEMS[slot.id].name} +${food}`, '#ffd08a');
  snd.eat(k);
  return true;
}

// Put the held block against the face of the target.
function place(t, k) {
  const P = S.player;
  const slot = heldSlot();
  if (!slot) return false;
  const it = ITEMS[slot.id];
  let x = t.x + t.face[0], y = t.y + t.face[1], z = t.z + t.face[2];
  // Replaceable blocks (tufts, water) are replaced in place.
  if (BLOCKS[t.id].replace && t.id !== B.water) { x = t.x; y = t.y; z = t.z; }
  const here = world.get(x, y, z);
  if (here < 0 || !(here === 0 || BLOCKS[here].replace)) return false;
  if (y <= 0 || y >= HEIGHT - 1) return false;
  const yawDir = ((Math.round(-P.yaw / (Math.PI / 2)) % 4) + 4) % 4;   // 0 = facing -z
  let id = it.block, meta = 0;
  if (it.places === 'door') {
    id = B.doorlo;
    meta = (yawDir + 2) % 4;
    if (world.get(x, y + 1, z) !== 0 || !SOLID[world.get(x, y - 1, z)]) return false;
  } else if (it.plants != null) {
    id = it.plants;
    if (t.id !== B.farmland || t.face[1] !== 1) return false;
  } else if (id == null) return false;
  if (id === B.gate) meta = yawDir % 2 ? 1 : 0;    // across the way you're facing
  const def = BLOCKS[id];
  if (id === B.torch || id === B.ladder) {
    if (t.face[1] === -1) return false;
    if (t.face[1] === 0) {
      const wall = DIRS.findIndex(([dx, dz]) => dx === -t.face[0] && dz === -t.face[2]);
      meta = id === B.torch ? wall + 1 : wall;
    } else if (id === B.ladder) return false;
  }
  if (def.shape === 'slab') meta = t.face[1] === -1 || (t.face[1] === 0 && t.hitY > 0.5) ? 1 : 0;
  if (def.needsSupport && !world.hasSupport(x, y, z, id, meta)) return false;
  // Not inside yourself or a creature.
  if (blockHitsEntity(x, y, z, id, meta, P)) return false;
  for (const m of [...S.mobs, ...(S.others || [])]) if (blockHitsEntity(x, y, z, id, meta, m)) return false;
  world.set(x, y, z, id, meta);
  if (it.places === 'door') world.set(x, y + 1, z, B.doorhi, meta);
  if (id === B.chest) { S.chests[`${x},${y},${z}`] = new Array(27).fill(null); markChest(`${x},${y},${z}`); }
  if (id === B.ashsapling || id === B.pinesapling) S.growers[`${x},${y},${z}`] = 120 + Math.random() * 240;
  if (def.crop) plantGrower(x, y, z);
  if (!S.creative) removeItem(P.inv, slot.id, 1);
  S.stats.placed++;
  snd.place(k);
  return true;
}

// Saplings become trees; picked bushes grow berries back.
function tickGrowers(dt) {
  for (const key of Object.keys(S.growers)) {
    S.growers[key] -= dt;
    if (S.growers[key] > 0) continue;
    const [x, y, z] = key.split(',').map(Number);
    const id = world.get(x, y, z);
    // not loaded: it waits, or with Grow while away on, keeps its overdue time to catch up
    if (id < 0) { if (!S.opts.growAway) S.growers[key] = 5; continue; }
    const over = Math.max(-86400, S.growers[key]);
    delete S.growers[key];
    if (id === B.ashleaves || id === B.pineleaves) {
      if (nearLog(x, y, z)) continue;
      world.set(x, y, z, 0, 0);
      for (const [gid, n] of dropsOf(id)) dropLoose(gid, x + 0.5, y + 0.2, z + 0.5, n);
      continue;
    }
    if (BLOCKS[id].crop?.next != null) {
      world.set(x, y, z, BLOCKS[id].crop.next, 0);
      plantGrower(x, y, z);
      if (S.opts.growAway && S.growers[key] != null) S.growers[key] += over;   // several stages at once
      continue;
    }
    if (id === B.bush) world.set(x, y, z, B.berrybush, 0);
    else if (id === B.ashsapling || id === B.pinesapling) growTree(x, y, z, id === B.pinesapling);
  }
}

// A crop's next stage comes in about a minute, twice as fast with water close to its soil.
export function cropTime(world, x, y, z) {
  let wet = false;
  for (let dz = -4; dz <= 4 && !wet; dz++) for (let dx = -4; dx <= 4; dx++) if (world.get(x + dx, y - 1, z + dz) === B.water) { wet = true; break; }
  return (45 + Math.random() * 45) * (wet ? 0.5 : 1);
}
function plantGrower(x, y, z) {
  const key = `${x},${y},${z}`;
  const id = world.get(x, y, z);
  if (id > 0 && BLOCKS[id].crop?.next != null) S.growers[key] = cropTime(world, x, y, z);
  else delete S.growers[key];
}

// Tilling: a hoe turns turf or dirt with nothing on it into soil for crops.
function till(t, k) {
  const P = S.player;
  if (![B.turf, B.dirt, B.snowturf].includes(t.id) || t.face[1] === -1) return false;
  const above = world.get(t.x, t.y + 1, t.z);
  if (above !== 0 && !BLOCKS[above].replace) return false;
  if (above) world.set(t.x, t.y + 1, t.z, 0, 0);
  world.set(t.x, t.y, t.z, B.farmland, 0);
  if (!S.creative && wear(P.inv, P.hand)) toast('Your hoe broke', '#ff9a8a');
  k.sound.noise({ dur: 0.1, vol: 0.06 });
  R?.burst(t.x + 0.5, t.y + 1, t.z + 0.5, BLOCKS[B.dirt].side, 6);
  return true;
}

// Feed the creature you're looking at what it eats.
function feedAnimal(m, slot, k) {
  const t = MOBS[m.type], name = t.name.toLowerCase();
  if (slot.id === I.saddle && t.rideable && !t.boat) {
    if (!m.tame) { toast(`This ${name} doesn’t trust you yet: feed it ${foodList(t.tames)}`); return true; }
    if (m.saddled) return false;
    m.saddled = true;
    if (T.guest) T.s.send('saddle', { id: m.id }, 0);
    if (!S.creative) removeItem(S.player.inv, slot.id, 1);
    toast('Saddled: X to ride', '#c8f0a0');
    k.sound.play('select');
    return true;
  }
  const res = T.guest ? (wants(m, slot.id) ? 'sent' : null) : feed(m, slot.id);
  if (!res) return false;
  if (res === 'full') { toast(`This ${name} isn’t hungry yet`); return true; }
  if (T.guest) T.s.send('feed', { id: m.id, item: slot.id }, 0);
  if (!S.creative) removeItem(S.player.inv, slot.id, 1);
  if (res === 'more') R?.burst(m.x, m.y + m.h + 0.2, m.z, BLOCKS[B.gravel].side, 5, 1);   // not yet
  else hearts(m);
  if (res === 'tamed') {
    hearts(m); hearts(m);
    toast(`The ${name} likes you!${t.pet ? ' It will follow you and look after you.' : t.rideable ? ' Put a saddle on it to ride.' : ''}`, '#ffb0c8');
  }
  snd.eat(k);
  return true;
}
function hearts(m) { R?.burst(m.x, m.y + m.h + 0.2, m.z, BLOCKS[B.redbloom].side, 8, 1.5); }
const foodList = (ids) => ids.map((id) => ITEMS[id].name.toLowerCase()).join(' or ');

// ---- riding: a tame, saddled horse, or a boat
function mount(m) {
  const P = S.player, t = MOBS[m.type];
  if (T.guest) { toast('Only the host can ride for now'); return true; }
  if (m.rider) return false;
  P.riding = m; m.rider = P; P.flying = false;
  m.ride = { x: 0, z: 0, jump: false, yaw: m.yaw };
  toast(t.boat ? 'Stick rows · X gets out' : 'Stick rides · A jumps · X gets off');
  return true;
}
function dismount() {
  const P = S.player, m = P.riding;
  if (!m) return;
  P.riding = null; m.rider = null; m.ride = null;
  // step off to the side if there's room, else climb off on top
  const sx = Math.cos(P.yaw) * 1.1, sz = -Math.sin(P.yaw) * 1.1;
  const y = Math.floor(m.y + 0.2);
  if (!world.isSolid(m.x + sx, y, m.z + sz) && !world.isSolid(m.x + sx, y + 1, m.z + sz)) { P.x = m.x + sx; P.z = m.z + sz; P.y = y; }
  else P.y = m.y + m.h + 0.05;
  P.vx = P.vy = P.vz = 0; P.fallPeak = null;
}
function rideTick(dt, k) {
  const P = S.player, m = P.riding, inp = k.input;
  if (m.hp <= 0 || !S.mobs.includes(m)) { dismount(); return; }
  const d = inp.dir();
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
  let wx = fx * -d.y + rx * d.x, wz = fz * -d.y + rz * d.x;
  const wl = Math.hypot(wx, wz);
  if (wl > 1) { wx /= wl; wz /= wl; }
  m.ride = { x: wx, z: wz, jump: inp.pressed('a') || (inp.held('a') && m.onGround), yaw: wl > 0.15 ? Math.atan2(wx, wz) : m.yaw };
  const seat = MOBS[m.type].boat ? 0.15 : 1.05;
  P.x = m.x; P.z = m.z; P.y = m.y + seat;
  P.vx = m.vx; P.vz = m.vz; P.vy = 0;
  P.onGround = true; P.inWater = false; P.fallPeak = null; P.sprinting = false;
  P.bob += Math.hypot(m.vx, m.vz) * dt * (MOBS[m.type].boat ? 0.5 : 1.6);
}

// Put a boat down: on the water you're looking at, or on the ground.
function placeBoat(k) {
  const P = S.player;
  const [dx, dy, dz] = lookDir(P);
  for (let t = 0.5; t < REACH; t += 0.2) {
    const x = P.x + dx * t, y = P.y + EYE + dy * t, z = P.z + dz * t;
    const id = world.get(x, y, z);
    if (id < 0) return false;
    if (id !== B.water && !SOLID[id]) continue;
    let fy = Math.floor(y);
    if (id === B.water) { while (world.get(x, fy + 1, z) === B.water) fy++; fy += 0.6; }
    else { fy += 1; if (world.isSolid(x, fy, z)) return false; }
    const at = { x: Math.floor(x) + 0.5, y: fy, z: Math.floor(z) + 0.5, yaw: P.yaw + Math.PI };
    if (T.guest) T.s.send('boat', at, 0);
    else { const b = spawnMob('boat', at.x, at.y, at.z, { kept: true }); b.yaw = at.yaw; S.mobs.push(b); }
    if (!S.creative) removeItem(P.inv, I.boat, 1);
    snd.place(k);
    return true;
  }
  return false;
}

// A log is gone: leaves with no log left within 4 blocks wither soon after, dropping
// what leaves drop (now and then a sapling or a crabapple) onto the ground.
function logGone(x, y, z) {
  for (let dy = -4; dy <= 4; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    const id = world.get(x + dx, y + dy, z + dz);
    if (id !== B.ashleaves && id !== B.pineleaves) continue;
    const key = `${x + dx},${y + dy},${z + dz}`;
    if (S.growers[key] == null && !nearLog(x + dx, y + dy, z + dz)) S.growers[key] = 1.5 + Math.random() * 10;
  }
}
function nearLog(x, y, z) {
  for (let dy = -4; dy <= 4; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    const id = world.get(x + dx, y + dy, z + dz);
    if (id === B.ashlog || id === B.pinelog || id < 0) return true;      // not loaded: leave it be
  }
  return false;
}

// Throw an egg: now and then one hatches where it breaks.
function throwEgg(k) {
  const P = S.player;
  const [dx, dy, dz] = lookDir(P);
  const e = { id: Math.random(), x: P.x + dx * 0.4, y: P.y + EYE - 0.1, z: P.z + dz * 0.4, vx: dx * 14, vy: dy * 14 + 1.5, vz: dz * 14, life: 4 };
  if (T.guest) T.s.send('throw', e, 0);
  else S.eggs.push(e);
  if (!S.creative) removeItem(P.inv, I.egg, 1);
  k.sound.tone({ freq: 500, to: 300, dur: 0.08, type: 'triangle', vol: 0.06 });
  return true;
}

function updateEggs(dt) {
  S.eggs = S.eggs.filter((e) => {
    e.life -= dt;
    e.vy -= 20 * dt;
    e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt;
    const mob = S.mobs.find((m) => Math.abs(m.x - e.x) < m.w + 0.15 && e.y > m.y && e.y < m.y + m.h && Math.abs(m.z - e.z) < m.w + 0.15);
    if (!mob && !world.isSolid(e.x, e.y, e.z) && e.life > 0) return true;
    R?.burst(e.x, e.y, e.z, ITEMS[I.egg].icon, 6, 2);
    if (Math.random() < 1 / 6) {
      // back out of the block it hit, onto open ground
      let x = e.x - e.vx * dt, y = e.y - e.vy * dt, z = e.z - e.vz * dt;
      if (world.isSolid(x, y, z)) { x = e.x; z = e.z; y = Math.floor(e.y) + 1; }
      S.mobs.push(spawnMob('hen', x, Math.max(y, Math.floor(y)), z, { baby: true, kept: true }));
      toast('A chick hatched!', '#ffe28a');
    }
    return false;
  });
}

// Things lying on the ground (eggs): they settle, and anyone who walks by picks them up.
function dropLoose(item, x, y, z, n = 1) {
  if (S.loose.length >= 200) S.loose.shift();
  S.loose.push({ id: Math.random(), item, n, x, y: y + 0.2, z, age: 0 });
}
function updateLoose(dt, k) {
  const P = S.player;
  S.loose = S.loose.filter((l) => {
    l.age += dt;
    if (!world.isSolid(l.x, l.y - 0.05, l.z) && world.get(l.x, l.y - 0.05, l.z) >= 0) l.y -= Math.min(0.5, 6 * dt);
    if (l.age > 1200) return false;
    if (l.age < 0.5) return true;
    const near = (o) => !o.dead && Math.abs(o.x - l.x) < 1.4 && Math.abs(o.z - l.z) < 1.4 && l.y > o.y - 1 && l.y < o.y + 2;
    if (S.phase === 'play' && near(P)) {
      if (give(l.item, l.n)) return true;
      snd.pickup(k);
      toast(`+${l.n} ${ITEMS[l.item].name}`, '#c8f0a0');
      return false;
    }
    for (const o of S.others || []) if (near(o)) { T.giveTo(o.id, [[l.item, l.n]]); return false; }
    return true;
  });
}

function growTree(x, y, z, pine) {
  const h = (pine ? 6 : 4) + Math.floor(Math.random() * 3);
  for (let i = 1; i <= h + 1; i++) if (world.get(x, y + i, z) !== 0 && i < h) return;
  const log = pine ? B.pinelog : B.ashlog, leaf = pine ? B.pineleaves : B.ashleaves;
  const put = (a, b, c) => { if (world.get(a, b, c) === 0) world.set(a, b, c, leaf, 0, { quiet: true }); };
  if (pine) {
    for (let j = 2; j <= h + 1; j++) { const rad = j > h ? 0 : Math.max(0, Math.round((h + 1 - j) * 0.45) - ((j & 1) ? 0 : 1)); for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) if (Math.abs(dx) + Math.abs(dz) <= rad + 0.5) put(x + dx, y + j, z + dz); }
    put(x, y + h + 1, z);
  } else {
    for (let dy = -2; dy <= 1; dy++) { const rad = dy >= 0 ? 1.5 : 2.5; for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (Math.hypot(dx, dz) <= rad) put(x + dx, y + h + dy, z + dz); }
  }
  for (let i = 0; i < h; i++) world.set(x, y + i, z, log, 0, { quiet: i > 0 });
}

// ---------------------------------------------------------------- the player each step

function updatePlayer(dt, k) {
  const P = S.player, inp = k.input, o = S.opts;
  // ---- look
  const lk = inp.look();
  const sens = (0.5 + o.sens * 0.15) * Math.PI;
  P.yaw -= lk.x * sens;
  P.pitch -= lk.y * sens * (o.invert ? -1 : 1);
  const rx = inp.axis('rx'), ry = inp.axis('ry');
  P.yaw -= Math.sign(rx) * rx * rx * 3.2 * dt;
  P.pitch -= Math.sign(ry) * ry * ry * 2.4 * dt * (o.invert ? -1 : 1);
  P.pitch = Math.max(-1.55, Math.min(1.55, P.pitch));
  trackFoe(P, inp, dt);

  // ---- hotbar: tap a slot on the screen to hold it, tap the held one again for the bag
  const tp = inp.pointer();
  if (tp.released && tp.y >= k.height - 22 && Math.abs(tp.x - 160) < 91) {
    const i = Math.max(0, Math.min(8, Math.floor((tp.x - 70) / 20)));
    if (i === P.hand) { S.stations = nearStations(P); openScreen(S, 'bag'); return; }
    P.hand = i; announceHand();
  }
  if (inp.pressed('r')) { P.hand = (P.hand + 1) % 9; announceHand(); }
  if (inp.pressed('l')) { P.hand = (P.hand + 8) % 9; announceHand(); }

  // ---- move (or ride)
  const d = inp.dir();
  const mag = Math.min(1, Math.hypot(d.x, d.y));
  if (P.riding) rideTick(dt, k);
  else {
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx2 = Math.cos(P.yaw), rz2 = -Math.sin(P.yaw);
  let wx = fx * -d.y + rx2 * d.x, wz = fz * -d.y + rz2 * d.x;
  const wl = Math.hypot(wx, wz);
  if (wl > 1) { wx /= wl; wz /= wl; }
  const sprint = (mag > 0.94 && d.y < -0.5) || (!P.flying && inp.held('select') && d.y < 0);
  P.sprinting = sprint && P.food > 6 && !P.inWater;
  let speed = P.sprinting ? 5.6 : 4.3;
  if (P.inWater) speed = 2.4;
  if (P.flying) speed = mag > 0.94 ? 16 : 9;
  if (P.mine) speed *= 0.85;
  const accel = P.flying ? 8 : P.onGround ? 14 : P.inWater ? 6 : 3.5;
  P.vx += (wx * speed - P.vx) * Math.min(1, accel * dt);
  P.vz += (wz * speed - P.vz) * Math.min(1, accel * dt);

  // ---- jump, swim, climb, fall (Creative: double-tap A to fly; A rises, SELECT sinks)
  const jump = inp.held('a');
  P.aGap = (P.aGap || 0) - dt;
  if (inp.pressed('a')) {
    if (S.creative && P.aGap > 0) { P.flying = !P.flying; P.aGap = 0; P.vy = 0; toast(P.flying ? 'Flying (A up, SELECT down)' : 'Landed'); }
    else P.aGap = 0.3;
  }
  if (!S.creative) P.flying = false;
  if (P.flying) {
    const want = (jump ? 7.5 : 0) - (inp.held('select') ? 7.5 : 0);
    P.vy += (want - P.vy) * Math.min(1, 18 * dt);
    if (!want && Math.abs(P.vy) < 0.05) P.vy = 0;
    P.fallPeak = null;
  } else if (P.climbing) {
    if (jump || (mag > 0.3 && P.hitWall)) P.vy = 3;
    else P.vy = Math.max(P.vy - GRAVITY * dt, -2);
    P.fallPeak = null;
  } else if (P.inWater) {
    P.vy -= GRAVITY * 0.25 * dt;
    P.vy *= 1 - 2.5 * dt;
    if (jump) P.vy = Math.min(P.vy + 22 * dt, 3.2);
    if (jump && P.hitWall) P.vy = 5.5;   // climb out onto the bank
    P.fallPeak = null;
  } else {
    P.vy -= GRAVITY * dt;
    if (jump && P.onGround && P.jumpCool <= 0) {
      P.vy = 8.6; P.jumpCool = 0.25;
      P.exhaust += P.sprinting ? 0.2 : 0.05;
      if (P.sprinting) { P.vx += fx * 2; P.vz += fz * 2; }
    } else if (o.autoJump && P.onGround && P.hitWall && mag > 0.4 && canAutoJump(P, wx, wz)) { P.vy = 8.6; P.jumpCool = 0.25; }
  }
  P.jumpCool = Math.max(0, (P.jumpCool || 0) - dt);
  P.vy = Math.max(P.vy, -50);
  const wasWater = P.inWater, wasGround = P.onGround;
  const x0 = P.x, z0 = P.z;
  step(world, P, dt);
  if (P.flying && P.onGround && inp.held('select')) { P.flying = false; toast('Landed'); }
  if (P.inWater && !wasWater && P.vy < -6) snd.splash(k);
  // falling damage
  if (!P.onGround && !P.inWater && !P.climbing) P.fallPeak = P.fallPeak == null ? P.y : Math.max(P.fallPeak, P.y);
  if (P.onGround && !wasGround && P.fallPeak != null) {
    const h = P.fallPeak - P.y;
    if (h > 3.3) hurtPlayer(Math.floor(h - 3), null, k, { armor: false });
  }
  if (P.onGround || P.inWater || P.climbing) P.fallPeak = null;
  // walking costs a little food, and makes footsteps
  const moved = Math.hypot(P.x - x0, P.z - z0);
  P.exhaust += moved * (P.sprinting ? 0.1 : 0.01);
  if (P.onGround) {
    P.stepDist += moved;
    P.bob += moved * 2.2;
    if (P.stepDist > 1.9) { P.stepDist = 0; snd.step(k); }
  }
  }

  // ---- what's under the crosshair
  const [dx, dy, dz] = lookDir(P);
  const hit = world.raycast(P.x, P.y + EYE, P.z, dx, dy, dz, REACH);
  if (hit) {
    hit.meta = world.getMeta(hit.x, hit.y, hit.z);
    hit.hitY = P.y + EYE + dy * hit.t - hit.y;
  }
  const mob = mobUnderCrosshair(P, hit ? hit.t : 3.5);
  S.target = mob ? null : hit;
  S.targetMob = mob;

  // ---- B / hold on the pad: mine or attack
  const mining = inp.held('b') || inp.held('zr');
  P.attackT = Math.max(0, P.attackT - dt);
  if (mob && mining) {
    P.mine = null;
    if (o.track) P.foe = mob;                 // keep turning to face it while B stays held
    if (P.attackT <= 0) {
      const held = heldSlot();
      const tool = held && ITEMS[held.id].tool;
      const dmg = tool ? tool.dmg : 1;
      if (T.guest) { T.s.send('hit', { id: mob.id, dmg, x: P.x, z: P.z }, 0); mob.hurtT = 0.35; snd.mob(k, 'mobhurt', mob); }
      else { mob.lastHit = null; damageMob(S, mob, dmg, P, mobHooks(k)); alertPets(S, mob); }
      if (held && tool && wear(P.inv, P.hand)) toast('Your tool broke', '#ff9a8a');
      if (held && tool && tool.kind !== 'sword') wear(P.inv, P.hand);
      P.attackT = 0.45;
      P.exhaust += 0.1;
      R?.doSwing();
      snd.swing(k);
    }
  } else if (hit && mining && !P.foe) {
    const held = heldSlot();
    const time = S.creative ? 0.16 : breakInfo(hit.id, held?.id ?? null).time;
    if (!P.mine || P.mine.x !== hit.x || P.mine.y !== hit.y || P.mine.z !== hit.z || P.mine.id !== hit.id) P.mine = { x: hit.x, y: hit.y, z: hit.z, id: hit.id, t: 0, tick: 0 };
    P.mine.t += dt;
    P.mine.tick -= dt;
    if (P.mine.tick <= 0) { P.mine.tick = 0.22; snd.dig(k, hit.id); R?.doSwing(); if (Math.random() < 0.5) R?.burst(hit.x + 0.5 + hit.face[0] * 0.5, hit.y + 0.5 + hit.face[1] * 0.5, hit.z + 0.5 + hit.face[2] * 0.5, BLOCKS[hit.id].side, 2, 1.5); }
    P.mine.progress = P.mine.t / time;
    if (P.mine.t >= time) { breakBlock(hit, k); P.mine = null; }
  } else {
    P.mine = null;
    if (inp.pressed('b') || inp.pressed('zr')) { R?.doSwing(); snd.swing(k); }
  }

  // ---- X / tap on the pad: use, place, eat (hold X to keep placing)
  P.useT = Math.max(0, P.useT - dt);
  const usePress = inp.pressed('x') || inp.pressed('zl');
  const useHold = inp.held('x') && P.useT <= 0 && P.placedLast;
  if (usePress || useHold) {
    if (!inp.held('x')) P.placedLast = false;
    const slot = heldSlot();
    const it = slot && ITEMS[slot.id];
    let done = false;
    if (P.riding && usePress) { dismount(); done = true; }
    if (!done && mob && slot && usePress) done = feedAnimal(mob, slot, k);
    if (!done && mob && usePress && (MOBS[mob.type].boat || (mob.tame && mob.saddled))) done = mount(mob);
    if (!done && hit && usePress) done = interact(hit, k);
    if (!done && hit && it?.tool?.kind === 'hoe' && usePress) done = till(hit, k);
    if (!done && hit && it?.plants != null && hit.id === B.farmland) { done = place(hit, k); P.placedLast = done; P.useT = 0.22; }
    if (!done && it?.throws && usePress) done = throwEgg(k);
    if (!done && it?.vehicle && usePress) done = placeBoat(k);
    if (!done && slot && it.food && usePress) done = eat(slot, k);
    if (!done && hit && slot && (isBlockItem(slot.id) || ITEMS[slot.id].places)) {
      done = place(hit, k);
      P.placedLast = done;
      P.useT = 0.22;
    }
    if (done) R?.doSwing();
  }
  if (!inp.held('x')) P.placedLast = false;
  if (inp.pressed('y')) { S.stations = nearStations(P); openScreen(S, 'bag'); }
  if (inp.pressed('select') && mag < 0.3 && !P.flying && !P.riding) { S.stations = nearStations(P); openScreen(S, 'craft'); }
}

function canAutoJump(P, wx, wz) {
  const l = Math.hypot(wx, wz) || 1;
  const ax = Math.floor(P.x + wx / l * 0.6), az = Math.floor(P.z + wz / l * 0.6), fy = Math.floor(P.y + 0.01);
  const b = world.get(ax, fy, az);
  if (b <= 0 || !SOLID[b]) return false;
  return !SOLID[Math.max(0, world.get(ax, fy + 1, az))] && !SOLID[Math.max(0, world.get(ax, fy + 2, az))] && !SOLID[Math.max(0, world.get(P.x, fy + 2, P.z))];
}

function announceHand() {
  const s = heldSlot();
  toast(s ? ITEMS[s.id].name : 'Empty hand');
}

// ---------------------------------------------------------------- survival
function updateSurvival(dt, k) {
  const P = S.player;
  P.hurtT = Math.max(0, P.hurtT - dt);
  if (S.creative) { P.hp = 20; P.food = 20; P.air = 10; P.exhaust = 0; return; }
  if (S.peaceful) {
    // no hunger, and health creeps back
    P.food = 20; P.exhaust = 0;
    if (P.hp < 20) { P.regenT += dt; if (P.regenT > 1.5) { P.regenT = 0; P.hp = Math.min(20, P.hp + 1); } }
  }
  while (P.exhaust >= 4) { P.exhaust -= 4; P.food = Math.max(0, P.food - 1); }
  if (P.food >= 17 && P.hp < 20) {
    P.regenT += dt;
    if (P.regenT > 3.5) { P.regenT = 0; P.hp = Math.min(20, P.hp + 1); P.exhaust += 3; }
  } else P.regenT = 0;
  if (P.food <= 0) {
    P.starveT += dt;
    if (P.starveT > 4) { P.starveT = 0; if (P.hp > 1) hurtPlayer(1, null, k, { armor: false }); }
  }
  // air
  if (P.headWater) {
    P.drownT += dt;
    if (P.drownT > 1.5) { P.drownT = 0; P.air = Math.max(0, P.air - 1); if (P.air <= 0) hurtPlayer(2, null, k, { armor: false }); }
  } else { P.drownT = 0; P.air = Math.min(10, P.air + dt * 5); }
  // magma and spines
  P.burnT = Math.max(0, P.burnT - dt);
  if (P.inMagma && P.burnT <= 0) { P.burnT = 0.5; hurtPlayer(3, null, k, { armor: false }); }
  if (P.onCactus && P.burnT <= 0) { P.burnT = 0.6; hurtPlayer(1, null, k); }
  if (P.y < -20) hurtPlayer(4, null, k, { armor: false });
}

function mobHooks(k) {
  return {
    hurtPlayer: (dmg, m, who) => (who && who !== S.player ? T.hurtGuest(who, dmg, m) : hurtPlayer(dmg, m, k)),
    spit: (m, P) => {
      const ex = P.x - m.x, ey = P.y + 1.3 - (m.y + 0.5), ez = P.z - m.z, d = Math.hypot(ex, ey, ez) || 1;
      S.spits.push({ id: Math.random(), x: m.x, y: m.y + 0.5, z: m.z, vx: ex / d * 11, vy: ey / d * 11 + 0.6, vz: ez / d * 11, life: 3 });
      snd.mob(k, 'spit', m);
    },
    sound: (name, m) => snd.mob(k, name, m),
    lay: (m) => dropLoose(I.egg, m.x, m.y, m.z),
    born: (type, x, y, z) => {
      const baby = spawnMob(type, x, y, z, { baby: true, kept: true });
      S.mobs.push(baby);
      hearts(baby);
      if (Math.hypot(x - S.player.x, z - S.player.z) < 16) toast(`A baby ${MOBS[type].name.toLowerCase()}!`, '#ffe28a');
    },
    died: (m) => {
      const t = MOBS[m.type];
      if (m.lastHit != null && T.host) {
        // a guest's kill: theirs to pick up
        const items = [];
        for (const [id, lo, hi] of t.drops) { const n = lo + Math.floor(Math.random() * (hi - lo + 1)); if (n > 0) items.push([id, n]); }
        T.giveTo(m.lastHit, items);
        R?.burst(m.x, m.y + m.h / 2, m.z, BLOCKS[B.dirt].side, 12);
        return;
      }
      if (m.rider) dismount();
      if (Math.hypot(m.x - S.player.x, m.z - S.player.z) > 8) return;
      if (!t.boat) S.stats.kills++;
      for (const [id, lo, hi] of t.drops) {
        const n = lo + Math.floor(Math.random() * (hi - lo + 1));
        if (n > 0) { give(id, n); toast(`+${n} ${ITEMS[id].name}`, '#c8f0a0'); }
      }
      R?.burst(m.x, m.y + m.h / 2, m.z, BLOCKS[B.dirt].side, 12);
    },
  };
}

function updateSpits(dt, k) {
  const P = S.player;
  S.spits = S.spits.filter((s) => {
    s.life -= dt;
    s.vy -= 4 * dt;
    s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    if (Math.abs(s.x - P.x) < 0.5 && s.y > P.y && s.y < P.y + 1.9 && Math.abs(s.z - P.z) < 0.5) { hurtPlayer(3, s, k); return false; }
    for (const o of S.others || []) if (Math.abs(s.x - o.x) < 0.5 && s.y > o.y && s.y < o.y + 1.9 && Math.abs(s.z - o.z) < 0.5) { T.hurtGuest(o, 3, s); return false; }
    if (world.isSolid(s.x, s.y, s.z)) { R?.burst(s.x, s.y, s.z, BLOCKS[B.glowgel].side, 6); return false; }
    return s.life > 0;
  });
}

// ---------------------------------------------------------------- the game
// Fast forward (Options): the host runs the world this many times a frame. Not saved.
const fastBy = () => (T?.guest ? 1 : S.fast || 1);
let spawnT = 0, titleSpin = 0, lastOpts = '', openChest = null;

function sunDir(t) {
  const a = t * Math.PI * 2;
  const v = [Math.cos(a), Math.sin(a), 0.3];
  const l = Math.hypot(...v);
  return { x: v[0] / l, y: v[1] / l, z: v[2] / l };
}

function applyOpts(k) {
  const key = JSON.stringify(S.opts);
  if (key === lastOpts) return;
  const prev = lastOpts ? JSON.parse(lastOpts) : null;
  lastOpts = key;
  k.store.set('opts', S.opts);
  if (R && (!prev || prev.shadows !== S.opts.shadows)) R.setShadows(S.opts.shadows);
  if (R && (!prev || prev.shaders !== S.opts.shaders)) R.setRich(S.opts.shaders);
  if (world) world.radius = VIEW_RADIUS[S.opts.view];
}

function reset(k, seed) {
  kk = k;
  stopWorld();
  if (k.three && !R) {
    R = new Renderer(k.three, { shadows: (k.store.get('opts', {}) || {}).shadows !== false });
    k.three.render = () => R.render();
  }
  if (!T) T = createTogether(G);
  S = newState(seed);
  wire();
  const stored = k.store.get('opts', {}) || {};
  // options from before v2 lose Invert look, and from before v3 Auto jump: both go back to
  // their defaults (off, on) unless you change them yourself
  if (!(stored.v >= 2)) delete stored.invert;
  if (!(stored.v >= 3)) delete stored.autoJump;
  // v4: Show position and Show FPS became one Debug info option, off
  delete stored.coords; delete stored.fps;
  stored.v = 4;
  S.opts = { ...DEFAULT_OPTS, ...stored };
  lastOpts = '';
  startWorld(k);
  const P = S.player;
  [P.x, P.y, P.z] = S.spawn;
}

const game = {
  title: 'Cragmoor',
  pad: 'fps',
  padLabels: { a: 'JUMP', b: 'MINE', x: 'USE', y: 'BAG', l: '◀ ITEM', r: 'ITEM ▶' },
  renderer: 'three',
  mouseLook: true,
  resumePlaying: true,          // reopening the app drops you back into the world
  background: '#0b0f18',
  saveVersion: 1,

  // menu → New game asks Survival or Creative; the title screen can still switch it
  newGameModes: [['Survival', 'survival'], ['Peaceful', 'peaceful'], ['Creative', 'creative']],
  init(k) {
    T?.end();
    if (S) stashWorld();             // the world you were in stays on the phone (Together → worlds)
    reset(k, Math.floor(Math.random() * 2 ** 31));
    setMode(k.newGameMode || 'survival');
  },

  update(dt, k) {
    if (!world) return;
    applyOpts(k);
    T.update(dt);
    if (!world) return;
    const P = S.player;
    world.update(P.x, P.z, dt);
    if (S.toast) S.toast.t -= dt;
    // a start press on the title is kept even while the ground is still loading
    const ptr = k.input.pointer();
    const tapped = ptr.released;
    if (S.phase === 'title') {
      // the world's mode: ◀ ▶ or a tap on it switches; anything else starts
      const onMode = tapped && ptr.x >= MODE_BOX.x && ptr.x < MODE_BOX.x + MODE_BOX.w && ptr.y >= MODE_BOX.y && ptr.y < MODE_BOX.y + MODE_BOX.h;
      if (onMode || k.input.pressed('left') || k.input.pressed('right')) {
        const i = MODES.indexOf(modeOf()), d = k.input.pressed('left') ? -1 : 1;
        setMode(MODES[(i + d + MODES.length) % MODES.length]);
        k.sound.play('select');
      }
      else if (k.input.pressed('a') || k.input.pressed('start') || k.input.pressed('zl') || tapped) S.startQueued = true;
    }
    k.mouseLook = !S.ui;

    // Wait for the ground under the player before letting physics run.
    const c = world.chunkAt(P.x, P.z);
    const ready = c && c.blocks && (!R || c.light);
    if (P.frozen) {
      if (ready) {
        // stand on the first free spot at or above where we are
        let y = Math.max(1, Math.floor(P.y));
        while (y < HEIGHT - 2 && (world.isSolid(P.x, y, P.z) || world.isSolid(P.x, y + 1, P.z))) y++;
        P.y = y;
        P.frozen = false;
      } else return;
    }

    if (S.phase === 'title') {
      titleSpin += dt * 0.08;
      P.yaw = titleSpin; P.pitch = -0.12;
      S.time = (S.time + dt / DAY * 0.5) % 1;
      if (S.startQueued) {
        S.startQueued = false;
        S.phase = 'play';
        P.yaw = openYaw(P);
        k.sound.play('start');
        if (S.creative) toast('Creative: Y → Items for anything · double-tap A to fly');
        else { give(I.apple, 3); toast('Punch a tree for wood (hold B)'); }
      }
      return;
    }
    if (S.phase === 'dead') {
      S.deadT += dt;
      if (S.deadT > 1 && (k.input.pressed('a') || k.input.pressed('zl') || tapped)) respawn();
      return;
    }

    // time of day (fast forward runs the whole world several times a frame)
    if (S.sleepT) {
      S.sleepT += dt;
      if (S.sleepT > 1.6) { S.time = 0.02; S.day++; S.sleepT = 0; toast('Good morning'); if (T.host) T.morning(); S.mobs = S.mobs.filter((m) => !MOBS[m.type].hostile); }
    } else {
      const before = S.time;
      if (!(S.creative && S.timeLock)) S.time = (S.time + dt * fastBy() / DAY) % 1;
      if (S.time < before) S.day++;
    }
    const sd = sunDir(S.time);
    S.daylight = Math.max(0, Math.min(1, (sd.y + 0.12) / 0.32));

    // a chest you closed with something moved: a change to share with the other copies
    if (openChest && S.ui?.chest !== openChest) { if (JSON.stringify(openChest.slots) !== openChest.orig) markChest(openChest.key); openChest = null; }
    if (S.ui?.chest?.key) openChest = S.ui.chest;
    if (S.ui) {
      if (S.ui.screen === 'craft' || S.ui.screen === 'bag') { S.stationT = (S.stationT || 0) - dt; if (S.stationT <= 0) { S.stationT = 0.5; S.stations = nearStations(P); } }
      updateScreen(S, k, dt);
      if (S.optsChanged) { S.optsChanged = false; applyOpts(k); }
      // the world keeps going while the bag is open
      P.vx *= 0.8; P.vz *= 0.8; P.vy -= GRAVITY * dt; P.vy = Math.max(P.vy, -50);
      step(world, P, dt);
    } else updatePlayer(dt, k);
    updateSurvival(dt, k);
    P.held = heldSlot()?.id ?? -1;      // animals follow the food they eat
    // a guest's creatures, spit and plants belong to the host (together.js brings them)
    if (!T.guest) for (let i = fastBy(); i > 0; i--) {
      updateMobs(S, world, dt, mobHooks(k));
      updateSpits(dt, k);
      updateEggs(dt);
      updateLoose(dt, k);
      tickGrowers(dt);
      if (S.peaceful && S.mobs.some((m) => MOBS[m.type].hostile)) clearMonsters();
      spawnT -= dt;
      if (spawnT <= 0) { spawnT = 1; trySpawn(S, world, T.spawnAround()); }
      if (P.riding) rideTick(0, k);        // stay on your mount between the extra steps
    }
    S.biome = BIOMES[column(S.seed, Math.floor(P.x), Math.floor(P.z)).biome];
    if (S.opts.debug) {
      const lv = world.light(Math.floor(P.x), Math.floor(P.y + 1.5), Math.floor(P.z));
      S.debugInfo = `Light: sky ${lv.sky}, block ${lv.blk}  ${world.chunks.size} chunks  ${S.mobs.length} mobs${T.active ? `  ${T.s.count} players` : ''}`;
    }
  },

  draw(ctx, k) {
    if (!S) return;
    countFrame();
    const P = S.player;
    const r = R;
    if (r && world) {
      const held = heldSlot();
      const hid = held ? held.id : -1;
      const sd = sunDir(S.time);
      const eyeY = P.y + EYE + (P.onGround ? Math.sin(P.bob) * 0.04 : 0);
      r.frame({
        dt: 1 / 60, player: P, eye: { x: P.x, y: eyeY, z: P.z }, yaw: P.yaw, pitch: P.pitch,
        time: S.time, daylight: S.daylight, sunDir: sd, mobs: T.active ? [...S.mobs, ...T.figures()] : S.mobs, spits: S.spits,
        bits: [...S.loose.map((l) => ({ id: l.id, item: l.item, x: l.x, y: l.y + Math.sin(kk.time * 2 + l.id * 9) * 0.04, z: l.z, spin: kk.time + l.id * 9 })), ...S.eggs.map((e) => ({ id: e.id, item: I.egg, egg: true, x: e.x, y: e.y - 0.15, z: e.z, spin: e.life * 9 }))],
        target: S.phase === 'play' && !S.ui ? S.target : null, crack: P.mine?.progress || 0,
        hand: S.phase === 'play' ? hid : -2, handTorch: hid === B.torch || hid === B.lantern || hid === B.glowgel,
        underwater: world.get(P.x, P.y + EYE, P.z) === B.water,
        viewDist: (VIEW_RADIUS[S.opts.view] - 0.5) * CHUNK, bob: P.bob, fov: P.sprinting ? 78 : 70,
      }, world);
      r.hand.visible = S.phase === 'play';
    }
    const icons = r ? r.icons : null;

    if (S.phase === 'title') { drawTitle(ctx, k); return; }
    if (P.frozen) { ctx.fillStyle = '#0b0f18'; ctx.fillRect(0, 0, 320, 225); text(ctx, 'Exploring the world…', 160, 132, { size: 10, align: 'center' }); return; }
    // underwater tint and hurt flash
    if (world && world.get(P.x, P.y + EYE, P.z) === B.water) { ctx.fillStyle = '#0a3a7a55'; ctx.fillRect(0, 0, 320, 225); }
    if (P.hurtT > 0.3) { ctx.fillStyle = `rgba(200,20,30,${(P.hurtT - 0.3) * 1.2})`; ctx.fillRect(0, 0, 320, 225); }
    if (S.phase === 'dead') {
      ctx.fillStyle = 'rgba(80,0,10,0.55)'; ctx.fillRect(0, 0, 320, 225);
      text(ctx, 'You were overcome', 160, 112, { size: 18, align: 'center', color: '#ffd0d0' });
      text(ctx, S.bed ? 'You’ll wake at your bedroll, with all your things.' : 'You’ll wake where you began, with all your things.', 160, 136, { size: 8, align: 'center', color: '#e6c6c6' });
      if (S.deadT > 1 && Math.floor(k.time * 2) % 2 === 0) text(ctx, 'PRESS A OR TAP', 160, 156, { size: 9, align: 'center' });
      return;
    }
    if (S.ui) k.ui.fitMenu(ctx, () => drawScreen(ctx, S, icons));   // beside the outer screen's status bar
    else drawHUD(ctx, S, icons, k);
    if (S.sleepT) { ctx.fillStyle = `rgba(0,0,0,${Math.min(1, S.sleepT)})`; ctx.fillRect(0, 0, 320, 225); }
  },

  save() {
    if (!S || S.phase === 'title' || !world) return null;
    world.flush();
    listWorld();
    const P = S.player;
    return {
      name: S.name, shared: !!S.shared, chestChanged: S.chestChanged || {},
      seed: S.seed, worldId: S.worldId, time: S.time, day: S.day, spawn: S.spawn, bed: S.bed || null,
      chests: S.chests, growers: S.growers, stats: S.stats, guests: S.guests || {},
      animals: packAnimals(S.mobs), loose: S.loose.map((l) => [l.item, l.n, Math.round(l.x * 100) / 100, Math.round(l.y * 100) / 100, Math.round(l.z * 100) / 100, Math.round(l.age)]),
      player: { x: P.x, y: P.y, z: P.z, yaw: P.yaw, pitch: P.pitch, hp: P.hp, food: P.food, exhaust: P.exhaust, air: P.air, inv: P.inv, armor: P.armor, hand: P.hand },
      dead: S.phase === 'dead', creative: S.creative, peaceful: S.peaceful, timeLock: S.timeLock, flying: !!P.flying,
      savedAt: Date.now(),
    };
  },

  load(d, k) {
    if (!d || typeof d.seed !== 'number' || !d.player || !Array.isArray(d.player.inv)) throw new Error('bad save');
    stopWorld();
    const opts = S.opts;
    if (!T) T = createTogether(G);
    S = newState(d.seed);
    wire();
    S.opts = opts;
    Object.assign(S, { name: d.name || worldName(d.seed), shared: !!d.shared, chestChanged: d.chestChanged || {}, worldId: d.worldId, time: d.time, day: d.day, spawn: d.spawn, bed: d.bed, chests: d.chests || {}, growers: d.growers || {}, stats: d.stats || S.stats, guests: d.guests || {} });
    Object.assign(S.player, d.player, { frozen: true, vx: 0, vy: 0, vz: 0, flying: !!d.flying && !!d.creative });
    S.creative = !!d.creative; S.peaceful = !!d.peaceful; S.timeLock = !!d.timeLock;
    S.mobs = unpackAnimals(d.animals);
    // Grow while away: crops, saplings and bushes count the time the game was closed (up to a day)
    if (S.opts.growAway && d.savedAt > 0) {
      const away = Math.min(86400, Math.max(0, (Date.now() - d.savedAt) / 1000));
      for (const key of Object.keys(S.growers)) S.growers[key] -= away;
    }
    S.loose = (Array.isArray(d.loose) ? d.loose : []).filter((l) => ITEMS[l[0]]).map(([item, n, x, y, z, age]) => ({ id: Math.random(), item, n, x, y, z, age: age || 0 }));
    S.phase = d.dead ? 'dead' : 'play';
    S.deadT = 2;
    startWorld(k);
  },
};

// A world's mode: Survival, Peaceful (no monsters or hunger) or Creative.
export const MODES = ['survival', 'peaceful', 'creative'];
const MODE_NAMES = { survival: 'Survival', peaceful: 'Peaceful', creative: 'Creative' };
const MODE_HELP = { survival: 'Health, hunger and monsters at night', peaceful: 'Build and explore: no monsters, no hunger', creative: 'Any item, flying, no harm, set the time' };
export function modeOf() { return S.creative ? 'creative' : S.peaceful ? 'peaceful' : 'survival'; }
export function setMode(mode) {
  if (T?.guest) { toast('The host picks the game mode'); return; }
  S.creative = mode === 'creative'; S.peaceful = mode === 'peaceful';
  if (!S.creative) { S.player.flying = false; S.timeLock = false; }
  if (S.peaceful) clearMonsters();
}
function clearMonsters() { S.mobs = S.mobs.filter((m) => !MOBS[m.type].hostile); S.spits = []; }

const MODE_BOX = { x: 100, y: 168, w: 120, h: 16 };   // the title's Survival / Creative switch

function drawTitle(ctx, k) {
  const g = ctx.createLinearGradient(0, 40, 0, 225);
  g.addColorStop(0, '#0b0f1800'); g.addColorStop(0.5, '#0b0f1840'); g.addColorStop(1, '#0b0f18d0');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 320, 225);
  // the name, in chunky letters
  ctx.save();
  ctx.font = '900 34px ui-rounded, system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#2a1d12'; ctx.fillText('CRAGMOOR', 162, 100);
  const lg = ctx.createLinearGradient(0, 84, 0, 114);
  lg.addColorStop(0, '#ffe7a6'); lg.addColorStop(0.55, '#e0a050'); lg.addColorStop(1, '#8a5a2a');
  ctx.fillStyle = lg; ctx.fillText('CRAGMOOR', 160, 98);
  ctx.restore();
  text(ctx, 'Dig deep. Build a home. Live through the night.', 160, 124, { size: 8, align: 'center', color: '#e8ecf2' });
  if (Math.floor(k.time * 2) % 2 === 0) text(ctx, 'PRESS A OR TAP TO BEGIN', 160, 154, { size: 10, align: 'center', color: '#ffe28a' });
  const b = MODE_BOX;
  const mode = modeOf();
  ctx.fillStyle = mode === 'creative' ? '#24365acc' : mode === 'peaceful' ? '#244a2ecc' : '#2a2418cc'; ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.strokeStyle = '#ffffff30'; ctx.lineWidth = 1; ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
  text(ctx, `‹  ${MODE_NAMES[mode]} world  ›`, 160, b.y + b.h / 2, { size: 8.5, align: 'center', color: mode === 'creative' ? '#9fc3ff' : mode === 'peaceful' ? '#a8f0b0' : '#f0d8a8' });
  text(ctx, MODE_HELP[mode], 160, b.y + b.h + 9, { size: 6.5, align: 'center', color: '#9aa3b5' });
  text(ctx, `World seed ${S.seed}`, 160, 210, { size: 6.5, align: 'center', color: '#9aa3b5' });
}

export default game;

// For the tests (tools/tests/bots/cragmoor.mjs).
export const _debug = {
  get S() { return S; },
  get world() { return world; },
  get R() { return R; },
  get T() { return T; },
  reset, give, place, breakBlock, interact, hurtPlayer, respawn, spawnMob, findSpawn, growTree, feedAnimal, throwEgg,
  mount, dismount, placeBoat, logGone, mobHooks: () => mobHooks(kk),
  stashWorld, switchWorld, deleteWorld, worldList,
  setTime: (t) => { S.time = t; S.daylight = Math.max(0, Math.min(1, (sunDir(t).y + 0.12) / 0.32)); },
};
