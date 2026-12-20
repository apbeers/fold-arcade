// The simulation worker's view of the loaded chunks (pure): the same reads as the world (get, getMeta:
// -1 where nothing is loaded, mantle under the world, air over it). Each chunk's blocks and meta are either
// the main thread's own arrays in shared memory (a cross-origin isolated page: no copies, every change
// seen at once) or copies kept current by the changes the main thread sends ([x, y, z, id, meta, ...]).

import { CHUNK, HEIGHT, B } from '../defs.js';

const LAYER = CHUNK * CHUNK;
export class ChunkView {
  constructor() { this.chunks = new Map(); this.lk = null; this.lc = null; }
  put(key, blocks, meta) { this.chunks.set(key, { blocks, meta }); this.lk = null; }
  drop(key) { this.chunks.delete(key); this.lk = null; }
  at(x, z) {
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK), k = `${cx},${cz}`;
    if (k === this.lk) return this.lc;
    const c = this.chunks.get(k) || null;
    if (c) { c.cx = cx; c.cz = cz; }
    this.lk = k; this.lc = c;
    return c;
  }
  get(x, y, z) {
    if (y < 0) return B.mantle;
    if (y >= HEIGHT) return 0;
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    const c = this.at(x, z);
    return c ? c.blocks[x - c.cx * CHUNK + (z - c.cz * CHUNK) * CHUNK + y * LAYER] : -1;
  }
  getMeta(x, y, z) {
    if (y < 0 || y >= HEIGHT) return 0;
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    const c = this.at(x, z);
    return c ? c.meta[x - c.cx * CHUNK + (z - c.cz * CHUNK) * CHUNK + y * LAYER] : 0;
  }
  // changes from the main thread, in the order they were made
  apply(list) {
    for (let i = 0; i < list.length; i += 5) {
      const x = list[i], y = list[i + 1], z = list[i + 2], c = this.at(x, z);
      if (!c || y < 0 || y >= HEIGHT) continue;
      const j = x - c.cx * CHUNK + (z - c.cz * CHUNK) * CHUNK + y * LAYER;
      c.blocks[j] = list[i + 3]; c.meta[j] = list[i + 4];
    }
  }
}
