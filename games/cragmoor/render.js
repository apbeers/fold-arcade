// Cragmoor's 3D view, on the kit's Three.js scene.
//
// Lighting, in the spirit of modern block-game shader packs but cheap enough for a phone:
//  - smooth per-vertex sky and block light with ambient occlusion (from mesh.js)
//  - sun (or moon) with real shadows, only where the sky reaches
//  - warm, flickering torchlight, and a moving light around you when you hold a torch
//  - a sky that goes through dawn, noon, sunset and a starry night, with fog to match
//  - water with waves, sun glints and depth tint; leaves and plants sway in the wind
// Day and night only change shader uniforms: nothing is rebuilt as time passes.

import { CHUNK, HEIGHT, SEA, BLOCKS, B } from './defs.js';
import { paintAtlas, paintIcons, paintPack, PACKS } from './textures.js';
import { NIGHT_SKY } from './atmos.js';
import { Post } from './post.js';
import { methods as m0 } from './render/materials.js';
import { methods as m1 } from './render/sky.js';
export { SKY_GLSL } from './render/sky.js';
import { methods as m2 } from './render/effects.js';
import { methods as m3 } from './render/models.js';
import { methods as m4 } from './render/frame.js';
import { methods as m5 } from './render/clouds.js';
import { methods as m6 } from './render/precip.js';
import { methods as m7 } from './render/skyfx.js';
import { methods as m8, CULL_LAYER } from './render/visibility.js';
import { methods as m9 } from './render/looks.js';
import { methods as m10 } from './render/motes.js';
import { methods as m11 } from './render/grass.js';
import { POS_SCALE, POS_OFF } from './mesh.js';

export const WATER_TILE = BLOCKS[B.water].side;
export const WATER_PLANE = SEA - 0.17;     // sea surface: top of a source block (0.88) less the wave offset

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
      uSway: { value: new THREE.Vector4(0, 0.8, 0.02, 0) },          // the sway's clock, swing and lean downwind (render/looks.js swayFor)
      uWind: { value: new THREE.Vector3(1, 0, 0.2) },              // direction (x, z) and strength 0..1: leaves and grass sway
      uSeason: { value: new THREE.Vector4(0, 0, 0, 0) },           // seasons.js: spring's fresh green, autumn colour, bare twigs, snow cover
      uRelief: { value: 0 },                     // the Relief texture pack: raised and lowered pixels
      uReliefAmt: { value: 2.6 },
      uHeight: { value: null },                  // its height map
      // Shaders' looks (render/looks.js): x coloured light, y water's depth and caustics, z glowing blocks, w wet ground;
      // x mist, y the night sky, z puddles, w the grade
      uLooks: { value: new THREE.Vector4(0, 0, 0, 0) },
      uLooks2: { value: new THREE.Vector4(0, 0, 0, 0) },
      uGroundWet: { value: 0 },
      uMist: { value: new THREE.Vector4(0, 66, 9, 0) },          // amount, height, how fast it thins above
      uMistCol: { value: new THREE.Color(0.6, 0.65, 0.7) },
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
    // (in the meshes' own packed units: mesh.js POS_SCALE, POS_OFF)
    this.chunkSphere = new THREE.Sphere(new THREE.Vector3((CHUNK / 2 + POS_OFF) * POS_SCALE, (HEIGHT / 2 + POS_OFF) * POS_SCALE, (CHUNK / 2 + POS_OFF) * POS_SCALE), Math.hypot(CHUNK / 2, HEIGHT / 2, CHUNK / 2) * POS_SCALE);
    this.worldDepthMat = this.tileDepthMaterial();
    sun.shadow.camera.layers.enable(CULL_LAYER);      // chunks culled from view still cast shadows (render/visibility.js)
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

  // ------------------------------------------------------------ chunks
  // A tint buffer that changes nothing (128 = as painted), for meshes made without one.
  plainTint(n) { return new Uint8Array(n).fill(128); }

  setChunk(c, data) {
    this.shadowGen = (this.shadowGen || 0) + 1;   // the shadow map is drawn again (frame.js)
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
      g.setAttribute('tintData', new T.BufferAttribute(m.tint || this.plainTint(m.pos.length), 3, true));   // biome colours (mesh.js)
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
    this.sectionsOf(c, meshes, data);               // cave culling (render/visibility.js)
    if (data.flames?.length) this.chunkFlames.set(c.key, { x: c.cx * CHUNK, z: c.cz * CHUNK, f: data.flames });
    this.grassChunk(c, data.tufts);                  // where grass and flowers grow near you (render/grass.js)
    this.farland?.chunk(c, true);                    // the distant land isn't drawn where this is (farland.js)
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

  // What moves that casts a shadow in the shadow box (creatures, loose items, the hand), as a number that
  // changes when any of them moves (frame.js redraws the shadow map only then)
  castersKey(px, pz) {
    let h = 0;
    const add = (o) => { if (!o.visible || !o.castShadow && !o.isGroup) return false; const p = o.position; if (Math.abs(p.x - px) > 40 || Math.abs(p.z - pz) > 40) return false;
      h = (h * 31 + Math.round(p.x * 32) * 7 + Math.round(p.y * 32) * 13 + Math.round(p.z * 32) * 17 + Math.round(o.rotation.y * 64)) | 0; return true; };
    for (const g of this.mobMeshes.values()) if (add(g)) for (const c of g.children) if (c.rotation.x) h = (h * 31 + Math.round(c.rotation.x * 64)) | 0;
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

  // Draw the frame (the kit calls this instead of its plain render when the game sets it).
  render() {
    const r = this.renderer, scene = this.scene, cam = this.camera;
    this.drawn = (this.drawn || 0) + 1;     // frames really drawn (photo.js's shutter keeps one just drawn)
    // the shadow map only when something in it changed (frame.js: shadowDirty), else last frame's is kept
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = this.shadowDirty !== false;
    this.shadowDirty = false;
    this.shadowDraws = (this.shadowDraws || 0) + (r.shadowMap.needsUpdate ? 1 : 0);
    if (!this.rich) { r.render(scene, cam); return; }
    // mirror image for still water at sea level, when you're above it and it's in view
    const W = this.waterU, PY = this.planeY ?? WATER_PLANE;     // the mirror's height (render/frame.js waterPlane)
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
    // photo mode's look (photo.js): a filter's grade and the vignette, for this frame only
    const v = this.photoGrade, T = this.T;
    const G = v ? { ...this.grading, ...v, ...(v.gain ? { gain: new T.Color(...v.gain), lift: new T.Color(...v.lift) } : {}) } : this.grading;
    this.post.render((target) => { r.setRenderTarget(target); r.render(scene, cam); r.shadowMap.needsUpdate = false; }, G);
  }
}
// the rest of Renderer's methods live in render/materials.js, render/sky.js, render/effects.js, render/models.js, render/frame.js,
// render/clouds.js, render/precip.js, render/skyfx.js, render/visibility.js, render/looks.js, render/motes.js, render/grass.js
Object.assign(Renderer.prototype, m0, m1, m2, m3, m4, m5, m6, m7, m8, m9, m10, m11);
