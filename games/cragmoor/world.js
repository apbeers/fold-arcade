// The world on the main thread: the loaded chunks, reading and changing blocks, loading
// and unloading around the player, saving edited chunks, and the slow world rules
// (water flowing, sand falling, torches dropping when their wall goes, saplings growing).
//
// Generation and meshing run in workers (worker.js). In Node (tests) there are no
// workers: the same functions run inline.

import { CHUNK, HEIGHT, BLOCKS, B, DIRS, SOLID, OPAQUE, joinsFence } from './defs.js';
import { generateChunk } from './gen.js';
import { meshChunk, lightChunk } from './mesh.js';
import { prepareWorld, confirmWorld } from './formats.js';

const S = CHUNK * CHUNK;
const IDX = (x, y, z) => x + z * CHUNK + y * S;
export const ckey = (cx, cz) => `${cx},${cz}`;
const CHUNK_KEY = /^-?\d+,-?\d+$/;
const DROP = Symbol('delete');     // put(key, DROP): delete the key, with the same retries as a write

// ---------------------------------------------------------------- run-length coding for saves
export function rle(a) {
  const out = [];
  for (let i = 0; i < a.length;) {
    const v = a[i]; let n = 1;
    while (i + n < a.length && a[i + n] === v && n < 65535) n++;
    out.push(v, n);
    i += n;
  }
  return Uint16Array.from(out);
}
export function unrle(r, len) {
  const a = new Uint8Array(len);
  let p = 0;
  for (let i = 0; i < r.length; i += 2) { a.fill(r[i], p, p + r[i + 1]); p += r[i + 1]; }
  return a;
}
// A saved chunk ({ b, m }, run-length coded) back to blocks and meta; throws if it's damaged,
// so a chunk that can't be read is never taken for empty ground (and saved over).
export function decodeChunk(s, len = S * HEIGHT) {
  if (!s || !s.b || !s.m || typeof s.b.length !== 'number' || typeof s.m.length !== 'number') throw new Error('chunk record missing');
  const total = (r) => { let n = 0; for (let i = 1; i < r.length; i += 2) n += r[i]; return n; };
  if (s.b.length % 2 || s.m.length % 2 || total(s.b) !== len || total(s.m) !== len) throw new Error('chunk record damaged');
  for (let i = 0; i < s.b.length; i += 2) if (!(s.b[i] >= 0 && s.b[i] < 128)) throw new Error('chunk record has an unknown block');
  return { blocks: unrle(s.b, len), meta: unrle(s.m, len) };
}

// ---------------------------------------------------------------- jobs
// A worker that breaks or stops answering (a phone short of memory does that) is replaced and its job answered
// { lost: true }, to be asked for again; three lost in a row and the work is done here instead, so ground always comes.
const LOST_SECS = 10, LOST_MOST = 3;
export class Pool {
  constructor(n) {
    this.workers = [];
    this.free = [];
    this.waiting = new Map();    // job -> { cb, w, t (seconds it has taken) }
    this.queue = [];             // jobs waiting for a free worker
    this.next = 1;
    this.lost = 0;
    for (let i = 0; i < n; i++) this.hire();
  }
  hire() {
    const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      const j = this.waiting.get(e.data.job);
      if (!j) return;
      this.waiting.delete(e.data.job);
      this.lost = 0;
      this.free.push(w);
      j.cb?.(e.data);
      this.pump();
    };
    w.onerror = (e) => { console.error('world worker', e.message); this.lose(w); };
    this.workers.push(w); this.free.push(w);
  }
  lose(w) {
    if (this.stopped || !this.workers.includes(w)) return;
    w.terminate();
    this.workers = this.workers.filter((x) => x !== w);
    this.free = this.free.filter((x) => x !== w);
    if (++this.lost < LOST_MOST) this.hire();
    else if (!this.workers.length) this.inline ||= new Inline();
    for (const [job, j] of [...this.waiting]) if (j.w === w) { this.waiting.delete(job); j.cb?.({ lost: true }); }
    this.pump();
  }
  pump() { while (this.queue.length && (this.inline || this.free.length)) this.run(...this.queue.shift()); }
  tick(dt) { for (const j of [...this.waiting.values()]) if ((j.t += dt) > LOST_SECS) this.lose(j.w); }
  get idle() { return this.inline ? 1 : this.free.length; }
  run(msg, transfer, cb) {
    if (this.stopped) return;
    if (this.inline) { this.inline.run(msg, transfer, cb); return; }
    const w = this.free.pop();
    if (!w) { this.queue.push([msg, transfer, cb]); return; }   // (chunks from the host come in bunches)
    const job = this.next++;
    this.waiting.set(job, { cb, w, t: 0 });
    w.postMessage({ ...msg, job }, transfer);
  }
  stop() { this.stopped = true; this.queue = []; this.workers.forEach((w) => w.terminate()); }
}

class Inline {
  get idle() { return 1; }
  run(msg, transfer, cb) {
    if (msg.op === 'gen') cb(generateChunk(msg.seed, msg.cx, msg.cz, msg.halls));
    else cb(meshChunk(msg.chunks, msg.meta, { place: msg.place }));
  }
  stop() {}
}

// ---------------------------------------------------------------- world

const WRITE_EVERY = 180;   // seconds between timed saves of changed ground

export class World {
  // opts: { seed, halls (an old world's sunken halls: structures.js), worldId, db (the world's store, k.worlds.store(id), or null: kept in memory), radius, workers (bool), onMesh(chunk, data) (null: nobody draws this world, so it makes no meshes, only the light the game reads, when it reads it), onUnload(chunk), onPop(x, y, z, id),
  // onChange(x, y, z, id, old) (every change: grass and soil watch it, farm.js) }
  // Playing together: onSet(x, y, z, id, meta, primary, remote) hears every change (primary:
  // made directly, not a knock-on like falling sand); remote(cx, cz) -> Promise<{ b, m } | null>
  // fetches a chunk from the host instead of the database (a guest's world, which also leaves
  // water to the host); extra = [{ x, z }] keeps chunks loaded around other players (the host).
  // A shared world (on every phone that has a copy) sets track: each change since the copies
  // last met is kept in `changes` ("x,y,z" -> [id, meta], saved with the world), for merging.
  constructor(opts) {
    Object.assign(this, { radius: 4, onMesh: null, onUnload: () => {}, onPop: () => {} }, opts);
    this.chunks = new Map();
    this.backend = opts.workers && typeof Worker !== 'undefined'
      ? new Pool(Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1)))
      : new Inline();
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
      .then((fmt) => { this.format = fmt; return Promise.all([this.db.keys(''), this.db.get('changes')]); })
      .then(([keys, ch]) => {
        if (this.stopped) return;
        for (const key of keys) if (CHUNK_KEY.test(key)) this.saved.add(key);
        if (Array.isArray(ch) && !opts.freshChanges) for (let i = 0; i < ch.length; i += 5) this.changes.set(`${ch[i]},${ch[i + 1]},${ch[i + 2]}`, [ch[i + 3], ch[i + 4]]);
        this.ready = true;
      })
      .catch((e) => { this.failed = e || new Error('world did not open'); console.warn('Cragmoor: world kept safe, not opened', e); });
  }

  // The world (converted from an older format, if it was) has been played: drop the old copies.
  confirm() { if (this.ready && !this.failed && this.format?.checked === false) confirmWorld(this.db, this.worldId, this.format).catch(() => {}); }

  // A saved chunk that can't be read: put the record aside ("bad:<key>") before anything
  // can save over it; the chunk is made fresh from the seed meanwhile.
  keepBad(key, raw, e) {
    if (this.bad.has(key)) return;
    this.bad.add(key);
    console.warn(`Cragmoor: chunk ${key} couldn't be read, kept aside`, e);
    this.db?.get(`bad:${key}`).then((had) => (had == null ? this.put(`bad:${key}`, raw) : null)).catch(() => {});
    this.onBad?.(key);
  }
  get writable() { return !this.failed && !this.stopped; }

  stop() { this.stopped = true; this.backend.stop(); }

  chunkAt(x, z) { return this.chunks.get(ckey(Math.floor(x / CHUNK), Math.floor(z / CHUNK))); }

  get(x, y, z) {
    if (y < 0) return B.mantle;
    if (y >= HEIGHT) return 0;
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    const c = this.chunks.get(ckey(Math.floor(x / CHUNK), Math.floor(z / CHUNK)));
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
    if (c?.unlit) { c.unlit = false; c.light = lightChunk(this.around(c)); }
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
    const old = c.blocks[i];
    if (old === id && c.meta[i] === meta) return true;
    c.blocks[i] = id;
    c.meta[i] = meta;
    c.edited = true;
    this.pendingWrites.add(c.key);
    this.dirty(x, y, z, old, id);
    if (old === B.chest && id !== B.chest) delete this.chests[`${x},${y},${z}`];
    if (this.track && !remote) { this.changes.set(`${x},${y},${z}`, [id, meta]); this.changesDirty = true; }
    this.onSet?.(x, y, z, id, meta, !this.depth, remote);
    this.onChange?.(x, y, z, id, old);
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
      const d = await this.db.get(key).catch(() => null);
      const now = this.chunks.get(key);     // loaded meanwhile? that copy is newer
      if (now && now.blocks) return now.edited ? pack(rle(now.blocks), rle(now.meta)) : null;
      return d ? pack(d.b, d.m) : null;
    }
    return null;
  }

  // Remesh the chunk with the change first, then the neighbours light may reach.
  dirty(x, y, z) {
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    const lx = x - cx * CHUNK, lz = z - cz * CHUNK;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const c = this.chunks.get(ckey(cx + dx, cz + dz));
      if (!c) continue;
      // Neighbours sharing the face need the new geometry now; the rest only light.
      const touches = (dx === 0 || (dx < 0 ? lx === 0 : lx === CHUNK - 1)) && (dz === 0 || (dz < 0 ? lz === 0 : lz === CHUNK - 1));
      c.version++;
      c.urgent = c.urgent || touches || (dx === 0 && dz === 0);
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
        if ((n === B.torch || n === B.ladder || n === B.lever || n === B.button) && !this.hasSupport(x + dx, y, z + dz, n)) this.pop(x + dx, y, z + dz, n);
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
    if (id === B.cactus) return below === B.sand || below === B.cactus;
    if (BLOCKS[id].crop) return below === B.farmland;
    if (BLOCKS[id].shape === 'cross') return [B.turf, B.dirt, B.snowturf, B.sand].includes(below);
    return below > 0 && !!SOLID[below];
  }

  // Which sides a fence at (x, y, z) joins: bit d for DIRS[d].
  fenceLinks(x, y, z) {
    let m = 0;
    for (let d = 0; d < 4; d++) { const [dx, dz] = DIRS[d]; if (joinsFence(this.get(x + dx, y, z + dz))) m |= 1 << d; }
    return m;
  }

  pop(x, y, z, id) {
    this.set(x, y, z, 0, 0);
    this.onPop(x, y, z, id);
  }

  // ---------------------------------------------------------------- water
  wakeWater(x, y, z) {
    for (const [dx, dy, dz] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]]) {
      if (this.get(x + dx, y + dy, z + dz) === B.water) this.water.add(`${x + dx},${y + dy},${z + dz}`);
    }
  }

  // Flowing water: level 0 is a source, 1..7 flows outward getting shallower, 8 falls. Between two sources, on ground or
  // on a source, it becomes one: a lake closes over where a bucket was filled.
  tickWater() {
    if (!this.water.size) return;
    if (this.remote) { this.water.clear(); return; }    // the host's water flows for everyone
    const cells = [...this.water].slice(0, 200);
    for (const k of cells) this.water.delete(k);
    for (const k of cells) {
      const [x, y, z] = k.split(',').map(Number);
      if (this.get(x, y, z) !== B.water) continue;
      const lvl = this.getMeta(x, y, z) & 15;
      const under = this.get(x, y - 1, z);
      if (lvl > 0 && (SOLID[under] || (under === B.water && !(this.getMeta(x, y - 1, z) & 15)))
        && DIRS.filter(([dx, dz]) => this.get(x + dx, y, z + dz) === B.water && !(this.getMeta(x + dx, y, z + dz) & 15)).length > 1) {
        this.set(x, y, z, B.water, 0, { quiet: true });
        this.wakeWater(x, y, z);
      } else if (lvl > 0) {
        // Does something still feed it?
        let feed = 99;
        const falls = this.get(x, y + 1, z) === B.water;
        if (falls) feed = 0;
        for (const [dx, dz] of DIRS) {
          if (this.get(x + dx, y, z + dz) === B.water) {
            const l = this.getMeta(x + dx, y, z + dz) & 15;
            if (l < 8) feed = Math.min(feed, l);
            else if (l === 8 && this.isSolid(x + dx, y - 1, z + dz)) feed = Math.min(feed, 0);
          }
        }
        const want = falls ? 8 : feed + 1;
        if (!falls && want > 7) { this.set(x, y, z, 0, 0); continue; }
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
    this.backend.tick?.(dt);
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
      if (d > (R + 0.5) * (R + 0.5)) continue;
      if (!this.neighboursReady(c)) continue;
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
    if (this.writeQueue?.length) { const c = this.chunks.get(this.writeQueue.shift()); if (c) this.writeChunk(c); }
  }

  nearExtra(c) {
    for (const e of this.extra) if (Math.abs(Math.floor(e.x / CHUNK) - c.cx) <= 3 && Math.abs(Math.floor(e.z / CHUNK) - c.cz) <= 3) return true;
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
      c.blocks = blocks; c.meta = meta;
      if (c.queued) { const q = c.queued; c.queued = null; this.applyRemote(q); }
    };
    if (this.remote) {
      this.remote(cx, cz).then((s) => {
        if (s) { done(decodeChunk(s)); c.edited = true; this.pendingWrites.add(key); }
        else if (this.saved.has(key) || this.memSaved.has(key)) { this.forget(key); this.generate(cx, cz, done); }
        else this.generate(cx, cz, done);
      }).catch(() => this.generate(cx, cz, done));
      return;
    }
    if (this.memSaved.has(key)) { const s = this.memSaved.get(key); done({ blocks: s.blocks.slice(), meta: s.meta.slice() }); c.edited = true; return; }
    if (this.saved.has(key) && this.db) {
      const gen = () => this.generate(cx, cz, done);
      this.db.get(key).then((s) => {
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
    this.generate(cx, cz, done);
  }

  // A chunk as the seed makes it.
  generate(cx, cz, done) { this.backend.run({ op: 'gen', seed: this.seed, cx, cz, halls: this.halls }, [], (r) => (r.lost ? this.generate(cx, cz, done) : done(r))); }

  // The blocks of a chunk and its 8 neighbours (undefined where there's none).
  around(c) { const out = []; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) out.push(this.chunks.get(ckey(c.cx + dx, c.cz + dz))?.blocks); return out; }

  mesh(c) {
    if (!this.onMesh) { c.meshed = c.version; c.urgent = false; c.unlit = true; return; }
    const chunks = this.around(c).map((b) => b.slice());
    const version = c.version;
    c.meshing = true;
    c.urgent = false;
    const meta = c.meta.slice();
    this.backend.run({ op: 'mesh', chunks, meta, place: [this.seed, c.cx, c.cz] }, [...chunks.map((b) => b.buffer), meta.buffer], (r) => {
      c.meshing = false;
      if (r.lost) return;                    // (asked for again with the next update)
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
    this.onUnload(c);
  }

  // Every write to the world's database goes through here: a write that fails (storage full or blocked)
  // is reported by the kit (a notice, k.problem), kept in memory and tried again with a growing wait,
  // until it lands or a newer write of the same key replaces it. Never throws.
  put(key, value) {
    if (this.format?.fresh) { this.format = { v: this.format.v }; this.put('format', this.format); }   // its first piece: the format too
    const k = key, n = (this.wgen.get(k) || 0) + 1;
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
    if (!this.db) { this.memSaved.set(key, { blocks: unrle(d.b, S * HEIGHT), meta: unrle(d.m, S * HEIGHT) }); return; }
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
      else if (this.saved.has(key) && this.db && await this.db.get(key).then((d) => {
        try { ({ blocks, meta } = decodeChunk(d)); return true; } catch (e) { if (d != null) this.keepBad(key, d, e); return false; }
      })) { /* edited here before */ }
      else ({ blocks, meta } = await new Promise((res) => (this.backend.stopped ? res(generateChunk(this.seed, cx, cz, this.halls)) : this.generate(cx, cz, res))));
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

  // Highest solid block in a column (for spawning), or -1.
  surface(x, z) {
    for (let y = HEIGHT - 1; y > 0; y--) {
      const b = this.get(x, y, z);
      if (b < 0) return -1;
      if (SOLID[b] || b === B.water) return y;
    }
    return 0;
  }

  // Ray through the blocks: the first one hit within `max`, with the face it entered by. It goes through water, unless
  // hitWater: true, or 'still' (only sources stop it).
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
      if (b > 0 && (b !== B.water || (hitWater && (hitWater !== 'still' || !(this.getMeta(x, y, z) & 15))))) {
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
