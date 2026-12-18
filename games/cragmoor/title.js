// Cragmoor: World modes (Survival, Peaceful, Creative) and the title screen.
// Split out of game.js; see games/cragmoor/AGENTS.md for the map.

import { World } from './world.js';
import { MOBS } from './mobs.js';
import { text } from './screens.js';
import { S, world, T, kk, toast } from './state.js';
import { worldList, worldName } from './worlds.js';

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

export const MODE_BOX = { x: 100, y: 170, w: 120, h: 16 };   // the title's Survival / Creative switch
export const WORLD_BOX = { x: 70, y: 148, w: 180, h: 16 };    // the title's world picker: a new one, or one on this phone
export const ONLINE_BOX = { x: 226, y: 44, w: 88, h: 15 };    // Online servers (online.js), when the kit has k.online

// The title's choices: a new world (index 0) or one of the worlds kept on this phone.
export function titleWorlds() { return [{ id: null, name: 'New world' }, ...worldList().filter((w) => w.id !== S.worldId)]; }

// ◀ ▶ change the picked row, ▲ ▼ move between rows (World, Mode); a tap on a row changes it.
// Returns 'start' when the player starts.
export function titleInput(k) {
  const inp = k.input, ptr = k.input.pointer(), list = titleWorlds();
  S.titlePick = Math.min(S.titlePick || 0, list.length - 1);
  const newWorld = S.titlePick === 0;
  if (!newWorld) S.titleRow = 'world';
  const tappedIn = (b) => ptr.released && ptr.x >= b.x && ptr.x < b.x + b.w && ptr.y >= b.y && ptr.y < b.y + b.h;
  const pickWorld = (d) => { S.titlePick = (S.titlePick + d + list.length) % list.length; k.sound.play('select'); };
  const pickMode = (d) => { const i = MODES.indexOf(modeOf()); setMode(MODES[(i + d + MODES.length) % MODES.length]); k.sound.play('select'); };
  if (kk?.online && (tappedIn(ONLINE_BOX) || inp.pressed('y'))) { k.sound.play('select'); return 'online'; }
  if (list.length > 1 && tappedIn(WORLD_BOX)) { S.titleRow = 'world'; pickWorld(ptr.x < WORLD_BOX.x + 40 ? -1 : 1); return null; }
  if (newWorld && tappedIn(MODE_BOX)) { S.titleRow = 'mode'; pickMode(ptr.x < MODE_BOX.x + 30 ? -1 : 1); return null; }
  if ((inp.pressed('up') || inp.pressed('down')) && newWorld && list.length > 1) { S.titleRow = S.titleRow === 'mode' ? 'world' : 'mode'; k.sound.play('select'); return null; }
  if (inp.pressed('left') || inp.pressed('right')) {
    const d = inp.pressed('left') ? -1 : 1;
    if (S.titleRow !== 'mode' && list.length > 1) pickWorld(d); else pickMode(d);
    return null;
  }
  if (inp.pressed('a') || inp.pressed('start') || inp.pressed('zl') || ptr.released) return newWorld ? 'start' : list[S.titlePick].id;
  return null;
}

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
  // a world that couldn't be opened (worlds.js parkWorld): say so, and that it's kept
  if (S.notice) {
    ctx.font = 'bold 7px system-ui, sans-serif';
    const lines = [''];
    for (const word of S.notice.text.split(' ')) {
      const t = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
      if (ctx.measureText(t).width > 280 && lines[lines.length - 1]) lines.push(word); else lines[lines.length - 1] = t;
    }
    ctx.fillStyle = '#3a2a10e0'; ctx.fillRect(10, 50, 300, 8 + lines.length * 9);
    lines.forEach((l, i) => text(ctx, l, 160, 58.5 + i * 9, { size: 7, align: 'center', color: '#ffd08a' }));
  }
  if (kk?.online) {
    const o = ONLINE_BOX;
    ctx.fillStyle = '#1c2a40d8'; ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.strokeStyle = '#9fc3ff80'; ctx.lineWidth = 1; ctx.strokeRect(o.x + 0.5, o.y + 0.5, o.w - 1, o.h - 1);
    text(ctx, 'Online servers  Y', o.x + o.w / 2, o.y + o.h / 2, { size: 7.5, align: 'center', color: '#9fc3ff' });
  }
  if (Math.floor(k.time * 2) % 2 === 0) text(ctx, 'PRESS A OR TAP TO BEGIN', 160, 138, { size: 10, align: 'center', color: '#ffe28a' });
  const list = titleWorlds(), pick = Math.min(S.titlePick || 0, list.length - 1), newWorld = pick === 0;
  const focus = (b, on) => { ctx.strokeStyle = on ? '#ffe28aa0' : '#ffffff30'; ctx.lineWidth = 1; ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1); };
  // which world: a new one, or one kept on this phone
  const w = WORLD_BOX, many = list.length > 1;
  ctx.fillStyle = newWorld ? '#1c2230cc' : '#2a2a40cc'; ctx.fillRect(w.x, w.y, w.w, w.h);
  focus(w, many && S.titleRow !== 'mode');
  const wname = newWorld ? 'A new world' : `${list[pick].name}${list[pick].shared ? ' (shared)' : ''}${list[pick].kept ? ' · needs update' : ''}`;
  text(ctx, many ? `‹  ${wname}  ›` : wname, 160, w.y + w.h / 2, { size: 8.5, align: 'center', color: newWorld ? '#e8ecf2' : '#ffe28a' });
  if (!newWorld) {
    text(ctx, list[pick].kept ? 'Kept safe: an update will open it · tap to try again' : `Carry on in this world · ${pick} of ${list.length - 1} on this phone`, 160, w.y + w.h + 9, { size: 6.5, align: 'center', color: list[pick].kept ? '#ffd08a' : '#9aa3b5' });
    return;
  }
  const b = MODE_BOX;
  const mode = modeOf();
  ctx.fillStyle = mode === 'creative' ? '#24365acc' : mode === 'peaceful' ? '#244a2ecc' : '#2a2418cc'; ctx.fillRect(b.x, b.y, b.w, b.h);
  focus(b, !many || S.titleRow === 'mode');
  text(ctx, `‹  ${MODE_NAMES[mode]}  ›`, 160, b.y + b.h / 2, { size: 8.5, align: 'center', color: mode === 'creative' ? '#9fc3ff' : mode === 'peaceful' ? '#a8f0b0' : '#f0d8a8' });
  text(ctx, MODE_HELP[mode], 160, b.y + b.h + 9, { size: 6.5, align: 'center', color: '#9aa3b5' });
  text(ctx, `${worldName(S.seed)} · seed ${S.seed}${many ? ' · ▲▼ world or mode' : ''}`, 160, 210, { size: 6.5, align: 'center', color: '#7d879a' });
}
