// 3D view, Shaders' looks (render/looks.js): short tufts of grass and a few flowers on the grass blocks near you,
// swaying in the wind, drawn as instances of one small crossed-quad model (one draw call). The world worker lists
// each chunk's grass blocks open to the sky with their light and biome colour (mesh.js `tufts`); which ones get a
// tuft, and which a flower, is a sum of the place (the same every time). Gathered again only after you've walked
// a few blocks or the chunks round you changed, a slice a frame within a small time budget, out to 22 blocks
// (Full) or 15 with fewer tufts (Light); they shrink away toward the edge. Decoration only: nothing to break or
// walk into, not saved.

import { CHUNK, BLOCKS, ATLAS_ROWS } from '../defs.js';

const MAX = 6000, SLICE_MS = 0.4;
const hh = (x, z, s) => { let n = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(s, 2246822519); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
// (block ids: a grass tuft, ember bloom, sun bloom, heather, frostbell)
const TUFT = 31, WARM = [32, 33, 285], COLD = [98, 285];
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// Which grass blocks get a tuft or a flower (pure: the bots check it): null, or [tile kind 0 grass / 1 flower, the
// block whose picture it takes]
export function tuftAt(x, z, density, cold = false) {
  if (hh(x, z, 1) >= density) return null;
  if (hh(x, z, 2) < 0.08) { const k = cold ? COLD : WARM; return [1, k[Math.floor(hh(x, z, 3) * k.length)]]; }
  return [0, TUFT];
}

export const methods = {
  // A chunk's grass list came with its mesh (null: it went)
  grassChunk(c, tufts) {
    if (!this.tuftChunks) this.tuftChunks = new Map();
    if (tufts?.length) this.tuftChunks.set(c.key, { cx: c.cx, cz: c.cz, t: tufts }); else this.tuftChunks.delete(c.key);
    this.grassDirty = true;
  },
  makeGrass() {
    const T = this.T;
    const base = new T.InstancedBufferGeometry();
    const P = [], UV = [], I = [];
    for (let q = 0; q < 2; q++) {
      const a = q * Math.PI / 2 + Math.PI / 4, cx = Math.cos(a) * 0.45, cz = Math.sin(a) * 0.45, b = q * 4;
      P.push(-cx, 0, -cz, cx, 0, cz, cx, 1, cz, -cx, 1, -cz); UV.push(0, 0, 1, 0, 1, 1, 0, 1);
      I.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    base.setAttribute('position', new T.Float32BufferAttribute(P, 3));
    base.setAttribute('uv', new T.Float32BufferAttribute(UV, 2));
    base.setIndex(I);
    const iPos = new T.InstancedBufferAttribute(new Float32Array(MAX * 4), 4), iData = new T.InstancedBufferAttribute(new Uint8Array(MAX * 4), 4, true), iTint = new T.InstancedBufferAttribute(new Uint8Array(MAX * 3), 3, true);
    base.setAttribute('iPos', iPos); base.setAttribute('iData', iData); base.setAttribute('iTint', iTint);
    base.instanceCount = 0;
    const U = this.U;
    const mat = new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { map: { value: this.atlas }, uCenter: { value: new T.Vector3() }, uRadius: { value: 22 },
        uTime: U.uTime, uWind: U.uWind, uSway: U.uSway, uSkyAmb: U.uSkyAmb, uTorch: U.uTorch, uMinLight: U.uMinLight, uSunCol: U.uSunCol, uSeason: U.uSeason,
        uFogColor: U.uFogColor, uFogNear: U.uFogNear, uFogFar: U.uFogFar, uGroundWet: U.uGroundWet },
      vertexShader: `
        attribute vec4 iPos; attribute vec4 iData; attribute vec3 iTint;
        uniform vec3 uCenter; uniform float uRadius; uniform float uTime; uniform vec3 uWind; uniform vec4 uSway;
        varying vec2 vUv; varying vec4 vData; varying vec3 vTint; varying float vDist; varying float vTileN;
        void main() {
          float rnd = iData.w, flower = step(0.5, iData.z);
          float d = length(iPos.xz - uCenter.xz);
          float grow = smoothstep(uRadius, uRadius - 5.0, d) * (flower > 0.5 ? 0.75 + 0.2 * rnd : 0.42 + 0.3 * rnd);
          float ang = rnd * 6.2831;
          vec3 p = vec3(position.x * cos(ang) - position.z * sin(ang), position.y * grow, position.x * sin(ang) + position.z * cos(ang));
          // (as the leaves: render/looks.js swayFor; the tip bends, the root stays, a little more for a tuft than a flower)
          float gust = 0.7 + 0.3 * sin(uTime * 0.9 + iPos.x * 0.05 + iPos.z * 0.035), bend = position.y * position.y * (1.2 - 0.3 * flower);
          p.x += (sin(uSway.x * 1.7 + iPos.x * 0.7 + iPos.z * 0.4) * 0.05 * uSway.y + uWind.x * uSway.z * gust) * bend;
          p.z += (cos(uSway.x * 1.3 + iPos.z * 0.6) * 0.04 * uSway.y + uWind.y * uSway.z * gust) * bend;
          vec4 wp = vec4(iPos.xyz + p, 1.0);
          vec4 mv = viewMatrix * wp;
          vDist = -mv.z; vUv = uv; vData = iData; vTint = iTint * (255.0 / 128.0); vTileN = iPos.w;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D map; uniform vec3 uSkyAmb; uniform vec3 uTorch; uniform float uMinLight; uniform vec3 uSunCol; uniform vec4 uSeason;
        uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar; uniform float uGroundWet;
        varying vec2 vUv; varying vec4 vData; varying vec3 vTint; varying float vDist; varying float vTileN;
        void main() {
          float t = floor(vTileN + 0.5);
          vec2 tc = vec2(mod(t, 16.0), floor(t / 16.0));
          vec2 uv = vec2((tc.x + 0.02 + vUv.x * 0.96) / 16.0, 1.0 - (tc.y + 0.02 + (1.0 - vUv.y) * 0.96) / ${ATLAS_ROWS.toFixed(1)});
          vec4 c = texture2D(map, uv);
          if (c.a < 0.5) discard;
          float greenM = smoothstep(0.0, 0.06, c.g - max(c.r, c.b));
          c.rgb = mix(c.rgb, min(c.rgb * vTint, vec3(1.0)), greenM);
          c.rgb = mix(c.rgb, c.rgb * vec3(1.16, 1.0, 0.62), greenM * uSeason.y * 0.5);
          c.rgb = mix(c.rgb, vec3(0.92, 0.94, 0.98), uSeason.w * vUv.y * 0.8);
          float sky = vData.x, blk = vData.y;
          vec3 light = uSkyAmb * sky * sky * 1.05 + uTorch * pow(blk, 2.6) * 1.9 + vec3(uMinLight) + uSunCol * 0.55 * smoothstep(0.6, 1.0, sky);
          vec3 col = c.rgb * light * mix(0.62, 1.0, vUv.y) * (1.0 - 0.3 * uGroundWet);
          col = mix(col, uFogColor, smoothstep(uFogNear, uFogFar, vDist));
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new T.Mesh(base, mat);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.grass = { mesh, iPos, iData, iTint, job: null, at: null, t: 0 };
  },
  // Each frame: start gathering again when needed, gather a slice, show what's gathered.
  drawGrass(v) {
    const amt = (this.fx?.grass || 0) * (v.underwater ? 0 : 1);
    if (!amt) { if (this.grass) this.grass.mesh.visible = false; return; }
    if (!this.grass) this.makeGrass();
    const G = this.grass, p = v.player;
    G.mesh.visible = true;
    G.t += v.dt || 0.016;
    const R = amt >= 1 ? 22 : 15, dens = amt >= 1 ? 0.55 : 0.35, cold = (v.looks?.temp ?? 10) < 3;
    const moved = !G.at || Math.hypot(p.x - G.at.x, p.z - G.at.z) > 2.5 || G.at.R !== R;
    if (!G.job && (moved || (this.grassDirty && G.t > 0.5))) {
      this.grassDirty = false; G.t = 0;
      const ks = [];
      for (const [k, ch] of this.tuftChunks || []) {
        const dx = Math.max(0, Math.abs(ch.cx * CHUNK + 8 - p.x) - 8), dz = Math.max(0, Math.abs(ch.cz * CHUNK + 8 - p.z) - 8);
        if (dx * dx + dz * dz <= R * R) ks.push(k);
      }
      G.job = { ks, i: 0, n: 0, x: p.x, z: p.z, R, dens, cold, pos: new Float32Array(MAX * 4), data: new Uint8Array(MAX * 4), tint: new Uint8Array(MAX * 3) };
    }
    if (G.job) {
      const J = G.job, t0 = now();
      while (J.i < J.ks.length && J.n < MAX && now() - t0 < SLICE_MS) {
        const ch = this.tuftChunks?.get(J.ks[J.i++]);
        if (!ch) continue;
        const t = ch.t, ox = ch.cx * CHUNK, oz = ch.cz * CHUNK;
        for (let i = 0; i < t.length && J.n < MAX; i += 8) {
          const x = ox + t[i], z = oz + t[i + 2], dx = x + 0.5 - J.x, dz = z + 0.5 - J.z;
          if (dx * dx + dz * dz > J.R * J.R) continue;
          const k = tuftAt(x, z, J.dens, J.cold);
          if (!k) continue;
          const n = J.n++, r = hh(x, z, 4);
          J.pos[n * 4] = x + 0.5 + (r - 0.5) * 0.4; J.pos[n * 4 + 1] = t[i + 1]; J.pos[n * 4 + 2] = z + 0.5 + (hh(x, z, 5) - 0.5) * 0.4; J.pos[n * 4 + 3] = BLOCKS[k[1]].side;
          J.data[n * 4] = t[i + 3] * 17; J.data[n * 4 + 1] = t[i + 4] * 17; J.data[n * 4 + 2] = k[0] * 255; J.data[n * 4 + 3] = Math.floor(r * 255);
          J.tint[n * 3] = t[i + 5]; J.tint[n * 3 + 1] = t[i + 6]; J.tint[n * 3 + 2] = t[i + 7];
        }
      }
      if (J.i >= J.ks.length || J.n >= MAX) {
        G.iPos.array.set(J.pos.subarray(0, J.n * 4)); G.iData.array.set(J.data.subarray(0, J.n * 4)); G.iTint.array.set(J.tint.subarray(0, J.n * 3));
        for (const a of [G.iPos, G.iData, G.iTint]) { a.needsUpdate = true; a.clearUpdateRanges?.(); }
        G.mesh.geometry.instanceCount = J.n;
        G.mesh.material.uniforms.uCenter.value.set(J.x, 0, J.z); G.mesh.material.uniforms.uRadius.value = J.R;
        G.at = { x: J.x, z: J.z, R: J.R };
        G.job = null;
      }
    }
  },
  grassCount() { return this.grass?.mesh.visible ? this.grass.mesh.geometry.instanceCount : 0; },
};
