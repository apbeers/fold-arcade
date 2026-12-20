// The stats overlay every game gets: frames per second, how long each frame takes, memory, and
// for 3D games what the GPU holds; then what the game reports through k.perf (perf.js): its slowest
// systems' ms, counts like creatures and worker queues, the device tier. Shown in the game's top-left corner.
//
// On or off is a global setting (Settings → Show stats), and any game can override it from its
// pause menu ("Stats: On / Off"). A game's override lasts until the global setting is changed
// again: changing it bumps a counter, and overrides made under an older counter are ignored.
//
// Stored: fold-arcade.settings { stats, statsGen }, fold-arcade.<id>.stats-override { on, gen }.

import { settings } from './storage.js';

const KEY = (id) => `fold-arcade.${id}.stats-override`;
const readOverride = (id) => { try { return JSON.parse(localStorage.getItem(KEY(id))); } catch { return null; } };

export function statsOn(id) {
  const o = readOverride(id), gen = settings.get('statsGen') || 0;
  return o && o.gen === gen ? !!o.on : !!settings.get('stats');
}
export function setGameStats(id, on) {
  try { localStorage.setItem(KEY(id), JSON.stringify({ on: !!on, gen: settings.get('statsGen') || 0 })); } catch { /* blocked */ }
}
// Settings → Show stats: sets it everywhere, ending every game's own override.
export function setGlobalStats(on) {
  settings.set('stats', !!on);
  settings.set('statsGen', (settings.get('statsGen') || 0) + 1);
}

const mb = (b) => `${(b / 1048576).toFixed(0)} MB`;

export function createStats({ parent, id, three = null, perf = null }) {
  const el = document.createElement('div');
  el.id = 'fa-stats';
  el.hidden = true;
  parent.append(el);
  let on = statsOn(id), frames = 0, t0 = performance.now(), work = 0, workN = 0, worst = 0, last = '';
  const api = {
    perf,
    quality: null,   // k.quality (kit.js sets it): the graphics level, when the game has levels
    get on() { return on; },
    set(v) { on = v; setGameStats(id, v); el.hidden = !on; },
    refresh() { on = statsOn(id); el.hidden = !on; },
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
        parts.push(`GPU ${i.memory.geometries} meshes · ${i.memory.textures} textures · ${i.render.calls} draws · ${(i.render.triangles / 1000).toFixed(0)}k tris`);
      }
      if (navigator.deviceMemory) parts.push(`device ${navigator.deviceMemory} GB`);
      if (api.perf) parts.push(...api.perf.lines(4));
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
