// Cragmoor's 3D view, on the kit's Three.js scene.
//
// Lighting, in the spirit of modern block-game shader packs but cheap enough for a phone:
//  - smooth per-vertex sky and block light with ambient occlusion (from mesh.js)
//  - sun (or moon) with real shadows, only where the sky reaches
//  - warm, flickering torchlight, and a moving light around you when you hold a torch
//  - a sky that goes through dawn, noon, sunset and a starry night, with fog to match
//  - water with waves, sun glints and depth tint; leaves and plants sway in the wind
// Day and night only change shader uniforms: nothing is rebuilt as time passes.

import { CHUNK, HEIGHT, BLOCKS, ITEMS, tile, blockBoxes, B } from './defs.js';
import { MOBS } from './mobs.js';
import { paintAtlas, paintIcons, tilePixels } from './textures.js';

const WATER_TILE = BLOCKS[B.water].side;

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
    camera.rotation.order = 'YXZ';
    scene.add(camera);

    // ---- textures
    const { canvas, avg } = paintAtlas();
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
    };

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
          ${world ? 'attribute vec4 lightData;' : 'uniform vec4 uLight;'}
          uniform float uTime;
          varying vec4 vLight; varying vec3 vWorldP; varying vec3 vWN;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          ${world ? `vLight = lightData;
          if (lightData.w > 0.0) {
            vec3 wp0 = (modelMatrix * vec4(transformed, 1.0)).xyz;
            transformed.x += sin(uTime * 1.6 + wp0.x * 0.7 + wp0.z * 0.4) * 0.045 * lightData.w;
            transformed.z += cos(uTime * 1.2 + wp0.z * 0.6 + wp0.y * 0.3) * 0.035 * lightData.w;
          }` : 'vLight = uLight;'}
          vWN = normalize(mat3(modelMatrix) * objectNormal);`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec4 vLight; varying vec3 vWorldP; varying vec3 vWN;
          uniform vec3 uSkyAmb; uniform vec3 uTorch; uniform vec4 uHand; uniform float uMinLight; uniform float uFlash;`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          float skyL = vLight.x, blkL = vLight.y;
          float ao = mix(0.38, 1.0, vLight.z);
          vec3 wn = normalize(vWN);
          float face = wn.y > 0.5 ? 1.0 : wn.y < -0.5 ? 0.55 : abs(wn.x) > 0.5 ? 0.74 : 0.86;
          reflectedLight.directDiffuse *= smoothstep(0.4, 0.95, skyL) * mix(0.6, 1.0, vLight.z);
          float hd = length(vWorldP - uHand.xyz);
          float handL = uHand.w * clamp(1.0 - hd / 11.0, 0.0, 1.0);
          float torchL = max(pow(blkL, 1.7), handL * handL);
          vec3 amb = uSkyAmb * skyL * skyL + uTorch * torchL + vec3(uMinLight);
          reflectedLight.indirectDiffuse = diffuseColor.rgb * amb * ao * face;
          totalEmissiveRadiance += vec3(uFlash * 0.6, 0.0, 0.0);`);
    };
    mat.customProgramCacheKey = () => (world ? 'cm-world' : 'cm-obj');
    return mat;
  }

  makeWaterMaterial() {
    const T = this.T;
    const tu = (WATER_TILE % 16) / 16, tv = 1 - (Math.floor(WATER_TILE / 16) + 1) / 16;
    return new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide,
      uniforms: { ...this.U, map: { value: this.atlas }, uTile: { value: new T.Vector2(tu, tv) } },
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
        varying vec4 vLight; varying vec3 vWorldP; varying vec3 vN; varying float vDist;
        void main() {
          vec2 p = abs(vN.y) > 0.5 ? vWorldP.xz : vec2(vWorldP.x + vWorldP.z, vWorldP.y);
          vec2 uv = uTile + fract(p * 0.25 + vec2(uTime * 0.03, uTime * 0.017)) / 16.0;
          vec3 base = texture2D(map, uv).rgb;
          float sky = vLight.x, blk = vLight.y;
          vec3 light = uSkyAmb * sky * sky * 1.4 + uTorch * pow(blk, 1.7) + vec3(uMinLight) + uSunCol * 0.25 * sky;
          vec3 col = base * light;
          // waves and a sun glint
          vec3 n = normalize(vec3(sin(vWorldP.x * 1.7 + uTime * 1.9) * 0.08 + sin(vWorldP.z * 2.3 + uTime) * 0.05, 1.0, cos(vWorldP.z * 1.9 + uTime * 1.5) * 0.08));
          if (abs(vN.y) < 0.5) n = normalize(vN);
          vec3 v = normalize(cameraPosition - vWorldP);
          float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
          vec3 h = normalize(v + normalize(uSunDir));
          float spec = pow(max(dot(n, h), 0.0), 90.0) * smoothstep(0.6, 1.0, sky);
          col += uSunCol * spec * 1.6 + uSkyAmb * fres * 0.5 * sky;
          float a = mix(0.62, 0.9, fres) ;
          float f = smoothstep(uFogNear, uFogFar, vDist);
          col = mix(col, uFogColor, f);
          gl_FragColor = vec4(col, a);
          #include <colorspace_fragment>
        }`,
    });
  }

  makeSky() {
    const T = this.T;
    const mat = new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false,
      uniforms: { uTop: { value: new T.Color() }, uHorizon: { value: new T.Color() }, uSunDir: this.U.uSunDir, uGlow: { value: new T.Color() }, uNight: { value: 0 }, uTime: this.U.uTime },
      vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uGlow; uniform float uNight; uniform float uTime;
        varying vec3 vDir;
        float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        void main() {
          vec3 d = normalize(vDir);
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

  makeClouds() {
    const T = this.T;
    const c = new OffscreenCanvas(128, 128), g = c.getContext('2d');
    const img = g.createImageData(128, 128);
    // blocky clouds: random cells grown into blobs
    const cells = new Uint8Array(128 * 128);
    let seed = 7;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 70; i++) {
      const cx = Math.floor(r() * 128), cy = Math.floor(r() * 128), w = 3 + Math.floor(r() * 10), h = 2 + Math.floor(r() * 6);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (r() < 0.85) cells[((cy + y) & 127) * 128 + ((cx + x) & 127)] = 1;
    }
    for (let i = 0; i < 128 * 128; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = cells[i] ? 200 : 0; }
    g.putImageData(img, 0, 0);
    const tex = new T.CanvasTexture(c);
    tex.magFilter = T.NearestFilter; tex.minFilter = T.LinearFilter;
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(4, 4);
    this.cloudTex = tex;
    const m = new T.Mesh(new T.PlaneGeometry(1536, 1536), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: T.DoubleSide, opacity: 0.85 }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 118;
    return m;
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
  }

  removeChunk(c) {
    const m = this.chunkMeshes.get(c.key);
    if (!m) return;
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
    if (g) return g;
    const T = this.T;
    const t = MOBS[m.type];
    g = new T.Group();
    const mat = this.litMaterial(new T.MeshLambertMaterial({ vertexColors: true }));
    g.userData = { mat, limbs: [] };
    for (const [name, w, h, d, x, y, z, col, kind] of t.model) {
      const geo = new T.BoxGeometry(w, h, d);
      const c = new T.Color(col);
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
      } else {
        mesh.position.set(x, y, z);
        g.add(mesh);
      }
      void name;
    }
    this.scene.add(g);
    this.mobMeshes.set(m.id, g);
    return g;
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
    if (id < 0 || id == null) {
      // a bare arm
      const geo = new T.BoxGeometry(0.14, 0.14, 0.5);
      const cols = [];
      for (let i = 0; i < geo.attributes.position.count; i++) cols.push(0.86, 0.66, 0.5);
      geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      mesh = new T.Mesh(geo, vmat);
      mesh.position.set(0.3, -0.28, -0.35);
      mesh.rotation.set(0.25, -0.2, 0);
    } else if (b && ['cube', 'cutout', 'slab', 'cactus', 'bed'].includes(b.shape)) {
      const geo = new T.BoxGeometry(0.17, 0.17, 0.17);
      const uv = geo.attributes.uv;
      // BoxGeometry face order: +x, -x, +y, -y, +z, -z
      const tiles = [b.side, b.side, b.top, b.bottom, b.side, b.side];
      for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
        const i = f * 4 + k, t = tiles[f];
        uv.setXY(i, ((t % 16) + uv.getX(i)) / 16, 1 - (Math.floor(t / 16) + 1 - uv.getY(i)) / 16);
      }
      mesh = new T.Mesh(geo, mat);
      mesh.position.set(0.3, -0.26, -0.45);
      mesh.rotation.set(0.15, 0.7, 0);
    } else {
      // A flat item, given depth: one little box per opaque pixel of its picture.
      const t = b ? b.side : ITEMS[id].icon;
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
      mesh = new T.Mesh(geo, vmat);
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

  // ------------------------------------------------------------ every frame
  // v: { player, eye, yaw, pitch, time (0..1), daylight, sunDir, mobs, spits, target, crack, hand, handTorch, underwater, viewDist, bob, fov, dt }
  frame(v, world) {
    const T = this.T, cam = this.camera, U = this.U;
    U.uTime.value += v.dt;
    cam.position.set(v.eye.x, v.eye.y, v.eye.z);
    cam.rotation.set(v.pitch, v.yaw, v.roll || 0);
    if (Math.abs(cam.fov - v.fov) > 0.1) { cam.fov += (v.fov - cam.fov) * Math.min(1, v.dt * 10); cam.updateProjectionMatrix(); }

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

    let fogCol = hor.clone(), fogNear = v.viewDist * 0.55, fogFar = v.viewDist;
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

    // ---- held torch lights the way
    U.uHand.value.set(v.eye.x, v.eye.y - 0.3, v.eye.z, v.handTorch ? 0.85 + 0.06 * Math.sin(U.uTime.value * 9) : 0);

    // ---- clouds
    this.clouds.position.set(cam.position.x, 118, cam.position.z);
    this.cloudTex.offset.set((cam.position.x + U.uTime.value * 1.2) / 384, -cam.position.z / 384);
    this.clouds.material.color.copy(mixc('#2a3040', '#ffffff', day)).lerp(new T.Color('#ffc09a'), sunset * 0.4);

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

    // ---- the hand
    this.setHandItem(v.hand);
    const L = world.light(v.eye.x, v.eye.y, v.eye.z);
    for (const m of this.handMats) m.userData.uLight.value.set(L.sky / 15, Math.max(L.blk / 15, v.handTorch ? 0.85 : 0), 1, 0);
    this.swing = Math.max(0, this.swing - v.dt * 4);
    const s = Math.sin(this.swing * Math.PI);
    this.hand.position.set(Math.sin(v.bob * 0.5) * 0.012, Math.abs(Math.cos(v.bob * 0.5)) * 0.014 - s * 0.08, -s * 0.05);
    this.hand.rotation.set(-s * 0.9, s * 0.25, 0);
  }

  doSwing() { if (this.swing < 0.4) this.swing = 1; }
}
