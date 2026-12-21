// Cragmoor's 3D view on fixed scenes, for speed work on the renderer: one world (seed 12345) seen from fixed
// cameras (the spawn, the highlands, a lake, a cave) with the clock and the weather stopped and no creatures
// about. For each scene: draw calls and triangles of one frame (and of the shadow map), the chunks' geometry in
// memory, the main thread's time a frame (the 3D frame's own work and the draw, the middle of 20), and a picture
// drawn at 640 x 450 straight from the renderer (no HUD, clouds, flames or distant land, which change from run to
// run: what changes with the meshes) as tools/tests/out/bench-<label>-<scene>.png. FAR=1 also draws the distant
// land into a second picture (bench-<label>-<scene>-far.png) and counts it.
//
//   node tools/cragmoor-renderbench.cjs [label] [scene,scene...]     (server: tools/test-server.sh start)
//   node tools/cragmoor-renderbench.cjs --diff <labelA> <labelB>      pixel differences between two runs
//
// Writes tools/tests/out/bench-<label>.json. SHADERS=1 draws with Shaders on, NOSHADOWS=1 with shadows off.
// browser/cragmoor-perf.cjs keeps the budgets; this is the tool to measure before and after a change.
const path = require('node:path');
const fs = require('node:fs');
const zlib = require('node:zlib');
const { BASE, OUT, DUO_OPEN, launch, page } = require('./tests/lib/browser.cjs');

const W = 640, H = 450, SEED = 12345;
// Each scene puts the player (P) somewhere and says where to look; g: gen.js, near: a column search.
const SCENES = {
  spawn: `const [x, y, z] = d.S.spawn; Object.assign(P, { x, y: y + 10, z, yaw: 0.6, pitch: -0.3 }); return true`,
  highlands: `const c = near((c) => c.biome === 4 && c.h > 110); if (!c) return 'none'; Object.assign(P, { x: c.x + 0.5, y: c.h + 8, z: c.z + 30.5, yaw: 0, pitch: -0.25 }); return true`,
  lake: `const c = near((c) => c.biome === 6 && c.h < 52); if (!c) return 'none'; Object.assign(P, { x: c.x + 0.5, y: 80, z: c.z + 0.5, yaw: 2.2, pitch: -0.35 }); return true`,
  cave: `const c = cave(); if (!c) return 'none'; Object.assign(P, { x: c[0] + 0.5, y: c[1] + 0.2, z: c[2] + 0.5, yaw: c[3], pitch: -0.1 }); return true`,
};
const HELPERS = `
  const g = await import('/games/cragmoor/gen.js');
  const near = (ok) => { const [sx, , sz] = d.S.spawn; for (let r = 32; r < 1500; r += 32) for (let a = 0; a < 32; a++) {
    const x = Math.round(sx + Math.cos(a / 32 * 6.283) * r), z = Math.round(sz + Math.sin(a / 32 * 6.283) * r), c = g.column(${SEED}, x, z);
    if (ok(c)) return { ...c, x, z }; } return null; };
  // a roomy cave near the spawn: an open cell well under the ground with open cells ahead of it
  const cave = () => { const [sx, , sz] = d.S.spawn; const C = 16, L = 256;
    for (let r = 0; r < 6; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const cx = Math.floor(sx / C) + dx, cz = Math.floor(sz / C) + dz, b = g.generateChunk(${SEED}, cx, cz).blocks;
      for (let y = 14; y < 40; y++) for (let z = 4; z < 12; z++) for (let x = 4; x < 12; x++) {
        const open = (q, w, e) => b[q + e * C + w * L] === 0;
        if (!open(x, y, z) || !open(x, y + 1, z) || b[x + z * C + (y - 1) * L] === 0) continue;
        let n = 0; for (let k = 1; k < 5; k++) if (open(x, y + 1, Math.min(15, z + k))) n++;
        const top = g.column(${SEED}, cx * C + x, cz * C + z).h;
        if (n === 4 && top - y > 12) return [cx * C + x, y, cz * C + z, Math.PI]; } }
    return null; };`;

// ---------------------------------------------------------------- PNG out (no packages)
const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (b) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function png(rgba, w, h) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function diff(a, b, name) {
  const A = fs.readFileSync(path.join(OUT, `bench-${a}-${name}.rgba`)), B = fs.readFileSync(path.join(OUT, `bench-${b}-${name}.rgba`));
  const out = Buffer.alloc(A.length);
  let over8 = 0, over32 = 0, max = 0, sum = 0;
  for (let i = 0; i < A.length; i += 4) {
    const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]));
    sum += d; if (d > max) max = d; if (d > 8) over8++; if (d > 32) over32++;
    const v = Math.min(255, d * 8); out[i] = v; out[i + 1] = d > 32 ? 0 : v; out[i + 2] = d > 32 ? 0 : v; out[i + 3] = 255;
  }
  const n = A.length / 4;
  fs.writeFileSync(path.join(OUT, `bench-diff-${a}-${b}-${name}.png`), png(out, W, H));
  return { name, mean: +(sum / n).toFixed(3), max, over8: +(over8 / n * 100).toFixed(3), over32: +(over32 / n * 100).toFixed(3) };
}
const until = async (fn, ms, every) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn() === true) return true; await new Promise((r) => setTimeout(r, every)); } return false; };

async function bench(label, only) {
  const b = await launch({ gl: true });
  const { p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
  const dbg = (src) => p.evaluate(async (s) => {
    const m = await import('/games/cragmoor/game.js');
    try { const AF = (async () => {}).constructor; return await new AF('d', 'm', s)(m._debug, m); } catch (e) { return 'ERR ' + e.message; }
  }, src);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(BASE + 'play.html?g=cragmoor');
  await until(() => dbg('return !!d.world && d.world.chunks.size >= 9'), 60000, 300);
  // a fixed world: seed 12345, Creative, flying, noon, clear, the looks this run asks for
  console.log('reset:', await dbg(`const st = await import('/games/cragmoor/state.js'); d.reset(st.kk, ${SEED});
    Object.assign(d.S.opts, { shaders: ${!!process.env.SHADERS}, shadows: ${!process.env.NOSHADOWS}, view: 1, farLand: ${process.env.FAR ? 2 : 0} }); return d.S.seed`));
  for (let i = 0; i < 4 && (await dbg("return d.S.phase")) === 'title'; i++) { await p.keyboard.press('z'); await p.waitForTimeout(400); }   // main menu → Singleplayer → Create New World → create
  await until(() => dbg(`return d.S.phase === 'play' && d.S.seed === ${SEED}`), 60000, 300);
  await dbg(`d.S.setMode('creative'); d.setTime(0.3); d.S.timeLock = true; d.setWeather?.('clear'); return true`);
  const out = { label, scenes: {} };
  for (const [name, go] of Object.entries(SCENES)) {
    if (only && !only.includes(name)) continue;
    const ok = await dbg(`${HELPERS} const P = d.S.player; const r = (() => { ${go} })(); Object.assign(P, { vx: 0, vy: 0, vz: 0, flying: true, frozen: false }); d.S.mobs.length = 0; d.S.loose.length = 0;
      window.__cam = { x: P.x, y: P.y, z: P.z, yaw: P.yaw, pitch: P.pitch }; return r`);
    if (ok !== true) { console.log(`  ${name}: no spot (${ok})`); continue; }
    // (not drawn while the world loads: software WebGL takes a second a frame)
    await dbg('const R = d.R; if (!R.__draw) { R.__draw = R.render; R.render = () => {}; } return true');
    const settled = await until(() => dbg(`const w = d.world, P = d.S.player, c0 = window.__cam; Object.assign(P, c0, { vx: 0, vy: 0, vz: 0, frozen: false }); d.S.mobs.length = 0;
      const R = w.radius, pcx = Math.floor(P.x / 16), pcz = Math.floor(P.z / 16); let n = 0;
      for (const c of w.chunks.values()) { const dx = c.cx - pcx, dz = c.cz - pcz; if (dx * dx + dz * dz > (R + 0.5) * (R + 0.5)) continue; if (c.blocks && !w.neighboursReady(c)) continue; if (!c.blocks || c.meshing || c.meshed !== c.version) return false; n++; }
      const f = d.R.farland, built = (q) => { const b = f.batches.get(q.key); return b?.mesh && b.sig === q.sig; };
      if (f && f.dist && (f.changed || !f.want.every(built))) return false;
      const key = n + ':' + d.R.chunkMeshes.size; if (window.__last === key) window.__same = (window.__same || 0) + 1; else { window.__last = key; window.__same = 0; }
      return window.__same >= 4 && n >= 9`), 240000, 500);
    if (!settled) { console.log(`  ${name}: never settled`); continue; }
    await dbg('const R = d.R; R.render = R.__draw; delete R.__draw; return true');
    const t = JSON.parse(await dbg(`const R = d.R, t = { frame: [], render: [] }, fr = R.frame, rn = R.render;
      R.frame = function (...a) { const s = performance.now(); try { return fr.apply(this, a); } finally { t.frame.push(performance.now() - s); } };
      R.render = function (...a) { const s = performance.now(); try { return rn.apply(this, a); } finally { t.render.push(performance.now() - s); } };
      await new Promise((res) => { let n = 0; const go = () => (++n > 22 ? res() : requestAnimationFrame(go)); requestAnimationFrame(go); });
      R.frame = fr; R.render = rn; return JSON.stringify(t)`));
    const mid = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[s.length >> 1].toFixed(2) : null; };
    const r = JSON.parse(await dbg(`const R = d.R, r = R.renderer, T = R.T, U = R.U, i = r.info, auto = i.autoReset, cam = R.camera;
      U.uTime.value = 40; U.uTorch.value.setRGB(0.95, 0.646, 0.361);
      const far = R.farland?.group, hide = [R.clouds, far, R.hand, R.outline, R.crack, ...(R.flames || []), ...R.scene.children.filter((o) => o.isPoints)].filter(Boolean), vis = hide.map((o) => o.visible);
      hide.forEach((o) => { o.visible = false; });
      for (const g of R.mobMeshes.values()) g.visible = false;
      const size = r.getSize(new T.Vector2()); r.setSize(320, 225, false); cam.aspect = 320 / 225; cam.clearViewOffset(); cam.updateProjectionMatrix();
      const rt = window.__rt ||= new T.WebGLRenderTarget(${W}, ${H}, { samples: 0 });
      rt.texture.colorSpace = T.SRGBColorSpace;
      const shot = () => { r.setRenderTarget(rt); r.render(R.scene, cam); const px = new Uint8Array(${W * H * 4}); r.readRenderTargetPixels(rt, 0, 0, ${W}, ${H}, px); r.setRenderTarget(null);
        let s = ''; for (let k = 0; k < px.length; k += 0x8000) s += String.fromCharCode.apply(null, px.subarray(k, k + 0x8000)); return btoa(s); };
      r.shadowMap.needsUpdate = true;
      const px = shot();
      // the counts: the view itself, then the shadow map's own
      i.autoReset = false; r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false; i.reset();
      r.render(R.scene, cam);
      const calls = i.render.calls, tris = i.render.triangles;
      i.reset(); r.shadowMap.needsUpdate = true; r.render(R.scene, cam);
      const shadowCalls = i.render.calls - calls, shadowTris = i.render.triangles - tris;
      // the whole frame drawn and finished (the GPU's work too: software WebGL here), shadow map included, middle of 7
      const gl = r.getContext(), one = new Uint8Array(4), gpu = [];
      for (let k = 0; k < 7; k++) { r.shadowMap.needsUpdate = true; const s = performance.now(); r.render(R.scene, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); gpu.push(performance.now() - s); }
      gpu.sort((a, b) => a - b);
      let farPx = null, farCalls = 0, farTris = 0;
      if (far && R.farland.dist) { far.visible = true; i.reset(); r.shadowMap.needsUpdate = false; r.render(R.scene, cam); farCalls = i.render.calls - calls; farTris = i.render.triangles - tris; farPx = shot(); far.visible = false; }
      i.reset(); i.autoReset = auto; r.shadowMap.autoUpdate = true;
      r.setSize(size.x, size.y, false); cam.aspect = 320 / 265; cam.setViewOffset(320, 265, 0, 0, 320, 225); cam.updateProjectionMatrix();
      hide.forEach((o, k) => { o.visible = vis[k]; });
      let bytes = 0, verts = 0, meshes = 0;
      for (const m of R.chunkMeshes.values()) for (const k of ['solid', 'water']) { const mesh = m[k]; if (!mesh) continue; meshes++; const g = mesh.geometry;
        for (const a of Object.values(g.attributes)) bytes += (a.array || a.data.array).byteLength; if (g.index) bytes += g.index.array.byteLength; verts += g.attributes.position.count; }
      return JSON.stringify({ calls, tris, shadowCalls, shadowTris, farCalls, farTris, gpuMs: +gpu[3].toFixed(1), bytes, verts, meshes, chunks: R.chunkMeshes.size, px, farPx, cam: window.__cam })`));
    const save = (b64, file) => {
      const raw = Buffer.from(b64, 'base64'), flip = Buffer.alloc(raw.length);
      for (let y = 0; y < H; y++) raw.copy(flip, (H - 1 - y) * W * 4, y * W * 4, (y + 1) * W * 4);   // rows come bottom first
      fs.writeFileSync(path.join(OUT, `${file}.rgba`), flip);
      fs.writeFileSync(path.join(OUT, `${file}.png`), png(flip, W, H));
    };
    save(r.px, `bench-${label}-${name}`);
    if (r.farPx) save(r.farPx, `bench-${label}-${name}-far`);
    const row = { calls: r.calls, tris: r.tris, shadowCalls: r.shadowCalls, shadowTris: r.shadowTris, farCalls: r.farCalls, farTris: r.farTris, meshMB: +(r.bytes / 1048576).toFixed(2), verts: r.verts, chunks: r.chunks, frameMs: mid(t.frame), renderMs: mid(t.render), gpuMs: r.gpuMs, cam: r.cam };
    out.scenes[name] = row;
    console.log(`  ${name}: ${row.calls} draw calls, ${Math.round(row.tris / 1000)}k triangles (shadow map ${row.shadowCalls} calls, ${Math.round(row.shadowTris / 1000)}k), ${row.meshMB} MB of chunk geometry (${row.chunks} chunks), frame ${row.frameMs} ms + draw ${row.renderMs} ms, drawn and finished ${row.gpuMs} ms${r.farPx ? `; distant land ${row.farCalls} calls, ${Math.round(row.farTris / 1000)}k triangles` : ''}`);
  }
  if (errors.length) console.log('  errors:', errors.join(' | '));
  fs.writeFileSync(path.join(OUT, `bench-${label}.json`), JSON.stringify(out, null, 1));
  await b.close();
}

const args = process.argv.slice(2);
if (args[0] === '--diff') {
  const [, a, b2] = args;
  for (const name of Object.keys(SCENES)) {
    if (!fs.existsSync(path.join(OUT, `bench-${a}-${name}.rgba`)) || !fs.existsSync(path.join(OUT, `bench-${b2}-${name}.rgba`))) continue;
    const r = diff(a, b2, name);
    console.log(`  ${name}: mean ${r.mean}, max ${r.max}, ${r.over8}% of pixels off by more than 8, ${r.over32}% by more than 32`);
  }
} else bench(args[0] || 'now', args[1] ? args[1].split(',') : null);
