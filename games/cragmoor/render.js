// Cragmoor's 3D view, on the kit's Three.js scene.
//
// Lighting, in the spirit of modern block-game shader packs but cheap enough for a phone:
//  - smooth per-vertex sky and block light with ambient occlusion (from mesh.js)
//  - sun (or moon) with real shadows, only where the sky reaches
//  - warm, flickering torchlight, and a moving light around you when you hold a torch
//  - a sky that goes through dawn, noon, sunset and a starry night, with fog to match
//  - water with waves, sun glints and depth tint; leaves and plants sway in the wind
// Day and night only change shader uniforms: nothing is rebuilt as time passes.

import { CHUNK, HEIGHT, SEA, BLOCKS, ITEMS, tile, blockBoxes, B, COLORS, ATLAS_ROWS, isBlock, modelId, modelKind } from './defs.js';
import { decorFaces } from './mesh.js';
import { MOBS, babyLook, HEAD_PARTS } from './mobs.js';
import { paintAtlas, paintIcons, tilePixels, paintPack, PACKS } from './textures.js';
import { ATMOS_GLSL, atmos, sunTransmit, NIGHT_SKY } from './atmos.js';
import { Post } from './post.js';
import { BUGS } from './collect.js';

const WATER_TILE = BLOCKS[B.water].side;
export const WATER_PLANE = SEA - 0.17;     // sea surface: top of a source block (0.88) less the wave offset

// The sky as Shaders mode sees it (for fog and reflections): sunlit air, a little moonlit
// air, and the night.
export const SKY_GLSL = `${ATMOS_GLSL}
uniform float uMoon; uniform vec3 uNightSky; uniform float uWet; uniform float uBolt; uniform vec4 uFogTint;
vec3 skyCol(vec3 d, vec3 s) {
  vec3 c = atmos(d, s) + atmos(d, -s) * uMoon * vec3(0.55, 0.7, 1.0) + uNightSky;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(c, vec3(l * 0.3, l * 0.32, l * 0.37), uWet * 0.9) + vec3(0.55, 0.6, 0.75) * uBolt;   // overcast, lightning
  return mix(c, uFogTint.rgb, uFogTint.a);      // fog, mist, a blizzard's white, a sandstorm's dust (weather.js)
}`;

// The Relief texture pack (world blocks only): every pixel of a tile stands a little proud or sits
// a little low, by the height map (textures.js paintHeights). Each pixel is a flat plateau with
// a sloping rim toward its neighbours, so the light catches the rims. The tile's own 16 x 16
// pixels are read exactly (no mipmaps, wrapping inside the tile), so nothing bleeds in from the
// atlas next door. It fades out where a pixel is under about two screen pixels, so far ground
// doesn't shimmer. Gives rN (the raised normal, world space), rG (the face's own), rH (height),
// rK (how much relief shows); the sun lights rN through three's normal, the rest in litMaterial.
const RELIEF_GLSL = `
  #define ATLAS_H ${(ATLAS_ROWS * 16).toFixed(1)}
  vec3 rG = normalize(vWN), rN = rG;
  float rH = 0.5, rK = 0.0;
  if (uRelief > 0.5) {
    vec2 uvp = vMapUv * vec2(256.0, ATLAS_H);
    vec2 d1 = dFdx(uvp), d2 = dFdy(uvp);
    rK = 1.0 - smoothstep(0.35, 0.9, max(length(d1), length(d2)));
    if (rK > 0.0) {
      vec2 tileO = floor(vMapUv * vec2(16.0, ATLAS_H / 16.0));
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
const SEASON_GLSL = `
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
        vec2 tp = floor(vMapUv * 1024.0);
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
    camera.updateProjectionMatrix();
    this.fovK = 1; this.viewKey = '320,225,0';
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
      uCloud: { value: 0 },                      // how much of the sky is cloud: partly cloudy, overcast
      uFogTint: { value: new THREE.Vector4(0.8, 0.8, 0.8, 0) },   // the weather's fog: colour (linear) and how much
      uRainbow: { value: 0 },                    // after rain, with the sun out
      uWind: { value: new THREE.Vector3(1, 0, 0.2) },              // direction (x, z) and strength 0..1: leaves and grass sway
      uSeason: { value: new THREE.Vector4(0, 0, 0, 0) },           // seasons.js: spring's fresh green, autumn colour, bare twigs, snow cover
      uRelief: { value: 0 },                     // the Relief texture pack: raised and lowered pixels
      uReliefAmt: { value: 2.6 },
      uHeight: { value: null },                  // its height map
    };
    this.rich = false;
    this.post = null;
    this.reflRT = null;
    this.mirrorCam = new THREE.PerspectiveCamera(90, 320 / 225, 0.05, 1200);
    this.mirrorCam.rotation.order = 'YXZ';
    this.clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(WATER_PLANE - 0.15));
    this.frustum = new THREE.Frustum();
    this.tmpM = new THREE.Matrix4();
    this.grading = { exposure: 1.0, bloom: 0.28, rayAmt: 0.5, rayCol: new THREE.Color(), lift: new THREE.Color(), gain: new THREE.Color(1, 1, 1), sat: 1.1, sunUV: null, shimmer: 0, time: 0 };
    this.sunUV = new THREE.Vector2();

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
    this.chunkSphere = new THREE.Sphere(new THREE.Vector3(CHUNK / 2, HEIGHT / 2, CHUNK / 2), Math.hypot(CHUNK / 2, HEIGHT / 2, CHUNK / 2));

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
          ${world ? 'attribute vec4 lightData; attribute vec3 tintData; varying vec3 vTint; varying float vKind; uniform vec3 uWind;' : 'uniform vec4 uLight;'}
          uniform float uTime;
          varying vec4 vLight; varying vec3 vWorldP; varying vec3 vWN;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          ${world ? `vLight = lightData; vTint = tintData * (255.0 / 128.0);
          // what it is, by the mark in its 4th light byte (mesh.js MARK): 1 broadleaf leaves, 2 evergreen, 3 a plant, 4 grass
          float mk = lightData.w * 255.0;
          vKind = abs(mk - 247.0) < 0.5 ? 1.0 : abs(mk - 253.0) < 0.5 ? 2.0 : (abs(mk - 160.0) < 0.5 || abs(mk - 1.0) < 0.5) ? 3.0 : abs(mk - 2.0) < 0.5 ? 4.0 : 0.0;
          if (mk > 2.5) {
            // sway: a little in still air, hard in a gale, leaning downwind in the gusts
            vec3 wp0 = (modelMatrix * vec4(transformed, 1.0)).xyz;
            float amp = 0.55 + 1.9 * uWind.z, gust = 0.55 + 0.45 * sin(uTime * 1.3 + wp0.x * 0.11 + wp0.z * 0.07);
            float sp = 1.0 + uWind.z * 1.6;
            transformed.x += (sin(uTime * 1.6 * sp + wp0.x * 0.7 + wp0.z * 0.4) * 0.045 * amp + uWind.x * uWind.z * uWind.z * gust * 0.16) * lightData.w;
            transformed.z += (cos(uTime * 1.2 * sp + wp0.z * 0.6 + wp0.y * 0.3) * 0.035 * amp + uWind.y * uWind.z * uWind.z * gust * 0.16) * lightData.w;
          }` : 'vLight = uLight;'}
          vWN = normalize(mat3(modelMatrix) * objectNormal);`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec4 vLight; varying vec3 vWorldP; varying vec3 vWN;
          uniform vec3 uSkyAmb; uniform vec3 uTorch; uniform vec4 uHand; uniform float uMinLight; uniform float uFlash;
          uniform float uRich; uniform float uUnder; uniform vec3 uSunDir; uniform vec3 uSunCol;
          ${world ? 'uniform float uRelief; uniform float uReliefAmt; uniform sampler2D uHeight; varying vec3 vTint; varying float vKind; uniform vec4 uSeason;' : ''}
          ${SKY_GLSL}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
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
          reflectedLight.directDiffuse *= smoothstep(0.4, 0.95, skyL) * mix(0.6, 1.0, vLight.z);
          float hd = length(vWorldP - uHand.xyz);
          float handL = uHand.w * clamp(1.0 - hd / 11.0, 0.0, 1.0);
          float torchL = max(pow(blkL, 1.7), handL * handL);
          if (uRich > 0.5) torchL = max(pow(blkL, 2.6) * 1.9, handL * handL * 1.5);   // warm pools that fall off
          vec3 amb = uSkyAmb * skyL * skyL + uTorch * torchL + vec3(uMinLight);
          ${world ? `if (rK > 0.0) {
            // Relief: torchlight (from the held torch, or from the front and above for torches
            // nearby) and sky light lean on the raised pixels' sides; hollows get a little less
            vec3 Lb = normalize(rG + vec3(0.0, 0.6, 0.0) + normalize(cameraPosition - vWorldP) * 0.6);
            vec3 Lt = normalize(mix(Lb, normalize(uHand.xyz - vWorldP), clamp(handL * 2.0, 0.0, 1.0)));
            float rel = (0.45 + 0.55 * dot(rN, Lt)) / max(0.2, 0.45 + 0.55 * dot(rG, Lt));
            float relS = (0.6 + 0.4 * rN.y) / max(0.2, 0.6 + 0.4 * rG.y);
            float cav = mix(1.0, 0.7 + 0.6 * rH, rK);
            amb = (uSkyAmb * skyL * skyL * relS + uTorch * torchL * rel) * cav + vec3(uMinLight);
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
          }`)
        .replace('#include <fog_fragment>', `
          #ifdef USE_FOG
            float fogF = smoothstep(fogNear, fogFar, vFogDepth);
            vec3 fogC = fogColor;
            if (uRich > 0.5 && uUnder < 0.5) {
              vec3 fd = normalize(vWorldP - cameraPosition);
              fogC = skyCol(normalize(vec3(fd.x, max(fd.y, 0.0) * 0.35 + 0.015, fd.z)), normalize(uSunDir));
            }
            gl_FragColor.rgb = mix(gl_FragColor.rgb, fogC, fogF);
          #endif`);
    };
    mat.customProgramCacheKey = () => (world ? 'cm-world' : 'cm-obj');
    return mat;
  }

  makeWaterMaterial() {
    const T = this.T;
    const tu = (WATER_TILE % 16) / 16, tv = 1 - (Math.floor(WATER_TILE / 16) + 1) / ATLAS_ROWS;
    this.waterU = { uRefl: { value: null }, uReflOn: { value: 0 }, uReflVP: { value: new T.Matrix4() }, uPlaneY: { value: WATER_PLANE } };
    return new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide,
      uniforms: { ...this.U, ...this.waterU, map: { value: this.atlas }, uTile: { value: new T.Vector2(tu, tv) } },
      vertexShader: `
        attribute vec4 lightData; attribute vec3 tintData;
        uniform float uTime;
        varying vec4 vLight; varying vec3 vWorldP; varying vec3 vN; varying float vDist; varying vec3 vTint;
        void main() {
          vTint = tintData * (255.0 / 128.0);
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
        varying vec4 vLight; varying vec3 vWorldP; varying vec3 vN; varying float vDist; varying vec3 vTint;
        ${SKY_GLSL}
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
            col = mix(deep, refl, clamp(fr * 1.3 + 0.3, 0.0, 1.0));
            // the sun on the water (the mirror image already has it where it reaches)
            float glint = pow(max(dot(r, s), 0.0), 900.0) * 60.0 + pow(max(dot(r, s), 0.0), 60.0) * 0.6;
            col += uSunCol * glint * smoothstep(0.6, 1.0, sky) * (1.0 - planar * 0.7);
            a = mix(0.72, 0.97, fr);
            float f = smoothstep(uFogNear, uFogFar, vDist);
            vec3 fc = uUnder > 0.5 ? uFogColor : skyCol(normalize(vec3(-v.x, max(-v.y, 0.0) * 0.35 + 0.015, -v.z)), s);
            col = mix(col, fc, f);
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
        uCloud: this.U.uCloud, uFogTint: this.U.uFogTint, uRainbow: this.U.uRainbow },
      vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uGlow; uniform float uNight; uniform float uTime;
        uniform float uRich; uniform float uCloud; uniform float uRainbow;
        varying vec3 vDir;
        ${SKY_GLSL}
        // a rainbow: a ring 40 to 42.5 degrees round the point opposite the sun, red outside, violet in
        vec3 rainbow(vec3 d, vec3 s) {
          float ang = acos(clamp(dot(d, -s), -1.0, 1.0));
          float x = (ang - 0.700) / 0.042;
          if (x <= 0.0 || x >= 1.0 || d.y < -0.01) return vec3(0.0);
          float h = (1.0 - x) * 0.78;
          vec3 c = clamp(abs(fract(h + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
          return c * sin(x * 3.14159) * smoothstep(-0.01, 0.08, d.y);
        }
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
            // the sun, as bright as the sun (it blooms), coloured by the air it shines through
            vec3 st = sunTransmit(s.y);
            col += st * 80.0 * smoothstep(0.9984, 0.9988, ds) * step(0.0, d.y + 0.01) * (1.0 - max(uWet, uCloud * 0.85)) * (1.0 - uFogTint.a);
            col += st * (pow(max(ds, 0.0), 400.0) * 1.8 + pow(max(ds, 0.0), 40.0) * 0.15) * step(-0.05, s.y);
            col += vec3(0.8, 0.86, 1.0) * 3.0 * smoothstep(0.9982, 0.9986, dm) * (0.1 + 0.9 * uNight);
            col += vec3(0.35, 0.45, 0.7) * (pow(max(dm, 0.0), 300.0) * 0.5 + pow(max(dm, 0.0), 30.0) * 0.03) * uNight;
            // soft clouds on a layer high above, lit by the sun's colour (gold at sunset),
            // brightest toward the sun (silver linings), grey-blue at night
            float cl = max(uCloud, uWet);
            if (d.y > 0.0 && cl > 0.001) {
              vec2 cp = d.xz / (d.y + 0.06) * 1.6 + vec2(uTime * 0.012, uTime * 0.004);
              float n = cfbm(cp) * 0.75 + cfbm(cp * 2.7 + 3.1) * 0.25;
              // blocky clouds are their own mesh: this is the weather's layer, broken when partly cloudy, whole when overcast
              float cov = smoothstep(0.66 - cl * 0.72, 0.9 - cl * 0.5, n) * min(1.0, cl * 1.6);
              float fade = smoothstep(0.0, 0.12, d.y);
              vec3 amb = atmos(vec3(0.0, 1.0, 0.0), s) * 2.2 + uNightSky * 4.0 + atmos(vec3(0.0, 1.0, 0.0), -s) * uMoon * 40.0;
              vec3 lit = st * clamp(s.y * 4.0 + 0.35, 0.0, 1.0) * (0.9 + 5.0 * pow(max(ds, 0.0), 10.0)) * 1.6;
              vec3 cc = (amb + lit * (1.0 - cov * 0.45)) * mix(1.0, 0.7, cov);
              cc = mix(cc, vec3(dot(cc, vec3(0.3, 0.55, 0.15))) * vec3(0.3, 0.32, 0.37) + vec3(0.55, 0.6, 0.75) * uBolt, uWet * 0.9);   // rain clouds: dark grey
              col = mix(col, cc, cov * fade * 0.92);
            }
            if (uRainbow > 0.001) col += rainbow(d, s) * uRainbow * 0.45;
            if (uNight > 0.01 && d.y > 0.0 && uWet < 0.5) {
              vec3 cell = floor(d * 220.0);
              float st = hash(cell);
              if (st > 0.997) col += vec3(0.8, 0.86, 1.0) * uNight * (0.7 + 0.6 * sin(uTime * 2.0 + st * 100.0)) * smoothstep(0.0, 0.3, d.y) * (st - 0.997) * 900.0 * 0.4;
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
          col = mix(col, vec3(1.0, 0.96, 0.84) * 1.6, smoothstep(0.9988, 0.9992, ds) * (1.0 - max(uWet, uCloud * 0.85)) * (1.0 - uFogTint.a));
          float dm = dot(d, -s);
          col = mix(col, vec3(0.85, 0.9, 1.0), smoothstep(0.9993, 0.9996, dm) * (0.25 + 0.75 * uNight));
          if (uRainbow > 0.001) col += rainbow(d, s) * uRainbow * 0.35;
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
  // A tint buffer that changes nothing (128 = as painted), for meshes made without one.
  plainTint(n) { return new Uint8Array(n).fill(128); }

  setChunk(c, data) {
    const T = this.T;
    this.removeChunk(c);
    const meshes = {};
    const build = (m, mat, cast) => {
      if (!m.index.length) return null;
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(m.pos, 3));
      g.setAttribute('uv', new T.BufferAttribute(m.uv, 2));
      g.setAttribute('normal', new T.BufferAttribute(m.normal, 3, true));
      g.setAttribute('lightData', new T.BufferAttribute(m.light, 4, true));
      g.setAttribute('tintData', new T.BufferAttribute(m.tint || this.plainTint(m.pos.length), 3, true));   // biome colours (mesh.js)
      g.setIndex(new T.BufferAttribute(m.index, 1));
      g.boundingSphere = this.chunkSphere;
      const mesh = new T.Mesh(g, mat);
      mesh.position.set(c.cx * CHUNK, 0, c.cz * CHUNK);
      mesh.castShadow = cast; mesh.receiveShadow = cast;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.scene.add(mesh);
      return mesh;
    };
    meshes.solid = build(data.solid, this.worldMat, true);
    meshes.water = build(data.water, this.waterMat, false);
    this.chunkMeshes.set(c.key, meshes);
    if (data.flames?.length) this.chunkFlames.set(c.key, { x: c.cx * CHUNK, z: c.cz * CHUNK, f: data.flames });
    this.farland?.chunk(c, true);                    // the distant land isn't drawn where this is (farland.js)
  }

  removeChunk(c) {
    this.chunkFlames.delete(c.key);
    const m = this.chunkMeshes.get(c.key);
    if (!m) return;
    this.farland?.chunk(c, false);
    for (const mesh of [m.solid, m.water]) if (mesh) { this.scene.remove(mesh); mesh.geometry.dispose(); }
    this.chunkMeshes.delete(c.key);
  }

  setShadows(on) {
    this.renderer.shadowMap.enabled = on;
    this.sun.castShadow = on;
    this.worldMat.needsUpdate = true;
    for (const m of this.handMats) m.needsUpdate = true;
    for (const g of this.mobMeshes.values()) g.userData.mat.needsUpdate = true;
  }

  // ------------------------------------------------------------ creatures
  mobMesh(m) {
    let g = this.mobMeshes.get(m.id);
    const tint = (m.color || 0) + (m.pet?.c >= 0 ? 100 * (m.pet.c + 1) : 0);   // a sheep's wool, a pet's collar
    if (g && (g.userData.color ?? 0) === tint) return g;
    if (g) { this.scene.remove(g); this.mobMeshes.delete(m.id); }   // a sheep was dyed, a collar too: build it again
    const T = this.T;
    const t = MOBS[m.type];
    g = new T.Group();
    const mat = this.litMaterial(new T.MeshLambertMaterial({ vertexColors: true }));
    g.userData = { mat, limbs: [], color: tint };
    // the head and what's on it turn into one group, so a baby's head can be big and cute
    const hp = t.model.find((p) => p[0] === 'head');
    let head = null;
    if (hp && !t.hostile && !t.figure) { head = new T.Group(); head.position.set(hp[4], hp[5], hp[6]); g.add(head); g.userData.head = head; }
    for (const [name, w, h, d, x, y, z, col, kind] of t.model) {
      const geo = new T.BoxGeometry(w, h, d);
      const c = new T.Color(kind === 'wool' ? COLORS[m.color || 0][2] : name === 'collar' && m.pet?.c >= 0 ? COLORS[m.pet.c][2] : col);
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
  itemGeo(code) {
    const T = this.T;
    // a specimen or curio comes as id + MODEL_KIND * (kind + 1) (defs.js modelOf): its own picture or model
    const id = modelId(code), kind = modelKind(code);
    const b = isBlock(id) ? BLOCKS[id] : null;
    if (b && ['cube', 'cutout', 'slab', 'cactus', 'bed'].includes(b.shape)) {
      const geo = new T.BoxGeometry(0.17, 0.17, 0.17);
      const uv = geo.attributes.uv;
      // BoxGeometry face order: +x, -x, +y, -y, +z, -z
      const tiles = [b.side, b.side, b.top, b.bottom, b.side, b.side];
      for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
        const i = f * 4 + k, t = tiles[f];
        uv.setXY(i, ((t % 16) + uv.getX(i)) / 16, 1 - (Math.floor(t / 16) + 1 - uv.getY(i)) / ATLAS_ROWS);
      }
      geo.userData.atlas = true;
      return geo;
    }
    const dk = kind ? kind.decor : ITEMS[id]?.decor;
    if (dk) {
      // furniture: a little model of the piece itself, facing you
      const pos = [], uvs = [], nor = [], idx = [], s = 0.3, at = (t, u, v) => [((t % 16) + u) / 16, 1 - (Math.floor(t / 16) + 1 - v) / ATLAS_ROWS];
      decorFaces(dk.blockId, (dk.index << 2) | 2, (pts, uv, n, t) => {
        const b = pos.length / 3;
        for (let k = 0; k < 4; k++) { pos.push((pts[k][0] - 0.5) * s, (pts[k][1] - 0.5) * s, (pts[k][2] - 0.5) * s); uvs.push(...at(t, uv[k][0], uv[k][1])); nor.push(...n); }
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      });
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
      geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
      geo.setIndex(idx);
      geo.userData.atlas = true;
      geo.userData.decor = true;
      return geo;
    }
    const t = b ? b.icon ?? b.side : kind?.t ?? ITEMS[id].icon;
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

  // ------------------------------------------------------------ bugs (bugs.js)
  // Each bug: a body and two wings that flap (a dragonfly two pairs), from its colours in collect.js; fireflies'
  // tails glow (unlit, blinking). A few small meshes each, made once per kind and reused.
  bugGeos(b) {
    const T = this.T;
    const geo = (boxes) => {
      const pos = [], cols = [], nor = [], idx = [];
      for (const [w, h, d, x, y, z, col] of boxes) {
        const bx = new T.BoxGeometry(w, h, d), c = new T.Color(col), p = bx.attributes.position, n = bx.attributes.normal, base = pos.length / 3;
        for (let i = 0; i < p.count; i++) { pos.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z); nor.push(n.getX(i), n.getY(i), n.getZ(i)); cols.push(c.r, c.g, c.b); }
        for (const k of bx.index.array) idx.push(base + k);
        bx.dispose();
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      g.setIndex(idx);
      return g;
    };
    const s = b.shape, spot = b.spot || b.wing;
    if (s === 'butterfly' || s === 'moth') {
      const k = s === 'moth' ? 0.85 : 1;
      return {
        body: geo([[0.03, 0.03, 0.15, 0, 0, 0, b.body], [0.01, 0.01, 0.05, 0.015, 0.02, -0.09, b.body], [0.01, 0.01, 0.05, -0.015, 0.02, -0.09, b.body]]),
        // a wing from the body out along +x (the other is mirrored)
        wing: geo([[0.13 * k, 0.006, 0.1 * k, 0.065 * k, 0, -0.03, b.wing], [0.1 * k, 0.006, 0.08 * k, 0.05 * k, 0, 0.055, b.wing], [0.04, 0.008, 0.035, 0.09 * k, 0.001, -0.04, spot]]),
      };
    }
    if (s === 'dragonfly') return {
      body: geo([[0.03, 0.03, 0.3, 0, 0, 0.04, b.body], [0.05, 0.04, 0.05, 0, 0.005, -0.13, b.body]]),
      wing: geo([[0.17, 0.004, 0.04, 0.085, 0.01, -0.07, b.wing], [0.15, 0.004, 0.035, 0.075, 0.01, -0.02, b.wing]]),
    };
    const dark = '#1a1410';
    return {
      body: geo([[0.09, 0.05, 0.12, 0, 0, 0.01, b.body], [0.06, 0.04, 0.04, 0, 0, -0.07, dark],
        ...[-1, 1].flatMap((sd) => [-0.03, 0.01, 0.05].map((zz) => [0.04, 0.01, 0.01, sd * 0.06, -0.02, zz, dark])),
        ...(b.horns ? [[0.012, 0.012, 0.06, -0.02, 0.01, -0.11, b.body], [0.012, 0.012, 0.06, 0.02, 0.01, -0.11, b.body]] : [])]),
      wing: geo([[0.045, 0.004, 0.11, 0.023, 0, 0.015, b.wing]]),
      glow: b.glow ? geo([[0.09, 0.08, 0.1, 0, -0.01, 0.08, b.glow]]) : null,
    };
  }
  drawBugs(list, world, player) {
    const T = this.T;
    if (!this.bugMeshes) {
      this.bugMeshes = new Map();
      this.bugMat = this.litMaterial(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }));
      this.bugGlowMat = new T.MeshBasicMaterial({ vertexColors: true });
      this.bugKinds = [];
    }
    const live = new Set();
    for (const b of list) {
      live.add(b.id);
      let m = this.bugMeshes.get(b.id);
      if (!m) {
        const g = (this.bugKinds[b.kind] ||= this.bugGeos(BUGS[b.kind]));
        const group = new T.Group();
        const body = new T.Mesh(g.body, this.bugMat), wl = new T.Mesh(g.wing, this.bugMat), wr = new T.Mesh(g.wing, this.bugMat);
        wr.scale.x = -1;
        group.add(body, wl, wr);
        let glow = null;
        if (g.glow) { glow = new T.Mesh(g.glow, this.bugGlowMat); group.add(glow); }
        m = { group, wl, wr, glow };
        this.scene.add(group); this.bugMeshes.set(b.id, m);
      }
      m.group.position.set(b.x, b.y, b.z);
      m.group.rotation.set(b.pitch || 0, b.yaw || 0, 0, 'YXZ');
      m.wl.rotation.z = b.flap || 0; m.wr.rotation.z = -(b.flap || 0);
      if (m.glow) m.glow.visible = b.glow > 0.5;
    }
    if (live.size) { const L = world.light(player.x, player.y + 1, player.z); this.bugMat.userData.uLight.value.set(L.sky / 15, L.blk / 15, 1, 0); }
    for (const [id, m] of this.bugMeshes) if (!live.has(id)) { this.scene.remove(m.group); this.bugMeshes.delete(id); }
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
    const b = isBlock(id) ? BLOCKS[id] : null;
    const decor = !!(modelKind(id) ? modelKind(id).decor : ITEMS[id]?.decor);
    const cube = (b && ['cube', 'cutout', 'slab', 'cactus', 'bed'].includes(b.shape)) || decor;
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
      if (decor) mesh.scale.setScalar(0.6);     // a piece of furniture: its little model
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

  // Steam rising off a hot spring, and the sparkle of an enchantment: pale specks that float up (g < 0)
  // and pass through blocks.
  steam(x, y, z, n = 1, rgb = [0.92, 0.95, 1], up = 0.9) {
    for (let i = 0; i < n; i++) {
      if (this.parts.list.length >= this.parts.max) this.parts.list.shift();
      this.parts.list.push({ x: x + Math.random() - 0.5, y, z: z + Math.random() - 0.5, vx: (Math.random() - 0.5) * 0.3, vy: up * (0.6 + Math.random() * 0.6), vz: (Math.random() - 0.5) * 0.3,
        life: 1.2 + Math.random() * 1.2, g: -0.3, float: true, r: rgb[0], g2: rgb[1], b: rgb[2], glow: true });
    }
  }
  sparkle(x, y, z) { for (let i = 0; i < 24; i++) this.steam(x + (Math.random() - 0.5), y - 0.5 + Math.random(), z + (Math.random() - 0.5), 1, Math.random() < 0.5 ? [0.8, 0.55, 1] : [1, 0.9, 1], 1.6); }

  // The 3D view's shape (the kit's k.view, in game pixels): the 320 x 225 game screen, or on a computer
  // the whole window round it. The crosshair stays where the HUD draws it (160, 132.5), and the world
  // keeps its size against the HUD: the frame is widened, never stretched.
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
    U.uTime.value += v.dt;
    this.photoGrade = v.grade || null;      // photo mode's filter and vignette (photo.js), used by render()
    U.uMinLight.value += ((v.nightSight ? 0.32 : 0.025) - U.uMinLight.value) * Math.min(1, v.dt * 3);   // a Glowsight Brew
    cam.position.set(v.eye.x, v.eye.y, v.eye.z);
    cam.rotation.set(v.pitch, v.yaw, v.roll || 0);
    this.fitView(v.view);
    const fov = this.fovK === 1 ? v.fov : 2 * Math.atan(Math.tan(v.fov * Math.PI / 360) * this.fovK) * 180 / Math.PI;
    if (Math.abs(cam.fov - fov) > 0.1) { cam.fov += (fov - cam.fov) * Math.min(1, v.dt * 10); cam.updateProjectionMatrix(); }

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
    // shadow box follows the player, snapped to shadow texels so edges don't crawl
    const snap = 72 / 2048;
    const px = Math.round(v.player.x / snap) * snap, py = Math.round(v.player.y / snap) * snap, pz = Math.round(v.player.z / snap) * snap;
    this.sun.target.position.set(px, py, pz);
    this.sun.position.set(px + dir.x * 120, py + dir.y * 120, pz + dir.z * 120);

    U.uUnder.value = v.underwater ? 1 : 0;
    if (this.rich) this.richLight(v, day, amb);
    this.biomeFog(v, day);
    this.weatherLight(v);
    this.farland?.frame(v, world);                   // the distant land, and the fog reaching out to it
    if (v.wind) U.uWind.value.set(v.wind[0], v.wind[1], v.wind[2] * (v.gust ?? 1));
    if (v.season) U.uSeason.value.set(v.season.fresh || 0, v.season.autumn || 0, v.season.bare || 0, v.season.snow || 0);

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
        for (let i = 0; i < uv.count; i++) uv.setXY(i, ((t % 16) + this.crackUV0[i * 2]) / 16, 1 - (Math.floor(t / 16) + 1 - this.crackUV0[i * 2 + 1]) / ATLAS_ROWS);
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
      // a soldier's blow (the sword arm comes down), or one who has yielded, kneeling (siege.js)
      if (m.swingT > 0) { m.swingT -= v.dt || 0.016; for (const [pivot, sign, arm] of g.userData.limbs) if (arm && sign > 0) pivot.rotation.x = -1.9 + (0.3 - m.swingT) * 6; }
      if (m.yielded) { g.position.y -= 0.42 * look.body; for (const [pivot, , arm] of g.userData.limbs) pivot.rotation.x = arm ? 0.25 : -1.45; }
      // a pose for photo mode (photo.js): waving, cheering or sitting
      if (m.id === 'photo-me') for (const [pivot] of g.userData.limbs) pivot.rotation.z = 0;
      if (m.pose === 'wave') for (const [pivot, sign, arm] of g.userData.limbs) { if (arm && sign > 0) { pivot.rotation.x = 0; pivot.rotation.z = -2.6 + Math.sin(U.uTime.value * 8) * 0.3; } }
      if (m.pose === 'cheer') for (const [pivot, sign, arm] of g.userData.limbs) { if (arm) { pivot.rotation.x = 0; pivot.rotation.z = sign * -2.7; } }
      if (m.pose === 'sit') { g.position.y -= 0.42; for (const [pivot, , arm] of g.userData.limbs) pivot.rotation.x = arm ? -0.3 : -1.5; }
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
        mesh.scale.setScalar((b.scale || 1) * (geo.userData.decor ? 1.1 : geo.userData.atlas ? 1.4 : b.egg ? 0.9 : 1.35));
        mesh.userData.lift = b.fixed ? 0 : geo.userData.atlas ? 0.12 : 0.15;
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

    this.drawBugs(v.bugs || [], world, v.player);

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
      p.vy -= (p.float ? p.g : 18) * v.dt; p.x += p.vx * v.dt; p.y += p.vy * v.dt; p.z += p.vz * v.dt;
      if (!p.float && world.isSolid(p.x, p.y, p.z)) { p.y = Math.floor(p.y) + 1.01; p.vy = 0; p.vx *= 0.5; p.vz *= 0.5; }
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      if (p.float) { const k = Math.max(0.35, day) * Math.min(1, p.life); col[i * 3] = p.r * k; col[i * 3 + 1] = p.g2 * k; col[i * 3 + 2] = p.b * k; return; }
      const L = world.light(p.x, p.y, p.z), k = Math.max(0.08, Math.max((L.sky / 15) ** 2 * day, (L.blk / 15) ** 1.7));
      col[i * 3] = p.r * k; col[i * 3 + 1] = p.g * k; col[i * 3 + 2] = p.b * k;
    });
    P.geo.setDrawRange(0, P.list.length);
    P.geo.attributes.position.needsUpdate = true;
    P.geo.attributes.color.needsUpdate = true;

    this.updateFlames(v);
    this.updateHearts(v.dt);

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
  // A land's own air (land2.js KINDS fog: [colour, amount], v.biomeFog): misty swamps, dusty
  // badlands. Eased over a few seconds as you walk from one to the next.
  biomeFog(v, day) {
    const T = this.T, U = this.U;
    const want = v.biomeFog && !v.underwater ? v.biomeFog : null;
    if (!this.bf) this.bf = { col: new T.Color(), amt: 0 };
    const k = Math.min(1, (v.dt || 0) * 0.6);
    if (want) this.bf.col.lerp(new T.Color(want[0]), this.bf.amt < 0.01 ? 1 : k);
    this.bf.amt += ((want ? want[1] : 0) - this.bf.amt) * k;
    if (this.bf.amt < 0.005 || v.underwater) return;
    const f = this.scene.fog, a = this.bf.amt;
    f.color.lerp(this.bf.col.clone().multiplyScalar(0.2 + 0.8 * day), a);
    f.near *= 1 - a * 0.8;
    U.uFogColor.value.copy(f.color); U.uFogNear.value = f.near;
    this.renderer.setClearColor(f.color);
  }

  // The weather (weather.js weatherView): grey skies and dim light (wet), the sun going in and out behind
  // clouds (cloud), fog closing in (mist, sea fog, a blizzard, a sandstorm), lightning; with Shaders, a flatter,
  // greyer grade under cloud and the heat's shimmer over a hot desert.
  weatherLight(v) {
    const T = this.T, U = this.U, wet = v.wet || 0, fl = v.flash || 0, cloud = v.cloud || 0, fog = v.underwater ? 0 : (v.fog || 0);
    U.uWet.value = wet; U.uBolt.value = fl; U.uCloud.value = cloud;
    U.uRainbow.value = v.rainbow || 0;
    const fc = v.fogCol || [0.8, 0.8, 0.8], day = Math.max(0.08, v.daylight ?? 1);
    U.uFogTint.value.set(fc[0] ** 2.2 * day, fc[1] ** 2.2 * day, fc[2] ** 2.2 * day, Math.min(0.92, fog * 0.95));
    if (this.rich) { this.grading.shimmer = v.shimmer || 0; this.grading.time = U.uTime.value; }
    if (wet <= 0.001 && fl <= 0.001 && cloud <= 0.001 && fog <= 0.001) return;
    const grey = (c, k, dim = 1) => { const l = (c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722) * dim; c.lerp(new T.Color(l * 0.92, l * 0.96, l * 1.06), k); };
    // the sun behind passing clouds: in and out when partly cloudy, gone when overcast
    const t = U.uTime.value, pass = 0.5 + 0.5 * Math.sin(t * 0.07) * Math.sin(t * 0.031 + 1.3);
    const shade = Math.max(wet, cloud * (cloud < 0.9 ? 0.75 * pass : 0.7), fog * 0.6);
    this.sun.intensity *= 1 - 0.85 * shade;
    U.uSunCol.value.multiplyScalar(1 - 0.85 * shade);
    grey(U.uSkyAmb.value, wet * 0.6);
    U.uSkyAmb.value.multiplyScalar(1 - 0.3 * wet).add(new T.Color(0.5, 0.55, 0.7).multiplyScalar(fl * 0.9));
    if (!v.underwater) {
      const f = this.scene.fog;
      grey(f.color, wet * 0.85, 0.55); f.color.add(new T.Color(0.35, 0.38, 0.5).multiplyScalar(fl));
      f.near *= 1 - 0.45 * wet; f.far *= 1 - 0.22 * wet;
      if (fog > 0.001) {
        // fog closes in: a blizzard or a sandstorm to a few blocks, morning mist to a soft wall
        f.color.lerp(new T.Color(fc[0], fc[1], fc[2]).multiplyScalar(0.25 + 0.75 * day), Math.min(1, fog * 1.1));
        f.near = Math.max(1, f.near * (1 - 0.95 * fog)); f.far = Math.max(10, f.far * (1 - 0.82 * fog));
      }
      U.uFogColor.value.copy(f.color); U.uFogNear.value = f.near; U.uFogFar.value = f.far;
      this.renderer.setClearColor(f.color);
    }
    if (!this.rich) {
      const su = this.sky.material.uniforms;
      grey(su.uTop.value, wet * 0.9, 0.42); grey(su.uHorizon.value, wet * 0.9, 0.55);
      grey(su.uTop.value, cloud * 0.35); grey(su.uHorizon.value, cloud * 0.3);
      if (fog > 0.001) { su.uTop.value.lerp(this.scene.fog.color, fog * 0.8); su.uHorizon.value.lerp(this.scene.fog.color, Math.min(1, fog * 1.2)); }
      su.uTop.value.add(new T.Color(0.4, 0.45, 0.6).multiplyScalar(fl)); su.uHorizon.value.add(new T.Color(0.4, 0.45, 0.6).multiplyScalar(fl));
      su.uGlow.value.multiplyScalar(1 - Math.max(wet, fog));
      su.uNight.value *= 1 - Math.max(wet, fog);
    } else {
      if (this.cloudCol) grey(this.cloudCol, Math.max(wet, cloud * 0.25), 0.6);
      const G = this.grading;
      G.sat *= 1 - 0.28 * Math.max(wet, cloud * 0.5);
      G.rayAmt *= 1 - Math.max(wet, cloud * 0.8, fog);
      G.bloom *= 1 - 0.3 * wet;
    }
  }

  // What falls, in a box around the camera, stopping at the first solid block below each drop (so not indoors):
  // rain (streaks), snow (drifting flakes), sleet (both), hail (white pellets that bounce), dust (a sandstorm's
  // grains, blown along). The wind slants and carries it. Options → Weather effects draws less, or none.
  precipitation(v, world) {
    const T = this.T, N = 700, amt = v.precip || 0, form = v.form || (v.snow ? 'snow' : 'rain');
    if (!this.precip) {
      const rg = new T.BufferGeometry();
      rg.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(N * 6), 3));
      const rain = new T.LineSegments(rg, new T.LineBasicMaterial({ color: 0xa9b6cc, transparent: true, opacity: 0.55, fog: false }));
      const sg = new T.BufferGeometry();
      sg.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(N * 3), 3));
      const snow = new T.Points(sg, new T.PointsMaterial({ color: 0xf4f8ff, size: 0.13, transparent: true, opacity: 0.9, fog: true }));
      rain.frustumCulled = snow.frustumCulled = false;
      this.scene.add(rain, snow);
      this.precip = { rain, snow, drops: Array.from({ length: N }, () => ({ x: 0, y: -999, z: 0, ground: -999, s: Math.random(), vy: 0 })) };
    }
    const Pp = this.precip, n = Math.floor(N * Math.min(1, amt * 1.2));
    const lines = form === 'rain' || form === 'sleet', points = form !== 'rain';
    Pp.rain.visible = lines && n > 0; Pp.snow.visible = points && n > 0;
    if (!n) return;
    const cx = v.eye.x, cy = v.eye.y, cz = v.eye.z, R = 14, t = this.U.uTime.value;
    const rp = Pp.rain.geometry.attributes.position.array, sp = Pp.snow.geometry.attributes.position.array;
    const [wx, wz, ws] = v.wind || [0, 0, 0], g = v.gust ?? 1, dt = v.dt;
    const sm = Pp.snow.material;
    sm.size = form === 'hail' ? 0.1 : form === 'dust' ? 0.07 : 0.13;
    sm.color.set(form === 'dust' ? 0xd2aa72 : form === 'hail' ? 0xe8f0fa : 0xf4f8ff);
    for (let i = 0; i < N; i++) {
      const d = Pp.drops[i];
      if (i >= n) { rp.fill(0, i * 6, i * 6 + 6); sp[i * 3 + 1] = -999; continue; }
      const f = form === 'sleet' ? (i & 1 ? 'snow' : 'rain') : form;
      if (f === 'dust') {
        // blown along the ground, rising and falling a little
        d.x += wx * (6 + 10 * ws) * g * dt * (0.7 + d.s * 0.6); d.z += wz * (6 + 10 * ws) * g * dt * (0.7 + d.s * 0.6);
        d.y += Math.sin(t * 2.3 + d.s * 40) * dt * 0.8;
      } else if (f === 'hail') {
        d.vy = (d.vy || -14) - 20 * dt; d.y += d.vy * dt;
        d.x += wx * ws * 3 * dt; d.z += wz * ws * 3 * dt;
        if (d.y < d.ground && !d.b) { d.y = d.ground; d.vy = 2.2 + d.s * 2; d.b = 1; }     // a bounce
      } else {
        const fall = f === 'snow' ? 1.6 : 20, blow = f === 'snow' ? 5 : 7;
        d.y -= fall * dt * (0.8 + d.s * 0.4);
        d.x += wx * ws * blow * g * dt; d.z += wz * ws * blow * g * dt;
        if (f === 'snow') { d.x += Math.sin(t * 0.9 + d.s * 20) * dt * 0.5; d.z += Math.cos(t * 0.7 + d.s * 13) * dt * 0.5; }
      }
      if (d.y < d.ground - (d.b ? 0 : 0.01) && (f !== 'hail' || d.b) || d.y < cy - 10 || d.y > cy + 16 || Math.abs(d.x - cx) > R || Math.abs(d.z - cz) > R) {
        d.x = cx + (Math.random() * 2 - 1) * R; d.z = cz + (Math.random() * 2 - 1) * R;
        if (f === 'dust') { d.x -= wx * R * 0.9 * Math.random(); d.z -= wz * R * 0.9 * Math.random(); }
        d.y = f === 'dust' ? cy - 2 + Math.random() * 6 : cy + 4 + Math.random() * 10;
        d.vy = -14 - d.s * 4; d.b = 0;
        d.ground = world.surface(Math.floor(d.x), Math.floor(d.z)) + 1;
        if (d.ground > d.y) d.y = -999;          // under a roof or a cliff: none here
      }
      if (f !== 'rain') { sp[i * 3] = d.x; sp[i * 3 + 1] = d.y; sp[i * 3 + 2] = d.z; if (lines) rp.fill(0, i * 6, i * 6 + 6); }
      else {
        // a streak, leaning with the wind
        rp[i * 6] = d.x; rp[i * 6 + 1] = d.y; rp[i * 6 + 2] = d.z;
        rp[i * 6 + 3] = d.x - wx * ws * 0.4; rp[i * 6 + 4] = d.y + 0.7; rp[i * 6 + 5] = d.z - wz * ws * 0.4 + 0.02;
        if (points) sp[i * 3 + 1] = -999;
      }
    }
    const L = world.light(cx, cy, cz), lit = 0.25 + 0.75 * Math.max(v.daylight, (v.flash || 0));
    if (lines) { Pp.rain.geometry.attributes.position.needsUpdate = true; Pp.rain.material.opacity = 0.6 * lit * (0.4 + 0.6 * L.sky / 15); }
    if (points) { Pp.snow.geometry.attributes.position.needsUpdate = true; sm.opacity = (form === 'dust' ? 0.75 : 0.9) * lit * (0.4 + 0.6 * L.sky / 15); }
  }

  // A leaf falling from a tree in autumn (seasons.js): it drifts down slowly and goes with the wind.
  leaf(x, y, z, rgb, wind) {
    if (this.parts.list.length >= this.parts.max) return;
    const [wx, wz, ws] = wind || [0, 0, 0];
    this.parts.list.push({ x, y, z, vx: wx * ws * 1.5 + (Math.random() - 0.5) * 0.4, vy: -0.3, vz: wz * ws * 1.5 + (Math.random() - 0.5) * 0.4,
      life: 3 + Math.random() * 2, g: 0.12, float: true, leaf: true, r: rgb[0], g2: rgb[1], b: rgb[2] });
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
    this.drawn = (this.drawn || 0) + 1;     // frames really drawn (photo.js's shutter keeps one just drawn)
    if (!this.rich) { r.render(scene, cam); return; }
    // mirror image for still water at sea level, when you're above it and it's in view
    const W = this.waterU;
    W.uReflOn.value = 0;
    cam.updateMatrixWorld();
    if (!this.U.uUnder.value && cam.position.y > WATER_PLANE + 0.05) {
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
        mc.position.set(cam.position.x, 2 * WATER_PLANE - cam.position.y, cam.position.z);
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
        r.shadowMap.autoUpdate = false;       // the main pass reuses the shadow map just drawn
        hidden.forEach((o, i) => { o.visible = vis[i]; });
        for (const m of this.chunkMeshes.values()) if (m.water) m.water.visible = true;
        this.sky.position.copy(cam.position);
        W.uRefl.value = this.reflRT.texture;
        W.uReflOn.value = 1;
      }
    }
    // photo mode's look (photo.js): a filter's grade and the vignette, for this frame only
    const v = this.photoGrade, T = this.T;
    const G = v ? { ...this.grading, ...v, ...(v.gain ? { gain: new T.Color(...v.gain), lift: new T.Color(...v.lift) } : {}) } : this.grading;
    this.post.render((target) => { r.setRenderTarget(target); r.render(scene, cam); }, G);
    r.shadowMap.autoUpdate = true;
  }
}
