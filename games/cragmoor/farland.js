// Distant land: past the loaded chunks, a cheap low-detail picture of the land out to half a kilometre or
// more (Options → Distant land, per phone), so mountains, seas, coasts, forests, snowy peaks and deserts
// show on the horizon. Tiles of a height field (farsample.js: the world's own column(), sampled in the
// far-land worker, farworker.js), coarser further out (farTiles), a few meshes in one group with one
// material: lit by the same sun and sky, fogged by the same fog, snow in winter. Where real chunks are
// drawn the far land isn't (a small map of meshed chunks, `uMask`), and it sits a little under the ground.
// render.js calls chunk() as chunks come and go and frame() each frame; game.js sets the level.

import { CHUNK, HEIGHT, SEA } from './defs.js';
import { SKY_GLSL } from './render.js';
import { farTiles, farIndex, farPalette, FAR_N } from './farsample.js';
import { column } from './gen.js';

export const FAR_NAMES = ['Off', 'Near', 'Far', 'Very far'];
export const FAR_DIST = [0, 512, 1024, 2048];
const MASK = 32;              // chunks across the map of meshed chunks round you
const KEEP = 90;              // tiles kept built (those in view, and some to come back to)

export class FarLand {
  constructor(R) {
    const T = R.T;
    this.R = R; this.T = T;
    this.level = 0; this.dist = 0;
    this.group = new T.Group();
    this.group.name = 'farland';
    R.scene.add(this.group);
    this.index = new T.BufferAttribute(farIndex(), 1);
    this.tiles = new Map();           // key -> { mesh, x0, z0, size, stale, used }
    this.pending = new Map();         // job -> key
    this.want = [];                   // the tiles the view wants (farTiles)
    this.shown = new Set();
    this.job = 0; this.token = ''; this.at = null;
    this.meshed = new Set();          // chunks drawn ("cx,cz")
    this.maskData = new Uint8Array(MASK * MASK);
    this.mask = new T.DataTexture(this.maskData, MASK, MASK, T.RedFormat, T.UnsignedByteType);
    this.mask.magFilter = this.mask.minFilter = T.NearestFilter;
    this.mask.needsUpdate = true;
    this.maskO = new T.Vector2(1e6, 1e6); this.maskDirty = true;
    this.knownNew = [];
    this.stats = { tiles: 0, shown: 0, drawn: 0, sampleMs: 0, sampled: 0, buildMs: 0, frameMs: 0, frames: 0 };
    this.mat = this.material();
    this.worker = null;
  }

  material() {
    const T = this.T, U = this.R.U;
    this.own = { uLDir: { value: new T.Vector3(0, 1, 0) }, uLCol: { value: new T.Color(1, 1, 1) }, uEnd: { value: 1000 },
      uMask: { value: this.mask }, uMaskO: { value: new T.Vector2() } };
    return new T.ShaderMaterial({
      side: T.DoubleSide, fog: false,
      uniforms: { ...U, ...this.own },
      vertexShader: `
        attribute vec4 fcol;
        varying vec4 vCol; varying vec3 vWorldP; varying vec3 vN;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldP = wp.xyz; vN = normal; vCol = fcol;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        uniform vec3 uSkyAmb; uniform float uMinLight; uniform vec3 uSunDir; uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar;
        uniform float uRich; uniform float uUnder; uniform vec4 uSeason;
        uniform vec3 uLDir; uniform vec3 uLCol; uniform float uEnd; uniform sampler2D uMask; uniform vec2 uMaskO;
        varying vec4 vCol; varying vec3 vWorldP; varying vec3 vN;
        ${SKY_GLSL}
        void main() {
          // the real chunks are drawn here
          vec2 cc = floor(vWorldP.xz / ${CHUNK.toFixed(1)}) - uMaskO;
          if (cc.x >= 0.0 && cc.y >= 0.0 && cc.x < ${MASK.toFixed(1)} && cc.y < ${MASK.toFixed(1)} && texelFetch(uMask, ivec2(cc), 0).r > 0.5) discard;
          vec3 V = vWorldP - cameraPosition;
          float dist = length(V);
          if (dist > uEnd) discard;
          vec3 vd = V / dist, n = normalize(vN), s = normalize(uSunDir);
          bool water = vCol.a > 0.99;
          vec3 alb = pow(vCol.rgb, vec3(2.2));
          if (!water) alb = mix(alb, vec3(0.86, 0.88, 0.93), clamp(uSeason.w * vCol.a * 1.3, 0.0, 1.0) * smoothstep(0.55, 0.85, n.y));   // winter snow
          vec3 col = alb * (uSkyAmb * 0.85 + vec3(uMinLight) + uLCol * 0.9 * max(dot(n, uLDir), 0.0));
          if (water) {
            vec3 r = vec3(vd.x, abs(vd.y), vd.z);
            vec3 refl = uRich > 0.5 ? skyCol(normalize(vec3(r.x, max(r.y, 0.02), r.z)), s) : uFogColor;
            float fr = 0.04 + 0.96 * pow(1.0 - abs(vd.y), 5.0);
            col = mix(col, refl, clamp(fr * 1.1 + 0.12, 0.0, 0.85));
          }
          float f = max(smoothstep(uFogNear, uFogFar, dist), smoothstep(uEnd * 0.8, uEnd, dist));
          vec3 fc = (uRich > 0.5 && uUnder < 0.5) ? skyCol(normalize(vec3(vd.x, max(vd.y, 0.0) * 0.35 + 0.015, vd.z)), s) : uFogColor;
          gl_FragColor = vec4(mix(col, fc, f), 1.0);
          #include <colorspace_fragment>
        }`,
    });
  }

  // Options → Distant land: 0 off, 1 near, 2 far, 3 very far.
  setLevel(level) {
    level = Math.max(0, Math.min(3, level | 0));
    if (level === this.level) return;
    this.level = level; this.dist = FAR_DIST[level]; this.at = null;
    if (!level) this.clear();
  }

  // The blocks' colours (the Classic pack's averages, as the map uses).
  setPalette() {
    const avg = this.R.tileAvg;
    this.palette = farPalette((t) => avg?.[t]);
    this.worker?.postMessage({ op: 'palette', palette: this.palette });
    for (const t of this.tiles.values()) t.stale = true;
    this.changed = true;
  }

  startWorker() {
    if (this.worker || typeof Worker === 'undefined') return;
    this.worker = new Worker(new URL('./farworker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e) => this.got(e.data);
    this.worker.onerror = () => { this.broken = true; };
    if (!this.palette) this.setPalette();
    else this.worker.postMessage({ op: 'palette', palette: this.palette });
  }

  clear() {
    for (const t of this.tiles.values()) this.drop(t);
    this.tiles.clear(); this.pending.clear(); this.shown.clear(); this.want = [];
    this.stats.tiles = this.stats.shown = 0;
  }
  drop(t) { if (t.mesh) { this.group.remove(t.mesh); t.mesh.geometry.dispose(); } }

  // A chunk drawn (on) or taken away. A chunk someone changed tells the far land its real heights.
  chunk(c, on) {
    const k = c.cx + ',' + c.cz;
    if (on) this.meshed.add(k); else this.meshed.delete(k);
    this.maskDirty = true;
    if (on && c.edited && c.blocks && this.dist) this.noteKnown(c);
  }
  noteKnown(c) {
    const L = CHUNK * CHUNK;
    for (let z = 0; z < CHUNK; z += 8) for (let x = 0; x < CHUNK; x += 8) {
      let y = HEIGHT - 1;
      while (y > 0 && !c.blocks[x + z * CHUNK + y * L]) y--;
      const wx = c.cx * CHUNK + x, wz = c.cz * CHUNK + z, g = column(this.seed, wx, wz);
      if (Math.abs(y - Math.max(g.h, g.wl ?? SEA - 1)) < 3) continue;
      this.knownNew.push([wx, wz, y]);
      for (const t of this.tiles.values()) if (wx >= t.x0 && wx <= t.x0 + t.size && wz >= t.z0 && wz <= t.z0 + t.size) { t.stale = true; this.changed = true; }
    }
  }

  got(d) {
    const key = this.pending.get(d.job);
    this.pending.delete(d.job);
    if (!key || d.error) { if (d.error) console.warn('far land:', d.error); return; }
    const t = this.tiles.get(key);
    if (!t) return;
    const t0 = performance.now(), T = this.T;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(d.pos, 3));
    g.setAttribute('normal', new T.BufferAttribute(d.nor, 3, true));
    g.setAttribute('fcol', new T.BufferAttribute(d.col, 4, true));
    g.setIndex(this.index);
    const h = t.size / 2, mid = (d.ymin + d.ymax) / 2;
    g.boundingSphere = new T.Sphere(new T.Vector3(h, mid, h), Math.hypot(h, h, (d.ymax - d.ymin) / 2));
    if (t.mesh) this.drop(t);
    const m = new T.Mesh(g, this.mat);
    m.position.set(t.x0, 0, t.z0);
    m.matrixAutoUpdate = false; m.updateMatrix();
    m.visible = false;
    m.frustumCulled = true;
    this.group.add(m);
    t.mesh = m; t.stale = false;
    this.changed = true;
    this.stats.sampleMs += d.ms || 0; this.stats.sampled++;
    this.stats.buildMs += performance.now() - t0;
  }

  // Ask the worker for what's missing, nearest first, a couple at a time.
  request(px, pz) {
    if (!this.worker || this.broken) return;
    if (this.knownNew.length) { this.worker.postMessage({ op: 'known', list: this.knownNew }); this.knownNew = []; }
    if (this.pending.size >= 2 || !this.changed) return;
    const missing = this.want.filter((w) => { const t = this.tiles.get(w.key); return !t || t.stale; })
      .filter((w) => ![...this.pending.values()].includes(w.key));
    missing.sort((a, b) => Math.hypot(a.x0 + a.size / 2 - px, a.z0 + a.size / 2 - pz) - Math.hypot(b.x0 + b.size / 2 - px, b.z0 + b.size / 2 - pz));
    for (const w of missing.slice(0, 2 - this.pending.size)) {
      if (!this.tiles.has(w.key)) this.tiles.set(w.key, { mesh: null, x0: w.x0, z0: w.z0, size: w.size, stale: true, used: 0 });
      const job = ++this.job;
      this.pending.set(job, w.key);
      this.worker.postMessage({ op: 'tile', job, seed: this.seed, gen: this.gen, x0: w.x0, z0: w.z0, step: w.size / FAR_N });
    }
  }

  // Show the wanted tiles once they're all built (until then, what was shown stays); forget old ones.
  commit() {
    if (!this.changed) return;
    const ready = this.want.every((w) => this.tiles.get(w.key)?.mesh && !this.tiles.get(w.key).stale);
    if (!ready) return;
    this.changed = false;
    const now = performance.now();
    this.shown = new Set(this.want.map((w) => w.key));
    for (const [key, t] of this.tiles) {
      if (!t.mesh) continue;
      const on = this.shown.has(key);
      t.mesh.visible = on && !this.covered(t);
      if (on) t.used = now;
    }
    if (this.tiles.size > KEEP) {
      const old = [...this.tiles.entries()].filter(([k, t]) => !this.shown.has(k) && t.mesh).sort((a, b) => a[1].used - b[1].used);
      for (const [k, t] of old.slice(0, this.tiles.size - KEEP)) { this.drop(t); this.tiles.delete(k); }
    }
    this.stats.tiles = this.tiles.size; this.stats.shown = this.shown.size;
    this.countDrawn();
  }
  countDrawn() { let n = 0; for (const k of this.shown) if (this.tiles.get(k)?.mesh?.visible) n++; this.stats.drawn = n; }
  // Every chunk under the tile is drawn for real: no need for it.
  covered(t) {
    const c0x = Math.floor(t.x0 / CHUNK), c0z = Math.floor(t.z0 / CHUNK), n = t.size / CHUNK;
    if (n * n > this.meshed.size) return false;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (!this.meshed.has((c0x + i) + ',' + (c0z + j))) return false;
    return true;
  }

  updateMask(pcx, pcz) {
    const ox = pcx - MASK / 2, oz = pcz - MASK / 2;
    if (!this.maskDirty && ox === this.maskO.x && oz === this.maskO.y) return;
    this.maskO.set(ox, oz); this.own.uMaskO.value.set(ox, oz);
    this.maskData.fill(0);
    for (const k of this.meshed) {
      const i = k.indexOf(','), x = +k.slice(0, i) - ox, z = +k.slice(i + 1) - oz;
      if (x >= 0 && z >= 0 && x < MASK && z < MASK) this.maskData[x + z * MASK] = 255;
    }
    this.mask.needsUpdate = true;
    if (this.maskDirty) { for (const k of this.shown) { const t = this.tiles.get(k); if (t?.mesh) t.mesh.visible = !this.covered(t); } this.countDrawn(); }
    this.maskDirty = false;
  }

  // Each frame (render.js, after the fog and the weather are set): follow the player, and reach the fog out.
  frame(v, world) {
    const t0 = performance.now(), R = this.R, cam = R.camera;
    this.stats.frames++;
    const on = this.dist > 0 && !!world && !v.underwater && !this.broken;
    const far = on ? Math.max(1200, this.dist * 1.15 + 100) : 1200;
    if (cam.far !== far) { cam.far = far; cam.updateProjectionMatrix(); }
    this.group.visible = on;
    if (!on) return;
    this.startWorker();
    if (world !== this.world || world.gen !== this.wgen) { this.world = world; this.wgen = world.gen; this.tokenNow = world.seed + '/' + JSON.stringify(world.gen ?? null); }
    const token = this.tokenNow;
    if (token !== this.token) {
      this.clear(); this.token = token; this.at = null; this.meshed.clear(); this.maskDirty = true;
      this.seed = world.seed; this.gen = world.gen ?? null;
      for (const c of world.chunks.values()) if (R.chunkMeshes.has(c.key)) this.meshed.add(c.cx + ',' + c.cz);
    }
    const px = v.eye.x, pz = v.eye.z;
    if (!this.at || Math.hypot(px - this.at[0], pz - this.at[1]) > 48) {
      this.at = [px, pz];
      this.want = farTiles(px, pz, this.dist, 0.8);
      this.changed = true;
    }
    this.request(px, pz);
    this.commit();
    this.updateMask(Math.floor(px / CHUNK), Math.floor(pz / CHUNK));
    // the fog reaches out to the far land, less in rain and much less in fog, mist or a blizzard
    const f = R.scene.fog, U = R.U;
    const clear = (1 - Math.min(1, v.fog || 0)) ** 2 * (1 - 0.4 * (v.wet || 0));
    f.far += Math.max(0, this.dist * 1.2 - v.viewDist) * clear;
    U.uFogFar.value = f.far;
    this.own.uEnd.value = this.dist * (0.35 + 0.65 * clear);
    // the sun (or moon) as the blocks get it (three's Lambert: colour × intensity / π)
    const s = R.sun;
    this.own.uLDir.value.subVectors(s.position, s.target.position).normalize();
    this.own.uLCol.value.copy(s.color).multiplyScalar(s.intensity / Math.PI);
    this.stats.frameMs += performance.now() - t0;
  }
}
