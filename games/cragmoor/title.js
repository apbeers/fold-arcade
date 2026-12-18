// Cragmoor: World modes (Survival, Peaceful, Creative) and the title screen.
// Split out of game.js; see games/cragmoor/AGENTS.md for the map.

import { World } from './world.js';
import { MOBS } from './mobs.js';
import { text } from './screens.js';
import { S, world, T, toast } from './state.js';

// A world's mode: Survival, Peaceful (no monsters or hunger) or Creative.
export const MODES = ['survival', 'peaceful', 'creative'];
export const MODE_NAMES = { survival: 'Survival', peaceful: 'Peaceful', creative: 'Creative' };
export const MODE_HELP = { survival: 'Health, hunger and monsters at night', peaceful: 'Build and explore: no monsters, no hunger', creative: 'Any item, flying, no harm, set the time' };
export function modeOf() { return S.creative ? 'creative' : S.peaceful ? 'peaceful' : 'survival'; }
export function setMode(mode) {
  if (T?.guest) { toast('The host picks the game mode'); return; }
  S.creative = mode === 'creative'; S.peaceful = mode === 'peaceful';
  if (!S.creative) { S.player.flying = false; S.timeLock = false; }
  if (S.peaceful) clearMonsters();
}
export function clearMonsters() { S.mobs = S.mobs.filter((m) => !MOBS[m.type].hostile); S.spits = []; }

export const MODE_BOX = { x: 100, y: 168, w: 120, h: 16 };   // the title's Survival / Creative switch

export function drawTitle(ctx, k) {
  const g = ctx.createLinearGradient(0, 40, 0, 225);
  g.addColorStop(0, '#0b0f1800'); g.addColorStop(0.5, '#0b0f1840'); g.addColorStop(1, '#0b0f18d0');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 320, 225);
  // the name, in chunky letters
  ctx.save();
  ctx.font = '900 34px ui-rounded, system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#2a1d12'; ctx.fillText('CRAGMOOR', 162, 100);
  const lg = ctx.createLinearGradient(0, 84, 0, 114);
  lg.addColorStop(0, '#ffe7a6'); lg.addColorStop(0.55, '#e0a050'); lg.addColorStop(1, '#8a5a2a');
  ctx.fillStyle = lg; ctx.fillText('CRAGMOOR', 160, 98);
  ctx.restore();
  text(ctx, 'Dig deep. Build a home. Live through the night.', 160, 124, { size: 8, align: 'center', color: '#e8ecf2' });
  if (Math.floor(k.time * 2) % 2 === 0) text(ctx, 'PRESS A OR TAP TO BEGIN', 160, 154, { size: 10, align: 'center', color: '#ffe28a' });
  const b = MODE_BOX;
  const mode = modeOf();
  ctx.fillStyle = mode === 'creative' ? '#24365acc' : mode === 'peaceful' ? '#244a2ecc' : '#2a2418cc'; ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.strokeStyle = '#ffffff30'; ctx.lineWidth = 1; ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
  text(ctx, `‹  ${MODE_NAMES[mode]} world  ›`, 160, b.y + b.h / 2, { size: 8.5, align: 'center', color: mode === 'creative' ? '#9fc3ff' : mode === 'peaceful' ? '#a8f0b0' : '#f0d8a8' });
  text(ctx, MODE_HELP[mode], 160, b.y + b.h + 9, { size: 6.5, align: 'center', color: '#9aa3b5' });
  text(ctx, `World seed ${S.seed}`, 160, 210, { size: 6.5, align: 'center', color: '#9aa3b5' });
}
