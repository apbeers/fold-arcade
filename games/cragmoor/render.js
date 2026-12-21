// Cragmoor's 3D view, on the kit's Three.js scene.
//
// Lighting, in the spirit of modern block-game shader packs but cheap enough for a phone:
//  - smooth per-vertex sky and block light with ambient occlusion (from mesh.js)
//  - sun (or moon) with real shadows, only where the sky reaches
//  - warm, flickering torchlight, and a moving light around you when you hold a torch
//  - a sky that goes through dawn, noon, sunset and a starry night, with fog to match
//  - water with waves, sun glints and depth tint; leaves and plants sway in the wind
// Day and night only change shader uniforms: nothing is rebuilt as time passes.
// Speed: chunk meshes are packed small and joined (mesh.js), caves and land that can't be seen aren't drawn
// (visibility.js), and the shadow map is drawn again only when something in it changes.
// Shaders mode adds the looks (looks.js: coloured light, water's depth and foam, mist, the night sky, wet ground,
// grass tufts in tufts.js, fireflies in fireflies.js); with Shaders off the picture is as it always was.

import { CHUNK, HEIGHT, SEA, BLOCKS, ITEMS, tile, blockBoxes, B, COLORS } from './defs.js';
import { MOBS, babyLook, HEAD_PARTS } from './mobs.js';
import { paintAtlas, paintIcons, tilePixels, paintPack, PACKS } from './textures.js';
import { ATMOS_GLSL, atmos, sunTransmit, NIGHT_SKY } from './atmos.js';
import { Post } from './post.js';
import { POS_SCALE, POS_OFF, UV_OFF, DEPTH_STEP } from './mesh.js';
import { methods as cullMethods, CULL_LAYER } from './visibility.js';
import { methods as looksMethods } from './looks.js';
import { methods as tuftMethods } from './tufts.js';
import { methods as fireflyMethods } from './fireflies.js';
import { LAMP_GLSL, LAMP_BITS } from './lamps.js';

const WATER_TILE = BLOCKS[B.water].side;
export const WATER_PLANE = SEA - 0.17;     // sea surface: top of a source block (0.88) less the wave offset

// The sky as Shaders mode sees it (for fog and reflections): sunlit air, a little moonlit
// air, and the night.
export const SKY_GLSL = `${ATMOS_GLSL}
uniform float uMoon; uniform vec3 uNightSky; uniform float uWet; uniform float uBolt;
vec3 skyCol(vec3 d, vec3 s) {
  vec3 c = atmos(d, s) + atmos(d, -s) * uMoon * vec3(0.55, 0.7, 1.0) + uNightSky;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return mix(c, vec3(l * 0.3, l * 0.32, l * 0.37), uWet * 0.9) + vec3(0.55, 0.6, 0.75) * uBolt;   // overcast, lightning
}`;

// The chunks' texture coordinates (mesh.js Buf): each vertex has its tile (tileData) and where in it, in tiles
// (uv, in 256ths, plus UV_OFF). A face joined from several blocks runs past 1 and the tile repeats: the blocks are
// read from the same pictures as one tile per layer of a texture array (uTiles, made from the atlas: tileArray),
// which repeats by itself, so the mipmap and filtering are picked exactly as for a lone block (inset a little from
// the tile's edges and scaled as the atlas always was). mapUv is the place in the atlas (for Relief's height map),
// mapDx and mapDy how fast it changes on screen.
// (the tile number's high bits are the light's colour, lamps.js: split off here)
const TILE_UV_VERT = `vMapUv = vMapUv * ${(1 / POS_SCALE).toFixed(8)} - ${UV_OFF.toFixed(1)}; vTile = mod(tileData, ${(1 << LAMP_BITS).toFixed(1)});`;
const TILE_UV_HEAD = 'uniform mediump sampler2DArray uTiles; varying float vTile;';
const TILE_UV_GLSL = `
  float tileN = floor(vTile + 0.5);
  vec2 tileQ = floor(vMapUv) + 0.02 + fract(vMapUv) * 0.96;
  diffuseColor *= texture(uTiles, vec3(tileQ, tileN));`;
const TILE_UV_ATLAS = `
  vec2 tileC = vec2(mod(tileN, 16.0), floor(tileN / 16.0));
  vec2 mapUv = vec2((tileC.x + 0.02 + fract(vMapUv.x) * 0.96) / 16.0, 1.0 - (tileC.y + 0.02 + (1.0 - fract(vMapUv.y)) * 0.96) / 16.0);
  vec2 mapDx = dFdx(vMapUv) * (0.96 / 16.0), mapDy = dFdy(vMapUv) * (0.96 / 16.0);`;

// The Relief texture pack (world blocks only): every pixel of a tile stands a little proud or sits
// a little low, by the height map (textures.js paintHeights). Each pixel is a flat plateau with
// a sloping rim toward its neighbours, so the light catches the rims. The tile's own 16 x 16
// pixels are read exactly (no mipmaps, wrapping inside the tile), so nothing bleeds in from the
// atlas next door. It fades out where a pixel is under about two screen pixels, so far ground
// doesn't shimmer. Gives rN (the raised normal, world space), rG (the face's own), rH (height),
// rK (how much relief shows); the sun lights rN through three's normal, the rest in litMaterial.
const RELIEF_GLSL = `
  vec3 rG = normalize(vWN), rN = rG;
  float rH = 0.5, rK = 0.0;
  if (uRelief > 0.5) {
    vec2 uvp = mapUv * 256.0;
    vec2 d1 = mapDx * 256.0, d2 = mapDy * 256.0;
    rK = 1.0 - smoothstep(0.35, 0.9, max(length(d1), length(d2)));
    if (rK > 0.0) {
      vec2 tileO = floor(mapUv * 16.0);
      vec2 tx = clamp(floor(uvp - tileO * 16.0), 0.0, 15.0);
      vec2 f = clamp(uvp - tileO * 16.0 - tx, 0.0, 1.0);
      #define RH(o) textureLod(uHeight, (tileO * 16.0 + mod(tx + (o), 16.0) + 0.5) / 256.0, 0.0).r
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

// Shaders mode's looks on the world's blocks (looks.js sets the numbers; with Shaders off none of this runs):
// glowing blocks and lit windows, caustics on the floor of shallow water, ground and leaves wet after rain with
// puddles that mirror the sky. vMark: 3 glass, 4 under water, 5 glowing (mesh.js MARK).
const LOOKS_GLSL = `
  float caus(vec2 p, float t) {
    vec2 q = p * 1.3;
    float a = sin(q.x * 1.7 + t * 1.1 + sin(q.y * 1.3 + t * 0.7) * 1.5);
    float b = sin(q.y * 1.9 - t * 0.9 + sin(q.x * 1.1 - t * 0.6) * 1.5);
    return pow(clamp(1.0 - abs(a + b) * 0.5, 0.0, 1.0), 6.0);
  }
  float lh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float lnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(lh(i), lh(i + vec2(1.0, 0.0)), f.x), mix(lh(i + vec2(0.0, 1.0)), lh(i + vec2(1.0, 1.0)), f.x), f.y); }`;
const LOOKS_LIGHT_GLSL = `
          if (uRich > 0.5) {
            if (vMark > 4.5 && uLooks.z > 0.5) totalEmissiveRadiance += diffuseColor.rgb * mix(vec3(1.0), lampC, 0.5) * 0.6;    // glowing blocks bloom
            if (vMark > 2.5 && vMark < 3.5 && uLooks.z > 0.5) totalEmissiveRadiance += diffuseColor.rgb * lampC * uTorch.r * pow(blkL, 2.0) * 1.6 * (1.0 - smoothstep(0.1, 0.5, length(uSunCol)));   // lit windows at night
            if (vMark > 3.5 && vMark < 4.5 && uLooks.y > 0.5) totalEmissiveRadiance += diffuseColor.rgb * uSunCol * caus(vWorldP.xz + vWorldP.y * 0.35, uTime) * smoothstep(0.15, 0.7, skyL) * 0.45;   // caustics under water
            if (uGroundWet > 0.001) {
              // after rain: what the rain reached darkens and shines, and puddles lie on flat ground
              float leafy = vLight.w > 0.9 ? 0.8 : 0.0;
              float wetK = uGroundWet * smoothstep(0.72, 0.95, skyL) * max(smoothstep(0.5, 0.9, wn.y), leafy);
              float pud = 0.0;
              if (uLooks2.z > 0.5 && vMark < 0.5 && vLight.w < 0.02 && wn.y > 0.9) {
                float n = lnoise(vWorldP.xz * 0.21) * 0.7 + lnoise(vWorldP.xz * 0.9) * 0.3;
                pud = smoothstep(0.66 - 0.18 * uGroundWet, 0.7 - 0.18 * uGroundWet, n) * smoothstep(0.35, 0.8, uGroundWet);
              }
              reflectedLight.indirectDiffuse *= 1.0 - (0.3 + 0.2 * pud) * wetK;
              reflectedLight.directDiffuse *= 1.0 - (0.24 + 0.26 * pud) * wetK;
              vec3 vd = normalize(vWorldP - cameraPosition), sd = normalize(uSunDir);
              vec3 r = reflect(vd, mix(wn, vec3(0.0, 1.0, 0.0), pud));
              float fr = 0.04 + 0.96 * pow(1.0 - max(dot(-vd, wn), 0.0), 5.0);
              vec3 sk = skyCol(normalize(vec3(r.x, max(r.y, 0.02), r.z)), sd) * smoothstep(0.6, 0.95, skyL);
              totalEmissiveRadiance += (sk * fr * mix(0.35, 0.9, pud) + uSunCol * pow(max(dot(r, sd), 0.0), mix(60.0, 400.0, pud)) * mix(0.8, 5.0, pud)) * wetK;
            }
          }`;

export class Renderer {
  constructor(three, opts = {}) {
    const { THREE, scene, camera, renderer } = three;
    this.T = THREE; this.scene = scene; this.camera = camera; this.renderer = renderer;
    this.opts = opts;
    renderer.shadowMap.enabled = opts.shadows !== false;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.NoToneMapping;

    // Crosshair in the middle of what you can see (below the status bar), not of the canvas.
    camera.fov = 70;
    camera.near = 0.05;
    camera.far = 1200;
    camera.aspect = 320 / 265;
    camera.setViewOffset(320, 265, 0, 0, 320, 225);
    this.fovK = 1; this.viewKey = '320,225,0';
    camera.updateProjectionMatrix();
    camera.rotation.order = 'YXZ';
    scene.add(camera);

    // ---- textures
    // Classic is painted at start; the other packs (Options → Textures) the first time they're
    // picked. Icons, flat item models and particle colours always use Classic.
    const classic = paintAtlas();
    const { canvas, avg } = classic;
    this.classic = classic;
    this.packs = { classic: paintPack('classic', classic) };
    this.pack = 'classic';
    this.atlasCanvas = canvas;
    this.tileAvg = avg;
    this.icons = paintIcons(canvas);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestMipmapLinearFilter;
    tex.anisotropy = 4;
    tex.flipY = true;
    this.atlas = tex;

    // ---- shared lighting uniforms
    this.U = {
      uSkyAmb: { value: new THREE.Color(0.5, 0.52, 0.58) },
      uTorch: { value: new THREE.Color(1.0, 0.7, 0.4) },
      uHand: { value: new THREE.Vector4(0, -999, 0, 0) },
      uMinLight: { value: 0.025 },
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunCol: { value: new THREE.Color(1, 1, 1) },
      uFogColor: { value: new THREE.Color() },
      uFogNear: { value: 40 },
      uFogFar: { value: 70 },
      uRich: { value: 0 },                       // Shaders mode
      uMoon: { value: 0 },
      uNightSky: { value: new THREE.Color(...NIGHT_SKY) },
      uUnder: { value: 0 },
      uWet: { value: 0 },                        // overcast: rain and storms (weather.js)
      uBolt: { value: 0 },                      // lightning
      uRelief: { value: 0 },                     // the Relief texture pack: raised and lowered pixels
      uReliefAmt: { value: 2.6 },
      uHeight: { value: null },                  // its height map
      uTiles: { value: null },                   // the atlas as a texture array, a tile a layer (the chunks' blocks: tileArray)
      // Shaders' looks (looks.js): x coloured light, y water's depth and caustics, z glowing blocks, w wet ground;
      // x mist, y the night sky, z puddles, w the grade
      uLooks: { value: new THREE.Vector4(0, 0, 0, 0) },
      uLooks2: { value: new THREE.Vector4(0, 0, 0, 0) },
      uGroundWet: { value: 0 },
      uMist: { value: new THREE.Vector4(0, 66, 9, 1) },          // amount, height, how fast it thins above, open sky
      uMistCol: { value: new THREE.Color(0.6, 0.65, 0.7) },
      uSway: { value: new THREE.Vector4(0, 1, 0, 0) },          // the sway's clock, swing and lean downwind (looks.js windSway)
      uWind: { value: new THREE.Vector3(1, 0, 0) },             // its direction (x, z) and strength 0..1
    };
    this.rich = false;
    this.post = null;
    this.reflRT = null;
    this.mirrorCam = new THREE.PerspectiveCamera(90, 320 / 225, 0.05, 1200);
    this.mirrorCam.rotation.order = 'YXZ';
    this.clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(WATER_PLANE - 0.15));
    this.frustum = new THREE.Frustum();
    this.tmpM = new THREE.Matrix4();
    this.grading = { exposure: 1.0, bloom: 0.28, rayAmt: 0.5, rayCol: new THREE.Color(), lift: new THREE.Color(), gain: new THREE.Color(1, 1, 1), sat: 1.1, sunUV: null };
    this.sunUV = new THREE.Vector2();

    this.U.uTiles.value = this.tileArray(this.packs.classic);
    this.worldMat = this.litMaterial(new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5 }), { world: true });
    this.waterMat = this.makeWaterMaterial();

    // ---- sun / moon light with shadows
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -36; sc.right = 36; sc.top = 36; sc.bottom = -36; sc.near = 1; sc.far = 260;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.05;
    scene.add(sun, sun.target);
    this.sun = sun;

    // ---- sky, clouds, fog
    scene.fog = new THREE.Fog(0xbfe0f5, 40, 70);
    this.sky = this.makeSky();
    scene.add(this.sky);
    this.clouds = this.makeClouds();
    scene.add(this.clouds);

    // ---- world meshes
    this.chunkMeshes = new Map();
    this.chunkFlames = new Map();        // chunk key -> where its torches burn
    this.makeFlames();
    this.makeHearts();
    // (in the meshes' own packed units: mesh.js POS_SCALE, POS_OFF)
    this.chunkSphere = new THREE.Sphere(new THREE.Vector3((CHUNK / 2 + POS_OFF) * POS_SCALE, (HEIGHT / 2 + POS_OFF) * POS_SCALE, (CHUNK / 2 + POS_OFF) * POS_SCALE), Math.hypot(CHUNK / 2, HEIGHT / 2, CHUNK / 2) * POS_SCALE);
    this.worldDepthMat = this.tileDepthMaterial();
    sun.shadow.camera.layers.enable(CULL_LAYER);      // chunks culled from view still cast shadows (visibility.js)
    this.mirrorCam.layers.enable(CULL_LAYER);

    // ---- selection outline and mining cracks
    this.outline = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x101010, transparent: true, opacity: 0.55 }));
    this.outline.visible = false;
    scene.add(this.outline);
    const crackGeo = new THREE.BoxGeometry(1.004, 1.004, 1.004);
    this.crackUV0 = crackGeo.attributes.uv.array.slice();
    this.crack = new THREE.Mesh(crackGeo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, opacity: 0.85 }));
    this.crack.visible = false;
    this.crackStage = -1;
    scene.add(this.crack);

    // ---- creatures, spit, particles
    this.mobMeshes = new Map();
    this.spitMat = new THREE.MeshBasicMaterial({ color: 0x8cffb0 });
    this.spitGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
    this.spitMeshes = new Map();
    // eggs lying about or flying: small, lit like the creatures
    this.bitMat = null;
    this.bitMeshes = new Map();
    this.makeParticles();

    // ---- held item
    this.hand = new THREE.Group();
    camera.add(this.hand);
    this.handItem = -1;
    this.handLight = new THREE.Vector4(1, 0, 1, 0);
    this.handMats = [];
    this.swing = 0;
  }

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
          ${world ? 'attribute vec4 lightData; attribute float tileData; varying float vTile; varying vec2 vLamp; varying float vMark; uniform vec4 uSway; uniform vec3 uWind;' : 'uniform vec4 uLight;'}
          uniform float uTime;
          varying vec4 vLight; varying vec3 vWorldP; varying vec3 vWN;`)
        .replace('#include <uv_vertex>', `#include <uv_vertex>
          ${world ? TILE_UV_VERT : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          ${world ? `vLight = lightData;
          // the 4th light byte: how much it sways, or under 6 a mark for the looks (mesh.js MARK: 3..5)
          float mk = lightData.w * 255.0;
          vMark = mk > 2.5 && mk < 5.5 ? mk : 0.0;
          float lc = floor(tileData / ${(1 << LAMP_BITS).toFixed(1)}); vLamp = vec2(mod(lc, 11.0), floor(lc / 11.0));
          if (mk > 5.5) {
            // sway: gentle in still air; in a wind (Shaders) a little faster but bending farther, and leaning
            // downwind, deeper in the gusts (uSway: its clock, swing and lean, looks.js; in blocks: the chunk's own
            // units are POS_SCALE to a block, mesh.js)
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
          ${world ? `uniform float uRelief; uniform float uReliefAmt; uniform sampler2D uHeight; varying vec2 vLamp; varying float vMark; ${TILE_UV_HEAD}` : ''}
          ${SKY_GLSL}
          ${world ? LAMP_GLSL + LOOKS_GLSL : ''}`)
        .replace('#include <map_fragment>', world ? TILE_UV_GLSL + TILE_UV_ATLAS : '#include <map_fragment>')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          ${world ? RELIEF_GLSL : ''}`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          float skyL = vLight.x, blkL = vLight.y;
          float ao = mix(0.38, 1.0, vLight.z);
          vec3 wn = normalize(vWN);
          float face = wn.y > 0.5 ? 1.0 : wn.y < -0.5 ? 0.55 : abs(wn.x) > 0.5 ? 0.74 : 0.86;
          reflectedLight.directDiffuse *= smoothstep(0.4, 0.95, skyL) * mix(0.6, 1.0, vLight.z);
          float hd = length(vWorldP - uHand.xyz);
          float handL = uHand.w * clamp(1.0 - hd / 11.0, 0.0, 1.0);
          float torchL = max(pow(blkL, 1.7), handL * handL);
          if (uRich > 0.5) torchL = max(pow(blkL, 2.6) * 1.9, handL * handL * 1.5);   // warm pools that fall off
          vec3 torchC = uTorch * torchL;
          ${world ? `// Shaders: each light its own colour (lamps.js), the torch in your hand still a torch's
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
            ${world ? `if (vLight.w * 255.0 > 5.5) {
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
              // mist lying in the low ground (looks.js): thick below its height, thinning above, more with distance,
              // only out under the sky (none in caves or under roofs, and none while you are underground: uMist.w)
              float mh = exp(-max(vWorldP.y - uMist.y, 0.0) / uMist.z) * smoothstep(0.25, 0.7, vLight.x) * uMist.w;
              gl_FragColor.rgb = mix(gl_FragColor.rgb, uMistCol, clamp(uMist.x * mh * (1.0 - exp(-length(vWorldP - cameraPosition) * 0.015)), 0.0, 0.45));
            }
          #endif`);
    };
    mat.customProgramCacheKey = () => (world ? 'cm-world' : 'cm-obj');
    return mat;
  }

  // A texture pack's atlas as a texture array, one tile a layer (the chunks' blocks read it: TILE_UV_GLSL), its
  // rows bottom up (v up), with mipmaps of each tile on its own. Made once a pack.
  tileArray(p) {
    if (p.tiles) return p.tiles;
    const T = this.T, c = p.canvas, n = c.width / 16;
    const src = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, data = new Uint8Array(n * n * 4 * 256);
    for (let t = 0; t < 256; t++) {
      const tx = (t % 16) * n, ty = Math.floor(t / 16) * n;
      for (let r = 0; r < n; r++) {
        const from = ((ty + n - 1 - r) * c.width + tx) * 4;
        data.set(src.subarray(from, from + n * 4), ((t * n + r) * n) * 4);
      }
    }
    const tex = new T.DataArrayTexture(data, n, n, 256);
    tex.colorSpace = T.SRGBColorSpace;
    tex.magFilter = T.NearestFilter;
    tex.minFilter = T.NearestMipmapLinearFilter;
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    p.tiles = tex;
    return tex;
  }

  // The chunks' shadows: the depth material reads their tiles the same way (leaves' holes let the sun through)
  tileDepthMaterial() {
    const T = this.T;
    const mat = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: this.atlas, alphaTest: 0.5 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTiles = this.U.uTiles;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float tileData; varying float vTile;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\n${TILE_UV_VERT}`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\n${TILE_UV_HEAD}`)
        .replace('#include <map_fragment>', TILE_UV_GLSL);
    };
    mat.customProgramCacheKey = () => 'cm-world-depth';
    return mat;
  }

  makeWaterMaterial() {
    const T = this.T;
    const tu = (WATER_TILE % 16) / 16, tv = 1 - (Math.floor(WATER_TILE / 16) + 1) / 16;
    this.waterU = { uRefl: { value: null }, uReflOn: { value: 0 }, uReflVP: { value: new T.Matrix4() }, uPlaneY: { value: WATER_PLANE } };
    return new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide,
      uniforms: { ...this.U, ...this.waterU, map: { value: this.atlas }, uTile: { value: new T.Vector2(tu, tv) } },
      vertexShader: `
        attribute vec4 lightData;
        uniform float uTime;
        varying vec4 vLight; varying vec3 vWorldP; varying vec3 vN; varying float vDist;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          if (lightData.w > 0.0) wp.y += (sin(uTime * 1.8 + wp.x * 0.9) + cos(uTime * 1.4 + wp.z * 1.1)) * 0.025 - 0.05;
          vWorldP = wp.xyz; vLight = lightData; vN = normal;
          vec4 mv = viewMatrix * wp;
          vDist = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D map; uniform vec2 uTile; uniform float uTime;
        uniform vec3 uSkyAmb; uniform vec3 uTorch; uniform float uMinLight; uniform vec3 uSunDir; uniform vec3 uSunCol;
        uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar;
        uniform float uRich; uniform float uUnder; uniform sampler2D uRefl; uniform float uReflOn; uniform mat4 uReflVP; uniform float uPlaneY;
        uniform vec4 uLooks; uniform vec4 uMist; uniform vec3 uMistCol;
        varying vec4 vLight; varying vec3 vWorldP; varying vec3 vN; varying float vDist;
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
          return normalize(vec3(-g.x, 1.0, -g.y));
        }
        void main() {
          vec2 p = abs(vN.y) > 0.5 ? vWorldP.xz : vec2(vWorldP.x + vWorldP.z, vWorldP.y);
          vec2 uv = uTile + fract(p * 0.25 + vec2(uTime * 0.03, uTime * 0.017)) / 16.0;
          vec3 base = texture2D(map, uv).rgb;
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
            // the looks (looks.js): shallow water clear and green-blue over its floor, deep water dark (mesh.js keeps
            // how deep it is under each corner of the surface)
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
              // foam along the shore, in blocky flecks that come and go with the waves (water a block deep all over has none)
              float edge = (1.0 - smoothstep(0.2, 0.95, dep)) * step(0.5, vN.y);
              vec2 cell = floor(vWorldP.xz * 8.0);
              float fo = step(1.0 - edge * (0.55 + 0.25 * sin(uTime * 1.7 + dot(cell, vec2(0.37, 0.21)))), wh(cell + floor(uTime * 1.5 + wh(cell) * 3.0)));
              col = mix(col, (uSkyAmb * sky * 1.6 + uSunCol * 0.6 * sky + uTorch * pow(blk, 1.7) + uMinLight) * 0.95, fo * 0.85);
              a = max(a, fo * 0.92);
            }
            float f = smoothstep(uFogNear, uFogFar, vDist);
            vec3 fc = uUnder > 0.5 ? uFogColor : skyCol(normalize(vec3(-v.x, max(-v.y, 0.0) * 0.35 + 0.015, -v.z)), s);
            col = mix(col, fc, f);
            if (uMist.x > 0.001) col = mix(col, uMistCol, clamp(uMist.x * uMist.w * smoothstep(0.25, 0.7, sky) * exp(-max(vWorldP.y - uMist.y, 0.0) / uMist.z) * (1.0 - exp(-vDist * 0.015)), 0.0, 0.45));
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
  }

  makeSky() {
    const T = this.T;
    const mat = new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false,
      uniforms: { uTop: { value: new T.Color() }, uHorizon: { value: new T.Color() }, uSunDir: this.U.uSunDir, uGlow: { value: new T.Color() }, uNight: { value: 0 }, uTime: this.U.uTime,
        uRich: this.U.uRich, uMoon: this.U.uMoon, uNightSky: this.U.uNightSky, uWet: this.U.uWet, uBolt: this.U.uBolt,
        uLooks2: this.U.uLooks2, uPhase: { value: 0 }, uStarRot: { value: 0 } },      // Shaders' night sky (looks.js)
      vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uGlow; uniform float uNight; uniform float uTime;
        uniform float uRich; uniform vec4 uLooks2; uniform float uPhase; uniform float uStarRot;
        varying vec3 vDir;
        ${SKY_GLSL}
        float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
        float cfbm(vec2 p) { float a = 0.5, v = 0.0; for (int i = 0; i < 5; i++) { v += vn(p) * a; p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }
        void main() {
          vec3 d = normalize(vDir);
          if (uRich > 0.5) {
            vec3 s = normalize(uSunDir);
            vec3 col = skyCol(normalize(vec3(d.x, max(d.y, 0.0) * (1.0 - 0.0) + 0.015, d.z)), s);
            if (d.y < 0.0) col *= mix(1.0, 0.3, min(1.0, -d.y * 5.0));
            float ds = dot(d, s), dm = dot(d, -s);
            bool looks = uLooks2.y > 0.5;
            // the moon's phase (looks.js): the disc lit from the side as the days go round, a faint earthshine on the rest
            float moonLit = 1.0;
            if (looks && dm > 0.99) {
              vec3 md = -s, rt = normalize(cross(md, abs(md.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0))), upv = cross(rt, md);
              vec2 q = vec2(dot(d, rt), dot(d, upv)) / 0.0566;
              vec3 N = vec3(q, sqrt(max(0.0, 1.0 - dot(q, q))));
              float ph = uPhase * 6.2831853;
              moonLit = 0.06 + 0.94 * smoothstep(-0.06, 0.06, dot(N, vec3(sin(ph), 0.0, cos(ph))));
            }
            float moonHalo = looks ? 0.3 + 0.7 * pow(cos(uPhase * 3.14159), 2.0) : 1.0;
            // the sun, as bright as the sun (it blooms), coloured by the air it shines through
            vec3 st = sunTransmit(s.y);
            col += st * 80.0 * smoothstep(0.9984, 0.9988, ds) * step(0.0, d.y + 0.01) * (1.0 - uWet);
            col += st * (pow(max(ds, 0.0), 400.0) * 1.8 + pow(max(ds, 0.0), 40.0) * 0.15) * step(-0.05, s.y);
            col += vec3(0.8, 0.86, 1.0) * 3.0 * smoothstep(0.9982, 0.9986, dm) * (0.1 + 0.9 * uNight) * moonLit;
            col += vec3(0.35, 0.45, 0.7) * (pow(max(dm, 0.0), 300.0) * 0.5 + pow(max(dm, 0.0), 30.0) * 0.03) * uNight * moonHalo;
            // soft clouds on a layer high above, lit by the sun's colour (gold at sunset),
            // brightest toward the sun (silver linings), grey-blue at night
            if (d.y > 0.0 && uWet > 0.001) {
              vec2 cp = d.xz / (d.y + 0.06) * 1.6 + vec2(uTime * 0.012, uTime * 0.004);
              float n = cfbm(cp) * 0.75 + cfbm(cp * 2.7 + 3.1) * 0.25;
              float cov = (0.75 + 0.25 * n) * uWet;     // blocky clouds are their own mesh: this is rain's overcast
              float fade = smoothstep(0.0, 0.12, d.y);
              vec3 amb = atmos(vec3(0.0, 1.0, 0.0), s) * 2.2 + uNightSky * 4.0 + atmos(vec3(0.0, 1.0, 0.0), -s) * uMoon * 40.0;
              vec3 lit = st * clamp(s.y * 4.0 + 0.35, 0.0, 1.0) * (0.9 + 5.0 * pow(max(ds, 0.0), 10.0)) * 1.6;
              vec3 cc = (amb + lit * (1.0 - cov * 0.45)) * mix(1.0, 0.7, cov);
              cc = mix(cc, vec3(dot(cc, vec3(0.3, 0.55, 0.15))) * vec3(0.3, 0.32, 0.37) + vec3(0.55, 0.6, 0.75) * uBolt, uWet * 0.9);   // rain clouds: dark grey
              col = mix(col, cc, cov * fade * 0.92);
            }
            if (uNight > 0.01 && d.y > 0.0 && uWet < 0.5) {
              // with the looks the stars turn round the pole star through the night, twinkle more near the horizon, and
              // the Milky Way crosses them
              vec3 dr = d;
              if (looks) {
                vec3 P = normalize(vec3(0.0, 0.75, -0.66));
                float ca = cos(uStarRot), sa = sin(uStarRot);
                dr = d * ca + cross(P, d) * sa + P * dot(P, d) * (1.0 - ca);
              }
              vec3 cell = floor(dr * 220.0);
              float st = hash(cell);
              float tw = looks ? 0.6 + 0.4 * sin(uTime * (2.0 + st * 6.0) + st * 100.0) * (0.5 + 0.5 * (1.0 - smoothstep(0.0, 0.5, d.y))) : 0.7 + 0.6 * sin(uTime * 2.0 + st * 100.0);
              if (st > 0.997) col += vec3(0.8, 0.86, 1.0) * uNight * tw * smoothstep(0.0, 0.3, d.y) * (st - 0.997) * 900.0 * 0.4;
              if (looks) {
                float clear = (1.0 - uWet) * smoothstep(0.0, 0.25, d.y) * uNight;
                float faint = hash(floor(dr * 480.0));
                if (faint > 0.994) col += vec3(0.75, 0.8, 1.0) * (faint - 0.994) * 30.0 * clear * tw;
                vec3 Nm = normalize(vec3(0.35, 0.42, 0.84));
                float b = dot(dr, Nm);
                vec2 mp = vec2(atan(dr.z, dr.x) * 4.0, b * 10.0);
                float band = exp(-b * b * 22.0) * (0.45 + 0.9 * cfbm(mp * 1.3)) * (1.0 - 0.75 * smoothstep(0.5, 0.68, cfbm(mp * 2.6 + 7.0)) * exp(-b * b * 120.0));
                col += vec3(0.5, 0.56, 0.78) * band * 0.022 * clear * (1.0 - 0.7 * moonHalo * smoothstep(0.0, 0.5, -s.y));
              }
            }
            gl_FragColor = vec4(col, 1.0);
            return;
          }
          float up = max(d.y, 0.0);
          vec3 col = mix(uHorizon, uTop, pow(up, 0.55));
          if (d.y < 0.0) col = mix(uHorizon, uHorizon * 0.55, min(1.0, -d.y * 3.0));
          vec3 s = normalize(uSunDir);
          float ds = dot(d, s);
          col += uGlow * pow(max(ds, 0.0), 6.0) * 0.55 + uGlow * pow(max(ds, 0.0), 60.0) * 0.6;
          // sun and moon
          col = mix(col, vec3(1.0, 0.96, 0.84) * 1.6, smoothstep(0.9988, 0.9992, ds));
          float dm = dot(d, -s);
          col = mix(col, vec3(0.85, 0.9, 1.0), smoothstep(0.9993, 0.9996, dm) * (0.25 + 0.75 * uNight));
          // stars
          if (uNight > 0.01 && d.y > 0.0) {
            vec3 cell = floor(d * 180.0);
            float st = hash(cell);
            if (st > 0.9975) col += vec3(0.8, 0.85, 1.0) * uNight * (0.5 + 0.5 * sin(uTime * 2.0 + st * 100.0)) * smoothstep(0.0, 0.25, d.y);
          }
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const m = new T.Mesh(new T.SphereGeometry(500, 32, 16), mat);
    m.renderOrder = -10;
    m.frustumCulled = false;
    return m;
  }

  // Blocky clouds: flat slabs of chunky cells, drifting slowly. One pattern tile of CELLS x CELLS
  // cells, drawn as 3 x 3 copies around you; faces between filled cells are left out. Lit in
  // the shader: the colour of the sky's light (gold at sunset, grey in rain), sun-facing sides
  // brighter, bottoms in shade, fading out into the distance.
  makeClouds() {
    const T = this.T, CELLS = 64, SIZE = 12, THICK = 4;
    const cells = new Uint8Array(CELLS * CELLS);
    let seed = 7;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 46; i++) {
      const cx = Math.floor(r() * CELLS), cy = Math.floor(r() * CELLS), w = 2 + Math.floor(r() * 7), h = 2 + Math.floor(r() * 5);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (r() < 0.82) cells[((cy + y) % CELLS) * CELLS + ((cx + x) % CELLS)] = 1;
    }
    const at = (x, z) => cells[((z + CELLS) % CELLS) * CELLS + ((x + CELLS) % CELLS)];
    const pos = [], nor = [];
    const quad = (p, n) => { for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...p[k]); nor.push(...n); } };
    for (let z = 0; z < CELLS; z++) for (let x = 0; x < CELLS; x++) {
      if (!at(x, z)) continue;
      const x0 = x * SIZE, x1 = x0 + SIZE, z0 = z * SIZE, z1 = z0 + SIZE, y0 = 0, y1 = THICK;
      quad([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [0, 1, 0]);
      quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
      if (!at(x + 1, z)) quad([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0]);
      if (!at(x - 1, z)) quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]);
      if (!at(x, z + 1)) quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
      if (!at(x, z - 1)) quad([[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]], [0, 0, -1]);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    geo.boundingSphere = new T.Sphere(new T.Vector3(CELLS * SIZE / 2, 0, CELLS * SIZE / 2), CELLS * SIZE * 0.75);
    const mat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, side: T.DoubleSide,
      uniforms: { uColor: { value: new T.Color(1, 1, 1) }, uGlow: { value: new T.Color(0, 0, 0) }, uSunDir: this.U.uSunDir, uFog: { value: new T.Color() },
        uNear: { value: 120 }, uFar: { value: 260 }, uOpacity: { value: 0.88 } },
      vertexShader: `varying vec3 vN; varying vec3 vW;
        void main() { vN = normal; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform vec3 uColor; uniform vec3 uGlow; uniform vec3 uSunDir; uniform vec3 uFog; uniform float uNear; uniform float uFar; uniform float uOpacity;
        varying vec3 vN; varying vec3 vW;
        void main() {
          vec3 n = normalize(vN);
          float sh = n.y > 0.5 ? 1.0 : n.y < -0.5 ? 0.66 : (abs(n.x) > 0.5 ? 0.86 : 0.78);
          vec3 c = uColor * sh + uGlow * max(dot(n, normalize(uSunDir)), 0.0);
          float d = length(vW.xz - cameraPosition.xz);
          c = mix(c, uFog, smoothstep(uNear * 0.4, uFar, d) * 0.7);
          gl_FragColor = vec4(c, uOpacity * (1.0 - smoothstep(uNear, uFar, d)));
          #include <colorspace_fragment>
        }`,
    });
    const g = new T.Group();
    for (let i = 0; i < 9; i++) { const m = new T.Mesh(geo, mat); m.renderOrder = -5; g.add(m); }
    g.userData = { tile: CELLS * SIZE, mat };
    g.position.y = 116;
    return g;
  }

  // Torch flames: three little glowing cubes on each torch tip (an orange base, a yellow
  // middle, a pale tip), each flickering in size and brightness on its own. Instanced, for
  // the torches near you.
  makeFlames() {
    const T = this.T, MAX = 256;
    this.flames = [[0.15, '#ff7a1a', 0], [0.1, '#ffc23a', 0.09], [0.055, '#fff2b0', 0.165]].map(([size, col, up]) => {
      const m = new T.InstancedMesh(new T.BoxGeometry(size, size, size), new T.MeshBasicMaterial({ color: 0xffffff }), MAX);
      m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
      m.count = 0; m.frustumCulled = false;
      m.userData = { col: new T.Color(col), up, size };
      this.scene.add(m);
      return m;
    });
    this.flameMat = new T.Matrix4(); this.flameCol = new T.Color();
  }

  updateFlames(v) {
    const t = this.U.uTime.value, ex = v.eye.x, ey = v.eye.y, ez = v.eye.z, R2 = 48 * 48;
    const glow = this.rich ? 1.7 : 1;
    let n = 0;
    const [base, mid, tip] = this.flames, M = this.flameMat, C = this.flameCol;
    const put = (mesh, x, y, z, s, k) => {
      M.makeScale(s, s, s).setPosition(x, y, z);
      mesh.setMatrixAt(n, M);
      mesh.setColorAt(n, C.copy(mesh.userData.col).multiplyScalar(k * glow));
    };
    for (const cf of this.chunkFlames.values()) {
      const f = cf.f;
      for (let i = 0; i < f.length && n < 256; i += 3) {
        const x = cf.x + f[i], y = f[i + 1], z = cf.z + f[i + 2];
        if ((x - ex) ** 2 + (y - ey) ** 2 + (z - ez) ** 2 > R2) continue;
        const ph = x * 12.9898 + z * 78.233 + y * 3.1;
        const a = Math.sin(t * 13 + ph), b = Math.sin(t * 21.7 + ph * 1.7), c = Math.sin(t * 7.3 + ph * 0.6);
        put(base, x, y + base.userData.up + base.userData.size * 0.4, z, 1 + a * 0.1, 0.9 + b * 0.1);
        put(mid, x + c * 0.012, y + mid.userData.up + mid.userData.size * 0.4 + a * 0.012, z + b * 0.012, 1 + b * 0.18, 0.95 + a * 0.08);
        put(tip, x + b * 0.02, y + tip.userData.up + tip.userData.size * 0.4 + (c * 0.5 + 0.5) * 0.04, z + a * 0.02, 0.6 + (a * 0.5 + 0.5) * 0.6, 1);
        n++;
      }
    }
    for (const m of this.flames) {
      m.count = n;
      if (n) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    }
  }

  // Hearts: little blocky hearts that float up and fade (fed, in love, a baby born).
  makeHearts() {
    const T = this.T, MAX = 96;
    const c = new OffscreenCanvas(8, 8), g = c.getContext('2d');
    const rows = ['.##..##.', '########', '########', '########', '.######.', '..####..', '...##...', '........'];
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') { g.fillStyle = (x + y) % 5 === 1 && y < 3 ? '#ff9ab4' : '#e8305a'; g.fillRect(x, y, 1, 1); } }));
    const tex = new T.CanvasTexture(c);
    tex.magFilter = T.NearestFilter; tex.minFilter = T.NearestFilter; tex.colorSpace = T.SRGBColorSpace;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(MAX * 3), 3));
    const pts = new T.Points(geo, new T.PointsMaterial({ size: 0.4, map: tex, transparent: true, alphaTest: 0.5, depthWrite: false }));
    pts.frustumCulled = false;
    this.scene.add(pts);
    this.heartPts = { list: [], max: MAX, geo };
  }
  hearts(x, y, z, n = 3) {
    const H = this.heartPts;
    for (let i = 0; i < n; i++) {
      if (H.list.length >= H.max) H.list.shift();
      H.list.push({ x: x + (Math.random() - 0.5) * 0.5, y: y + Math.random() * 0.2, z: z + (Math.random() - 0.5) * 0.5, life: 1.3 + Math.random() * 0.5, ph: Math.random() * 6 });
    }
  }
  updateHearts(dt) {
    const H = this.heartPts, a = H.geo.attributes.position.array;
    H.list = H.list.filter((h) => (h.life -= dt) > 0);
    H.list.forEach((h, i) => {
      h.y += dt * 0.7;
      a[i * 3] = h.x + Math.sin(h.life * 4 + h.ph) * 0.06; a[i * 3 + 1] = h.y; a[i * 3 + 2] = h.z;
    });
    H.geo.setDrawRange(0, H.list.length);
    H.geo.attributes.position.needsUpdate = true;
  }

  makeParticles() {
    const T = this.T;
    const MAX = 300;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(MAX * 3), 3));
    g.setAttribute('color', new T.BufferAttribute(new Float32Array(MAX * 3), 3));
    this.parts = { list: [], max: MAX, geo: g };
    const pts = new T.Points(g, new T.PointsMaterial({ size: 0.09, vertexColors: true }));
    pts.frustumCulled = false;
    this.scene.add(pts);
  }

  // ------------------------------------------------------------ chunks
  setChunk(c, data) {
    this.shadowGen = (this.shadowGen || 0) + 1;   // the shadow map is drawn again (frame)
    const T = this.T;
    this.removeChunk(c);
    const meshes = {};
    const build = (m, mat, cast) => {
      if (!m.index.length) return null;
      const g = new T.BufferGeometry();
      // packed small (mesh.js Buf): positions and uvs in 256ths, the mesh scaled back
      g.setAttribute('position', new T.BufferAttribute(m.pos, 3));
      g.setAttribute('uv', new T.BufferAttribute(m.uv, 2));
      g.setAttribute('tileData', new T.BufferAttribute(m.tile, 1));
      g.setAttribute('normal', new T.BufferAttribute(m.normal, 3, true));
      g.setAttribute('lightData', new T.BufferAttribute(m.light, 4, true));
      g.setIndex(new T.BufferAttribute(m.index, 1));
      g.boundingSphere = this.chunkSphere;
      const mesh = new T.Mesh(g, mat);
      mesh.position.set(c.cx * CHUNK - POS_OFF, -POS_OFF, c.cz * CHUNK - POS_OFF);
      mesh.scale.setScalar(1 / POS_SCALE);
      mesh.castShadow = cast; mesh.receiveShadow = cast;
      if (cast) mesh.customDepthMaterial = this.worldDepthMat;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.scene.add(mesh);
      return mesh;
    };
    meshes.solid = build(data.solid, this.worldMat, true);
    meshes.water = build(data.water, this.waterMat, false);
    this.chunkMeshes.set(c.key, meshes);
    this.sectionsOf(c, meshes, data);               // cave culling (visibility.js)
    this.farland?.chunk(c, true);                    // the distant land isn't drawn where this is (farland.js)
    if (data.flames?.length) this.chunkFlames.set(c.key, { x: c.cx * CHUNK, z: c.cz * CHUNK, f: data.flames });
    this.grassChunk(c, data.tufts);                  // where grass and flowers grow near you (tufts.js)
  }

  removeChunk(c) {
    this.chunkFlames.delete(c.key);
    this.grassChunk(c, null);
    const m = this.chunkMeshes.get(c.key);
    if (!m) return;
    this.sectionsGone(c);
    this.shadowGen = (this.shadowGen || 0) + 1;
    this.farland?.chunk(c, false);
    for (const mesh of [m.solid, m.water]) if (mesh) { this.scene.remove(mesh); mesh.geometry.dispose(); }
    this.chunkMeshes.delete(c.key);
  }

  // What moves that casts a shadow in the shadow box (creatures, loose items), as a number that changes when
  // any of them moves (frame() redraws the shadow map only then)
  castersKey(px, pz) {
    let h = 0;
    const add = (o) => { if (!o.visible) return false; const p = o.position; if (Math.abs(p.x - px) > 40 || Math.abs(p.z - pz) > 40) return false;
      h = (h * 31 + Math.round(p.x * 32) * 7 + Math.round(p.y * 32) * 13 + Math.round(p.z * 32) * 17 + Math.round(o.rotation.y * 64)) | 0; return true; };
    for (const g of this.mobMeshes.values()) if (add(g)) {
      h = (h * 31 + Math.round(g.scale.x * 64)) | 0;
      g.traverse((c) => { if (c !== g) h = (h * 31 + Math.round(c.rotation.x * 64) + (c.visible ? 1 : 0)) | 0; });
    }
    // loose items bob and spin all the time: only where they lie counts (their small shadows turn with the
    // next redraw), else one dropped item would redraw the shadows every frame
    for (const m of this.bitMeshes?.values() || []) {
      const p = m.position;
      if (m.visible && Math.abs(p.x - px) <= 40 && Math.abs(p.z - pz) <= 40) h = (h * 31 + Math.floor(p.x * 4) * 7 + Math.floor(p.z * 4) * 17) | 0;
    }
    return h;
  }

  setShadows(on) {
    this.shadowDirty = true;
    this.renderer.shadowMap.enabled = on;
    this.sun.castShadow = on;
    this.worldMat.needsUpdate = true;
    for (const m of this.handMats) m.needsUpdate = true;
    for (const g of this.mobMeshes.values()) g.userData.mat.needsUpdate = true;
  }

  // ------------------------------------------------------------ creatures
  mobMesh(m) {
    let g = this.mobMeshes.get(m.id);
    if (g && (g.userData.color ?? 0) === (m.color || 0)) return g;
    if (g) { this.scene.remove(g); this.mobMeshes.delete(m.id); }   // a sheep was dyed: build it again
    const T = this.T;
    const t = MOBS[m.type];
    g = new T.Group();
    const mat = this.litMaterial(new T.MeshLambertMaterial({ vertexColors: true }));
    g.userData = { mat, limbs: [], color: m.color || 0 };
    // the head and what's on it turn into one group, so a baby's head can be big and cute
    const hp = t.model.find((p) => p[0] === 'head');
    let head = null;
    if (hp && !t.hostile && !t.figure) { head = new T.Group(); head.position.set(hp[4], hp[5], hp[6]); g.add(head); g.userData.head = head; }
    for (const [name, w, h, d, x, y, z, col, kind] of t.model) {
      const geo = new T.BoxGeometry(w, h, d);
      const c = new T.Color(kind === 'wool' ? COLORS[m.color || 0][2] : col);
      const cols = [];
      for (let i = 0; i < geo.attributes.position.count; i++) {
        const k = 0.92 + ((i * 7919) % 13) / 100;
        cols.push(c.r * k, c.g * k, c.b * k);
      }
      geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      const glow = kind === 'eye';
      const mesh = new T.Mesh(geo, glow ? new T.MeshBasicMaterial({ color: col }) : mat);
      mesh.castShadow = !glow;
      if (kind === 'leg' || kind === 'leg2' || kind === 'arm' || kind === 'arm2') {
        const pivot = new T.Group();
        pivot.position.set(x, y + h / 2, z);
        mesh.position.set(0, -h / 2, 0);
        pivot.add(mesh);
        g.add(pivot);
        g.userData.limbs.push([pivot, kind.endsWith('2') ? -1 : 1, kind.startsWith('arm')]);
      } else if (head && HEAD_PARTS.has(name)) {
        mesh.position.set(x - hp[4], y - hp[5], z - hp[6]);
        head.add(mesh);
        if (kind === 'saddle') (g.userData.gear ||= []).push(mesh);
        if (kind === 'wool') (g.userData.wool ||= []).push(mesh);
      } else {
        mesh.position.set(x, y, z);
        g.add(mesh);
        if (kind === 'saddle') (g.userData.gear ||= []).push(mesh);   // shown once saddled / tame
        if (kind === 'wool') (g.userData.wool ||= []).push(mesh);     // gone while shorn
      }
    }
    this.scene.add(g);
    this.mobMeshes.set(m.id, g);
    return g;
  }

  // ------------------------------------------------------------ item models
  // A block item is a little textured cube (atlas material); any other item is its picture
  // given depth, one little box per opaque pixel (vertex colours). New geometry each call.
  itemGeo(id) {
    const T = this.T;
    const b = id >= 0 && id < 128 ? BLOCKS[id] : null;
    if (b && ['cube', 'cutout', 'slab', 'cactus', 'bed'].includes(b.shape)) {
      const geo = new T.BoxGeometry(0.17, 0.17, 0.17);
      const uv = geo.attributes.uv;
      // BoxGeometry face order: +x, -x, +y, -y, +z, -z
      const tiles = [b.side, b.side, b.top, b.bottom, b.side, b.side];
      for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
        const i = f * 4 + k, t = tiles[f];
        uv.setXY(i, ((t % 16) + uv.getX(i)) / 16, 1 - (Math.floor(t / 16) + 1 - uv.getY(i)) / 16);
      }
      geo.userData.atlas = true;
      return geo;
    }
    const t = b ? b.icon ?? b.side : ITEMS[id].icon;
    const px = tilePixels(this.atlasCanvas, t);
    const pos = [], cols = [], idx = [];
    const s = 0.0135;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const i = (y * 16 + x) * 4;
      if (px[i + 3] < 128) continue;
      const c = new T.Color(`rgb(${px[i]},${px[i + 1]},${px[i + 2]})`);
      const bx = new T.BoxGeometry(s, s, s);
      const base = pos.length / 3;
      const p = bx.attributes.position;
      for (let v = 0; v < p.count; v++) { pos.push(p.getX(v) + (x - 8) * s, p.getY(v) + (8 - y) * s, p.getZ(v)); cols.push(c.r, c.g, c.b); }
      for (const k of bx.index.array) idx.push(base + k);
      bx.dispose();
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  // ------------------------------------------------------------ held item
  setHandItem(id) {
    if (id === this.handItem) return;
    this.handItem = id;
    const T = this.T;
    for (const c of [...this.hand.children]) { this.hand.remove(c); c.geometry?.dispose(); }
    let mesh;
    const mat = this.litMaterial(new T.MeshLambertMaterial({ map: this.atlas, alphaTest: 0.5, vertexColors: false }));
    const vmat = this.litMaterial(new T.MeshLambertMaterial({ vertexColors: true }));
    this.handMats = [mat, vmat];
    // Drawn last, over a cleared depth buffer, so the hand never sinks into walls.
    for (const m of this.handMats) m.transparent = true;
    const b = id >= 0 && id < 128 ? BLOCKS[id] : null;
    const cube = b && ['cube', 'cutout', 'slab', 'cactus', 'bed'].includes(b.shape);
    if (id < 0 || id == null) {
      // a bare arm
      const geo = new T.BoxGeometry(0.14, 0.14, 0.5);
      const cols = [];
      for (let i = 0; i < geo.attributes.position.count; i++) cols.push(0.86, 0.66, 0.5);
      geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      mesh = new T.Mesh(geo, vmat);
      mesh.position.set(0.3, -0.28, -0.35);
      mesh.rotation.set(0.25, -0.2, 0);
    } else if (cube) {
      mesh = new T.Mesh(this.itemGeo(id), mat);
      mesh.position.set(0.3, -0.26, -0.45);
      mesh.rotation.set(0.15, 0.7, 0);
    } else {
      mesh = new T.Mesh(this.itemGeo(id), vmat);
      mesh.position.set(0.3, -0.24, -0.42);
      mesh.rotation.set(0.1, -1.25, 0.25);
    }
    mesh.renderOrder = 999;
    mesh.onBeforeRender = (r) => r.clearDepth();
    this.hand.add(mesh);
  }

  // ------------------------------------------------------------ particles
  burst(x, y, z, tileIdx, n = 14, speed = 3) {
    const c = this.tileAvg[tileIdx] || [128, 128, 128];
    for (let i = 0; i < n; i++) {
      if (this.parts.list.length >= this.parts.max) this.parts.list.shift();
      const k = 0.75 + Math.random() * 0.4;
      this.parts.list.push({ x: x + Math.random() - 0.5, y: y + Math.random() - 0.5, z: z + Math.random() - 0.5,
        vx: (Math.random() - 0.5) * speed, vy: Math.random() * speed, vz: (Math.random() - 0.5) * speed, life: 0.5 + Math.random() * 0.5,
        r: Math.min(1, c[0] / 255 * k), g: Math.min(1, c[1] / 255 * k), b: Math.min(1, c[2] / 255 * k) });
    }
  }

  // The 3D view's shape (the kit's k.view, in game pixels): the 320 x 225 game screen, or on a computer the whole
  // window round it. The crosshair stays where the HUD draws it (160, 132.5), and the world keeps its size against
  // the HUD: the frame is widened, never stretched.
  fitView(view) {
    const w = view?.w || 320, h = view?.h || 225, y = view?.y || 0, key = `${w},${h},${y}`;
    if (key === this.viewKey) return;
    this.viewKey = key;
    const fullH = 2 * (132.5 - y);
    this.fovK = fullH / 265;
    const cam = this.camera;
    cam.aspect = w / fullH;
    cam.setViewOffset(w, fullH, 0, 0, w, h);
    cam.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ every frame
  // v: { player, eye, yaw, pitch, time (0..1), daylight, sunDir, mobs, spits, target, crack, hand, handTorch, underwater, viewDist, bob, fov, dt }
  frame(v, world) {
    const T = this.T, cam = this.camera, U = this.U;
    if (this.looksOverride) v.looks = { ...v.looks, ...this.looksOverride };     // (the tests: dawn mist, wet ground... now)
    this.lastView = v;
    this.skyOpenAt(v, world);                             // under open sky or underground: rain's fog and the mist (looks.js)
    U.uTime.value += v.dt;
    cam.position.set(v.eye.x, v.eye.y, v.eye.z);
    cam.rotation.set(v.pitch, v.yaw, v.roll || 0);
    this.fitView(v.view);
    const fov = this.fovK === 1 ? v.fov : 2 * Math.atan(Math.tan(v.fov * Math.PI / 360) * this.fovK) * 180 / Math.PI;
    if (Math.abs(cam.fov - fov) > 0.1) { cam.fov += (fov - cam.fov) * Math.min(1, v.dt * 10); cam.updateProjectionMatrix(); }
    // cave culling (visibility.js): searched again only if the camera got into another section, chunks came or
    // went, or the view turned past its margin
    if (this.secInfo) this.cullSections(v.eye.x, v.eye.y, v.eye.z, v.yaw, v.pitch);

    // ---- sky colours
    const e = v.sunDir.y;
    const day = v.daylight;
    const sunset = Math.max(0, 1 - Math.abs(e) / 0.3) * (e > -0.2 ? 1 : 0);
    const mixc = (a, b, t) => new T.Color(a).lerp(new T.Color(b), t);
    const top = mixc('#060a18', '#4f97e0', day).lerp(new T.Color('#5a6aa8'), sunset * 0.35);
    const hor = mixc('#0d1326', '#b9dcf2', day).lerp(new T.Color('#f2905a'), sunset * 0.65);
    this.sky.material.uniforms.uTop.value.copy(top);
    this.sky.material.uniforms.uHorizon.value.copy(hor);
    this.sky.material.uniforms.uGlow.value.copy(mixc('#ffffff', '#ff8a3a', sunset)).multiplyScalar(Math.max(0, Math.min(1, e * 4 + 0.6)));
    this.sky.material.uniforms.uNight.value = Math.max(0, 1 - day * 1.6);
    U.uSunDir.value.copy(v.sunDir);
    this.sky.position.copy(cam.position);

    let fogCol = hor.clone(), fogNear = v.viewDist * 0.62, fogFar = v.viewDist;
    if (v.underwater) { fogCol = new T.Color('#1a4f8a').multiplyScalar(0.3 + 0.7 * day); fogNear = 0.5; fogFar = 14; }
    this.scene.fog.color.copy(fogCol);
    this.scene.fog.near = fogNear; this.scene.fog.far = fogFar;
    U.uFogColor.value.copy(fogCol); U.uFogNear.value = fogNear; U.uFogFar.value = fogFar;
    this.renderer.setClearColor(fogCol);

    // ---- light
    const amb = mixc('#0a0f1e', '#8fa3c0', day).lerp(new T.Color('#c89a80'), sunset * 0.3);
    U.uSkyAmb.value.copy(amb).multiplyScalar(0.9);
    const flick = 0.92 + 0.05 * Math.sin(U.uTime.value * 11.3) + 0.03 * Math.sin(U.uTime.value * 23.7 + 1.3);
    U.uTorch.value.setRGB(1.0 * flick, 0.68 * flick, 0.38 * flick);
    const up = e > -0.05;
    const dir = up ? v.sunDir : { x: -v.sunDir.x, y: -v.sunDir.y, z: -v.sunDir.z };
    const elev = Math.max(0, up ? e : -e);
    const strength = up ? Math.PI * 0.72 * Math.min(1, elev * 4) : Math.PI * 0.07 * Math.min(1, elev * 4);
    this.sun.intensity = strength;
    this.sun.color.copy(up ? mixc('#ffd8a8', '#fff6e6', Math.min(1, elev * 3)) : new T.Color('#9fb4ff'));
    U.uSunCol.value.copy(this.sun.color).multiplyScalar(up ? Math.min(1, elev * 4) : 0.15);
    // shadow box follows the player, snapped to shadow texels so edges don't crawl, in steps of 57 texels
    // (2 blocks: the box reaches 36 each way, so a step leaves plenty round you) so it stays put as you walk
    const snap = 72 / 2048 * 57;
    const px = Math.round(v.player.x / snap) * snap, py = Math.round(v.player.y / snap) * snap, pz = Math.round(v.player.z / snap) * snap;
    this.sun.target.position.set(px, py, pz);
    this.sun.position.set(px + dir.x * 120, py + dir.y * 120, pz + dir.z * 120);
    // the shadow map is drawn again only when something in it changed: the box moved, the sun moved a little (a
    // tenth of a degree), chunks changed, or something that casts a shadow moved (render() reads shadowDirty)
    this.shadowKeyNext = `${px},${py},${pz},${Math.round(dir.x * 600)},${Math.round(dir.y * 600)},${Math.round(dir.z * 600)},${this.shadowGen || 0}`;

    U.uUnder.value = v.underwater ? 1 : 0;
    if (this.rich) this.richLight(v, day, amb);
    this.weatherLight(v);
    this.applyLooks(v);                                   // Shaders' looks: coloured light, mist, the night sky, wet ground, the grade (looks.js)
    this.waterPlane(v, world);
    this.windSway(v);
    this.farland?.frame(v, world);                   // the distant land, and the fog reaching out to it

    // ---- held torch lights the way
    U.uHand.value.set(v.eye.x, v.eye.y - 0.3, v.eye.z, v.handTorch ? 0.85 + 0.06 * Math.sin(U.uTime.value * 9) : 0);

    // ---- clouds
    {
      const C = this.clouds.userData, tl = C.tile, drift = U.uTime.value * 1.1;
      const ox = Math.floor((cam.position.x - drift) / tl) * tl + drift, oz = Math.floor(cam.position.z / tl) * tl;
      this.clouds.children.forEach((m, i) => m.position.set(ox + ((i % 3) - 1) * tl, 0, oz + (Math.floor(i / 3) - 1) * tl));
      const cu = C.mat.uniforms;
      if (this.rich) cu.uColor.value.copy(this.cloudCol);
      else {
        cu.uColor.value.copy(mixc('#2a3040', '#ffffff', day)).lerp(new T.Color('#ffc09a'), sunset * 0.4);
        const wet = v.wet || 0, c = cu.uColor.value, l = (c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722) * 0.6;
        if (wet > 0.001) c.lerp(new T.Color(l * 0.92, l * 0.96, l * 1.06), wet);
      }
      cu.uGlow.value.copy(this.sun.color).multiplyScalar(up ? (0.12 + 0.35 * sunset) * Math.min(1, elev * 6) * (1 - (v.wet || 0)) : 0);
      cu.uFog.value.copy(this.scene.fog.color);
      cu.uFar.value = Math.max(200, v.viewDist * 2.4); cu.uNear.value = cu.uFar.value * 0.5;
      this.clouds.visible = !v.underwater;
    }

    // ---- selection and cracks
    const tg = v.target;
    if (tg) {
      const key = `${tg.x},${tg.y},${tg.z},${tg.id},${tg.meta}`;
      if (key !== this.outlineKey) {
        this.outlineKey = key;
        const pts = [];
        for (const b of blockBoxes(tg.id, tg.meta)) {
          const [x0, y0, z0, x1, y1, z1] = b.map((q, i) => q + (i % 3 === 1 ? tg.y : i % 3 === 0 ? tg.x : tg.z) + (i < 3 ? -0.002 : 0.002));
          const c = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
          for (const [a, bb] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) pts.push(...c[a], ...c[bb]);
        }
        this.outline.geometry.dispose();
        this.outline.geometry = new T.BufferGeometry();
        this.outline.geometry.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
      }
      this.outline.visible = true;
    } else this.outline.visible = false;
    if (tg && v.crack > 0) {
      const stage = Math.min(7, Math.floor(v.crack * 8));
      if (stage !== this.crackStage) {
        this.crackStage = stage;
        const t = tile(`crack${stage}`), uv = this.crack.geometry.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, ((t % 16) + this.crackUV0[i * 2]) / 16, 1 - (Math.floor(t / 16) + 1 - this.crackUV0[i * 2 + 1]) / 16);
        uv.needsUpdate = true;
      }
      const bx = blockBoxes(tg.id, tg.meta)[0];
      this.crack.position.set(tg.x + (bx[0] + bx[3]) / 2, tg.y + (bx[1] + bx[4]) / 2, tg.z + (bx[2] + bx[5]) / 2);
      this.crack.scale.set(bx[3] - bx[0], bx[4] - bx[1], bx[5] - bx[2]);
      this.crack.visible = true;
    } else { this.crack.visible = false; this.crackStage = -1; }

    // ---- creatures
    const seen = new Set();
    for (const m of v.mobs) {
      seen.add(m.id);
      const g = this.mobMesh(m);
      g.position.set(m.x, m.y + (MOBS[m.type].flies ? Math.sin(U.uTime.value * 2 + m.id) * 0.08 : 0), m.z);
      g.rotation.y = m.yaw;
      const look = babyLook(m);
      g.scale.setScalar(look.body);
      if (g.userData.head) g.userData.head.scale.setScalar(look.head);
      if ((m.love > 0 || m.kissT > 0) && Math.random() < v.dt * (m.kissT > 0 ? 6 : 2)) this.hearts(m.x, m.y + m.h + 0.15, m.z, 1);
      if (g.userData.wool) for (const p of g.userData.wool) p.visible = !m.shorn;
      if (g.userData.gear) { const on = !!m.saddled || (!!m.tame && !!MOBS[m.type].pet); for (const p of g.userData.gear) p.visible = on; }
      const sw = Math.sin(m.walk) * Math.min(1, Math.hypot(m.vx, m.vz) / 1.5);
      for (const [pivot, sign, arm] of g.userData.limbs) pivot.rotation.x = arm ? -0.4 + sw * 0.5 * sign : sw * 0.7 * sign;
      const L = world.light(m.x, m.y + m.h * 0.6, m.z);
      g.userData.mat.userData.uLight.value.set(L.sky / 15, L.blk / 15, 1, 0);
      g.userData.mat.userData.uFlash.value = m.hurtT > 0 ? 0.8 : 0;
    }
    for (const [id, g] of this.mobMeshes) if (!seen.has(id)) {
      this.scene.remove(g);
      g.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      this.mobMeshes.delete(id);
    }
    // spit
    const live = new Set();
    for (const s of v.spits) {
      live.add(s.id);
      let mesh = this.spitMeshes.get(s.id);
      if (!mesh) { mesh = new T.Mesh(this.spitGeo, this.spitMat); this.scene.add(mesh); this.spitMeshes.set(s.id, mesh); }
      mesh.position.set(s.x, s.y, s.z);
      mesh.rotation.set(U.uTime.value * 5, U.uTime.value * 3, 0);
    }
    for (const [id, mesh] of this.spitMeshes) if (!live.has(id)) { this.scene.remove(mesh); this.spitMeshes.delete(id); }
    // items lying on the ground, and thrown eggs: little models of the item, turning
    if (!this.bitMat) {
      this.bitMat = this.litMaterial(new T.MeshLambertMaterial({ vertexColors: true }));
      this.bitAtlasMat = this.litMaterial(new T.MeshLambertMaterial({ map: this.atlas, alphaTest: 0.5 }));
      this.itemGeos = new Map();
    }
    const bits = new Set();
    for (const b of v.bits || []) {
      bits.add(b.id);
      let mesh = this.bitMeshes.get(b.id);
      if (!mesh) {
        let geo = this.itemGeos.get(b.item);
        if (!geo) { geo = this.itemGeo(b.item); this.itemGeos.set(b.item, geo); }
        mesh = new T.Mesh(geo, geo.userData.atlas ? this.bitAtlasMat : this.bitMat);
        mesh.castShadow = true;
        mesh.scale.setScalar(geo.userData.atlas ? 1.4 : b.egg ? 0.9 : 1.35);
        mesh.userData.lift = geo.userData.atlas ? 0.12 : 0.15;
        this.scene.add(mesh); this.bitMeshes.set(b.id, mesh);
      }
      mesh.position.set(b.x, b.y + mesh.userData.lift, b.z);
      mesh.rotation.y = b.spin || 0;
    }
    if (bits.size) {
      const L = world.light(v.player.x, v.player.y + 1, v.player.z);
      this.bitMat.userData.uLight.value.set(L.sky / 15, L.blk / 15, 1, 0);
      this.bitAtlasMat.userData.uLight.value.set(L.sky / 15, L.blk / 15, 1, 0);
    }
    for (const [id, mesh] of this.bitMeshes) if (!bits.has(id)) { this.scene.remove(mesh); this.bitMeshes.delete(id); }

    // ---- arrows: a thin shaft with a light tip, pointing where they fly
    if (!this.arrowMeshes) {
      this.arrowMeshes = new Map();
      const g = new T.BoxGeometry(0.05, 0.05, 0.62), cols = [];
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) { const tip = pos.getZ(i) > 0; cols.push(tip ? 0.85 : 0.55, tip ? 0.85 : 0.38, tip ? 0.9 : 0.22); }
      g.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      this.arrowGeo = g;
      this.arrowMat = this.litMaterial(new T.MeshLambertMaterial({ vertexColors: true }));
    }
    const liveArrows = new Set();
    for (const a of v.arrows || []) {
      liveArrows.add(a.id);
      let mesh = this.arrowMeshes.get(a.id);
      if (!mesh) { mesh = new T.Mesh(this.arrowGeo, this.arrowMat); mesh.rotation.order = 'YXZ'; this.scene.add(mesh); this.arrowMeshes.set(a.id, mesh); }
      mesh.position.set(a.x, a.y, a.z);
      mesh.rotation.set(-a.pitch, a.yaw, 0);
    }
    for (const [id, mesh] of this.arrowMeshes) if (!liveArrows.has(id)) { this.scene.remove(mesh); this.arrowMeshes.delete(id); }
    if (liveArrows.size) {
      const L = world.light(v.player.x, v.player.y + 1, v.player.z);
      this.arrowMat.userData.uLight.value.set(L.sky / 15, L.blk / 15, 1, 0);
    }

    this.precipitation(v, world);
    this.drawMotes(v, world);                             // fireflies (fireflies.js)
    this.drawGrass(v);                                    // grass and flowers near you (tufts.js)

    // ---- a fishing float and its line back to the rod tip
    if (v.fish && !this.floatMesh) {
      const g = new T.BoxGeometry(0.16, 0.2, 0.16), cols = [];
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) { const top = pos.getY(i) > 0; cols.push(top ? 0.95 : 0.96, top ? 0.2 : 0.96, top ? 0.2 : 0.96); }
      g.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      this.floatMesh = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true }));
      this.lineGeo = new T.BufferGeometry();
      this.lineGeo.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(3 * 12), 3));
      this.lineMesh = new T.Line(this.lineGeo, new T.LineBasicMaterial({ color: 0xdfe6f0, transparent: true, opacity: 0.7 }));
      this.lineMesh.frustumCulled = false;
      this.scene.add(this.floatMesh, this.lineMesh);
    }
    if (this.floatMesh) {
      this.floatMesh.visible = this.lineMesh.visible = !!v.fish;
      if (v.fish) {
        const f = v.fish;
        this.floatMesh.position.set(f.x, f.y, f.z);
        // the rod tip: ahead of the eye, to the right and up
        const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
        const tx = v.eye.x - sy * 0.9 + cy * 0.35, ty = v.eye.y + 0.25, tz = v.eye.z - cy * 0.9 - sy * 0.35;
        const a = this.lineGeo.attributes.position.array;
        for (let i = 0; i < 12; i++) {                     // a sagging line
          const u = i / 11, sag = Math.sin(u * Math.PI) * 0.6;
          a[i * 3] = tx + (f.x - tx) * u; a[i * 3 + 1] = ty + (f.y + 0.1 - ty) * u - sag; a[i * 3 + 2] = tz + (f.z - tz) * u;
        }
        this.lineGeo.attributes.position.needsUpdate = true;
      }
    }

    // ---- particles
    const P = this.parts, pos = P.geo.attributes.position.array, col = P.geo.attributes.color.array;
    P.list = P.list.filter((p) => (p.life -= v.dt) > 0);
    P.list.forEach((p, i) => {
      p.vy -= 18 * v.dt; p.x += p.vx * v.dt; p.y += p.vy * v.dt; p.z += p.vz * v.dt;
      if (world.isSolid(p.x, p.y, p.z)) { p.y = Math.floor(p.y) + 1.01; p.vy = 0; p.vx *= 0.5; p.vz *= 0.5; }
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      const L = world.light(p.x, p.y, p.z), k = Math.max(0.08, Math.max((L.sky / 15) ** 2 * day, (L.blk / 15) ** 1.7));
      col[i * 3] = p.r * k; col[i * 3 + 1] = p.g * k; col[i * 3 + 2] = p.b * k;
    });
    P.geo.setDrawRange(0, P.list.length);
    P.geo.attributes.position.needsUpdate = true;
    P.geo.attributes.color.needsUpdate = true;

    this.updateFlames(v);
    this.updateHearts(v.dt);
    const sk = this.shadowKeyNext + ',' + this.castersKey(this.sun.target.position.x, this.sun.target.position.z);
    if (sk !== this.shadowKey) { this.shadowKey = sk; this.shadowDirty = true; }

    // ---- the hand
    this.setHandItem(v.hand);
    const L = world.light(v.eye.x, v.eye.y, v.eye.z);
    for (const m of this.handMats) m.userData.uLight.value.set(L.sky / 15, Math.max(L.blk / 15, v.handTorch ? 0.85 : 0), 1, 0);
    this.swing = Math.max(0, this.swing - v.dt * 4);
    const s = Math.sin(this.swing * Math.PI);
    // eating: the food comes up to your mouth and bobs as you munch
    this.eatAmt = (this.eatAmt || 0) + ((v.eating > 0 ? 1 : 0) - (this.eatAmt || 0)) * Math.min(1, v.dt * 12);
    const ea = this.eatAmt, munch = Math.abs(Math.sin(U.uTime.value * 11)) * 0.035 * ea;
    this.hand.position.set(Math.sin(v.bob * 0.5) * 0.012 - 0.24 * ea, Math.abs(Math.cos(v.bob * 0.5)) * 0.014 - s * 0.08 + 0.12 * ea - munch, -s * 0.05 + 0.1 * ea);
    this.hand.rotation.set(-s * 0.9 + 0.35 * ea, s * 0.25 + 0.5 * ea, 0);
  }

  doSwing() { if (this.swing < 0.4) this.swing = 1; }

  // ------------------------------------------------------------ texture packs
  // Swap the world's textures live (Options → Textures): the same texture object everywhere
  // gets the pack's picture, so no mesh or material is rebuilt. A pack is painted once, the
  // first time it's picked.
  setTextures(name) {
    this.shadowDirty = true;                        // (leaves' holes may differ: the shadow map reads the atlas)
    if (!PACKS.includes(name)) name = 'classic';
    if (name === this.pack) return;
    const p = (this.packs[name] ||= paintPack(name, this.classic));
    const T = this.T, tex = this.atlas;
    if (tex.image !== p.canvas) {
      tex.dispose();                    // a different size needs a new GPU texture
      tex.image = p.canvas;
      tex.needsUpdate = true;
    }
    if (p.height && !p.heightTex) {
      const h = new T.CanvasTexture(p.height);
      h.magFilter = T.NearestFilter; h.minFilter = T.NearestFilter; h.generateMipmaps = false;
      h.colorSpace = T.NoColorSpace; h.flipY = true;
      p.heightTex = h;
    }
    this.U.uTiles.value = this.tileArray(p);
    this.U.uHeight.value = p.heightTex || null;
    this.U.uRelief.value = p.height ? 1 : 0;
    this.pack = name;
  }

  // ------------------------------------------------------------ Shaders mode
  setRich(on) {
    this.rich = !!on;
    this.U.uRich.value = this.rich ? 1 : 0;
    if (!this.rich && this.post) { this.post.dispose(); this.post = null; this.reflRT?.dispose(); this.reflRT = null; }
    if (this.rich && !this.post) this.post = new Post(this.T, this.renderer);
  }

  // Light colours from the same sky the player sees: the sun's colour is what gets through
  // the air (gold, then orange and red as it sets), sky light takes the sky's hue, clouds
  // catch the sunset, and the grade warms at golden hour and cools into a blue night.
  // Rain and storms: a grey sky, dim sun, closer fog; lightning lights everything for a moment.
  weatherLight(v) {
    const T = this.T, U = this.U, wet = v.wet || 0, fl = v.flash || 0;
    U.uWet.value = wet; U.uBolt.value = fl;
    if (wet <= 0.001 && fl <= 0.001) return;
    const grey = (c, k, dim = 1) => { const l = (c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722) * dim; c.lerp(new T.Color(l * 0.92, l * 0.96, l * 1.06), k); };
    this.sun.intensity *= 1 - 0.85 * wet;
    U.uSunCol.value.multiplyScalar(1 - 0.85 * wet);
    grey(U.uSkyAmb.value, wet * 0.6);
    U.uSkyAmb.value.multiplyScalar(1 - 0.3 * wet).add(new T.Color(0.5, 0.55, 0.7).multiplyScalar(fl * 0.9));
    if (!v.underwater) {
      // (with Shaders, rain's grey fog stays out of caves: looks.js skyOpenAt)
      const f = this.scene.fog, fw = this.rich ? wet * (this.skyOpen ?? 1) : wet;
      grey(f.color, fw * 0.85, 0.55); f.color.add(new T.Color(0.35, 0.38, 0.5).multiplyScalar(fl));
      f.near *= 1 - 0.45 * fw; f.far *= 1 - 0.22 * fw;
      U.uFogColor.value.copy(f.color); U.uFogNear.value = f.near; U.uFogFar.value = f.far;
      this.renderer.setClearColor(f.color);
    }
    if (!this.rich) {
      const su = this.sky.material.uniforms;
      grey(su.uTop.value, wet * 0.9, 0.42); grey(su.uHorizon.value, wet * 0.9, 0.55);
      su.uTop.value.add(new T.Color(0.4, 0.45, 0.6).multiplyScalar(fl)); su.uHorizon.value.add(new T.Color(0.4, 0.45, 0.6).multiplyScalar(fl));
      su.uGlow.value.multiplyScalar(1 - wet);
      su.uNight.value *= 1 - wet;
    } else if (this.cloudCol) grey(this.cloudCol, wet, 0.6);
  }

  // Falling rain (short streaks) or snow (drifting flakes) in a box around the camera, stopping at the
  // first solid block below each drop, so it doesn't rain indoors.
  precipitation(v, world) {
    const T = this.T, N = 700, amt = v.precip || 0;
    if (!this.precip) {
      const rg = new T.BufferGeometry();
      rg.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(N * 6), 3));
      const rain = new T.LineSegments(rg, new T.LineBasicMaterial({ color: 0xa9b6cc, transparent: true, opacity: 0.55, fog: false }));
      const sg = new T.BufferGeometry();
      sg.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(N * 3), 3));
      const snow = new T.Points(sg, new T.PointsMaterial({ color: 0xf4f8ff, size: 0.13, transparent: true, opacity: 0.9, fog: true }));
      rain.frustumCulled = snow.frustumCulled = false;
      this.scene.add(rain, snow);
      this.precip = { rain, snow, drops: Array.from({ length: N }, () => ({ x: 0, y: -999, z: 0, ground: -999, s: Math.random() })) };
    }
    const Pp = this.precip, n = Math.floor(N * Math.min(1, amt * 1.2));
    Pp.rain.visible = !v.snow && n > 0; Pp.snow.visible = v.snow && n > 0;
    if (!n) return;
    const cx = v.eye.x, cy = v.eye.y, cz = v.eye.z, R = 14, t = this.U.uTime.value;
    const rp = Pp.rain.geometry.attributes.position.array, sp = Pp.snow.geometry.attributes.position.array;
    const fall = v.snow ? 1.6 : 20, dt = v.dt;
    for (let i = 0; i < N; i++) {
      const d = Pp.drops[i];
      if (i >= n) { rp.fill(0, i * 6, i * 6 + 6); sp[i * 3 + 1] = -999; continue; }
      d.y -= fall * dt * (0.8 + d.s * 0.4);
      if (v.snow) { d.x += Math.sin(t * 0.9 + d.s * 20) * dt * 0.5; d.z += Math.cos(t * 0.7 + d.s * 13) * dt * 0.5; }
      if (d.y < d.ground || d.y < cy - 10 || Math.abs(d.x - cx) > R || Math.abs(d.z - cz) > R) {
        d.x = cx + (Math.random() * 2 - 1) * R; d.z = cz + (Math.random() * 2 - 1) * R;
        d.y = cy + 4 + Math.random() * 10;
        d.ground = world.surface(Math.floor(d.x), Math.floor(d.z)) + 1;
        if (d.ground > d.y) d.y = -999;          // under a roof or a cliff: none here
      }
      if (v.snow) { sp[i * 3] = d.x; sp[i * 3 + 1] = d.y; sp[i * 3 + 2] = d.z; }
      else { rp[i * 6] = d.x; rp[i * 6 + 1] = d.y; rp[i * 6 + 2] = d.z; rp[i * 6 + 3] = d.x + 0.04; rp[i * 6 + 4] = d.y + 0.7; rp[i * 6 + 5] = d.z + 0.02; }
    }
    (v.snow ? Pp.snow : Pp.rain).geometry.attributes.position.needsUpdate = true;
    const L = world.light(cx, cy, cz), lit = 0.25 + 0.75 * Math.max(v.daylight, (v.flash || 0));
    (v.snow ? Pp.snow : Pp.rain).material.opacity = (v.snow ? 0.9 : 0.6) * lit * (0.4 + 0.6 * L.sky / 15);
  }

  richLight(v, day, baseAmb) {
    const T = this.T, U = this.U, s = [v.sunDir.x, v.sunDir.y, v.sunDir.z], e = s[1];
    const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    const norm = (c) => { const m = Math.max(...c, 1e-6); return c.map((x) => x / m); };
    const t = sunTransmit(e), tn = norm(t.map((x) => x ** 1.8));   // a little warmer than the air alone: golden
    const up = e > -0.05, elev = Math.max(0, up ? e : -e);
    if (up) {
      this.sun.color.setRGB(tn[0], tn[1], tn[2]);
      this.sun.intensity = Math.PI * 0.8 * Math.min(1, elev * 4) * (0.55 + 0.45 * lum(t));
      U.uSunCol.value.setRGB(tn[0], tn[1], tn[2]).multiplyScalar(Math.min(1, elev * 4) * 1.15);
    }
    // sky light: the hue of the sky overhead and around, at the brightness the game is tuned for
    const zen = atmos([0, 1, 0], s), side = atmos([Math.cos(1), 0.25, Math.sin(1)], s);
    const sk = [zen[0] + side[0], zen[1] + side[1], zen[2] + side[2]];
    const hue = norm(sk).map((x) => 0.5 + 0.5 * x), bl = lum([baseAmb.r, baseAmb.g, baseAmb.b]);
    const dayAmt = Math.min(1, Math.max(0, (e + 0.08) / 0.25));
    const want = new T.Color(hue[0], hue[1], hue[2]).multiplyScalar(bl / Math.max(0.05, lum(hue)) * 1.05);
    U.uSkyAmb.value.copy(baseAmb).multiplyScalar(0.9).lerp(want, dayAmt);
    // shade is deeper than without shaders (things stand out against the sky), and the
    // night is a cool blue, so torchlight reads warm against it
    U.uSkyAmb.value.multiplyScalar(0.62 + 0.18 * (1 - dayAmt));
    U.uSkyAmb.value.lerp(new T.Color(0.05, 0.08, 0.17), (1 - dayAmt) * 0.6);
    this.sun.intensity *= 1.35;
    const flick = U.uTorch.value.r;
    U.uTorch.value.setRGB(1.0 * flick, 0.5 * flick, 0.17 * flick);
    if (!v.underwater) {
      this.scene.fog.near = v.viewDist * 0.7; this.scene.fog.far = v.viewDist;
      U.uFogNear.value = this.scene.fog.near; U.uFogFar.value = this.scene.fog.far;
    }
    U.uMoon.value = Math.max(0, Math.min(1, (-e - 0.02) * 6)) * 0.02;
    // fog colour for things that don't use the sky model (clouds, the clear colour)
    const h = atmos([0.7, 0.03, 0.7], s);
    const fogBase = new T.Color(h[0] + NIGHT_SKY[0], h[1] + NIGHT_SKY[1], h[2] + NIGHT_SKY[2]);
    if (!v.underwater) {
      this.scene.fog.color.copy(fogBase); U.uFogColor.value.copy(fogBase);
      this.renderer.setClearColor(fogBase);
    }
    // clouds: lit by the sun's colour on top of the sky's
    const cl = new T.Color(tn[0], tn[1], tn[2]).multiplyScalar(Math.min(1, Math.max(0, (e + 0.06) * 5)) * 1.25);
    cl.add(new T.Color().copy(U.uSkyAmb.value).multiplyScalar(0.9));
    this.cloudCol = cl;
    // grade
    const G = this.grading;
    const golden = Math.max(0, 1 - Math.abs(e - 0.06) / 0.2) * (e > -0.1 ? 1 : 0);
    const night = Math.max(0, Math.min(1, (-e + 0.02) * 6));
    G.exposure = 1.0 + night * 0.3 + (v.underwater ? 0.15 : 0);
    G.gain.setRGB(1, 1, 1).lerp(new T.Color(1.08, 0.98, 0.86), golden * 0.8).lerp(new T.Color(0.78, 0.9, 1.16), night);
    G.lift.setRGB(0, 0, 0).lerp(new T.Color(0.012, 0.004, 0.02), golden).lerp(new T.Color(0.0, 0.006, 0.02), night);
    if (v.underwater) { G.gain.setRGB(0.75, 0.95, 1.1); G.lift.setRGB(0, 0.01, 0.025); }
    G.sat = 1.12 + golden * 0.12 - night * 0.06;
    G.bloom = 0.42 + night * 0.2;
    G.rayCol.setRGB(tn[0], tn[1], tn[2]);
    G.rayAmt = v.underwater ? 0 : (0.5 + 0.8 * (1 - Math.min(1, elev * 2.5))) * Math.min(1, Math.max(0, (e + 0.02) * 12));
    // where the sun is on screen (for the rays)
    G.sunUV = null;
    if (up && !v.underwater) {
      const cam = this.camera;
      const fwd = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
      if (fwd.x * s[0] + fwd.y * s[1] + fwd.z * s[2] > 0.05) {
        cam.updateMatrixWorld();
        const p = new T.Vector3(cam.position.x + s[0] * 400, cam.position.y + s[1] * 400, cam.position.z + s[2] * 400).project(cam);
        if (Math.abs(p.x) < 1.6 && Math.abs(p.y) < 1.6) G.sunUV = this.sunUV.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
      }
    }
  }

  // Draw the frame (the kit calls this instead of its plain render when the game sets it).
  render() {
    const r = this.renderer, scene = this.scene, cam = this.camera;
    this.drawn = (this.drawn || 0) + 1;     // frames really drawn (the tests count shadow map draws against them)
    // the shadow map only when something in it changed (frame(): shadowDirty), else last frame's is kept
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = this.shadowDirty !== false;
    this.shadowDirty = false;
    this.shadowDraws = (this.shadowDraws || 0) + (r.shadowMap.needsUpdate ? 1 : 0);
    if (!this.rich) { r.render(scene, cam); return; }
    // mirror image for still water at sea level, when you're above it and it's in view
    const W = this.waterU, PY = this.planeY ?? WATER_PLANE;     // the mirror's height (looks.js waterPlane)
    W.uReflOn.value = 0;
    W.uPlaneY.value = PY;
    this.clipPlane.constant = -(PY - 0.15);
    cam.updateMatrixWorld();
    if (!this.U.uUnder.value && cam.position.y > PY + 0.05) {
      this.frustum.setFromProjectionMatrix(this.tmpM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      let any = false;
      for (const m of this.chunkMeshes.values()) {
        if (!m.water) continue;
        m.water.geometry.boundingSphere && (any = this.frustum.intersectsObject(m.water));
        if (any) break;
      }
      if (any) {
        const size = r.getDrawingBufferSize(new this.T.Vector2());
        const w = Math.max(2, Math.round(size.x / 2)), h = Math.max(2, Math.round(size.y / 2));
        if (!this.reflRT || this.reflRT.width !== w || this.reflRT.height !== h) {
          this.reflRT?.dispose();
          this.reflRT = new this.T.WebGLRenderTarget(w, h, { type: this.T.HalfFloatType, minFilter: this.T.LinearFilter, magFilter: this.T.LinearFilter });
        }
        const mc = this.mirrorCam;
        mc.fov = Math.min(150, cam.fov * 1.6); mc.aspect = size.x / size.y; mc.near = cam.near; mc.far = cam.far;
        mc.position.set(cam.position.x, 2 * PY - cam.position.y, cam.position.z);
        mc.rotation.set(-cam.rotation.x, cam.rotation.y, 0);
        mc.updateProjectionMatrix(); mc.updateMatrixWorld();
        W.uReflVP.value.multiplyMatrices(mc.projectionMatrix, mc.matrixWorldInverse);
        const hidden = [this.hand, this.outline, this.crack, ...(this.farland ? [this.farland.group] : [])];
        const vis = hidden.map((o) => o.visible);
        hidden.forEach((o) => { o.visible = false; });
        for (const m of this.chunkMeshes.values()) if (m.water) m.water.visible = false;
        this.sky.position.copy(mc.position);
        r.clippingPlanes = [this.clipPlane];
        r.setRenderTarget(this.reflRT);
        r.render(scene, mc);
        r.clippingPlanes = [];
        r.shadowMap.needsUpdate = false;      // the main pass reuses the shadow map just drawn
        hidden.forEach((o, i) => { o.visible = vis[i]; });
        for (const m of this.chunkMeshes.values()) if (m.water) m.water.visible = true;
        this.sky.position.copy(cam.position);
        W.uRefl.value = this.reflRT.texture;
        W.uReflOn.value = 1;
      }
    }
    this.post.render((target) => { r.setRenderTarget(target); r.render(scene, cam); r.shadowMap.needsUpdate = false; }, this.grading);
  }
}
// cave culling's methods live in visibility.js; the Shaders looks' in looks.js, tufts.js, fireflies.js
Object.assign(Renderer.prototype, cullMethods, looksMethods, tuftMethods, fireflyMethods);
