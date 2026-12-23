// Rivet Raid: an original side-scrolling run-and-gun. Rook, a salvager-turned-commando,
// fights through three missions against the Brass Dominion: free tied-up captives for
// weapons, grab heavy guns, ride the Strider walker, and scrap a boss at the end of each.
//
//   stick          run, aim (up, diagonals; down while jumping), down: crouch
//   A  jump (down + A drops through a platform)       B  fire (hold for auto, knife up close)
//   X  grenade                                        Y  swap gun / climb into or out of the Strider
//
// The rules are in sim.js (all state in S, plain JSON), the art in draw.js (characters and
// HUD), sprites.js (pixel grids, outlines) and scenery.js (backdrops, set dressing, tiles), the levels in
// levels.js. Tap the top screen to start or continue.
//
// Two phones: "Play a friend" on the title (the kit's lobby: kit/together.js, `together` below), then both run
// the same mission in lockstep (k.net.Lockstep): only button presses cross the link, and the simulation
// (sim.js) is deterministic, so each phone plays the identical game. Player 1 (the host) is Rook, player 2 is
// Wren. Two-phone games aren't saved.

import * as sim from './sim.js';
import { buildLevel } from './levels.js';
import { V } from './vfx.js';
import { drawWorld, drawHUD, drawTitle, drawOverlay, MENU_Y, MENU_X } from './draw.js';

let k0 = null;
let music = null;
let submitted = null;

// ---------------------------------------------------------------- music
// A little original march for each mission: triangle bass, square lead stabs, noise drums.
const _ = null;
const SONGS = [
  { bpm: 138, root: 55, bass: [0, _, 0, _, 7, _, 0, _, 5, _, 0, _, 3, _, 5, _], lead: [12, _, _, 15, _, 17, _, _, 15, _, 12, _, 10, _, 7, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _] },
  { bpm: 146, root: 49, bass: [0, _, 0, _, 0, _, 3, _, 5, _, 5, _, 3, _, 0, _], lead: [7, _, _, 10, _, _, 12, _, 15, _, 14, _, 12, _, 10, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _] },
  { bpm: 154, root: 41, bass: [0, _, 12, _, 0, _, 10, _, 0, _, 7, _, 3, _, 5, _], lead: [19, _, 17, _, 15, _, 14, _, 12, _, 14, _, 15, _, 17, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _] },
  { bpm: 168, root: 46, bass: [0, _, 0, 1, 0, _, 0, 1, 0, _, 7, 6, 5, 4, 3, 1], lead: [12, _, 13, _, 12, _, _, _, 15, _, 13, _, 12, _, _, _, 10, _, 12, _, 13, _, _, _, _, _, _, _, _, _, _, _] },   // bosses
];

function startMusic() { music = { step: 0, acc: 0 }; }
function tickMusic(dt, k) {
  if (!music || sim.S.phase !== 'play') return;
  const song = SONGS[sim.S.bossId ? 3 : sim.S.level];
  const stepLen = 60 / song.bpm / 4;
  music.acc += dt;
  while (music.acc >= stepLen) {
    music.acc -= stepLen;
    const i = music.step++;
    const b = song.bass[i % song.bass.length], l = song.lead[i % song.lead.length];
    if (b != null) k.sound.tone({ freq: song.root * 2 ** (b / 12), dur: stepLen * 1.6, type: 'triangle', vol: 0.07 });
    if (l != null) k.sound.tone({ freq: song.root * 4 * 2 ** (l / 12), dur: stepLen * 1.3, type: 'square', vol: 0.022 });
    if (i % 8 === 0) k.sound.tone({ freq: 120, to: 40, dur: 0.09, type: 'sine', vol: 0.12 });
    if (i % 8 === 4) k.sound.noise({ dur: 0.07, vol: 0.06 });
    if (i % 2 === 1) k.sound.noise({ dur: 0.015, vol: 0.02 });
  }
}

// ---------------------------------------------------------------- the kit game

const STEP = 1 / 60;
// ui.screen: 'title', 'game' (a mission is on: S.phase says which part). ui.net, on two phones:
// { link, ls, me, pending }.
let ui = { screen: 'title', cursor: 0, net: null };

function wireIO(k) {
  sim.setIO({
    sound: (s) => (typeof s === 'string' ? k.sound.play(s) : k.sound.tone(s)),
    text: (x, y, str, color) => k.fx.text(x - sim.S.cam.x, y - sim.S.cam.y, str, color, { size: 8 }),
    shake: (px) => k.shake(px),
  });
}

function begin(k) {
  sim.S.phase = 'play';
  sim.startLevel(0);
  submitted = null;
  ui.screen = 'game';
  startMusic();
  k.sound.play('start');
}

function toTitle() {
  sim.setState(sim.newState((Date.now() * 2654435761) >>> 0));
  V.clear();
  music = null; submitted = null;
  ui.screen = 'title'; ui.cursor = 0;
}

// ---------------------------------------------------------------- menus

const rowsFor = (k) => [{ label: 'ONE PLAYER', act: begin }, ...(k.together?.available ? [{ label: 'PLAY A FRIEND', act: () => k.together.open() }] : [])];

function menuUpdate(k) {
  const inp = k.input, p = inp.pointer(), rows = rowsFor(k);
  if (inp.pressed('down')) { ui.cursor = (ui.cursor + 1) % rows.length; k.sound.play('select'); }
  if (inp.pressed('up')) { ui.cursor = (ui.cursor - 1 + rows.length) % rows.length; k.sound.play('select'); }
  if (inp.pressed('a') || inp.pressed('start')) { rows[ui.cursor].act(k); return; }
  if (p.released) {
    const i = rows.findIndex((r, j) => p.y >= MENU_Y[j] - 9 && p.y < MENU_Y[j] + 9 && p.x >= MENU_X[0] - 8 && p.x < MENU_X[1] + 8);
    if (i >= 0) { ui.cursor = i; rows[i].act(k); k.sound.play('select'); } else begin(k);   // a tap anywhere else starts
  }
}

// ---------------------------------------------------------------- two phones

// The lobby and the pause menu in brass and rivets (the kit's menu theme: kit/frame.js)
const menuTheme = {
  title: '#ffd060', panel: '#1b1822f5', panelLine: '#d4a640', panelRadius: '.4em', item: '#2b2733', itemLine: '#5b4a34', itemRadius: '.3em',
  selected: '#40364a', selectedLine: '#ffd060', selectedGlow: '#ffd06033', main: '#8a3a1c', mainLine: '#e0782a', mainSelected: '#a84a24', value: '#ffd060', accent: '#e0782a',
};
const together = {
  what: 'mission', max: 2, lockstep: true, startLabel: 'Start mission 1',
  rows: (k) => [{ label: k.together.host ? 'You are Rook, in red' : 'You are Wren, in blue', kind: 'note' }],
  join(k, link) { ui.net = { link, ls: null, me: link.isHost ? 0 : 1, pending: 0 }; },
  start: () => ({ seed: ((Date.now() * 2654435761) >>> 0) | 1 }),
  begin: (k, link, { seed }) => beginNet(k, seed),
};

function beginNet(k, seed) {
  const n = ui.net;
  sim.setState(sim.newState(seed, 2));
  V.clear();
  n.ls = new k.net.Lockstep(n.link);
  n.pending = 0;
  begin(k);
}

const PRESS_BITS = sim.IN.PA | sim.IN.PB | sim.IN.PX | sim.IN.PY | sim.IN.GO;

function netUpdate(k, tap) {
  const n = ui.net, ls = n.ls;
  ls.poll();
  // presses wait until the lockstep takes them, so a tap is never dropped
  const b = sim.bitsFrom(k.input, tap, n.me ? sim.S.hero2 : sim.S.hero);
  n.pending |= b & PRESS_BITS;
  const before = ls.nextLocal;
  ls.local((b & ~PRESS_BITS) | n.pending);
  if (ls.nextLocal !== before) n.pending = 0;
  let steps = 0;
  while (ls.ready() && steps < 4) {
    const pads = ls.inputs().map(sim.padFromBits);
    const any = pads.some((p) => p.go);
    frame(k, pads, any, any);
    if (ui.screen !== 'game') return;   // over: back in the lobby
    ls.advance(sim.hashState());
    steps++;
  }
}

// ---------------------------------------------------------------- one step of a mission
// The same on one phone or two: pads are the heroes' inputs; go / goA say a player pressed
// to move on (two phones: either player, from the lockstep inputs, so both phones agree).
function frame(k, pads, go, goA) {
  const S = sim.S;
  S.phaseT += STEP;
  if (S.phase === 'play') {
    sim.step(STEP, pads);
    tickMusic(STEP, k);
    if (S.rescued > 0) k.achieve?.('free');
    return;
  }
  sim.step(STEP, pads);    // effects keep moving
  if (S.level >= 1 || S.phase === 'win' || (S.phase === 'clear' && S.level === 0)) k.achieve?.('m1');
  if (S.phase === 'win') k.achieve?.('all');
  if (S.phase === 'clear') {
    if (S.phaseT > 4 || (S.phaseT > 1.5 && go)) {
      sim.nextLevel();
      if (sim.S.phase === 'play') { startMusic(); k.sound.play('start'); }
    }
  } else if (S.phase === 'continue') {
    const left = 10 - S.phaseT;
    if (S.credits > 0 && goA && S.phaseT > 0.4) { sim.continueGame(); k.sound.play('start'); }
    else if (left <= 0 || S.credits <= 0) { S.phase = 'over'; S.phaseT = 0; }
  } else if (S.phase === 'over' || S.phase === 'win') {
    if (!submitted) { submitted = k.scores.submit(S.score); if (!ui.net) k.save.clear(); }
    if (S.phaseT > 1.2 && go) { toTitle(); if (ui.net) { ui.net.ls = null; k.together.lobby(); } }
  }
}

export default {
  title: 'Rivet Raid',
  together,
  menuTheme,
  pad: 'stick-face',
  padLabels: { a: 'JUMP', b: 'FIRE', x: 'BOMB', y: 'SWAP' },
  background: '#10141c',
  saveVersion: 1,

  init(k) {
    k0 = k;
    wireIO(k);
    ui.net = null;
    toTitle();
  },

  save() {
    const S = sim.S;
    if (!S || S.hero2 || ui.net || !['play', 'clear', 'continue'].includes(S.phase)) return null;
    return { S: JSON.parse(JSON.stringify(S, (key, v) => (v === Infinity ? null : v))) };
  },

  continue() { return this.save() && { title: `Mission ${sim.S.level + 1}`, line: `Score ${sim.S.score.toLocaleString()}` }; },

  load(d, k) {
    const S = d?.S;
    if (!S || typeof S.level !== 'number' || !S.hero || !Array.isArray(S.ents) || !S.cam || S.hero2) throw new Error('not a Rivet Raid save');
    sim.setState(S);
    wireIO(k);
    V.clear();
    ui.screen = 'game';
    startMusic();
  },

  update(dt, k) {
    const S = sim.S, inp = k.input;
    const tap = inp.pointer().released;
    if (ui.net && ui.screen === 'game') { netUpdate(k, tap); return; }
    if (S.phase === 'title' || ui.screen !== 'game') {
      S.phaseT += dt;
      if (ui.screen === 'game') ui.screen = 'title';
      menuUpdate(k);
      return;
    }
    const go = inp.pressed('a') || inp.pressed('start') || tap;
    frame(k, [sim.padFromBits(sim.bitsFrom(inp, tap, S.hero))], go, inp.pressed('a') || tap);
  },

  draw(ctx, k) {
    const S = sim.S;
    if (S.phase === 'title' || ui.screen !== 'game') {
      drawTitle(ctx, k, k.scores.best, { cursor: ui.cursor, rows: rowsFor(k) });
      return;
    }
    const me = ui.net ? ui.net.me : 0;
    drawWorld(ctx, k);
    drawHUD(ctx, k, me);
    const n = ui.net;
    const pressA = n ? 'EITHER PLAYER: A' : 'PRESS A';
    if (S.phase === 'clear') {
      drawOverlay(ctx, k, { title: 'MISSION COMPLETE', color: '#7ce07a', lines: [
        [`CAPTIVES FREED  ${S.rescued}`, '#9fe0ff'], [`SCORE  ${S.score}`, '#ffe08a'], [pressA, '#d8dce6', true]] });
    } else if (S.phase === 'continue') {
      drawOverlay(ctx, k, { title: `CONTINUE?  ${Math.max(0, Math.ceil(10 - S.phaseT))}`, color: '#ff8a6a', lines: [
        [`CREDITS ${S.credits}`, '#d8dce6'], [n ? 'EITHER PLAYER: A OR TAP' : 'PRESS A OR TAP', '#ffe08a', true]] });
    } else if (S.phase === 'over') {
      drawOverlay(ctx, k, { title: 'GAME OVER', color: '#ff5d5d', lines: [
        [`SCORE ${S.score}`, '#ffe08a'], submitted?.best ? ['NEW BEST!', '#7ce07a'] : [`BEST ${k.scores.best}`], [pressA, '#d8dce6', true]] });
    } else if (S.phase === 'win') {
      drawOverlay(ctx, k, { title: 'THE DOMINION FALLS', color: '#ffe08a', lines: [
        ['ALL THREE MISSIONS DONE', '#7ce07a'], [`SCORE ${S.score}`, '#ffe08a'], submitted?.best ? ['NEW BEST!', '#7ce07a'] : [`BEST ${k.scores.best}`], [pressA, '#d8dce6', true]] });
    }
  },
};

// For the tests (games/rivet/tests/play.mjs).
export const _debug = {
  get S() { return sim.S; },
  get L() { return sim.L; },
  sim,
  begin: (k) => begin(k),
  buildLevel,
  get ui() { return ui; },
  beginNet: (k, seed) => beginNet(k, seed),
};
