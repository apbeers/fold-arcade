// Cragmoor's 3D view on fixed scenes, for speed work on the renderer: a village, a city, mountains, a cave and a
// deep realm in one world (the Bustling recipe, seed 12345), each from a fixed camera with the clock, the
// weather and the wind stopped and no creatures about. For each scene: draw calls and triangles of one frame,
// the chunks' geometry in memory, the main thread's time a frame (the 3D frame's own work and the draw call
// submission, the middle of 20), and a picture drawn at 640 x 450 straight from the renderer (no HUD, clouds or
// particles or distant land, which change from run to run: what changes with the meshes) as tools/tests/out/bench-<label>-<scene>.png.
//
//   node tools/cragmoor-renderbench.cjs [label] [scene,scene...]     (server: tools/test-server.sh start)
//   node tools/cragmoor-renderbench.cjs --diff <labelA> <labelB>      pixel differences between two runs
//
// Writes tools/tests/out/bench-<label>.json. SHADERS=1 draws with Shaders on, NOSHADOWS=1 with shadows off,
// PACK=detailed (or relief) with that texture pack.
// browser/cragmoor-perf.cjs keeps the budgets; this is the tool to measure before and after a change.
const path = require('node:path');
const fs = require('node:fs');
const zlib = require('node:zlib');
const { BASE, OUT, DUO_OPEN, launch, page, until, frame } = require('./tests/lib/browser.cjs');

const W = 640, H = 450;
const SCENES = {
  village: `const s = { x: 200, z: 184, y: 70 }; Object.assign(P, { x: s.x - 0.5, z: s.z + 40.5, y: s.y + 30, yaw: 0, pitch: -0.6 }); return true`,
  city: `const s = { x: -305, z: -705, y: 41 }; Object.assign(P, { x: s.x + 0.5, z: s.z + 52.5, y: s.y + 22, yaw: 0, pitch: -0.38 }); return true`,
  mountains: `return !!d.goToLand('Highlands', 18)`,
  cave: `return !!d.goToCave('drip')`,
  realm: `return !!d.goToRealm('any', 'above')`,
};

// ---------------------------------------------------------------- PNG in and out (no packages)
const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (b) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function png(rgba, w, h) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
// raw RGBA of a bench picture (kept beside it as .rgba for diffs)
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

async function bench(label, only) {
  const b = await launch({ gl: true });
  const look = { shaders: !!process.env.SHADERS, shadows: !process.env.NOSHADOWS };
  const { p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: look });
  const dbg = (src) => p.evaluate(async (s) => {
    const m = await import('/games/cragmoor/game.js');
    try { const AF = (async () => {}).constructor; return await new AF('d', 'm', s)(m._debug, m); } catch (e) { return 'ERR ' + e.message; }
  }, src);
  p.on('pageerror', (e) => { if (process.env.STACKS) console.log(e.stack); });
  await p.goto(BASE + 'play.html?g=cragmoor');
  await until(() => dbg('return d.world && d.world.chunks.size >= 9'), 60000, 300);
  await dbg("d.createFromRecipe(d.recipes.builtinRecipe('bustling'), { seed: 12345, mode: 'creative', name: 'Bench' }); return true");
  await until(() => dbg("return !d.S.player.frozen && d.S.phase === 'play' && d.S.seed === 12345"), 60000, 300);
  await dbg(`d.S.setMode('creative'); d.S.time = 0.3; d.S.timeLock = true; d.setWeather('clear', { now: true });
    for (const s of d.sched.systems('host')) s.when = () => false;      // nothing grows, melts, spawns or burns
    ${process.env.PACK ? `d.S.opts.textures = '${process.env.PACK}'; d.S.optsChanged = true;` : ''}
    return true`);
  const out = { label, look, scenes: {} };
  for (const [name, go] of Object.entries(SCENES)) {
    if (only && !only.includes(name)) continue;
    const ok = await dbg(`const P = d.S.player; Object.assign(P, { x: 0.5, z: 0.5 }); const r = (() => { ${go} })(); Object.assign(P, { vx: 0, vy: 0, vz: 0, flying: true, frozen: false }); d.S.mobs.length = 0; d.S.loose.length = 0;
      window.__cam = { x: P.x, y: P.y, z: P.z, yaw: P.yaw, pitch: P.pitch }; return r`);
    if (ok !== true) { console.log(`  ${name}: no spot (${ok})`); continue; }
    // (not drawn while the world loads: software WebGL takes a second a frame)
    await dbg('const R = d.R; if (!R.__draw) { R.__draw = R.render; R.render = () => {}; } return true');
    // everything in reach loaded and meshed, the distant land made, nothing moving
    const settled = await until(() => dbg(`const w = d.world, P = d.S.player, c0 = window.__cam; Object.assign(P, c0, { vx: 0, vy: 0, vz: 0 }); d.S.mobs.length = 0;
      const R = w.radius, pcx = Math.floor(P.x / 16), pcz = Math.floor(P.z / 16); let n = 0;
      for (const c of w.chunks.values()) { const dx = c.cx - pcx, dz = c.cz - pcz; if (dx * dx + dz * dz > (R + 0.5) * (R + 0.5)) continue; if (c.blocks && !w.neighboursReady(c)) continue; if (!c.blocks || c.meshing || c.meshed !== c.version) { window.__why = 'chunk ' + c.key + ' ' + !!c.blocks + c.meshing + c.meshed + '/' + c.version; return false; } n++; }
      const f = d.R.farland, built = (q) => { const b = f.batches.get(q.key); return b?.mesh && b.sig === q.sig; };
      if (f && f.dist && (f.changed || !f.want.every(built))) { window.__why = 'farland ' + f.want.filter((q) => !built(q)).length; return false; }
      window.__why = 'n ' + n;
      const key = n + ':' + d.R.chunkMeshes.size; if (window.__last === key) { window.__same = (window.__same || 0) + 1; } else { window.__last = key; window.__same = 0; }
      return window.__same >= 4 && n >= 9`), +process.env.SETTLE || 240000, 500);
    if (!settled) { console.log(`  ${name}: never settled (${await dbg('return window.__why')})`); continue; }
    await dbg('const R = d.R; R.render = R.__draw; delete R.__draw; return true');
    // the main thread's time a frame: R.frame and the draw, timed one by one
    const t = JSON.parse(await dbg(`const R = d.R, t = { frame: [], render: [] }, fr = R.frame, rn = R.render;
      R.frame = function (...a) { const s = performance.now(); try { return fr.apply(this, a); } finally { t.frame.push(performance.now() - s); } };
      R.render = function (...a) { const s = performance.now(); try { return rn.apply(this, a); } finally { t.render.push(performance.now() - s); } };
      await new Promise((res) => { let n = 0; const go = () => (++n > 22 ? res() : requestAnimationFrame(go)); requestAnimationFrame(go); });
      R.frame = fr; R.render = rn; return JSON.stringify(t)`));
    const mid = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[s.length >> 1].toFixed(2) : null; };
    // one frame drawn by hand at a fixed moment: the picture, then the counts (draw calls and triangles of the view, without
    // the shadow map's)
    const r = JSON.parse(await dbg(`const R = d.R, r = R.renderer, T = R.T, U = R.U, i = r.info, auto = i.autoReset;
      U.uTime.value = 40; U.uTorch.value.setRGB(0.95, 0.646, 0.361); U.uWind.value.set(1, 0, 0.2);
      const hide = [R.clouds, ...(R.farland ? [R.farland.group] : []), R.hand, R.outline, R.crack, ...(R.flames || []), ...R.scene.children.filter((o) => o.isPoints)].filter(Boolean), vis = hide.map((o) => o.visible);
      hide.forEach((o) => { o.visible = false; });
      for (const g of R.mobMeshes.values()) g.visible = false;
      R.fitView({ w: 320, h: 225, y: 0 });
      const rt = window.__rt ||= new T.WebGLRenderTarget(${W}, ${H}, { samples: 0 });
      rt.texture.colorSpace = T.SRGBColorSpace;
      r.shadowMap.needsUpdate = true;
      r.setRenderTarget(rt); r.render(R.scene, R.camera);
      const px = new Uint8Array(${W * H * 4}); r.readRenderTargetPixels(rt, 0, 0, ${W}, ${H}, px);
      // the counts: the view itself (not the shadow map, drawn only when something in it changes)
      r.shadowMap.needsUpdate = false;
      i.autoReset = false; i.reset();
      r.render(R.scene, R.camera);
      const calls = i.render.calls, tris = i.render.triangles;
      // and the shadow map's own (drawn again only when something in it moves)
      i.reset(); r.shadowMap.needsUpdate = true; r.render(R.scene, R.camera);
      const shadowCalls = i.render.calls - calls, shadowTris = i.render.triangles - tris;
      // the same without cave culling, for comparison
      let off = null;
      if (R.secInfo) { R.cullingEnabled = false; R.cullDirty = true; R.cullSections(R.camera.position.x, R.camera.position.y, R.camera.position.z, R.camera.rotation.y, R.camera.rotation.x);
        i.reset(); r.shadowMap.needsUpdate = false; r.render(R.scene, R.camera); off = [i.render.calls, i.render.triangles];
        // and its picture: culling must change nothing that's seen
        r.setRenderTarget(rt); r.render(R.scene, R.camera);
        const px2 = new Uint8Array(${W * H * 4}); r.readRenderTargetPixels(rt, 0, 0, ${W}, ${H}, px2); r.setRenderTarget(null);
        let nd = 0; for (let k = 0; k < px.length; k += 4) if (Math.abs(px[k] - px2[k]) + Math.abs(px[k + 1] - px2[k + 1]) + Math.abs(px[k + 2] - px2[k + 2]) > 6) nd++;
        off.push(nd);
        R.cullingEnabled = true; R.cullDirty = true; R.cullSections(R.camera.position.x, R.camera.position.y, R.camera.position.z, R.camera.rotation.y, R.camera.rotation.x); }
      i.reset(); i.autoReset = auto;
      r.setRenderTarget(null);
      hide.forEach((o, k) => { o.visible = vis[k]; });
      let bytes = 0, verts = 0, meshes = 0, idx = 0;
      for (const m of R.chunkMeshes.values()) for (const k of Object.keys(m)) { const mesh = m[k]; if (!mesh || !mesh.geometry) continue; meshes++; const g = mesh.geometry;
        for (const a of Object.values(g.attributes)) bytes += a.array.byteLength; if (g.index) { bytes += g.index.array.byteLength; idx += g.index.count; } verts += g.attributes.position.count; }
      let s = ''; for (let k = 0; k < px.length; k += 0x8000) s += String.fromCharCode.apply(null, px.subarray(k, k + 0x8000));
      const cull = R.secInfo ? { off, on: !!R.cullOn, seen: R.cullSeen, sections: R.secInfo.size * 8, hidden: [...R.chunkMeshes.values()].filter((m) => m.solid && m.solid.layers.mask === 2).length, where: R.cullWhere } : null;
      return JSON.stringify({ cull, calls, tris, shadowCalls, shadowTris, bytes, verts, idx, meshes, chunks: R.chunkMeshes.size, px: btoa(s), cam: window.__cam })`));
    // rows come bottom first from the GPU
    const raw = Buffer.from(r.px, 'base64'), flip = Buffer.alloc(raw.length);
    for (let y = 0; y < H; y++) raw.copy(flip, (H - 1 - y) * W * 4, y * W * 4, (y + 1) * W * 4);
    fs.writeFileSync(path.join(OUT, `bench-${label}-${name}.rgba`), flip);
    fs.writeFileSync(path.join(OUT, `bench-${label}-${name}.png`), png(flip, W, H));
    const row = { cull: r.cull, calls: r.calls, tris: r.tris, shadowCalls: r.shadowCalls, shadowTris: r.shadowTris, meshMB: +(r.bytes / 1048576).toFixed(2), verts: r.verts, chunks: r.chunks, meshes: r.meshes, frameMs: mid(t.frame), renderMs: mid(t.render), cam: r.cam };
    out.scenes[name] = row;
    console.log(`  ${name}: ${row.calls} draw calls, ${Math.round(row.tris / 1000)}k triangles (shadow map ${row.shadowCalls} calls, ${Math.round(row.shadowTris / 1000)}k), ${row.meshMB} MB of chunk geometry (${row.chunks} chunks), frame ${row.frameMs} ms + draw ${row.renderMs} ms${row.cull ? `; ${row.cull.seen} of ${row.cull.sections} sections seen, ${row.cull.hidden} chunks hidden${row.cull.on ? '' : ' (culling off)'} (without: ${row.cull.off?.[0]} calls, ${Math.round(row.cull.off?.[1] / 1000)}k triangles; ${row.cull.off?.[2]} pixels differ)` : ''}`);
  }
  if (p.errors.length) console.log('  errors:', p.errors.join(' | '));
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
module.exports = { SCENES };
