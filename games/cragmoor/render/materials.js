// Cragmoor's 3D view: the block world's materials. litMaterial patches a Lambert material with the block-world
// lighting (per-vertex sky and block light with ambient occlusion from mesh.js, torchlight, the sun's shadows,
// the Relief pack's raised pixels, swaying plants, the seasons' leaf colours); the water's material.

import { ATLAS_ROWS } from '../defs.js';
import { SKY_GLSL } from './sky.js';
import { CLOUD_SHADE_GLSL } from './clouds.js';
import { WATER_TILE, WATER_PLANE } from '../render.js';
import { POS_SCALE, UV_OFF, DEPTH_STEP } from '../mesh.js';
import { LAMP_GLSL, LAMP_BITS } from './lamps.js';

// Shaders mode's looks on the world's blocks (render/looks.js sets the numbers; with Shaders off none of this runs):
// glowing blocks and lit windows, caustics on the floor of shallow water, ground and leaves wet after rain with
// puddles that mirror the sky. vMark: 1 glass, 2 under water, 3 glowing (mesh.js MARK 3..5).
export const LOOKS_GLSL = `
  float caus(vec2 p, float t) {
    vec2 q = p * 1.3;
    float a = sin(q.x * 1.7 + t * 1.1 + sin(q.y * 1.3 + t * 0.7) * 1.5);
    float b = sin(q.y * 1.9 - t * 0.9 + sin(q.x * 1.1 - t * 0.6) * 1.5);
    return pow(clamp(1.0 - abs(a + b) * 0.5, 0.0, 1.0), 6.0);
  }
  float lh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float lnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(lh(i), lh(i + vec2(1.0, 0.0)), f.x), mix(lh(i + vec2(0.0, 1.0)), lh(i + vec2(1.0, 1.0)), f.x), f.y); }`;
export const LOOKS_LIGHT_GLSL = `
          if (uRich > 0.5) {
            if (vMark > 2.5 && uLooks.z > 0.5) totalEmissiveRadiance += diffuseColor.rgb * mix(vec3(1.0), lampC, 0.5) * 0.6;    // glowing blocks bloom
            if (vMark > 0.5 && vMark < 1.5 && uLooks.z > 0.5) totalEmissiveRadiance += diffuseColor.rgb * lampC * uTorch.r * pow(blkL, 2.0) * 1.6 * (1.0 - smoothstep(0.1, 0.5, length(uSunCol)));   // lit windows at night
            if (vMark > 1.5 && vMark < 2.5 && uLooks.y > 0.5) totalEmissiveRadiance += diffuseColor.rgb * uSunCol * caus(vWorldP.xz + vWorldP.y * 0.35, uTime) * smoothstep(0.15, 0.7, skyL) * 0.9;   // caustics under water
            if (uGroundWet > 0.001) {
              // after rain: what the rain reached darkens and shines, and puddles lie on flat ground
              float leafy = vKind > 0.5 && vKind < 2.5 ? 0.8 : 0.0;
              float wetK = uGroundWet * smoothstep(0.72, 0.95, skyL) * max(smoothstep(0.5, 0.9, wn.y), leafy);
              float pud = 0.0;
              if (uLooks2.z > 0.5 && vKind < 0.5 && wn.y > 0.9) {
                float n = lnoise(vWorldP.xz * 0.21) * 0.7 + lnoise(vWorldP.xz * 0.9) * 0.3;
                pud = smoothstep(0.66 - 0.18 * uGroundWet, 0.7 - 0.18 * uGroundWet, n) * smoothstep(0.35, 0.8, uGroundWet);
              }
              reflectedLight.indirectDiffuse *= 1.0 - (0.36 + 0.4 * pud) * wetK;
              reflectedLight.directDiffuse *= 1.0 - (0.28 + 0.5 * pud) * wetK;
              vec3 vd = normalize(vWorldP - cameraPosition), sd = normalize(uSunDir);
              vec3 r = reflect(vd, mix(wn, vec3(0.0, 1.0, 0.0), pud));
              float fr = 0.04 + 0.96 * pow(1.0 - max(dot(-vd, wn), 0.0), 5.0);
              vec3 sk = skyCol(normalize(vec3(r.x, max(r.y, 0.02), r.z)), sd) * smoothstep(0.6, 0.95, skyL);
              totalEmissiveRadiance += (sk * fr * mix(0.35, 0.9, pud) + uSunCol * pow(max(dot(r, sd), 0.0), mix(60.0, 400.0, pud)) * mix(0.8, 5.0, pud)) * wetK;
            }
          }`;

// The chunks' texture coordinates (mesh.js Buf): each vertex has its tile (tileData) and where in it, in tiles
// (uv, in 256ths, plus UV_OFF). A face joined from several blocks runs past 1, and the tile repeats: mapUv is the
// place in the atlas (inset a little from the tile's edges, as ever), contUv the same without the repeat, whose
// rate of change picks the mipmap, so a joined face is sampled exactly as its blocks were one by one.
// (the tile number's high bits are the light's colour, render/lamps.js: split off here)
export const TILE_UV_VERT = `vMapUv = vMapUv * ${(1 / POS_SCALE).toFixed(8)} - ${UV_OFF.toFixed(1)}; vTile = mod(tileData, ${(1 << LAMP_BITS).toFixed(1)});`;
export const TILE_UV_GLSL = `
  float tileN = floor(vTile + 0.5);
  vec2 tileC = vec2(mod(tileN, 16.0), floor(tileN / 16.0));
  vec2 contUv = vec2((tileC.x + 0.02 + vMapUv.x * 0.96) / 16.0, 1.0 - (tileC.y + 0.02 + (1.0 - vMapUv.y) * 0.96) / ${ATLAS_ROWS.toFixed(1)});
  vec2 tileF = fract(vMapUv);
  vec2 mapUv = vec2((tileC.x + 0.02 + tileF.x * 0.96) / 16.0, 1.0 - (tileC.y + 0.02 + (1.0 - tileF.y) * 0.96) / ${ATLAS_ROWS.toFixed(1)});
  vec2 mapDx = dFdx(contUv), mapDy = dFdy(contUv);
  diffuseColor *= textureGrad(map, mapUv, mapDx, mapDy);`;


// The Relief texture pack (world blocks only): every pixel of a tile stands a little proud or sits
// a little low, by the height map (textures.js paintHeights). Each pixel is a flat plateau with
// a sloping rim toward its neighbours, so the light catches the rims. The tile's own 16 x 16
// pixels are read exactly (no mipmaps, wrapping inside the tile), so nothing bleeds in from the
// atlas next door. It fades out where a pixel is under about two screen pixels, so far ground
// doesn't shimmer. Gives rN (the raised normal, world space), rG (the face's own), rH (height),
// rK (how much relief shows); the sun lights rN through three's normal, the rest in litMaterial.
export const RELIEF_GLSL = `
  #define ATLAS_H ${(ATLAS_ROWS * 16).toFixed(1)}
  vec3 rG = normalize(vWN), rN = rG;
  float rH = 0.5, rK = 0.0;
  if (uRelief > 0.5) {
    vec2 uvp = mapUv * vec2(256.0, ATLAS_H);
    vec2 d1 = mapDx * vec2(256.0, ATLAS_H), d2 = mapDy * vec2(256.0, ATLAS_H);
    rK = 1.0 - smoothstep(0.35, 0.9, max(length(d1), length(d2)));
    if (rK > 0.0) {
      vec2 tileO = floor(mapUv * vec2(16.0, ATLAS_H / 16.0));
      vec2 tx = clamp(floor(uvp - tileO * 16.0), 0.0, 15.0);
      vec2 f = clamp(uvp - tileO * 16.0 - tx, 0.0, 1.0);
      #define RH(o) textureLod(uHeight, (tileO * 16.0 + mod(tx + (o), 16.0) + 0.5) / vec2(256.0, ATLAS_H), 0.0).r
      rH = RH(vec2(0.0));
      float hR = RH(vec2(1.0, 0.0)), hL = RH(vec2(-1.0, 0.0)), hU = RH(vec2(0.0, 1.0)), hD = RH(vec2(0.0, -1.0));
      const float BW = 0.26;
      float gx = smoothstep(1.0 - BW, 1.0, f.x) * (hR - rH) + (1.0 - smoothstep(0.0, BW, f.x)) * (rH - hL);
      float gy = smoothstep(1.0 - BW, 1.0, f.y) * (hU - rH) + (1.0 - smoothstep(0.0, BW, f.y)) * (rH - hD);
      // which way u and v run across the face, from how the world and the atlas move on screen
      vec3 p1 = dFdx(vWorldP), p2 = dFdy(vWorldP);
      vec3 q2 = cross(p2, rG), q1 = cross(rG, p1);
      vec3 Tu = q2 * d1.x + q1 * d2.x, Tv = q2 * d1.y + q1 * d2.y;
      float im = inversesqrt(max(max(dot(Tu, Tu), dot(Tv, Tv)), 1e-20));
      rN = normalize(rG - (gx * Tu + gy * Tv) * im * uReliefAmt * rK);
      normal = normalize((viewMatrix * vec4(rN, 0.0)).xyz);
    }
  }`;
// The seasons on the world's blocks (seasons.js sets uSeason: x spring's fresh green, y autumn colour, z bare
// twigs, w snow cover), by the mark mesh.js puts on each vertex (vKind): broadleaf leaves turn red, orange and
// gold tree by tree, then fall (most of their pixels are dropped, what's left is twigs); snow whitens the tops of
// grass and leaves; flowers brighten in spring and grass goes golden in autumn. Leaves stay blocks: only their
// look changes, with no new mesh.
export const SEASON_GLSL = `
  if (uSeason.x + uSeason.y + uSeason.z + uSeason.w > 0.001) {
    float sl = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    if (vKind > 0.5 && vKind < 1.5) {
      vec3 cell = floor(vWorldP - normalize(vWN) * 0.5);
      float th = fract(sin(dot(floor(cell / 3.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);   // each tree its own
      vec3 aut = th < 0.34 ? vec3(0.9, 0.2, 0.07) : th < 0.68 ? vec3(0.98, 0.48, 0.1) : vec3(0.96, 0.78, 0.16);
      float turn = clamp(uSeason.y * 1.5 - th * 0.5, 0.0, 1.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, min(aut * sl * 2.3, vec3(1.0)), turn);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.9, 1.12, 0.78), uSeason.x * greenM);
      if (uSeason.z > 0.001) {
        vec2 tp = floor(mapUv * 1024.0);
        float bh = fract(sin(dot(tp, vec2(12.9898, 78.233)) + th * 91.7) * 43758.5453);
        float far = smoothstep(6.0, 18.0, length(vWorldP - cameraPosition));   // (far off, twigs would shimmer: none)
        if (bh < uSeason.z * (0.95 + 0.05 * far)) discard;     // bare: a few dark twigs left
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.19, 0.15) * (0.8 + sl * 0.5), uSeason.z);
      }
    }
    float topF = smoothstep(0.5, 0.9, normalize(vWN).y);
    if (vKind > 3.5) diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.16, 1.0, 0.62), greenM * uSeason.y * topF * 0.5);
    if (vKind > 2.5 && vKind < 3.5) {
      diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb * 1.35 + 0.05, vec3(1.0)), (1.0 - greenM) * uSeason.x);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.16, 1.0, 0.62), greenM * uSeason.y * 0.5);
    }
    if (uSeason.w > 0.001) {
      float sn = vKind > 3.5 ? greenM * topF : vKind > 2.5 ? greenM * 0.55 : vKind > 0.5 ? topF * 0.85 : 0.0;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.94, 0.98), sn * uSeason.w);
    }
  }`;

// Renderer's methods (Object.assign onto its prototype in render.js)
export const methods = {
  // ------------------------------------------------------------ materials
  // Patch a Lambert material with block-world lighting. world: per-vertex light from the
  // mesh (and swaying plants); otherwise a uniform uLight (sky, block, ao, _) per object.
  litMaterial(mat, { world = false } = {}) {
    const U = this.U;
    const own = { uLight: { value: new this.T.Vector4(1, 0, 1, 0) }, uFlash: { value: 0 } };
    mat.userData = own;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U, own);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          ${world ? 'attribute vec4 lightData; attribute vec3 tintData; attribute float tileData; varying float vTile; varying vec3 vTint; varying float vKind; varying vec2 vLamp; varying float vMark; uniform vec3 uWind; uniform vec4 uSway;' : 'uniform vec4 uLight;'}
          uniform float uTime;
          varying vec4 vLight; varying vec3 vWorldP; varying vec3 vWN;`)
        .replace('#include <uv_vertex>', `#include <uv_vertex>
          ${world ? TILE_UV_VERT : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          ${world ? `vLight = lightData; vTint = tintData * (255.0 / 128.0);
          // what it is, by the mark in its 4th light byte (mesh.js MARK): 1 broadleaf leaves, 2 evergreen, 3 a plant, 4 grass
          float mk = lightData.w * 255.0;
          vKind = abs(mk - 247.0) < 0.5 ? 1.0 : abs(mk - 253.0) < 0.5 ? 2.0 : (abs(mk - 160.0) < 0.5 || abs(mk - 1.0) < 0.5) ? 3.0 : abs(mk - 2.0) < 0.5 ? 4.0 : 0.0;
          vMark = mk > 2.5 && mk < 5.5 ? mk - 2.0 : 0.0;     // 3..5: glass, under water, glowing (no sway)
          float lc = floor(tileData / ${(1 << LAMP_BITS).toFixed(1)}); vLamp = vec2(mod(lc, 11.0), floor(lc / 11.0));
          if (mk > 5.5) {
            // sway: gentle in still air; in a wind a little faster but bending farther, and leaning downwind,
            // deeper in the gusts (uSway: its clock, swing and lean, render/looks.js swayFor; in blocks: the chunk's
            // own units are POS_SCALE to a block, mesh.js)
            vec3 wp0 = (modelMatrix * vec4(transformed, 1.0)).xyz;
            float gust = 0.7 + 0.3 * sin(uTime * 0.9 + wp0.x * 0.05 + wp0.z * 0.035);
            transformed.x += (sin(uSway.x * 1.6 + wp0.x * 0.7 + wp0.z * 0.4) * 0.045 * uSway.y + uWind.x * uSway.z * gust) * lightData.w * ${POS_SCALE.toFixed(1)};
            transformed.z += (cos(uSway.x * 1.2 + wp0.z * 0.6 + wp0.y * 0.3) * 0.035 * uSway.y + uWind.y * uSway.z * gust) * lightData.w * ${POS_SCALE.toFixed(1)};
          }` : 'vLight = uLight;'}
          vWN = normalize(mat3(modelMatrix) * objectNormal);`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec4 vLight; varying vec3 vWorldP; varying vec3 vWN;
          uniform vec3 uSkyAmb; uniform vec3 uTorch; uniform vec4 uHand; uniform float uMinLight; uniform float uFlash;
          uniform float uRich; uniform float uUnder; uniform vec3 uSunDir; uniform vec3 uSunCol;
          uniform vec4 uLooks; uniform vec4 uLooks2; uniform float uGroundWet; uniform vec4 uMist; uniform vec3 uMistCol; uniform float uTime;
          ${world ? 'uniform float uRelief; uniform float uReliefAmt; uniform sampler2D uHeight; varying vec3 vTint; varying float vKind; varying float vTile; varying vec2 vLamp; varying float vMark; uniform vec4 uSeason;' : ''}
          ${SKY_GLSL}
          ${world ? LAMP_GLSL + LOOKS_GLSL : ''}
          ${world ? CLOUD_SHADE_GLSL : ''}`)
        .replace('#include <map_fragment>', `${world ? TILE_UV_GLSL : '#include <map_fragment>'}
          ${world ? `// biome colours: only the green of grass and leaves takes them (dirt and bark stay as painted)
          float greenM = smoothstep(0.0, 0.06, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
          diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb * vTint, vec3(1.0)), greenM);
          ${SEASON_GLSL}` : ''}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          ${world ? RELIEF_GLSL : ''}`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          float skyL = vLight.x, blkL = vLight.y;
          float ao = mix(0.38, 1.0, vLight.z);
          vec3 wn = normalize(vWN);
          float face = wn.y > 0.5 ? 1.0 : wn.y < -0.5 ? 0.55 : abs(wn.x) > 0.5 ? 0.74 : 0.86;
          reflectedLight.directDiffuse *= smoothstep(0.4, 0.95, skyL) * mix(0.6, 1.0, vLight.z)${world ? ' * cloudShade(vWorldP)' : ''};
          float hd = length(vWorldP - uHand.xyz);
          float handL = uHand.w * clamp(1.0 - hd / 11.0, 0.0, 1.0);
          float torchL = max(pow(blkL, 1.7), handL * handL);
          if (uRich > 0.5) torchL = max(pow(blkL, 2.6) * 1.9, handL * handL * 1.5);   // warm pools that fall off
          vec3 torchC = uTorch * torchL;
          ${world ? `// Shaders: each light its own colour (render/lamps.js), the torch in your hand still a torch's
          vec3 lampC = uLooks.x > 0.5 ? lampCol(vLamp) : vec3(1.0, 0.5, 0.17);
          if (uRich > 0.5 && uLooks.x > 0.5) torchC = max(lampC * uTorch.r * pow(blkL, 2.6) * 1.9, uTorch * handL * handL * 1.5);` : ''}
          vec3 amb = uSkyAmb * skyL * skyL + torchC + vec3(uMinLight);
          ${world ? `if (rK > 0.0) {
            // Relief: torchlight (from the held torch, or from the front and above for torches
            // nearby) and sky light lean on the raised pixels' sides; hollows get a little less
            vec3 Lb = normalize(rG + vec3(0.0, 0.6, 0.0) + normalize(cameraPosition - vWorldP) * 0.6);
            vec3 Lt = normalize(mix(Lb, normalize(uHand.xyz - vWorldP), clamp(handL * 2.0, 0.0, 1.0)));
            float rel = (0.45 + 0.55 * dot(rN, Lt)) / max(0.2, 0.45 + 0.55 * dot(rG, Lt));
            float relS = (0.6 + 0.4 * rN.y) / max(0.2, 0.6 + 0.4 * rG.y);
            float cav = mix(1.0, 0.7 + 0.6 * rH, rK);
            amb = (uSkyAmb * skyL * skyL * relS + torchC * rel) * cav + vec3(uMinLight);
            reflectedLight.directDiffuse *= cav;
          }` : ''}
          reflectedLight.indirectDiffuse = diffuseColor.rgb * amb * ao * face;
          totalEmissiveRadiance += vec3(uFlash * 0.6, 0.0, 0.0);
          if (uRich > 0.5) {
            // flames, embers and lantern glass glow: warm, bright texels where block light is strong
            vec3 tc = diffuseColor.rgb;
            float warm = smoothstep(0.55, 0.85, tc.r) * (1.0 - smoothstep(0.25, 0.5, tc.b)) * smoothstep(0.3, 0.6, tc.g + tc.r * 0.3);
            totalEmissiveRadiance += tc * uTorch * warm * pow(blkL, 6.0) * 6.0;
            // sunlight through leaves and grass when you look toward the sun
            ${world ? `if (vLight.w > 0.012) {
              vec3 vd = normalize(vWorldP - cameraPosition);
              float tr = pow(max(dot(vd, normalize(uSunDir)), 0.0), 5.0);
              reflectedLight.indirectDiffuse += diffuseColor.rgb * uSunCol * tr * 1.4 * smoothstep(0.5, 1.0, skyL);
            }` : ''}
          }
          ${world ? LOOKS_LIGHT_GLSL : ''}`)
        .replace('#include <fog_fragment>', `
          #ifdef USE_FOG
            float fogF = smoothstep(fogNear, fogFar, vFogDepth);
            vec3 fogC = fogColor;
            if (uRich > 0.5 && uUnder < 0.5) {
              vec3 fd = normalize(vWorldP - cameraPosition);
              fogC = skyCol(normalize(vec3(fd.x, max(fd.y, 0.0) * 0.35 + 0.015, fd.z)), normalize(uSunDir));
            }
            gl_FragColor.rgb = mix(gl_FragColor.rgb, fogC, fogF);
            if (uRich > 0.5 && uMist.x > 0.001) {
              // mist lying in the low ground (render/looks.js): thick below its height, thinning above, more with distance
              // (only out under the sky: none in caves or under roofs, and none while you are underground, uMist.w)
              float mh = exp(-max(vWorldP.y - uMist.y, 0.0) / uMist.z) * smoothstep(0.25, 0.7, vLight.x) * uMist.w;
              gl_FragColor.rgb = mix(gl_FragColor.rgb, uMistCol, clamp(uMist.x * mh * (1.0 - exp(-length(vWorldP - cameraPosition) * 0.025)), 0.0, 0.5));
            }
          #endif`);
    };
    mat.customProgramCacheKey = () => (world ? 'cm-world' : 'cm-obj');
    return mat;
  },
  // The chunks' shadows: the depth material reads their tiles the same way (leaves' holes let the sun through)
  tileDepthMaterial() {
    const T = this.T;
    const mat = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: this.atlas, alphaTest: 0.5 });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float tileData; varying float vTile;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\n${TILE_UV_VERT}`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vTile;')
        .replace('#include <map_fragment>', TILE_UV_GLSL);
    };
    mat.customProgramCacheKey = () => 'cm-world-depth';
    return mat;
  },
  makeWaterMaterial() {
    const T = this.T;
    const tu = (WATER_TILE % 16) / 16, tv = 1 - (Math.floor(WATER_TILE / 16) + 1) / ATLAS_ROWS;
    this.waterU = { uRefl: { value: null }, uReflOn: { value: 0 }, uReflVP: { value: new T.Matrix4() }, uPlaneY: { value: WATER_PLANE }, uSea: { value: 0 } };   // uSea: the sea's state (render/precip.js)
    return new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide,
      uniforms: { ...this.U, ...this.waterU, map: { value: this.atlas }, uTile: { value: new T.Vector2(tu, tv) } },
      vertexShader: `
        attribute vec4 lightData; attribute vec3 tintData;
        uniform float uTime; uniform float uSea;
        varying vec4 vLight; varying vec3 vWorldP; varying vec3 vN; varying float vDist; varying vec3 vTint;
        void main() {
          vTint = tintData * (255.0 / 128.0);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          if (lightData.w > 0.0) wp.y += (sin(uTime * 1.8 + wp.x * 0.9) + cos(uTime * 1.4 + wp.z * 1.1)) * 0.025 - 0.05
            + (sin(uTime * 1.3 + dot(wp.xz, vec2(0.23, 0.17))) * 0.11 + sin(uTime * 2.1 + dot(wp.xz, vec2(-0.31, 0.4))) * 0.05) * uSea;   // storm swell
          vWorldP = wp.xyz; vLight = lightData; vN = normal;
          vec4 mv = viewMatrix * wp;
          vDist = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D map; uniform vec2 uTile; uniform float uTime;
        uniform vec3 uSkyAmb; uniform vec3 uTorch; uniform float uMinLight; uniform vec3 uSunDir; uniform vec3 uSunCol;
        uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar;
        uniform float uRich; uniform float uUnder; uniform sampler2D uRefl; uniform float uReflOn; uniform mat4 uReflVP; uniform float uPlaneY; uniform float uSea;
        uniform vec4 uLooks; uniform vec4 uMist; uniform vec3 uMistCol;
        varying vec4 vLight; varying vec3 vWorldP; varying vec3 vN; varying float vDist; varying vec3 vTint;
        ${SKY_GLSL}
        float wh(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        vec3 waveN(vec2 p) {
          float t = uTime;
          vec2 g = vec2(0.0);
          g += vec2(cos(p.x * 1.7 + t * 1.9), 0.0) * 0.08;
          g += vec2(0.0, cos(p.y * 1.9 + t * 1.5)) * 0.08;
          g += vec2(cos(dot(p, vec2(2.3, 1.1)) + t * 2.6)) * vec2(2.3, 1.1) * 0.02;
          g += vec2(cos(dot(p, vec2(-1.3, 3.1)) + t * 3.1)) * vec2(-1.3, 3.1) * 0.012;
          g += vec2(cos(dot(p, vec2(5.1, -4.2)) + t * 4.3)) * vec2(5.1, -4.2) * 0.006;
          g += vec2(cos(dot(p, vec2(-9.3, 7.7)) + t * 6.1)) * vec2(-9.3, 7.7) * 0.0035;
          g += vec2(cos(dot(p, vec2(13.1, 11.9)) + t * 7.3)) * vec2(13.1, 11.9) * 0.002;
          return normalize(vec3(-g.x * (1.0 + 2.5 * uSea), 1.0, -g.y * (1.0 + 2.5 * uSea)));
        }
        void main() {
          vec2 p = abs(vN.y) > 0.5 ? vWorldP.xz : vec2(vWorldP.x + vWorldP.z, vWorldP.y);
          vec2 uv = uTile + fract(p * 0.25 + vec2(uTime * 0.03, uTime * 0.017)) / vec2(16.0, ${ATLAS_ROWS.toFixed(1)});
          vec3 base = min(texture2D(map, uv).rgb * vTint, vec3(1.0));   // the biome's water colour
          float sky = vLight.x, blk = vLight.y;
          vec3 light = uSkyAmb * sky * sky * 1.4 + uTorch * pow(blk, 1.7) + vec3(uMinLight) + uSunCol * 0.25 * sky;
          vec3 col = base * light;
          vec3 v = normalize(cameraPosition - vWorldP);
          float a;
          if (uRich > 0.5) {
            // Shaders: real reflections, fresnel, the sky in the water, sun glints that glow
            vec3 n = abs(vN.y) > 0.5 ? waveN(vWorldP.xz) : normalize(vN);
            if (vN.y < -0.5) n = -n;
            vec3 r = reflect(-v, n);
            vec3 s = normalize(uSunDir);
            vec3 refl = skyCol(normalize(vec3(r.x, max(r.y, 0.02), r.z)), s) * smoothstep(0.35, 0.95, sky);
            refl += uTorch * pow(blk, 2.0) * 0.4;
            float planar = 0.0;
            if (uReflOn > 0.5 && vN.y > 0.5 && abs(vWorldP.y - uPlaneY) < 0.3) {
              vec4 cp = uReflVP * vec4(vWorldP.x + n.x * 0.9, uPlaneY, vWorldP.z + n.z * 0.9, 1.0);
              vec2 ruv = cp.xy / cp.w * 0.5 + 0.5;
              vec2 edge = min(ruv, 1.0 - ruv);
              if (cp.w > 0.0 && min(edge.x, edge.y) > 0.0) {
                planar = smoothstep(0.0, 0.04, min(edge.x, edge.y));
                refl = mix(refl, texture2D(uRefl, ruv).rgb, planar);
              }
            }
            float fr = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
            vec3 deep = vec3(0.015, 0.07, 0.1) * (uSkyAmb * sky * 2.0 + uTorch * pow(blk, 1.7) + uMinLight) + col * 0.3;
            // Shaders' looks (render/looks.js): shallow water clear and green-blue over its floor, deep water dark
            // (mesh.js keeps how deep it is under each corner of the surface)
            float dep = vN.y > 0.5 ? vLight.z * ${(255 / DEPTH_STEP).toFixed(4)} : 12.0;
            float deepK = smoothstep(0.6, 6.0, dep);
            if (uLooks.y > 0.5) deep = mix(col * vec3(0.6, 1.05, 0.95) * 0.9, deep * vec3(0.8, 0.9, 1.15), deepK);
            col = mix(deep, refl, clamp(fr * 1.3 + 0.3 - (1.0 - deepK) * 0.15 * uLooks.y, 0.0, 1.0));
            // the sun on the water (the mirror image already has it where it reaches)
            float glint = pow(max(dot(r, s), 0.0), 900.0) * 60.0 + pow(max(dot(r, s), 0.0), 60.0) * 0.6;
            col += uSunCol * glint * smoothstep(0.6, 1.0, sky) * (1.0 - planar * 0.7);
            a = mix(0.72, 0.97, fr);
            if (uLooks.y > 0.5) {
              a = mix(mix(0.42, 0.82, deepK), 0.97, fr);
              // foam along the shore, in blocky flecks that come and go with the waves
              float edge = (1.0 - smoothstep(0.2, 0.95, dep)) * step(0.5, vN.y);   // (where the land meets it: water a block deep all over has none)
              vec2 cell = floor(vWorldP.xz * 8.0);
              float fo = step(1.0 - edge * (0.55 + 0.25 * sin(uTime * 1.7 + dot(cell, vec2(0.37, 0.21)))), wh(cell + floor(uTime * 1.5 + wh(cell) * 3.0)));
              col = mix(col, (uSkyAmb * sky * 1.6 + uSunCol * 0.6 * sky + uTorch * pow(blk, 1.7) + uMinLight) * 0.95, fo * 0.85);
              a = max(a, fo * 0.92);
            }
            float f = smoothstep(uFogNear, uFogFar, vDist);
            vec3 fc = uUnder > 0.5 ? uFogColor : skyCol(normalize(vec3(-v.x, max(-v.y, 0.0) * 0.35 + 0.015, -v.z)), s);
            col = mix(col, fc, f);
            if (uMist.x > 0.001) col = mix(col, uMistCol, clamp(uMist.x * uMist.w * smoothstep(0.25, 0.7, sky) * exp(-max(vWorldP.y - uMist.y, 0.0) / uMist.z) * (1.0 - exp(-vDist * 0.025)), 0.0, 0.5));
          } else {
            // waves and a sun glint
            vec3 n = normalize(vec3(sin(vWorldP.x * 1.7 + uTime * 1.9) * 0.08 + sin(vWorldP.z * 2.3 + uTime) * 0.05, 1.0, cos(vWorldP.z * 1.9 + uTime * 1.5) * 0.08));
            if (abs(vN.y) < 0.5) n = normalize(vN);
            float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
            vec3 h = normalize(v + normalize(uSunDir));
            float spec = pow(max(dot(n, h), 0.0), 90.0) * smoothstep(0.6, 1.0, sky);
            col += uSunCol * spec * 1.6 + uSkyAmb * fres * 0.5 * sky;
            a = mix(0.62, 0.9, fres);
            float f = smoothstep(uFogNear, uFogFar, vDist);
            col = mix(col, uFogColor, f);
          }
          gl_FragColor = vec4(col, a);
          #include <colorspace_fragment>
        }`,
    });
  },
};
