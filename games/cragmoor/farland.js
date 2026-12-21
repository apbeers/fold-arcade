// Cragmoor's distant land: past the loaded chunks, the land out to half a kilometre or more (Options → Distant
// land, per phone), still made of blocks: big blocks, 2 across next to the loaded land, then 4, 8, 16, 32 and 64 further
// out (farsample.js: the world's own column(), built in the far-land worker, farworker.js), so mountains, seas,
// coasts, forests, snowy peaks and deserts show on the horizon the way the near land looks, never as smooth
// slopes. Tiles (farTiles, coarser further out) are drawn in a few batches, one mesh each, with one material:
// shaded like the near blocks (face shades, the same sun and sky, a little light and dark from block to block),
// fogged by the same fog. A batch draws only the run of its tiles in view of the camera (drawRun).
// Where real chunks are drawn the far land isn't (a small map of meshed chunks, `uMask`), except the sides of
// its big blocks there that face land it draws; along the chunk lines near you its walls hang down so no gap
// shows where they meet.
// render.js calls chunk() as chunks come and go and frame() each frame; game.js sets the level.

import { CHUNK, HEIGHT } from './defs.js';
import { SKY_GLSL } from './render.js';
import { farPlan, farIndex, farPalette, farRun, FAR_UNIT, WATER_LEVEL, FAR_DIST } from './farsample.js';
import { column } from './gen.js';

const MASK = 32;              // chunks across the map of meshed chunks round you
const KEEP = 24;              // batches kept built (those in view, and some to come back to)

export class FarLand {
  constructor(R) {
    const T = R.T;
    this.R = R; this.T = T;
    this.level = 0; this.dist = 0;
    this.group = new T.Group();
    this.group.name = 'farland';
    R.scene.add(this.group);
    this.indexQuads = 0; this.index = null;
    this.batches = new Map();         // key -> { mesh, sig, bx, bz, size, stale, ver (counts the times it went stale), used, quads }
    this.pending = new Map();         // job -> { key, sig }
    this.want = [];                   // the batches the view wants: [{ key, bx, bz, size, sig, tiles }]
    this.shown = new Set();
    this.job = 0; this.token = ''; this.at = null;
    this.meshed = new Set();          // chunks drawn ("cx,cz")
    this.maskData = new Uint8Array(MASK * MASK);
    this.mask = new T.DataTexture(this.maskData, MASK, MASK, T.RedFormat, T.UnsignedByteType);
    this.mask.magFilter = this.mask.minFilter = T.NearestFilter;
    this.mask.needsUpdate = true;
    this.maskO = new T.Vector2(1e6, 1e6); this.maskDirty = true;
    this.knownNew = [];
    this.stats = { batches: 0, shown: 0, drawn: 0, tiles: 0, quads: 0, bytes: 0, built: 0, sampleMs: 0, sampled: 0, buildMs: 0, frameMs: 0, frames: 0 };
    this.mat = this.material();
    this.frustum = new T.Frustum(); this.vp = new T.Matrix4(); this.box = new T.Box3();
    this.worker = null;
  }

  material() {
    const T = this.T, U = this.R.U;
    this.own = { uLDir: { value: new T.Vector3(0, 1, 0) }, uLCol: { value: new T.Color(1, 1, 1) }, uEnd: { value: 1000 },
      uMask: { value: this.mask }, uMaskO: { value: new T.Vector2() } };
    return new T.ShaderMaterial({
      side: T.FrontSide, fog: false,
      uniforms: { ...U, ...this.own },
      vertexShader: `
        attribute vec4 fcol; attribute float fw;
        varying vec4 vCol; varying vec3 vWorldP; varying vec3 vN; varying float vS;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float f = mod(fw, 8.0);
          vS = exp2(floor(fw / 8.0 + 0.01));
          vN = f < 0.5 ? vec3(1.0, 0.0, 0.0) : f < 1.5 ? vec3(-1.0, 0.0, 0.0) : f < 2.5 ? vec3(0.0, 1.0, 0.0) : f < 3.5 ? vec3(0.0, -1.0, 0.0) : f < 4.5 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 0.0, -1.0);
          vWorldP = wp.xyz; vCol = fcol;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        uniform vec3 uSkyAmb; uniform float uMinLight; uniform vec3 uSunDir; uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar;
        uniform float uRich; uniform float uUnder;
        uniform vec3 uLDir; uniform vec3 uLCol; uniform float uEnd; uniform sampler2D uMask; uniform vec2 uMaskO;
        varying vec4 vCol; varying vec3 vWorldP; varying vec3 vN; varying float vS;
        ${SKY_GLSL}
        bool chunkDrawn(vec3 p) {
          vec2 cc = floor(p.xz / ${CHUNK.toFixed(1)}) - uMaskO;
          return cc.x >= 0.0 && cc.y >= 0.0 && cc.x < ${MASK.toFixed(1)} && cc.y < ${MASK.toFixed(1)} && texelFetch(uMask, ivec2(cc), 0).r > 0.5;
        }
        float farHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
        void main() {
          vec3 n = vN;
          vec3 probe = vWorldP - n * 0.25;           // a point inside the big block this face belongs to
          // the real chunks are drawn here; but a side of a big block under them that faces land drawn here (where
          // chunks are drawn beyond one not drawn yet, or left from where you were) is kept: the chunk leaves its
          // own side out there, as the blocks beside it are solid, and through it you'd see the sky
          if (chunkDrawn(probe) && (abs(n.y) > 0.5 || chunkDrawn(vWorldP + n * 0.25))) discard;
          vec3 V = vWorldP - cameraPosition;
          float dist = length(V);
          if (dist > uEnd) discard;
          vec3 vd = V / dist, s = normalize(uSunDir);
          bool water = vCol.a > 0.99;
          vec3 alb = pow(vCol.rgb, vec3(2.2));
          if (!water) alb *= 0.93 + 0.14 * farHash(floor(probe / vS));                         // each big block a little lighter or darker
          // as the near blocks are lit: a shade by the way the face looks, the sky's light, the sun's
          float face = n.y > 0.5 ? 1.0 : n.y < -0.5 ? 0.55 : abs(n.x) > 0.5 ? 0.74 : 0.86;
          vec3 col = alb * ((uSkyAmb + vec3(uMinLight)) * face + uLCol * max(dot(n, uLDir), 0.0));
          if (water) {
            col = alb * (uSkyAmb * 0.85 + vec3(uMinLight) + uLCol * 0.9 * max(n.y * uLDir.y, 0.0));   // (as the water has always been lit)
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
    for (const b of this.batches.values()) { b.stale = true; b.ver++; }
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
    for (const b of this.batches.values()) this.drop(b);
    this.batches.clear(); this.pending.clear(); this.shown.clear(); this.want = [];
    Object.assign(this.stats, { batches: 0, shown: 0, drawn: 0, tiles: 0, quads: 0, bytes: 0 });
  }
  drop(b) { this.dropMesh(b.mesh); this.dropMesh(b.next?.mesh); b.mesh = null; b.next = null; }
  dropMesh(m) { if (!m) return; const t = m.userData.twin; this.group.remove(m); m.geometry.dispose(); if (t) { this.group.remove(t); t.geometry.dispose(); } }
  // a batch as it will be once shown (the one just built, or the one shown now)
  latest(b) { return b?.next || b; }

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
      if (Math.abs(y - Math.max(g.h, WATER_LEVEL)) < 3) continue;
      this.knownNew.push([wx, wz, y]);
      for (const b of this.batches.values()) if (wx >= b.bx - 64 && wx <= b.bx + b.size + 64 && wz >= b.bz - 64 && wz <= b.bz + b.size + 64) { b.stale = true; b.ver++; this.changed = true; }
    }
  }

  // The triangles every batch shares (two a quad), grown as a bigger batch comes.
  indexFor(quads) {
    if (quads <= this.indexQuads) return this.index;
    let n = Math.max(32768, this.indexQuads);
    while (n < quads) n *= 2;
    this.indexQuads = n;
    this.index = new this.T.BufferAttribute(farIndex(n), 1);
    for (const b of this.batches.values()) for (const m of [b.mesh, b.next?.mesh]) if (m) { m.geometry.setIndex(this.index); m.userData.twin?.geometry.setIndex(this.index); }
    return this.index;
  }

  got(d) {
    const p = this.pending.get(d.job);
    this.pending.delete(d.job);
    if (!p || d.error) { if (d.error) console.warn('far land:', d.error); return; }
    const b = this.batches.get(p.key);
    if (!b) return;
    const t0 = performance.now(), T = this.T;
    const g = new T.BufferGeometry();
    const ib = new T.InterleavedBuffer(d.pos, 4);
    g.setAttribute('position', new T.InterleavedBufferAttribute(ib, 3, 0, false));
    g.setAttribute('fw', new T.InterleavedBufferAttribute(ib, 1, 3, false));
    g.setAttribute('fcol', new T.BufferAttribute(d.col, 4, true));
    g.setIndex(this.indexFor(d.quads));
    g.setDrawRange(0, d.quads * 6);
    const h = b.size / 2 * FAR_UNIT, mid = (d.ymin + d.ymax) / 2 * FAR_UNIT;
    g.boundingSphere = new T.Sphere(new T.Vector3(h, mid, h), Math.hypot(h * 1.1, h * 1.1, (d.ymax - d.ymin) / 2 * FAR_UNIT));
    const mk = (geo, run) => {
      const m = new T.Mesh(geo, this.mat);
      m.position.set(b.bx, 0, b.bz);
      m.scale.setScalar(1 / FAR_UNIT);
      m.matrixAutoUpdate = false; m.updateMatrix();
      m.visible = false;
      m.frustumCulled = true;
      m.onBeforeRender = (r, scene, cam) => this.drawRun(main, cam, run, geo);
      return m;
    };
    const main = mk(g, 0);
    main.userData = { parts: d.parts };
    this.group.add(main);
    // a batch round where you were (its tiles go all the way round): a twin on the same buffers draws the second
    // run of tiles in view, when it goes round past the first tile
    if (p.at && p.at[0] >= b.bx && p.at[0] < b.bx + b.size && p.at[1] >= b.bz && p.at[1] < b.bz + b.size) {
      const g2 = new T.BufferGeometry();
      for (const [name, a] of Object.entries(g.attributes)) g2.setAttribute(name, a);
      g2.setIndex(g.index); g2.boundingSphere = g.boundingSphere;
      main.userData.twin = mk(g2, 1);
      this.group.add(main.userData.twin);
    }
    const m = main;
    // (what's shown stays until everything wanted is built: commit)
    this.dropMesh(b.next?.mesh);
    b.next = { mesh: m, sig: p.sig, quads: d.quads, bytes: d.pos.byteLength + d.col.byteLength };
    b.stale = p.ver !== b.ver;
    this.changed = true;
    this.stats.sampleMs += d.ms || 0; this.stats.sampled++; this.stats.built += d.built || 0;
    this.stats.buildMs += performance.now() - t0;
  }

  // Ask the worker for what's missing, nearest first, a couple at a time.
  request(px, pz) {
    if (!this.worker || this.broken) return;
    if (this.knownNew.length) { this.worker.postMessage({ op: 'known', list: this.knownNew }); this.knownNew = []; }
    if (this.pending.size >= 2 || !this.changed) return;
    const asked = new Set([...this.pending.values()].map((p) => p.key + '|' + p.sig + '|' + p.ver));
    const missing = this.want.filter((w) => { const b = this.batches.get(w.key); return (!b || b.stale || this.latest(b).sig !== w.sig) && !asked.has(w.key + '|' + w.sig + '|' + (b?.ver ?? 0)); });
    const dist = (w) => Math.hypot(Math.max(w.bx - px, 0, px - w.bx - w.size), Math.max(w.bz - pz, 0, pz - w.bz - w.size));
    missing.sort((a, b) => dist(a) - dist(b));
    for (const w of missing.slice(0, 2 - this.pending.size)) {
      if (!this.batches.has(w.key)) this.batches.set(w.key, { mesh: null, sig: '', bx: w.bx, bz: w.bz, size: w.size, stale: true, ver: 0, used: 0, quads: 0, bytes: 0 });
      const job = ++this.job;
      this.pending.set(job, { key: w.key, sig: w.sig, ver: this.batches.get(w.key).ver, at: [px, pz] });
      this.worker.postMessage({ op: 'batch', job, seed: this.seed, bx: w.bx, bz: w.bz, at: [px, pz], tiles: w.tiles });
    }
  }

  // Show the wanted batches once they're all built (until then, what was shown stays); forget old ones.
  commit() {
    if (!this.changed) return;
    const ready = this.want.every((w) => { const b = this.batches.get(w.key), l = this.latest(b); return l?.mesh && !b.stale && l.sig === w.sig; });
    if (!ready) return;
    this.changed = false;
    const now = performance.now();
    this.shown = new Set(this.want.map((w) => w.key));
    let quads = 0, bytes = 0;
    for (const [key, b] of this.batches) {
      if (b.next) { this.dropMesh(b.mesh); Object.assign(b, b.next); b.next = null; }
      if (!b.mesh) continue;
      const on = this.shown.has(key);
      b.mesh.visible = on;
      if (b.mesh.userData.twin) b.mesh.userData.twin.visible = on;
      if (on) { b.used = now; quads += b.quads; }
      bytes += b.bytes;
    }
    if (this.batches.size > KEEP) {
      const old = [...this.batches.entries()].filter(([k]) => !this.shown.has(k) && ![...this.pending.values()].some((p) => p.key === k)).sort((a, b) => a[1].used - b[1].used);
      for (const [k, b] of old.slice(0, this.batches.size - KEEP)) { bytes -= b.bytes; this.drop(b); this.batches.delete(k); }
    }
    Object.assign(this.stats, { batches: this.batches.size, shown: this.shown.size, drawn: this.shown.size, quads, bytes });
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
    this.maskDirty = false;
  }

  // Only the tiles in view of the camera drawing are drawn (called by three.js just before it draws a batch's mesh,
  // for every camera): the batch draws the run of its quads (its tiles go round you in order, farsample.js
  // joinTiles) from the first tile in view to the last, the shortest way round (farRun); its twin draws the rest
  // of a run going round past the first tile. A drawRange past the end draws nothing, not even a draw call.
  drawRun(m, cam, run, geo) {
    const F = this.frustum, box = this.box, parts = m.userData.parts, n = parts.length / 7, seen = new Uint8Array(n);
    F.setFromProjectionMatrix(this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (let i = 0; i < n; i++) {
      const o = i * 7, x0 = parts[o + 2], z0 = parts[o + 3], size = parts[o + 4], e = size / 32 + 1;   // (trees next to you reach a big block past their tile)
      if (parts[o + 1] === parts[o]) continue;
      box.min.set(x0 - e, parts[o + 5] - 1, z0 - e); box.max.set(x0 + size + e, parts[o + 6] + 1, z0 + size + e);
      seen[i] = F.intersectsBox(box) ? 1 : 0;
    }
    const r = farRun(parts, seen, !!m.userData.twin)[run];
    if (r) geo.setDrawRange(r[0] * 6, (r[1] - r[0]) * 6);
    else geo.setDrawRange(geo.index.count + 6, 0);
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
    const token = world.seed + '/' + world.worldId;
    if (token !== this.token) {
      this.clear(); this.token = token; this.at = null; this.meshed.clear(); this.maskDirty = true; this.knownNew = [];
      this.seed = world.seed;
      this.worker?.postMessage({ op: 'world' });
      for (const c of world.chunks.values()) if (R.chunkMeshes.has(c.key)) this.meshed.add(c.cx + ',' + c.cz);
    }
    const px = v.eye.x, pz = v.eye.z, view = v.viewDist || 64;
    if (!this.at || Math.hypot(px - this.at[0], pz - this.at[1]) > 32 || view !== this.at[2]) {
      this.at = [px, pz, view];
      this.want = farPlan(px, pz, this.dist, view);
      this.stats.tiles = this.want.reduce((n, w) => n + w.tiles.length, 0);
      this.changed = true;
    }
    this.request(px, pz);
    this.commit();
    this.updateMask(Math.floor(px / CHUNK), Math.floor(pz / CHUNK));
    // the fog reaches out to the far land, less in rain
    const f = R.scene.fog, U = R.U;
    const clear = 1 - 0.4 * (v.wet || 0);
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
