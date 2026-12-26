// The 3D view of a game with `renderer: 'webgpu'`: Three.js drawing with WebGPU, for realistic materials, models made in
// Blender, many lights and effects over the picture. A browser without WebGPU, or one whose WebGPU doesn't start, gets the
// same scene through WebGL 2, by itself: the game's code is the same (k.three.gpu says which, for its quality levels).
// So does an iPhone or iPad: on the owner's (December 2026) the WebGPU picture shook while the 2D canvas over it was still.
// Try it there again with ?webgpu in the address.
//
// Differs from `renderer: 'three'`: materials and effects are nodes (k.three.THREE.TSL), never GLSL text; the frame is
// drawn with THREE.RenderPipeline when there are effects (k.three.render). A game's own files, awaited in an async part of it:
//   await k.three.model(new URL('./buggy.glb', import.meta.url))    { scene, animations, … }; meshopt-packed is fine
//   await k.three.texture(url, { color: true, repeat: true })       color: a picture of colours, not of numbers;
//                                                                   flip: false for a picture that belongs to a model
//   await k.three.sky(url)                                          an .hdr, ready for scene.environment / background

import { vault } from './vault.js';

const BROKE = 'webgpu-broke';      // (kept for the tab) it was lost while playing: WebGL from then on
const WAIT = 4000;       // ms: a WebGPU that hasn't started by then isn't going to

const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export async function openGpu(T) {
  const make = async (forceWebGL) => {
    const canvas = document.createElement('canvas');
    canvas.className = 'fa-gl';
    const renderer = new T.WebGPURenderer({ canvas, antialias: true, powerPreference: 'high-performance', forceWebGL });
    renderer.info.autoReset = false;       // (loop.js does)
    let late;
    await Promise.race([renderer.init(), new Promise((_, no) => { late = setTimeout(() => no(new Error('WebGPU did not start')), forceWebGL ? 15000 : WAIT); })]).finally(() => clearTimeout(late));
    return { canvas, renderer, gpu: !!renderer.backend.isWebGPUBackend };
  };
  const asked = new URLSearchParams(location.search);       // (?webgl, ?webgpu: to try the other one)
  const old = asked.has('webgl') || !!vault.tab.get(BROKE) || !navigator.gpu || (apple() && !asked.has('webgpu'));
  try { return await make(old); } catch (e) { if (old) throw e; console.warn(`WebGL instead: ${e.message}`); return make(true); }
}

// The device was lost (loop.js opens the page again): WebGPU isn't trusted again in this tab
export const gpuLost = (three) => { if (three.gpu) vault.tab.set(BROKE, 1); };

// What loads a game's own files, for k.three
export function gpuFiles(T, renderer) {
  // Pictures go to the graphics chip one a frame: all at once in the first frame that needs them is a freeze
  let queue = Promise.resolve();
  const given = (t) => (queue = queue.then(() => new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 100); })).then(() => { renderer.initTexture(t); return t; }));
  const gltf = new T.GLTFLoader().setMeshoptDecoder(T.MeshoptDecoder), pictures = new T.TextureLoader();
  return {
    files: true,
    model: (url) => gltf.loadAsync(String(url)),
    async texture(url, { color = false, repeat = false, flip } = {}) {
      const t = await pictures.loadAsync(String(url));
      if (color) t.colorSpace = T.SRGBColorSpace;
      if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
      t.anisotropy = Math.min(8, renderer.getMaxAnisotropy?.() || 8);
      if (flip != null) t.flipY = flip;
      return given(t);
    },
    async sky(url) {
      const t = await new T.HDRLoader().loadAsync(String(url));
      t.mapping = T.EquirectangularReflectionMapping;
      return t;
    },
  };
}
