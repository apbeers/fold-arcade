// Cragmoor: waking up after dying. You keep your things (player.js die); you pick where you start again: at your bedroll
// (or where you began), near where you fell, or next to someone else in the world.

import { B } from './defs.js';
import { S, T, world } from './state.js';
import { MOBS } from './mobs.js';
import { usableSpot } from './worlds.js';
import { respawn } from './player.js';
import { fitText, text } from './screens.js';

const WAIT = 1;                  // seconds before a press counts: you were still fighting
const SAFE = 4;                  // seconds nothing hurts you after waking (you may land beside what got you)
const REACH = 12, CLEAR = 9;     // how far from where you fell to look, and how far from monsters is far enough

export function wakeChoices() {
  const near = (S.others || []).filter((o) => !o.dead && usableSpot(o));
  return [
    { label: S.bed ? 'At your bedroll' : 'Where you began', at: () => S.bed || S.spawn },
    { label: 'Near where you fell', at: () => nearFall(S.player) || S.bed || S.spawn },
    ...near.map((o) => ({ label: `Next to ${T?.nameOf?.(o.id) || 'a friend'}`, id: o.id, at: () => [o.x, o.y, o.z] })),
  ];
}

const BOX = (i) => ({ x: 60, y: 110 + i * 22, w: 200, h: 19 });

export function updateWake(k) {
  if (S.deadT <= WAIT) { S.wakeAt = 0; return; }
  const inp = k.input, list = wakeChoices(), p = k.ui.menuPoint(inp.pointer()), hover = inp.hover ? k.ui.menuPoint(inp.hover()) : null;
  const on = (q) => list.findIndex((_, i) => { const b = BOX(i); return q.x >= b.x && q.x < b.x + b.w && q.y >= b.y && q.y < b.y + b.h; });
  if (hover?.over && (hover.x !== S.wakeHover?.x || hover.y !== S.wakeHover?.y)) { S.wakeHover = { x: hover.x, y: hover.y }; if (on(hover) >= 0) S.wakeAt = on(hover); }
  const by = (inp.pressed('down') ? 1 : 0) - (inp.pressed('up') ? 1 : 0);
  if (by) { S.wakeAt = (S.wakeAt + by + list.length) % list.length; k.sound.play('select'); }
  S.wakeAt = Math.min(S.wakeAt || 0, list.length - 1);           // (a friend may have left meanwhile)
  const tapped = p.released ? on(p) : -1;
  const pick = tapped >= 0 ? list[tapped] : inp.pressed('a') ? list[S.wakeAt] : null;
  if (!pick) return;
  k.sound.play('select');
  respawn(pick.at());
  S.safeT = SAFE;
}

export function drawWake(ctx) {
  text(ctx, 'You were overcome', 160, 66, { size: 18, align: 'center', color: '#ffd0d0' });
  text(ctx, 'You keep all your things. Where do you wake?', 160, 88, { size: 8, align: 'center', color: '#e6c6c6' });
  if (S.deadT <= WAIT) return;
  wakeChoices().forEach((c, i) => {
    const b = BOX(i), on = i === (S.wakeAt || 0);
    ctx.fillStyle = on ? '#3a4560' : '#1c2230'; ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = on ? '#ffe28a' : '#ffffff38'; ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
    text(ctx, fitText(ctx, c.label, b.w - 10, 8), b.x + b.w / 2, b.y + b.h / 2, { size: 8, align: 'center', color: on ? '#ffe28a' : '#e8ecf2' });
  });
}

// ---------------------------------------------------------------- near where you fell
const HURTS = new Set([B.magma, B.cactus]);
const open = (x, y, z) => { const b = world.get(x, y, z); return b >= 0 && !world.isSolid(x, y, z) && !HURTS.has(b); };
const room = (x, y, z) => open(x, y, z) && open(x, y + 1, z);
// Somewhere to stand: dry, on solid ground, nothing that burns or pricks underfoot or beside it.
function good(x, y, z) {
  if (!room(x, y, z) || !world.isSolid(x, y - 1, z) || world.get(x, y, z) === B.water || world.get(x, y + 1, z) === B.water) return false;
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) if (HURTS.has(world.get(x + dx, y + dy, z + dz))) return false;
  return true;
}
// The nearest good spot you could have walked to that is clear of monsters, or else the one farthest from them. Walked
// to, so never a sealed hole in the rock; with none, the ground above.
export function nearFall({ x: px, y: py, z: pz }) {
  const x0 = Math.floor(px), y0 = Math.floor(py + 0.01), z0 = Math.floor(pz);
  const foes = S.mobs.filter((m) => MOBS[m.type]?.hostile);
  const clear = (x, y, z) => foes.reduce((d, m) => Math.min(d, Math.hypot(m.x - x - 0.5, m.y - y, m.z - z - 0.5)), Infinity);
  let best = null, most = -1;
  const look = (x, y, z) => {
    if (!good(x, y, z)) return false;
    const d = clear(x, y, z);
    if (d > most) { most = d; best = [x + 0.5, y, z + 0.5]; }
    return d >= CLEAR;
  };
  const seen = new Set([`${x0},${y0},${z0}`]), todo = [[x0, y0, z0]];
  for (let i = 0; i < todo.length && i < 3000; i++) {
    const [x, y, z] = todo[i];
    if (look(x, y, z)) return best;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const dy of [0, 1, -1, -2, -3]) {
      const nx = x + dx, ny = y + dy, nz = z + dz, key = `${nx},${ny},${nz}`;
      if (seen.has(key) || Math.max(Math.abs(nx - x0), Math.abs(nz - z0), Math.abs(ny - y0)) > REACH || !room(nx, ny, nz)) continue;
      if (dy > 0 && !open(x, y + 2, z)) continue;
      if (dy < 0 && !room(nx, y, nz)) continue;
      seen.add(key); todo.push([nx, ny, nz]);
    }
  }
  if (best) return best;
  for (let r = 0; r <= 32; r += 2) for (let a = 0; a < 16; a++) {
    const x = x0 + Math.round(Math.cos(a * Math.PI / 8) * r), z = z0 + Math.round(Math.sin(a * Math.PI / 8) * r), y = world.surface(x, z);
    if (y > 0 && look(x, y + 1, z)) return best;
  }
  return best;
}
