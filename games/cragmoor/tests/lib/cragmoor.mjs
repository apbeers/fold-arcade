// Helpers shared by the Cragmoor bots (games/cragmoor/tests/*.mjs).
import { worldUUID } from '../../../../kit/vault.js';
import { loadGame } from '../../../../tools/tests/lib/kit-stub.mjs';
import { fakeHub } from '../../../../tools/tests/lib/fakecloud.mjs';
import { B, BLOCKS, CHUNK, HEIGHT, SEA } from '../../defs.js';

export const SEED = 12345;

// The land a test stands on, instead of a world made from the seed (most of what a test's start would cost):
//   lawn   turf at LAWN and nothing on it, dirt and stone under it, as far as you go (pond() digs a lake in it)
//   real   the seed's own land, as far as players see. For tests about making, saving or opening worlds, or about
//          the land itself; about 0.6 s a world, for a lawn's 0.02
// The game plays on it as on any: only World.generate gives other chunks, and it looks 2 chunks far (as far as
// creatures come). A block a test needs, it sets (world.set). Each game has its own.
export const LAWN = 70;
const S2 = CHUNK * CHUNK;
const layers = (at) => { const b = new Uint8Array(S2 * HEIGHT); for (let y = 0; y <= LAWN; y++) b.fill(at(y), y * S2, (y + 1) * S2); return b; };
const lawn = layers((y) => (y === 0 ? B.mantle : y < LAWN - 3 ? B.stone : y < LAWN ? B.dirt : B.turf));
export async function loadCragmoor(land = 'lawn') {
  const g = await loadGame('cragmoor');
  if (land === 'real') return g;
  const { World } = await g.own('world.js');
  World.prototype.generate = (cx, cz, done) => done({ blocks: lawn.slice(), meta: new Uint8Array(S2 * HEIGHT) });
  g.debug.force.view = 2;
  return g;
}
// A game in play: its main menu gone through, standing on the ground.
export async function startGame({ land = 'lawn', seed = SEED } = {}) {
  const g = await loadCragmoor(land);
  g.debug.reset(g.k, seed);
  for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
  g.tap('a'); g.tap('a');                                  // Singleplayer (no worlds yet: Create New World), then Create
  for (let i = 0; i < 30; i++) g.game.update(1 / 60, g.k);
  return g;
}
export const run = (g, secs) => { for (let i = 0; i < secs * 60; i++) g.game.update(1 / 60, g.k); };

// A lake dug round (x, z) in the lawn: 29 × 29, 4 deep. Returns the height of its surface.
export function pond(d, x, z) {
  for (let y = LAWN; y > LAWN - 4; y--) for (let dz = -14; dz <= 14; dz++) for (let dx = -14; dx <= 14; dx++) d.world.set(x + dx, y, z + dz, B.water, 0, { quiet: true });
  return LAWN + 1;
}
// Find a spot with flat, open ground near the player and stand on it.
export function flatSpot(d) {
  const w = d.world, P = d.S.player;
  const open = (b) => b === 0 || (b > 0 && BLOCKS[b].shape === 'cross');
  // 16 directions first (where the bots have always stood), then 48 if none of those will do
  const tries = [];
  for (let r = 0; r < 60; r++) for (let a = 0; a < 16; a++) tries.push([Math.cos(a) * r, Math.sin(a) * r]);
  for (let r = 0; r < 60; r++) for (let a = 0; a < 48; a++) tries.push([Math.cos(a * Math.PI / 24) * r, Math.sin(a * Math.PI / 24) * r]);
  for (const [ox, oz] of tries) {
    const x = Math.floor(P.x + ox), z = Math.floor(P.z + oz);
    const y = w.surface(x, z);
    let ok = y > SEA;
    for (let dz = -3; dz <= 3 && ok; dz++) for (let dx = -3; dx <= 3 && ok; dx++) {
      if (![B.turf, B.dirt, B.sand, B.snowturf].includes(w.get(x + dx, y, z + dz))) ok = false;
      for (let h = 1; h < 4 && ok; h++) if (!open(w.get(x + dx, y + h, z + dz))) ok = false;
    }
    if (ok) { Object.assign(P, { x: x + 0.5, y: y + 1, z: z + 0.5, vx: 0, vy: 0, vz: 0, fallPeak: null }); return [x, y, z]; }
  }
  return null;
}


// k.worlds in memory, as the kit keeps it (each world its own store), laid flat in one Map so a test can look
// at everything: a world's pieces as '<id>:<key>', its save ('meta') as 'save:<id>', kept copies of the save
// ('meta.v<n>') as 'save:<id>.v<n>'. Answers asynchronously and copies values, like the vault.
export function fakeWorlds() {
  const m = new Map();
  const flat = (id, k) => (k === 'meta' ? `save:${id}` : k.startsWith('meta.') ? `save:${id}.${k.slice(5)}` : `${id}:${k}`);
  const later = (fn) => new Promise((r) => setTimeout(() => r(fn()), 0));
  const stores = new Map();
  return {
    m,
    store(id) {
      if (!stores.has(id)) stores.set(id, {
        get: (k) => later(() => (m.has(flat(id, k)) ? structuredClone(m.get(flat(id, k))) : null)),
        set: (k, v) => later(() => { m.set(flat(id, k), structuredClone(v)); }),
        del: (k) => later(() => { m.delete(flat(id, k)); }),
        keys: (p = '') => later(() => [...m.keys()].filter((k) => k.startsWith(`${id}:${p}`)).map((k) => k.slice(id.length + 1))),
      });
      return stores.get(id);
    },
    // (as k.worlds.mine: this phone's player is 'me'; wrote: what the server says they last wrote, set by a test)
    wrote: {},
    mine(id) { const s = this.store(id); return { get: () => s.get('player.me'), set: (v) => s.set('player.me', v), wrote: async (k) => this.wrote[`${id}:${k}`] }; },
    name() {},
    remove: (id) => later(() => { for (const k of [...m.keys()]) if (k.startsWith(`${id}:`) || k === `save:${id}` || k.startsWith(`save:${id}.`)) m.delete(k); }),
    ids: () => later(() => [...new Set([...m.keys()].map((k) => (k.startsWith('save:') ? k.slice(5).split('.')[0] : k.split(':')[0])))]),
    newId: () => crypto.randomUUID(),
    uuid: (id) => worldUUID('cragmoor', id),
  };
}

// Phones playing Cragmoor together over an in-memory server (lib/fakecloud.mjs), side by side.
export function twoPhones({ land = 'lawn' } = {}) {
  const hub = fakeHub(), sleep = (ms = 0) => new Promise((r) => setTimeout(r, ms));
  async function startGame(seed) {
    const g = await loadCragmoor(land);
    g.k.online = hub.online('cragmoor', `Player ${seed}`);
    g.k.worlds = fakeWorlds();
    g.debug.reset(g.k, seed);
    for (let i = 0; i < 10; i++) { g.game.update(1 / 60, g.k); await sleep(); }
    g.tap('a'); g.tap('a');                  // Singleplayer (no worlds: Create New World), then Create
    for (let i = 0; i < 60; i++) { g.game.update(1 / 60, g.k); if (i % 5 === 0) await sleep(); }
    return g;
  }
  // Run both phones side by side (and let promises settle).
  async function both(h, g, secs) {
    for (let i = 0; i < secs * 60; i++) {
      h.game.update(1 / 60, h.k);
      g.game.update(1 / 60, g.k);
      if (i % 6 === 0) await sleep(30);                    // (real time passes too: the kit gathers messages for a moment)
    }
  }
  async function until(h, g, cond, secs = 10) {
    for (let t = 0; t < secs && !cond(); t += 0.1) await both(h, g, 0.1);
    return cond();
  }
  // h's world goes online (if it isn't) and g joins it with its code
  async function joinUp(h, g) {
    if (!h.debug.T.host) h.debug.T.goOnline();
    await until(h, g, () => h.debug.T.host, 10);
    const { code } = await h.k.online.invite(h.debug.T.online);
    g.debug.T.joinCode(code);
    await until(h, g, () => g.debug.T.welcomed, 15);
  }
  return { hub, startGame, both, until, joinUp };
}
