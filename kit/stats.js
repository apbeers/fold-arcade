// The stats overlay every game gets: frames per second, how long each frame takes, memory, and
// for 3D games what the GPU holds. Shown in the game's top-left corner.
//
// On or off is one setting for the whole arcade, kept on this phone: Settings → Show stats, or F3 on a computer.

import { settings } from './storage.js';

const mb = (b) => `${(b / 1048576).toFixed(0)} MB`;

export function createStats({ parent, three = null }) {
  const el = document.createElement('div');
  el.id = 'fa-stats';
  el.hidden = true;
  parent.append(el);
  let on = !!settings.get('stats'), frames = 0, t0 = performance.now(), work = 0, workN = 0, worst = 0, last = '';
  const api = {
    quality: null,   // k.quality (kit.js sets it): the graphics level, when the game has levels
    get on() { return on; },
    set(v) { on = !!v; settings.set('stats', on); el.hidden = !on; },
    // place it over the game's top-left corner, below the status bar (CSS px)
    place(x, y) { el.style.left = `${x}px`; el.style.top = `${y}px`; },
    // each drawn frame: ms spent in update + draw
    frame(ms) {
      if (!on) return;
      frames++; work += ms; workN++; worst = Math.max(worst, ms);
      const now = performance.now();
      if (now - t0 < 500) return;
      const fps = (frames * 1000) / (now - t0);
      const parts = [`${fps.toFixed(0)} fps`, `${(work / workN).toFixed(1)} ms (max ${worst.toFixed(0)})`];
      const mem = performance.memory;
      if (mem?.usedJSHeapSize) parts.push(`heap ${mb(mem.usedJSHeapSize)} / ${mb(mem.jsHeapSizeLimit)}`);
      else parts.push('heap n/a on this browser');
      if (three?.renderer?.info) {
        const i = three.renderer.info;
        parts.push(`GPU ${i.memory.geometries} meshes · ${i.memory.textures} textures · ${i.render.drawCalls ?? i.render.calls} draws · ${(i.render.triangles / 1000).toFixed(0)}k tris`);
      }
      if (navigator.deviceMemory) parts.push(`device ${navigator.deviceMemory} GB`);
      const q = api.quality;
      if (q && q.levels.length > 1) { const i = q.info(); parts.push(`graphics ${i.name}${i.mode === 'auto' ? ' (auto)' : ''} · target ${i.target} fps`); }
      const text = parts.join('\n');
      if (text !== last) { el.textContent = text; last = text; }
      frames = 0; work = 0; workN = 0; worst = 0; t0 = now;
    },
  };
  el.hidden = !on;
  return api;
}
