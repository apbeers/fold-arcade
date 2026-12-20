// Dungeons (games/cragmoor/dungeons/): the eras' dungeons of land 7 in play. World generation builds them
// (gen/dungeons.js: the rooms, traps, puzzles, chests and the boss's chamber, planned from the seed); this folder
// makes them work: traps spring, puzzles open the vault, the boss rises and fights, sealed chests stay shut until
// they're earned, villagers and noticeboards tell of them, and the music turns for the fight. Imported once by
// game.js; each part registers its own system (sched.js) and saved data (store.js). The world recipe's dungeons
// section sets it all (recipe/sections/dungeons.js). Tests: tools/tests/bots/cragmoor-dungeons.mjs,
// cragmoor-bosses.mjs, browser/cragmoor-dungeons.cjs.
//
// | File | What it is |
// |---|---|
// | `styles.js` | Each era's kind of dungeon as data: its name, blocks, trap, puzzle, flooding, boss |
// | `store.js` | What the world keeps (S.dungeons), the recipe's live settings, the dungeons near the players |
// | `traps.js` | Pressure plates that loose darts or bring the ceiling down |
// | `puzzles.js` | Levers in order, braziers to light, tiles to weigh down: the vault's door |
// | `boss.js` | The boss's fight: rising, phases, warned moves, party scaling, Peaceful players, its fall and trophy |

import { system } from '../sched.js';
import { S, T, toast } from '../state.js';
import { B } from '../defs.js';
import { feat } from '../goals.js';
import { useHooks } from '../actions.js';
import { snd } from '../sounds.js';
import { moodHooks } from '../ambient.js';
import { providers } from '../talk/sheet.js';
import { addMark } from '../talk/marks.js';
import { boardLines } from '../towns/board.js';
import { dungeonChestKind } from '../gen/dungeons.js';
import { DG, cleanDungeons, settings, near, inside, beaten, solved, sealedChest, gen, on } from './store.js';
import { tickTraps, darts, fall, trapsDebug } from './traps.js';
import { tickPuzzles, progress, solve, openDoor, puzzlesDebug } from './puzzles.js';
import { tickBosses, drawWarnings, fightNear, rise, fight, struck, bossDown, MOVES } from './boss.js';
import { STYLES, styleOf } from './styles.js';

// Systems: the host's traps, puzzles and bosses; every phone draws the bosses' warnings and keeps in step
system('dungeons', { order: 305, budget: 0.3, when: on, tick: (dt, k) => { tickTraps(dt, k); tickPuzzles(dt, k); tickBosses(dt, k); } });
system('dungeonFx', { phase: 'frame', order: 325, budget: 0.2, when: on, tick: (dt) => { drawWarnings(); syncDungeons(dt); } });

// The fight's music: lower, quicker, minor, while a boss is up near you
const FIGHT = { key: 50, scale: 'minor', tempo: 96, prog: [[0, 5, 6, 4], [0, 6, 5, 4], [0, 3, 6, 5]], density: 0.6, bright: 0.45, bell: 0.05 };
moodHooks.push(() => (on() && fightNear() ? FIGHT : null));

// Sealed: the vault's door until its puzzle is done; its chests too; the boss's hoard until it falls
useHooks.push((t, k) => {
  if (!on()) return false;
  const { id, x, y, z } = t;
  if (id === B.doorlo || id === B.doorhi) {
    const by = id === B.doorlo ? y : y - 1;
    const s = near(x, z, 160).find((d) => d.door && d.door[0] === x && d.door[1] === by && d.door[2] === z);
    if (s && !solved(s)) { toast(hint(s), '#ffd08a'); snd.door?.(k); return true; }
    return false;
  }
  if (id !== B.chest || S.chests[`${x},${y},${z}`]) return false;
  const kind = dungeonChestKind(S.seed, x, y, z, gen());
  if (!kind) return false;
  const s = near(x, z, 160).find((d) => d.chests.some((c) => c[0] === x && c[1] === y && c[2] === z));
  if (!s || !sealedChest(kind, s)) return false;
  toast(kind === 'dgn_boss' ? `Sealed. ${STYLES[s.variant]?.boss ? 'Its keeper' : 'Something'} still stands.` : hint(s), '#ffd08a');
  snd.door?.(k);
  return true;
});
function hint(s) {
  const P = s.puzzle;
  if (P?.kind === 'levers') return 'It won’t budge. The levers… fewest marks first?';
  if (P?.kind === 'braziers') return 'Sealed. Four cold bowls wait for a flame.';
  if (P?.kind === 'weights') return 'Sealed. The gilded tiles must all bear weight at once.';
  return 'Sealed shut.';
}

// Villagers tell of the nearest dungeon they know of (and mark it on your map); a town's noticeboard too
const DIRS8 = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const dirWord = (dx, dz) => DIRS8[(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8];
function rumour(x, z) {
  if (!on()) return null;
  const list = near(x, z, 420).filter((s) => !beaten(s)).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  return list[0] || null;
}
providers.push((m, sh) => {
  const s = rumour(m.x, m.z);
  if (!s) return;
  const d = Math.round(Math.hypot(s.x - m.x, s.z - m.z) / 10) * 10;
  const boss = settings().bosses ? ` Folk say something old waits in its deepest room.` : '';
  sh.extra.push(`There's ${/^[aeiou]/i.test(s.kindName) ? 'an' : 'a'} ${s.kindName.toLowerCase()} about ${d} blocks ${dirWord(s.x - m.x, s.z - m.z)} of here, ${s.name}.${boss}`);
  if (!S.found?.[s.key]) addMark({ n: s.name, k: 'dungeon', x: s.x, z: s.z }, m.name || '');
});
boardLines.push((key, t) => {
  const s = rumour(t.x, t.z);
  if (!s) return [];
  const d = Math.round(Math.hypot(s.x - t.x, s.z - t.z) / 10) * 10;
  return [`Wanted: someone brave for ${s.name}, ${d} blocks ${dirWord(s.x - t.x, s.z - t.z)}. Traps within.${settings().bosses ? ' Reward: whatever its keeper guards.' : ''}`];
});

// Playing together: the host's record of dungeons (beaten, solved, sprung) goes to guests when it changes, so
// their sealed chests and doors match
let syncT = 0, last = '';
function syncDungeons(dt) {
  if (!T?.extra) return;
  if (!T.extra.dgnst) T.extra.dgnst = (d) => { if (!T.host && d && typeof d === 'object') S.dungeons = cleanDungeons(d); };
  if (!T.host || !T.active || !T.s || (syncT -= dt) > 0) return;
  syncT = 2;
  const s = JSON.stringify(DG());
  if (s === last) return;
  last = s;
  T.s.send('dgnst', DG());
}

// Achievements (games.js): a dungeon found (places.js), a vault opened, a boss beaten, every era's boss
feat('dungeon_puzzle', () => (S?.stats?.dungeonPuzzles || 0) > 0);
feat('dungeonboss', () => (S?.stats?.bosses || 0) > 0);
feat('allbosses', () => Object.keys(S?.stats?.bossKinds || {}).length >= Object.keys(STYLES).length);

// (tests) the nearest dungeon to you, and standing in one of its rooms (-1: at its gate)
function nearest(rad = 900) { const P = S.player; return near(P.x, P.z, rad).sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z))[0] || null; }
function goTo(s, i = -1, dx = 0, dz = 0) {
  const P = S.player, r = s.rooms[i];
  Object.assign(P, r ? { x: r.x + 0.5 + dx, y: r.y + 1, z: r.z + 0.5 + dz } : { x: s.x + 0.5 + dx, y: s.y + 1, z: s.z + 0.5 + dz }, { vx: 0, vy: 0, vz: 0, flying: false, frozen: false });
  return P;
}
export const dungeonsDebug = {
  get S() { return DG(); }, settings, near, inside, beaten, solved, sealedChest, progress, solve, openDoor, tickTraps, darts, fall,
  tickPuzzles, tickBosses, rise, fight, struck, bossDown, MOVES, STYLES, styleOf, fightNear, traps: trapsDebug, puzzles: puzzlesDebug, hint, rumour, nearest, goTo,
};
