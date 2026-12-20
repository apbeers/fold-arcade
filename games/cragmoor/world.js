// The world on the main thread: the loaded chunks, reading and changing blocks, loading
// and unloading around the player, saving edited chunks, and the slow world rules
// (water flowing, sand falling, torches dropping when their wall goes, saplings growing).
//
// Generation and meshing run in workers (worker.js). In Node (tests) there are no
// workers: the same functions run inline.

import { CHUNK, HEIGHT, BLOCKS, B, DIRS, SOLID, OPAQUE, FILTER, EMIT, joinsFence, isBlock, PLANT_GROUND } from './defs.js';
import { generateChunk, setGen, chunkTints } from './gen.js';
import { meshChunk } from './mesh.js';
import { prepareWorld, confirmWorld } from './formats.js';
import { decorKind, isDecor } from './furniture.js';
import { realmsOn, realmPlanned, putRealmPlan, realmCellsNear, knownRealm, CELL as RCELL } from './gen/realms.js';
import { dungeonsOn, dungeonPlanned, putDungeonPlan, knownDungeon, reindex, lookup as dungeonLookup } from './gen/dungeons.js';
import { genOf } from './worldgen.js';
import { rle, unrle } from './sim/rle.js';
import { makeSim } from './sim/link.js';

const S = CHUNK * CHUNK;
const IDX = (x, y, z) => x + z * CHUNK + y * S;
export const ckey = (cx, cz) => `${cx},${cz}`;
const CHUNK_KEY = /^-?\d+,-?\d+$/;
const DROP = Symbol('delete');     // put(key, DROP): delete the key, with the same retries as a write

// ---------------------------------------------------------------- run-length coding for saves
// A saved chunk is { b, m }: blocks and meta, run-length coded (sim/rle.js). In memory, blocks are a
// Uint16Array (ids up to 4095, defs.js) and meta a Uint8Array.
export { rle, unrle };
// A saved chunk ({ b, m }, run-length coded) back to blocks and meta; throws if it's damaged,
// so a chunk that can't be read is never taken for empty ground (and saved over).
export function decodeChunk(s, len = S * HEIGHT) {
  if (!s || !s.b || !s.m || typeof s.b.length !== 'number' || typeof s.m.length !== 'number') throw new Error('chunk record missing');
  const total = (r) => { let n = 0; for (let i = 1; i < r.length; i += 2) n += r[i]; return n; };
  if (s.b.length % 2 || s.m.length % 2 || total(s.b) !== len || total(s.m) !== len) throw new Error('chunk record damaged');
  for (let i = 0; i < s.b.length; i += 2) if (!isBlock(s.b[i])) throw new Error('chunk record has an unknown block');
  return { blocks: unrle(s.b, len, Uint16Array), meta: unrle(s.m, len) };
}

// ---------------------------------------------------------------- jobs
class Pool {
  constructor(n) {
    this.workers = [];
    this.free = [];
    this.waiting = new Map();
    this.queue = [];             // jobs waiting for a free worker
    this.next = 1;
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => {
        const cb = this.waiting.get(e.data.job);
        this.waiting.delete(e.data.job);
        this.free.push(w);
        cb?.(e.data);
        if (this.queue.length && this.free.length) this.run(...this.queue.shift());
      };
      w.onerror = (e) => console.error('world worker', e.message);
      this.workers.push(w); this.free.push(w);
    }
  }
  get idle() { return this.free.length; }
  run(msg, transfer, cb) {
    if (this.stopped) return;
    const w = this.free.pop();
    if (!w) { this.queue.push([msg, transfer, cb]); return; }   // (chunks from the host come in bunches)
    const job = this.next++;
    this.waiting.set(job, cb);
    w.postMessage({ ...msg, job }, transfer);
  }
  stop() { this.stopped = true; this.queue = []; this.workers.forEach((w) => w.terminate()); }
}

class Inline {
  get idle() { return 1; }
  run(msg, transfer, cb) {
    if (msg.op === 'gen') cb(generateChunk(msg.seed, msg.cx, msg.cz, msg.gen, msg.local));
    else cb(meshChunk(msg.chunks, msg.meta, msg.cx === undefined ? null : chunkTints(msg.seed, msg.cx, msg.cz, msg.gen)));
  }
  stop() {}
}

// ---------------------------------------------------------------- world

// The loaded chunks: a Map that counts its changes, so reads can keep the last chunk they found (most reads
// fall in the chunk the last one did: a creature's physics, a scan) without it going stale.
class ChunkMap extends Map {
  constructor() { super(); this.gen = 0; }
  set(k, v) { this.gen++; return super.set(k, v); }
  delete(k) { this.gen++; return super.delete(k); }
  clear() { this.gen++; super.clear(); }
}

const WRITE_EVERY = 180;   // seconds between timed saves of changed ground
const LIGHT_LAG = 0.4;     // seconds a chunk whose light alone changed waits before it's meshed again (dirty)

export class World {
  // opts: { seed, worldId, db (k.db or null), radius, workers (bool), onMesh(chunk, data), onUnload(chunk), onPop(x, y, z, id),
  // onChange(x, y, z, id, old, oldMeta) (every change: grass and soil watch it, farm.js; towns their buildings),
  // localAt(cx, cz) (the chunk-local settings its land is made with, edit/history.js) }
  // Playing together: onSet(x, y, z, id, meta, primary, remote) hears every change (primary:
  // made directly, not a knock-on like falling sand); remote(cx, cz) -> Promise<{ b, m } | null>
  // fetches a chunk from the host instead of the database (a guest's world, which also leaves
  // water to the host); extra = [{ x, z }] keeps chunks loaded around other players (the host).
  // A shared world (on every phone that has a copy) sets track: each change since the copies
  // last met is kept in `changes` ("x,y,z" -> [id, meta], saved with the world), for merging.
  constructor(opts) {
    Object.assign(this, { radius: 4, onMesh: () => {}, onUnload: () => {}, onPop: () => {} }, opts);
    this.gen = opts.gen ?? null;      // the world's land settings (worldgen.js; null: land 1, as worlds were before lands)
    setGen(this.seed, this.gen);
    this.chunks = new ChunkMap();
    this.lcx = NaN; this.lcz = NaN; this.lc = undefined; this.lgen = -1;   // the last chunk a read found
    this.backend = opts.workers && typeof Worker !== 'undefined'
      ? new Pool(Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1)))
      : new Inline();
    dungeonLookup.lazy = this.backend instanceof Pool;      // dungeons: only the worker's plans on this thread (planAhead)
    // the simulation worker (sim/link.js): jobs over the loaded blocks off the main thread; in Node, in-process
    this.sim = makeSim(this, opts.workers && opts.sim !== false);
    this.saved = new Set();            // keys of edited chunks in the database
    this.memSaved = new Map();         // edited chunks kept in memory when there's no database
    this.retry = new Map();            // db key -> value (DROP: a delete) whose write failed: kept and tried again
    this.wgen = new Map();             // db key -> the newest write's number (an older one failing doesn't come back)
    this.ready = !this.db;
    this.water = new Set();            // cells whose water needs an update
    this.waterTimer = 0;
    this.growers = opts.growers || {};  // "x,y,z" -> seconds left (saplings, bare bushes)
    this.chests = opts.chests || {};    // "x,y,z" -> 27 slots
    this.pendingWrites = new Set();
    this.writeTimer = 0;
    this.depth = 0;
    this.extra = [];
    this.track = false;
    this.changes = new Map();
    this.changesDirty = !!opts.freshChanges;     // a copy that just met the others starts from nothing
    this.stale = new Set();            // a guest's chunks the host changed while they weren't loaded
    this.bad = new Set();              // chunks whose saved copy couldn't be read (kept aside)
    this.failed = null;                // the world couldn't be opened: nothing is read or written
    // Opening: first bring the saved world up to this version's format (formats.js), then list
    // its saved chunks. If either fails the world stays closed and untouched (game.js parks it).
    this.opened = !this.db ? Promise.resolve() : prepareWorld(this.db, this.worldId, { rle, decode: decodeChunk })
      .then((fmt) => { this.format = fmt; return Promise.all([this.db.keys(`${this.worldId}:`), this.db.get(`${this.worldId}:changes`)]); })
      .then(([keys, ch]) => {
        if (this.stopped) return;
        for (const k of keys) { const key = k.slice(this.worldId.length + 1); if (CHUNK_KEY.test(key)) this.saved.add(key); }
        if (Array.isArray(ch) && !opts.freshChanges) for (let i = 0; i < ch.length; i += 5) this.changes.set(`${ch[i]},${ch[i + 1]},${ch[i + 2]}`, [ch[i + 3], ch[i + 4]]);
        this.ready = true;
      })
      .catch((e) => { this.failed = e || new Error('world did not open'); console.warn('Cragmoor: world kept safe, not opened', e); });
  }

  // The message that makes chunk (cx, cz) from the seed: the world's land settings, and its region's own
  // chunk-local ones (opts.localAt(cx, cz): a world changed for land not made yet, edit/history.js).
  genJob(cx, cz) {
    const j = { op: 'gen', seed: this.seed, gen: this.gen, cx, cz, local: this.localAt?.(cx, cz) ?? null };
    if (this.backend instanceof Pool) { const p = this.plansFor(cx, cz); if (p) j.plans = p; }
    return j;
  }
  // The realms' and dungeons' plans round chunk (cx, cz) this thread already has (planAhead): handed to the
  // worker making it, which would otherwise plan them itself first (each worker keeps its own; ~50-150 ms).
  // The same plans either way (pure from the seed), so the chunk is the same.
  plansFor(cx, cz) {
    const G = genOf(this.seed), d = [], r = [];
    if (dungeonsOn(G)) {
      const rx = Math.floor(cx / 8), rz = Math.floor(cz / 8);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const s = knownDungeon(this.seed, rx + dx, rz + dz);
        if (s !== undefined) d.push([rx + dx, rz + dz, s, s?.ops || null]);
      }
    }
    if (realmsOn(G)) {
      const gx = Math.floor((cx * CHUNK + 8) / RCELL), gz = Math.floor((cz * CHUNK + 8) / RCELL);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const s = knownRealm(this.seed, gx + dx, gz + dz);
        if (s !== undefined) r.push([gx + dx, gz + dz, s]);
      }
    }
    return d.length || r.length ? { d, r } : null;
  }

  // The world (converted from an older format, if it was) has been played: drop the old copies.
  confirm() { if (this.ready && !this.failed && this.format?.checked === false) confirmWorld(this.db, this.worldId, this.format).catch(() => {}); }

  // A saved chunk that can't be read: put the record aside ("<id>:bad:<key>") before anything
  // can save over it; the chunk is made fresh from the seed meanwhile.
  keepBad(key, raw, e) {
    if (this.bad.has(key)) return;
    this.bad.add(key);
    console.warn(`Cragmoor: chunk ${key} couldn't be read, kept aside`, e);
    const at = `${this.worldId}:bad:${key}`;
    this.db?.get(at).then((had) => (had == null ? this.put(`bad:${key}`, raw) : null)).catch(() => {});
    this.onBad?.(key);
  }
  get writable() { return !this.failed && !this.stopped; }

  stop() { this.stopped = true; this.backend.stop(); this.sim.stop(); }

  chunkAt(x, z) {
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    if (cx === this.lcx && cz === this.lcz && this.lgen === this.chunks.gen) return this.lc;
    this.lcx = cx; this.lcz = cz; this.lgen = this.chunks.gen;
    return (this.lc = this.chunks.get(ckey(cx, cz)));
  }

  get(x, y, z) {
    if (y < 0) return B.mantle;
    if (y >= HEIGHT) return 0;
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    const c = this.chunkAt(x, z);
    if (!c || !c.blocks) return -1;    // not loaded
    return c.blocks[IDX(x - c.cx * CHUNK, y, z - c.cz * CHUNK)];
  }
  getMeta(x, y, z) {
    if (y < 0 || y >= HEIGHT) return 0;
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    const c = this.chunkAt(x, z);
    return c && c.blocks ? c.meta[IDX(x - c.cx * CHUNK, y, z - c.cz * CHUNK)] : 0;
  }
  // { sky, blk } 0..15 at a cell (from the last mesh of its chunk).
  light(x, y, z) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (y >= HEIGHT) return { sky: 15, blk: 0 };
    if (y < 0) return { sky: 0, blk: 0 };
    const c = this.chunkAt(x, z);
    if (!c || !c.light) return { sky: 15, blk: 0 };
    const v = c.light[IDX(x - c.cx * CHUNK, y, z - c.cz * CHUNK)];
    return { sky: v >> 4, blk: v & 15 };
  }
  isSolid(x, y, z) { const b = this.get(x, y, z); return b < 0 ? true : !!SOLID[b]; }

  // Change a block. Returns false if the chunk isn't loaded.
  set(x, y, z, id, meta = 0, { quiet = false, remote = false } = {}) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (y < 0 || y >= HEIGHT) return false;
    const c = this.chunkAt(x, z);
    if (!c || !c.blocks) return false;
    const i = IDX(x - c.cx * CHUNK, y, z - c.cz * CHUNK);
    const old = c.blocks[i], oldMeta = c.meta[i];
    if (old === id && oldMeta === meta) return true;
    c.blocks[i] = id;
    c.meta[i] = meta;
    c.edited = true;
    c.wn = (c.wn || 0) + 1;                                   // its own changes, counted (writeLater)
    if (this.sim.copies) this.sim.set(x, y, z, id, meta);     // the simulation worker's copy (shared memory needs nothing)
    this.pendingWrites.add(c.key);
    this.dirty(x, y, z, old, id);
    if ((old === B.chest || old === B.barrel || old === B.display) && id !== old) delete this.chests[`${x},${y},${z}`];
    if (this.track && !remote) { this.changes.set(`${x},${y},${z}`, [id, meta]); this.changesDirty = true; }
    this.onSet?.(x, y, z, id, meta, !this.depth, remote);
    this.onChange?.(x, y, z, id, old, oldMeta);
    if (!quiet) { this.depth++; try { this.after(x, y, z, old, id); } finally { this.depth--; } }
    return true;
  }

  // Changes from the host: [x, y, z, id, meta, ...]. A chunk still on its way keeps them for later.
  applyRemote(list) {
    for (let i = 0; i < list.length; i += 5) {
      const [x, y, z, id, meta] = list.slice(i, i + 5);
      const c = this.chunkAt(x, z);
      if (!c) { this.stale.add(ckey(Math.floor(x / CHUNK), Math.floor(z / CHUNK))); continue; }
      if (!c.blocks) { (c.queued ||= []).push(x, y, z, id, meta); continue; }
      this.set(x, y, z, id, meta, { quiet: true, remote: true });
    }
  }

  // The host's copy of a chunk for a guest: { b, m } (run-length coded) or null if it's untouched.
  async chunkData(key) {
    // plain arrays: it goes out as JSON
    const pack = (b, m) => ({ b: Array.from(b), m: Array.from(m) });
    const c = this.chunks.get(key);
    if (c && c.blocks) return c.edited ? pack(rle(c.blocks), rle(c.meta)) : null;
    if (this.memSaved.has(key)) { const m = this.memSaved.get(key); return pack(rle(m.blocks), rle(m.meta)); }
    if (this.saved.has(key) && this.db) {
      const d = await this.db.get(`${this.worldId}:${key}`).catch(() => null);
      const now = this.chunks.get(key);     // loaded meanwhile? that copy is newer
      if (now && now.blocks) return now.edited ? pack(rle(now.blocks), rle(now.meta)) : null;
      return d ? pack(d.b, d.m) : null;
    }
    return null;
  }

  // Remesh the chunk with the change first, then the neighbours light may reach. A neighbour beside the block
  // (it sits on their shared border) needs the new faces now. One further off only needs its light again, and
  // only when the change moves light (a block that lets light through, or glows, differently) and the light can
  // reach it (mesh.js: a level fades by one a block, so at most 14 blocks); that remesh waits a moment
  // (LIGHT_LAG), so a burst of changes near it (a forest fire, snow settling) makes one remesh, not one each.
  dirty(x, y, z, old = -1, id = -1) {
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    const lx = x - cx * CHUNK, lz = z - cz * CHUNK;
    const known = old >= 0 && id >= 0;
    const reach = !known || FILTER[old] !== FILTER[id] ? 14 : Math.max(EMIT[old], EMIT[id]) - 1;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const c = this.chunks.get(ckey(cx + dx, cz + dz));
      if (!c) continue;
      const touches = (dx === 0 || (dx < 0 ? lx === 0 : lx === CHUNK - 1)) && (dz === 0 || (dz < 0 ? lz === 0 : lz === CHUNK - 1));
      if (touches) { c.version++; c.urgent = true; continue; }
      const far = (dx < 0 ? lx + 1 : dx > 0 ? CHUNK - lx : 0) + (dz < 0 ? lz + 1 : dz > 0 ? CHUNK - lz : 0);
      if (far > reach) continue;
      c.version++;
      if (!c.urgent && !c.lagT) c.lagT = (this.clock || 0) + LIGHT_LAG;
    }
  }

  // World rules after a block changes.
  after(x, y, z, old, id) {
    // Things that hang on the block that's gone.
    if (!SOLID[id] || id === B.cactus) {
      const up = this.get(x, y + 1, z);
      if (up > 0 && BLOCKS[up].needsSupport && !this.hasSupport(x, y + 1, z, up)) this.pop(x, y + 1, z, up);
      for (let d = 0; d < 4; d++) {
        const [dx, dz] = DIRS[d];
        const n = this.get(x + dx, y, z + dz);
        if ((n === B.torch || n === B.ladder || n === B.lever || n === B.button || isDecor(n)) && !this.hasSupport(x + dx, y, z + dz, n)) this.pop(x + dx, y, z + dz, n);
      }
    }
    // Fences join what's beside them.
    if (id === B.fence) { const m = this.fenceLinks(x, y, z); if (m !== this.getMeta(x, y, z)) this.set(x, y, z, id, m, { quiet: true }); }
    for (let d = 0; d < 4; d++) {
      const [dx, dz] = DIRS[d];
      if (this.get(x + dx, y, z + dz) !== B.fence) continue;
      const m = this.fenceLinks(x + dx, y, z + dz);
      if (m !== this.getMeta(x + dx, y, z + dz)) this.set(x + dx, y, z + dz, B.fence, m, { quiet: true });
    }
    // Rails join the rails beside them (carts.js).
    if (id === B.rail) { const m = this.railLinks(x, y, z); if (m !== this.getMeta(x, y, z)) this.set(x, y, z, id, m, { quiet: true }); }
    if (id === B.rail || old === B.rail) for (let d = 0; d < 4; d++) {
      const [dx, dz] = DIRS[d];
      for (const dy of [0, -1, 1]) {
        if (this.get(x + dx, y + dy, z + dz) !== B.rail) continue;
        const m = this.railLinks(x + dx, y + dy, z + dz);
        if (m !== this.getMeta(x + dx, y + dy, z + dz)) this.set(x + dx, y + dy, z + dz, B.rail, m, { quiet: true });
      }
    }
    // Doors come in pairs.
    if (old === B.doorlo && id !== B.doorlo && this.get(x, y + 1, z) === B.doorhi) this.set(x, y + 1, z, 0, 0, { quiet: true });
    if (old === B.doorhi && id !== B.doorhi && this.get(x, y - 1, z) === B.doorlo) { this.set(x, y - 1, z, 0, 0, { quiet: true }); this.onPop(x, y - 1, z, B.doorlo); }
    // Sand and gravel fall.
    if (!SOLID[id]) {
      let yy = y + 1;
      while (yy < HEIGHT && BLOCKS[this.get(x, yy, z)]?.gravity) {
        const g = this.get(x, yy, z);
        let to = yy - 1;
        while (to > 0 && this.canFallInto(this.get(x, to - 1, z))) to--;
        this.set(x, yy, z, 0, 0, { quiet: true });
        this.set(x, to, z, g, 0, { quiet: true });
        yy++;
      }
    }
    if (BLOCKS[id]?.gravity && this.canFallInto(this.get(x, y - 1, z))) {
      let to = y - 1;
      while (to > 0 && this.canFallInto(this.get(x, to - 1, z))) to--;
      this.set(x, y, z, 0, 0, { quiet: true });
      this.set(x, to, z, id, 0, { quiet: true });
    }
    // Water: anything next to water gets looked at.
    this.wakeWater(x, y, z);
  }

  canFallInto(b) { return b === 0 || b === B.water || b === B.tuft; }

  hasSupport(x, y, z, id, meta = this.getMeta(x, y, z)) {
    const below = this.get(x, y - 1, z);
    if (id === B.torch || id === B.ladder) {
      const wall = id === B.torch ? meta - 1 : (meta & 3);
      if (id === B.torch && !meta) return !!SOLID[below] && below !== B.cactus;
      const [dx, dz] = DIRS[wall];
      return !!OPAQUE[this.get(x + dx, y, z + dz)];
    }
    if (id === B.lever || id === B.button) {
      const wall = meta & 7;
      if (!wall) return !!SOLID[below];
      const [dx, dz] = DIRS[wall - 1];
      return !!OPAQUE[this.get(x + dx, y, z + dz)];
    }
    if (isDecor(id)) {
      // furniture stands on something solid; a wall piece hangs on the solid block behind it
      const k = decorKind(id, meta);
      if (!k?.wall) return below > 0 && !!SOLID[below];
      const [dx, dz] = DIRS[((meta & 3) + 2) % 4];
      return !!SOLID[this.get(x + dx, y, z + dz)];
    }
    if (id === B.cactus) return below === B.sand || below === B.cactus || below === B.redsand;
    if (BLOCKS[id].crop) return below === B.farmland;
    if (id === B.lilypad) return below === B.water;
    if (id === B.cane) return below === B.cane || PLANT_GROUND.has(below);
    if (BLOCKS[id].shape === 'cross') return PLANT_GROUND.has(below);      // turf, dirt, snowy turf, sand; the lands' red sand, mud, moss
    return below > 0 && !!SOLID[below];
  }

  // Which sides a fence at (x, y, z) joins: bit d for DIRS[d].
  fenceLinks(x, y, z) {
    let m = 0;
    for (let d = 0; d < 4; d++) { const [dx, dz] = DIRS[d]; if (joinsFence(this.get(x + dx, y, z + dz))) m |= 1 << d; }
    return m;
  }

  // Which sides a rail joins: rails beside it, level or a step up or down. A rail joins at most two;
  // one already joined to two others is left to them.
  railLinks(x, y, z) {
    const near = [];
    for (let d = 0; d < 4; d++) {
      const [dx, dz] = DIRS[d];
      if ([0, -1, 1].some((dy) => this.get(x + dx, y + dy, z + dz) === B.rail)) near.push(d);
    }
    if (near.length <= 2) return near.reduce((m, d) => m | (1 << d), 0);
    // more than two: prefer a straight line, else the first corner
    if (near.includes(0) && near.includes(2)) return 5;
    if (near.includes(1) && near.includes(3)) return 10;
    return (1 << near[0]) | (1 << near[1]);
  }

  pop(x, y, z, id) {
    const meta = this.getMeta(x, y, z), held = id === B.display ? this.chests[`${x},${y},${z}`] : null;   // what was on show falls too
    this.set(x, y, z, 0, 0);
    this.onPop(x, y, z, id, meta, held);
  }

  // ---------------------------------------------------------------- water
  wakeWater(x, y, z) {
    for (const [dx, dy, dz] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]]) {
      if (this.get(x + dx, y + dy, z + dz) === B.water) this.water.add(`${x + dx},${y + dy},${z + dz}`);
    }
  }

  // Flowing water: level 0 is a source, 1..7 flows outward getting shallower, 8 falls.
  tickWater() {
    if (!this.water.size) return;
    if (this.remote) { this.water.clear(); return; }    // the host's water flows for everyone
    const cells = [...this.water].slice(0, 200);
    for (const k of cells) this.water.delete(k);
    for (const k of cells) {
      const [x, y, z] = k.split(',').map(Number);
      if (this.get(x, y, z) !== B.water) continue;
      const lvl = this.getMeta(x, y, z) & 15;
      if (lvl > 0) {
        // Does something still feed it?
        let feed = 99;
        if (this.get(x, y + 1, z) === B.water) feed = 0;
        for (const [dx, dz] of DIRS) {
          if (this.get(x + dx, y, z + dz) === B.water) {
            const l = this.getMeta(x + dx, y, z + dz) & 15;
            if (l < 8) feed = Math.min(feed, l);
            else if (l === 8 && this.isSolid(x + dx, y - 1, z + dz)) feed = Math.min(feed, 0);
          }
        }
        const want = feed === 0 && this.get(x, y + 1, z) === B.water ? 8 : feed + 1;
        if (feed === 99 || want > 7 && want !== 8) { this.set(x, y, z, 0, 0); continue; }
        if (want !== lvl) { this.set(x, y, z, B.water, want, { quiet: true }); this.wakeWater(x, y, z); }
      }
      const cur = this.getMeta(x, y, z) & 15;
      const below = this.get(x, y - 1, z);
      if (this.canFlowInto(below)) {
        this.set(x, y - 1, z, B.water, 8, { quiet: true });
        this.water.add(`${x},${y - 1},${z}`);
        continue;
      }
      const spread = cur === 8 ? 1 : cur + 1;
      if (spread > 7 || below === B.water) continue;
      for (const [dx, dz] of DIRS) {
        const n = this.get(x + dx, y, z + dz);
        if (this.canFlowInto(n)) {
          if (n > 0) this.onPop(x + dx, y, z + dz, n);
          this.set(x + dx, y, z + dz, B.water, spread, { quiet: true });
          this.water.add(`${x + dx},${y},${z + dz}`);
        } else if (n === B.water && (this.getMeta(x + dx, y, z + dz) & 15) > spread && (this.getMeta(x + dx, y, z + dz) & 15) !== 8) {
          this.set(x + dx, y, z + dz, B.water, spread, { quiet: true });
          this.water.add(`${x + dx},${y},${z + dz}`);
        }
      }
    }
  }
  canFlowInto(b) { return b === 0 || (b > 0 && BLOCKS[b].shape === 'cross') || b === B.torch; }

  // ---------------------------------------------------------------- loading
  // Load chunks around (px, pz), mesh them, unload far ones. Call every step.
  update(px, pz, dt = 1 / 60) {
    if (!this.ready) return;
    this.clock = (this.clock || 0) + dt;
    const pcx = Math.floor(px / CHUNK), pcz = Math.floor(pz / CHUNK);
    const R = this.radius;
    // 1. generate (or load) everything within R + 1
    let budget = this.backend.idle;
    const want = [];
    for (let dz = -R - 1; dz <= R + 1; dz++) for (let dx = -R - 1; dx <= R + 1; dx++) {
      const d = dx * dx + dz * dz;
      if (d > (R + 1.5) * (R + 1.5)) continue;
      const k = ckey(pcx + dx, pcz + dz);
      if (!this.chunks.has(k)) want.push([d, pcx + dx, pcz + dz]);
    }
    // around the other players too (the host runs their creatures), a little way
    for (const e of this.extra) {
      const ex = Math.floor(e.x / CHUNK), ez = Math.floor(e.z / CHUNK);
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        const k = ckey(ex + dx, ez + dz);
        if (!this.chunks.has(k) && !want.some((w) => w[1] === ex + dx && w[2] === ez + dz)) want.push([100 + dx * dx + dz * dz, ex + dx, ez + dz]);
      }
    }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, cx, cz] of want) {
      if (budget <= 0) break;
      this.load(cx, cz);
      if (this.backend instanceof Pool) budget--;
    }
    // 2. mesh: edits first, then nearest
    const meshable = [];
    for (const c of this.chunks.values()) {
      if (!c.blocks || c.meshing || c.meshed === c.version) continue;
      const dx = c.cx - pcx, dz = c.cz - pcz;
      const d = dx * dx + dz * dz;
      if (d > (R + 0.5) * (R + 0.5) && !(this.meshExtra && this.nearExtra(c, 1))) continue;   // an online server: light around the guests too
      if (!this.neighboursReady(c)) continue;
      if (c.lagT && !c.urgent && this.clock < c.lagT) continue;      // only its light changed: a moment later (dirty)
      meshable.push([c.urgent ? -1 : d, c]);
    }
    meshable.sort((a, b) => a[0] - b[0]);
    for (const [, c] of meshable) {
      if (this.backend.idle <= 0) break;
      this.mesh(c);
    }
    // 3. unload far chunks
    for (const c of this.chunks.values()) {
      const dx = c.cx - pcx, dz = c.cz - pcz;
      if (dx * dx + dz * dz > (R + 3) * (R + 3) && !c.meshing && c.blocks && !this.nearExtra(c)) this.unload(c);
    }
    // 4. world rules and saving
    this.waterTimer += dt;
    if (this.waterTimer > 0.25) { this.waterTimer = 0; this.tickWater(); }
    // changed ground is saved every 3 minutes, a chunk a frame so it never stutters (and in full on pause/leave)
    this.writeTimer += dt;
    if (this.writeTimer > (this.writeEvery || WRITE_EVERY)) { this.writeTimer = 0; this.flush(true); }
    if (this.writeQueue?.length) { const c = this.chunks.get(this.writeQueue.shift()); if (c) this.writeLater(c); }
  }

  nearExtra(c, r = 3) {
    for (const e of this.extra) if (Math.abs(Math.floor(e.x / CHUNK) - c.cx) <= r && Math.abs(Math.floor(e.z / CHUNK) - c.cz) <= r) return true;
    return false;
  }

  neighboursReady(c) {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const n = this.chunks.get(ckey(c.cx + dx, c.cz + dz));
      if (!n || !n.blocks) return false;
    }
    return true;
  }

  load(cx, cz) {
    const key = ckey(cx, cz);
    const c = { key, cx, cz, blocks: null, meta: null, light: null, version: 1, meshed: 0, meshing: false, edited: false, urgent: false };
    this.chunks.set(key, c);
    const done = ({ blocks, meta }) => {
      if (this.chunks.get(key) !== c) return;
      ({ blocks: c.blocks, meta: c.meta } = this.sim.adopt(blocks, meta));   // (shared memory, when the page is isolated)
      this.sim.loaded(c);
      if (c.queued) { const q = c.queued; c.queued = null; this.applyRemote(q); }
    };
    if (this.remote) {
      this.remote(cx, cz).then((s) => {
        if (s) { done(decodeChunk(s)); c.edited = true; this.pendingWrites.add(key); }
        else if (this.saved.has(key) || this.memSaved.has(key)) { this.forget(key); this.backend.run(this.genJob(cx, cz), [], done); }
        else this.backend.run(this.genJob(cx, cz), [], done);
      }).catch(() => this.backend.run(this.genJob(cx, cz), [], done));
      return;
    }
    if (this.memSaved.has(key)) { const s = this.memSaved.get(key); done({ blocks: s.blocks.slice(), meta: s.meta.slice() }); c.edited = true; return; }
    if (this.saved.has(key) && this.db) {
      const gen = () => this.backend.run(this.genJob(cx, cz), [], done);
      this.db.get(`${this.worldId}:${key}`).then((s) => {
        if (s == null) { gen(); return; }
        let d;
        try { d = decodeChunk(s); } catch (e) { this.keepBad(key, s, e); gen(); return; }
        done(d); c.edited = true;
      }, () => {
        // the database didn't answer: don't take the chunk for untouched ground, try again later
        if (this.chunks.get(key) === c) this.chunks.delete(key);
      });
      return;
    }
    this.backend.run(this.genJob(cx, cz), [], done);
  }

  // Land 5's deep realms near (x, z): their plans made in a world worker before the game asks for them
  // (realmsNear, a realm's people and creatures), so the main thread never stops ~30 ms to plan one. Only
  // with real workers: inline (Node) the game plans them when it asks, as before.
  planAhead(x, z) {
    if (!(this.backend instanceof Pool)) return;
    this.planning ||= new Set();
    // the dungeons of the regions round you (land 7: gen/dungeons.js), so neither the game nor a chunk waits on one
    if (dungeonsOn(genOf(this.seed))) {
      const rx0 = Math.floor(x / (8 * CHUNK)), rz0 = Math.floor(z / (8 * CHUNK));
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        const rx = rx0 + dx, rz = rz0 + dz, key = `d${rx},${rz}`;
        if (this.planning.has(key) || dungeonPlanned(this.seed, rx, rz)) continue;
        this.planning.add(key);
        const seed = this.seed;
        this.backend.run({ op: 'dungeon', seed, gen: this.gen, rx, rz }, [], (r) => {
          this.planning.delete(key);
          if (r.error || seed !== this.seed) return;
          if (r.plan) Object.defineProperty(r.plan, 'ops', { value: r.ops || [], enumerable: false, configurable: true });
          putDungeonPlan(seed, rx, rz, r.plan ? reindex(r.plan) : null);
        });
      }
    }
    if (!realmsOn(genOf(this.seed))) return;
    for (const [gx, gz] of realmCellsNear(x, z, 260)) {
      const key = `${gx},${gz}`;
      if (this.planning.has(key) || realmPlanned(this.seed, gx, gz)) continue;
      this.planning.add(key);
      const seed = this.seed;
      this.backend.run({ op: 'realm', seed, gen: this.gen, gx, gz }, [], (r) => {
        this.planning.delete(key);
        if (!r.error && seed === this.seed) putRealmPlan(seed, gx, gz, r.plan);
      });
    }
  }

  mesh(c) {
    this.meshCount = (this.meshCount || 0) + 1;     // (the tests count remeshes: bots/cragmoor-fire.mjs)
    // the 9 chunks' blocks: copied and handed over, or (shared memory, sim/link.js) handed over as they are:
    // the mesher only reads them, and a change made meanwhile bumps the version, which meshes it again
    const shared = this.sim.shared && this.backend instanceof Pool;
    const chunks = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const b = this.chunks.get(ckey(c.cx + dx, c.cz + dz)).blocks; chunks.push(shared ? b : b.slice()); }
    const version = c.version;
    c.meshing = true;
    c.urgent = false; c.lagT = 0;
    const meta = shared ? c.meta : c.meta.slice();
    this.backend.run({ op: 'mesh', chunks, meta, seed: this.seed, gen: this.gen, cx: c.cx, cz: c.cz }, shared ? [] : [...chunks.map((b) => b.buffer), meta.buffer], (r) => {
      c.meshing = false;
      if (r.error) { console.error(r.error); c.meshed = version; return; }
      if (this.chunks.get(c.key) !== c) return;
      c.meshed = version;
      c.light = r.light;
      this.onMesh(c, r);
    });
  }

  unload(c) {
    if (c.edited) this.writeChunk(c);
    this.chunks.delete(c.key);
    if (c.blocks) this.sim.unloaded(c);
    this.onUnload(c);
  }

  // Every write to the world's database goes through here: a write that fails (storage full or blocked)
  // is reported by the kit (a notice, k.problem), kept in memory and tried again with a growing wait,
  // until it lands or a newer write of the same key replaces it. Never throws.
  put(key, value) {
    const k = `${this.worldId}:${key}`, n = (this.wgen.get(k) || 0) + 1;
    this.wgen.set(k, n);
    this.retry.delete(k);
    const p = value === DROP ? this.db.del(k) : this.db.set(k, value);
    return p.then(() => { if (this.wgen.get(k) === n) this.wgen.delete(k); }, () => {
      if (this.wgen.get(k) !== n) return;
      this.retry.set(k, value);
      if (!this.retryTimer) this.retryTimer = setTimeout(() => this.retryWrites(), this.retryWait ||= 2000);
    });
  }
  async retryWrites() {
    this.retryTimer = 0;
    const items = [...this.retry];
    this.retry.clear();
    let failed = false;
    for (const [k, value] of items) {
      if (this.retry.has(k) || !this.wgen.has(k)) continue;      // written again meanwhile
      const n = this.wgen.get(k);
      try { await (value === DROP ? this.db.del(k) : this.db.set(k, value)); if (this.wgen.get(k) === n) this.wgen.delete(k); }
      catch { if (this.wgen.get(k) === n) { this.retry.set(k, value); failed = true; } }
    }
    if (failed || this.retry.size) {
      this.retryWait = Math.min(60e3, (this.retryWait || 2000) * 2);
      if (!this.retryTimer) this.retryTimer = setTimeout(() => this.retryWrites(), this.retryWait);
    } else this.retryWait = 0;
  }
  // Writes not yet landed (tests).
  get unsaved() { return this.retry.size; }

  writeChunk(c) {
    if (!c.blocks || !this.writable) return;
    if (!this.db) { this.memSaved.set(c.key, { blocks: c.blocks.slice(), meta: c.meta.slice() }); return; }
    this.saved.add(c.key);
    this.put(c.key, { b: rle(c.blocks), m: rle(c.meta) });
  }

  // The timed save's write of a loaded chunk: packed by the simulation worker (sim/link.js), so the main
  // thread only stores what comes back. If the chunk changed while it was packed (its count of changes
  // moved: the copy may be half old), or went away (unloading wrote it), the answer is dropped and the chunk waits for
  // the next save as changed ground; without a worker it's written here, as before.
  writeLater(c) {
    if (!c.blocks || !this.writable) return;
    if (!this.db || this.sim.mode === 'inline') { this.writeChunk(c); return; }
    const v = c.wn;
    this.sim.run('pack', { keys: [c.key] }, (r) => {
      const d = r?.[c.key];
      if (this.chunks.get(c.key) !== c || !this.writable) return;
      if (!d) { this.writeChunk(c); return; }
      if (c.wn !== v) { this.pendingWrites.add(c.key); return; }
      this.saved.add(c.key);
      this.put(c.key, { b: d.b, m: d.m });
    });
  }

  // Write every chunk changed since the last flush.
  // spread: queue the chunks to be written one per frame (the timed save during play).
  flush(spread = false) {
    if (spread) { this.writeQueue = [...new Set([...(this.writeQueue || []), ...this.pendingWrites])]; this.pendingWrites.clear(); }
    else {
      for (const key of [...(this.writeQueue || []), ...this.pendingWrites]) { const c = this.chunks.get(key); if (c) this.writeChunk(c); }
      this.pendingWrites.clear(); this.writeQueue = [];
    }
    if (this.changesDirty && this.db && this.ready && this.writable) {   // (not while it's opening, or kept closed)
      this.changesDirty = false;
      const flat = [];
      for (const [k, [id, meta]] of this.changes) flat.push(...k.split(',').map(Number), id, meta);
      this.put('changes', flat);
    }
  }

  // ---------------------------------------------------------------- copies of a shared world
  // Changes since the copies last met: [x, y, z, id, meta, ...].
  changeList() { const out = []; for (const [k, [id, meta]] of this.changes) out.push(...k.split(',').map(Number), id, meta); return out; }
  clearChanges() { this.changes.clear(); this.changesDirty = true; this.flush(); }

  // Every chunk this copy has changed from the generated world.
  editedKeys() {
    const keys = new Set([...this.saved, ...this.memSaved.keys()]);
    for (const c of this.chunks.values()) if (c.edited && c.blocks) keys.add(c.key);
    return [...keys];
  }

  // A chunk's state from the host, for a chunk not loaded here: keep it (or drop ours if it's untouched there).
  storeChunk(key, d) {
    if (!this.writable) return;
    if (this.db && !this.ready) { this.opened.then(() => this.ready && this.storeChunk(key, d)); return; }
    const c = this.chunks.get(key);
    if (c && c.blocks) { if (c.edited) this.pendingWrites.add(key); return; }   // live edits keep it current
    if (!d) { this.forget(key); return; }
    if (!this.db) { try { this.memSaved.set(key, decodeChunk(d)); } catch (e) { console.warn('Cragmoor: a chunk from the host could not be read', key, e); } return; }
    this.saved.add(key);
    this.put(key, { b: Uint16Array.from(d.b), m: Uint16Array.from(d.m) });
  }

  forget(key) {
    if (!this.writable) return;
    if (this.db && !this.ready) { this.opened.then(() => this.ready && this.forget(key)); return; }
    this.memSaved.delete(key);
    if (this.saved.delete(key) && this.db) this.put(key, DROP);
  }

  // Another copy's changes, applied wherever the chunk is (loaded or not): [x, y, z, id, meta, ...].
  async editAnywhere(list) {
    if (this.db && !this.ready) await this.opened;
    if (!this.writable) return;
    const byChunk = new Map();
    for (let i = 0; i < list.length; i += 5) {
      const key = ckey(Math.floor(list[i] / CHUNK), Math.floor(list[i + 2] / CHUNK));
      if (!byChunk.has(key)) byChunk.set(key, []);
      byChunk.get(key).push(list.slice(i, i + 5));
    }
    for (const [key, sets] of byChunk) {
      let c = this.chunks.get(key);
      for (let tries = 0; c && !c.blocks && tries < 50; tries++) { await new Promise((r) => setTimeout(r, 40)); c = this.chunks.get(key); }
      if (c && c.blocks) { for (const [x, y, z, id, meta] of sets) this.set(x, y, z, id, meta); continue; }
      // not loaded: edit it where it's kept
      const [cx, cz] = key.split(',').map(Number);
      let blocks, meta;
      if (this.memSaved.has(key)) ({ blocks, meta } = this.memSaved.get(key));
      else if (this.saved.has(key) && this.db && await this.db.get(`${this.worldId}:${key}`).then((d) => {
        try { ({ blocks, meta } = decodeChunk(d)); return true; } catch (e) { if (d != null) this.keepBad(key, d, e); return false; }
      })) { /* edited here before */ }
      else ({ blocks, meta } = await new Promise((res) => (this.backend.stopped ? res(generateChunk(this.seed, cx, cz, this.gen, this.localAt?.(cx, cz))) : this.backend.run(this.genJob(cx, cz), [], res))));
      for (const [x, y, z, id, m] of sets) {
        if (y < 0 || y >= HEIGHT) continue;
        const i = IDX(x - cx * CHUNK, y, z - cz * CHUNK);
        blocks[i] = id; meta[i] = m;
        if (this.track) { this.changes.set(`${x},${y},${z}`, [id, m]); this.changesDirty = true; }
      }
      if (this.chunks.get(key)?.blocks) { for (const [x, y, z, id, m] of sets) this.set(x, y, z, id, m); continue; }   // it loaded meanwhile
      if (!this.db) this.memSaved.set(key, { blocks, meta });
      else { this.saved.add(key); await this.put(key, { b: rle(blocks), m: rle(meta) }); }
    }
    this.flush();
  }

  // Remove other worlds' chunks from the database (after a New game).
  // Remove what's left of worlds that are gone (keep: their ids).
  async prune(keep) {
    if (!this.db) return;
    keep = new Set([this.worldId, ...(keep || [])]);
    const keys = await this.db.keys('');
    for (const k of keys) {
      // chunks, changes, format, old copies (was<v>:), unreadable chunks (bad:), saves and their backups
      const m = /^(w\w+):/.exec(k) || /^save:(w\w+)(\.v\d+)?$/.exec(k);
      if (m && !keep.has(m[1])) this.db.del(k).catch(() => {});   // (reported by the kit; tried again next launch)
    }
  }

  // Highest solid block in a column (for spawning), or -1.
  surface(x, z) {
    for (let y = HEIGHT - 1; y > 0; y--) {
      const b = this.get(x, y, z);
      if (b < 0) return -1;
      if (SOLID[b] || b === B.water) return y;
    }
    return 0;
  }

  // Ray through the blocks: the first one hit within `max`, with the face it entered by.
  raycast(ox, oy, oz, dx, dy, dz, max, hitWater = false) {
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
    const tdx = Math.abs(1 / dx), tdy = Math.abs(1 / dy), tdz = Math.abs(1 / dz);
    let tx = dx ? ((sx > 0 ? x + 1 - ox : ox - x) * tdx) : Infinity;
    let ty = dy ? ((sy > 0 ? y + 1 - oy : oy - y) * tdy) : Infinity;
    let tz = dz ? ((sz > 0 ? z + 1 - oz : oz - z) * tdz) : Infinity;
    let face = [0, 0, 0], t = 0;
    while (t <= max) {
      const b = this.get(x, y, z);
      if (b > 0 && ((b !== B.water && b !== B.lava) || hitWater)) {
        // Small shapes: test the ray against their boxes.
        const shape = BLOCKS[b].shape;
        if (shape === 'cube' || shape === 'cutout' || shape === 'liquid') return { x, y, z, id: b, face, t };
        const hit = boxHit(ox - x, oy - y, oz - z, dx, dy, dz, blockBoxesFor(this, b, x, y, z));
        if (hit && hit.t <= max) return { x, y, z, id: b, face: hit.face, t: hit.t };
      }
      if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; face = [-sx, 0, 0]; }
      else if (ty < tz) { y += sy; t = ty; ty += tdy; face = [0, -sy, 0]; }
      else { z += sz; t = tz; tz += tdz; face = [0, 0, -sz]; }
    }
    return null;
  }
}

import { blockBoxes } from './defs.js';
function blockBoxesFor(world, id, x, y, z) { return blockBoxes(id, world.getMeta(x, y, z)); }

// Ray (origin o relative to the cell, direction d) against boxes; nearest hit.
function boxHit(ox, oy, oz, dx, dy, dz, boxes) {
  let best = null;
  for (const b of boxes) {
    let tmin = -Infinity, tmax = Infinity, face = null;
    const o = [ox, oy, oz], d = [dx, dy, dz];
    let ok = true;
    for (let a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-9) { if (o[a] < b[a] || o[a] > b[a + 3]) { ok = false; break; } continue; }
      let t1 = (b[a] - o[a]) / d[a], t2 = (b[a + 3] - o[a]) / d[a];
      let f = -Math.sign(d[a]);
      if (t1 > t2) [t1, t2] = [t2, t1];
      if (t1 > tmin) { tmin = t1; face = [0, 0, 0]; face[a] = f; }
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) { ok = false; break; }
    }
    if (ok && tmin >= 0 && (!best || tmin < best.t)) best = { t: tmin, face };
  }
  return best;
}
