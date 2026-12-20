// The Performance report (the pause menu → Performance report, and the kit's Settings → Copy report through
// k.perf.publish): what this phone is doing each frame as plain text to share: frames a second and the
// worst frame, each system's ms and budget (sched.js), counts (creatures, chunks, fires, the world workers'
// load), the device tier and what it allows, the 3D view's draw calls and triangles, the options that cost.

import { qualityLine } from './quality.js';
import { S, kk, toast } from './state.js';
import { tier, limits, MAIN_BUDGET } from './sched.js';

export function perfReport() {
  const k = kk, o = S?.opts || {};
  const info = k?.three?.renderer?.info;
  const lines = [
    `Cragmoor performance report, ${new Date().toISOString()}`,
    S?.fps ? `frames: ${S.fps.fps.toFixed(0)} a second, worst ${S.fps.worst.toFixed(0)} ms` : 'frames: not measured yet',
    `device tier: ${tier()} (main-thread budget ${MAIN_BUDGET[tier()]} ms; up to ${limits().villagers} people in a town, ${limits().mobs} creatures)` +
      (typeof navigator !== 'undefined' ? `, ${navigator.hardwareConcurrency || '?'} cores, ${navigator.deviceMemory || '?'} GB` : ''),
    `isolated: ${typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated ? 'yes (shared memory for workers)' : 'no'}`,
    info ? `3D: ${info.render.calls} draw calls, ${(info.render.triangles / 1000).toFixed(0)}k triangles, ${info.memory.geometries} meshes, ${info.memory.textures} textures` : '3D: off',
    `options (yours, before the graphics level): view ${o.view ?? '?'}, distant land ${o.farLand ?? '?'}, shaders ${o.shaders ? 'on' : 'off'}, shadows ${o.shadows ? 'on' : 'off'}, resolution ${Math.round((k?.renderScale || 1) * 100)}%`,
    k?.quality ? qualityLine(k) + (o.graphics && o.graphics !== 'auto' ? ` (chosen: ${o.graphics})` : '') : '',
    k?.perf ? k.perf.report() : '',
  ];
  return lines.filter(Boolean).join('\n');
}

export async function sharePerfReport() {
  const text = perfReport();
  kk?.perf?.publish(kk.store, true);
  const ui = kk?.online?.ui;
  if (!ui?.saveFile) { console.log(text); toast('Report written to the console', '#ffd08a'); return text; }
  await ui.saveFile({ title: 'Performance report', help: 'Share it, or keep it as a file', name: 'cragmoor-performance.txt', text, type: 'text/plain' });
  return text;
}
