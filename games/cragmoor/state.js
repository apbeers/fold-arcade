// Cragmoor: Shared state of the running game: the save (S), the world, the renderer, the kit, playing together; and the small helpers everything uses.
// Split out of game.js; see games/cragmoor/AGENTS.md for the map.

import { newBag, addItem } from './inventory.js';

// A new world's id: a UUID, so it's the same id in the cloud (k.worlds).
const hex4 = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
export const newWorldId = () => `${hex4()}${hex4()}-${hex4()}-4${hex4().slice(1)}-${'89ab'[Math.floor(Math.random() * 4)]}${hex4().slice(1)}-${hex4()}${hex4()}${hex4()}`;

export const DAY = 720;                    // seconds for a full day and night
export const EYE = 1.62;
export const REACH = 5;
// chunks loaded around you, by the View distance option (the last few are for trying on a phone)
export const VIEW_RADIUS = [3, 4, 6, 8, 11, 14];
export const VIEW_NAMES = ['Near', 'Normal', 'Far', 'Very far', 'Extreme', 'Max'];
export const viewRadius = (o) => VIEW_RADIUS[o?.view] ?? 4;
// How far you see before the fog closes in, in blocks: the edge of what's drawn
export const viewDistance = (o) => (viewRadius(o) - 0.15) * 16;
export let S = null;                       // everything that is saved (and some that isn't)
export let world = null;
export let R = null;                       // the Renderer (3D only)
export let kk = null;
export let T = null;                       // playing together (together.js), made once
export let quietDrops = false;             // the host applying a guest's digging: what falls is theirs
export const DEFAULT_OPTS = { shadows: true, view: 2, sens: 5, invert: false, autoJump: true, debug: false, shaders: true, textures: 'classic', track: true, growAway: false, goalHints: false, graphics: 'auto', render: 'auto', v: 5 };

export function newState(seed) {
  return {
    phase: 'title', seed, worldId: newWorldId(),
    time: 0.04, day: 0,
    player: newPlayer(),
    spawn: null,
    mobs: [], spits: [], loose: [], sprout: {}, eggs: [], arrows: [], vaults: {}, seenVaults: [], mapView: null, ui: null, itemName: null, weather: null,
    chests: {}, growers: {},
    stats: { mined: 0, placed: 0, kills: 0, crafted: 0 },
    creative: false,      // Creative mode: no harm, no hunger, any item, flying, instant mining
    peaceful: false,      // Peaceful: no monsters, no hunger, health comes back (YOUR mode: each player has their own)
    worldPeaceful: false, // the mode the world was made or edited with: saved with it, used only by a player who never chose
    timeLock: false,      // Creative: the day stands still
    opts: { ...DEFAULT_OPTS },
    daylight: 1,
  };
}

export function newPlayer() {
  return {
    x: 0.5, y: 80, z: 0.5, vx: 0, vy: 0, vz: 0, w: 0.3, h: 1.8,
    yaw: 0, pitch: -0.1, hp: 20, food: 20, exhaust: 0, air: 10,
    inv: newBag(), armor: [null, null, null, null], hand: 0,
    hurtT: 0, regenT: 0, starveT: 0, drownT: 0, burnT: 0,
    onGround: false, fallPeak: null, frozen: true,
    mine: null, useT: 0, eatT: 0, attackT: 0, bob: 0, stepDist: 0,
  };
}

export function give(id, n, dmg = 0) {
  const left = addItem(S.player.inv, id, n, dmg);
  if (left) toast('Bag full', '#ff9a8a');
  return left;
}

// A short message: the kit's notice pill (k.notice), the one place every message shows. `color` is the old
// colour a call gave; it picks the tone (red: bad, amber: warn, green: ok).
const BAD = new Set(['#ff9a8a']), WARN = new Set(['#ffd08a', '#ffb07a', '#ff9a5a', '#ffd23a', '#ffe28a', '#ffd27a']), OK = new Set(['#c8f0a0', '#8ff0a0', '#8ae0ff']);
export function toast(textS, color) {
  const tone = BAD.has(color) ? 'bad' : WARN.has(color) ? 'warn' : OK.has(color) ? 'ok' : 'info';
  kk?.notice?.(String(textS), { tone, ms: 2200, id: `cm:${textS}` });
}
// The name of the item in your hand, shown by the hotbar when you switch (part of the HUD, not a message)
export function itemTag(textS) { S.itemName = { text: textS, t: 1.6 }; }
// ---------------------------------------------------------------- view helpers
export function lookDir(P) {
  const cp = Math.cos(P.pitch);
  return [-Math.sin(P.yaw) * cp, Math.sin(P.pitch), -Math.cos(P.yaw) * cp];
}

// The creature under the crosshair, if it's nearer than the block.
export function heldSlot() { return S.player.inv[S.player.hand]; }

// The only way other files change these (imports are read-only views of them).
export function setS(v) { S = v; }
export function setWorld(v) { world = v; }
export function setR(v) { R = v; }
export function setKk(v) { kk = v; }
export function setT(v) { T = v; }
export function setQuietDrops(v) { quietDrops = v; }
