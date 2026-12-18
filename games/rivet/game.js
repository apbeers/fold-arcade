// Rivet Raid: an original side-scrolling run-and-gun. Rook, a salvager-turned-commando,
// fights through three missions against the Brass Dominion: free tied-up captives for
// weapons, grab heavy guns, ride the Strider walker, and scrap a boss at the end of each.
//
//   stick / d-pad  run, aim (up, diagonals; down while jumping), down: crouch
//   A  jump (down + A drops through a platform)       B  fire (hold for auto, knife up close)
//   X  grenade                                        Y  swap gun / climb into or out of the Strider
//
// The rules are in sim.js (all state in S, plain JSON), the art in draw.js (characters and
// HUD), sprites.js (pixel grids, outlines) and scenery.js (backdrops, set dressing, tiles), the levels in
// levels.js. Tap the top screen to start or continue.

import * as sim from './sim.js';
import { buildLevel } from './levels.js';
import { V } from './vfx.js';
import { drawWorld, drawHUD, drawTitle, drawOverlay } from './draw.js';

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
  startMusic();
  k.sound.play('start');
}

export default {
  title: 'Rivet Raid',
  pad: 'dpad-abxy',
  padLabels: { a: 'JUMP', b: 'FIRE', x: 'BOMB', y: 'SWAP' },
  background: '#10141c',
  saveVersion: 1,

  init(k) {
    k0 = k;
    wireIO(k);
    sim.setState(sim.newState((Date.now() * 2654435761) >>> 0));
    V.clear();
    music = null; submitted = null;
  },

  save() {
    const S = sim.S;
    if (!S || !['play', 'clear', 'continue'].includes(S.phase)) return null;
    return { S: JSON.parse(JSON.stringify(S, (key, v) => (v === Infinity ? null : v))) };
  },

  load(d, k) {
    const S = d?.S;
    if (!S || typeof S.level !== 'number' || !S.hero || !Array.isArray(S.ents) || !S.cam) throw new Error('not a Rivet Raid save');
    sim.setState(S);
    wireIO(k);
    V.clear();
    startMusic();
  },

  update(dt, k) {
    const S = sim.S, inp = k.input;
    const tap = inp.pointer().released;
    const go = inp.pressed('a') || inp.pressed('start') || tap;
    S.phaseT += dt;
    if (S.phase === 'title') {
      if (go) begin(k);
      return;
    }
    if (S.phase === 'play') {
      sim.step(dt, k);
      tickMusic(dt, k);
      if (S.rescued > 0) k.achieve?.('free');
      return;
    }
    sim.step(dt, k);    // effects keep moving
    if (S.level >= 1 || S.phase === 'win' || (S.phase === 'clear' && S.level === 0)) k.achieve?.('m1');
    if (S.phase === 'win') k.achieve?.('all');
    if (S.phase === 'clear') {
      if (S.phaseT > 4 || (S.phaseT > 1.5 && go)) {
        sim.nextLevel();
        if (sim.S.phase === 'play') { startMusic(); k.sound.play('start'); }
      }
    } else if (S.phase === 'continue') {
      const left = 10 - S.phaseT;
      if (S.credits > 0 && (inp.pressed('a') || tap) && S.phaseT > 0.4) { sim.continueGame(); k.sound.play('start'); }
      else if (left <= 0 || S.credits <= 0) { S.phase = 'over'; S.phaseT = 0; }
    } else if (S.phase === 'over' || S.phase === 'win') {
      if (!submitted) { submitted = k.scores.submit(S.score); k.save.clear(); }
      if (S.phaseT > 1.2 && go) this.init(k);
    }
  },

  draw(ctx, k) {
    const S = sim.S;
    if (S.phase === 'title') { drawTitle(ctx, k, k.scores.best); return; }
    drawWorld(ctx, k);
    drawHUD(ctx, k);
    if (S.phase === 'clear') {
      drawOverlay(ctx, k, { title: 'MISSION COMPLETE', color: '#7ce07a', lines: [
        [`CAPTIVES FREED  ${S.rescued}`, '#9fe0ff'], [`SCORE  ${S.score}`, '#ffe08a'], ['PRESS A', '#d8dce6', true]] });
    } else if (S.phase === 'continue') {
      drawOverlay(ctx, k, { title: `CONTINUE?  ${Math.max(0, Math.ceil(10 - S.phaseT))}`, color: '#ff8a6a', lines: [
        [`CREDITS ${S.credits}`, '#d8dce6'], ['PRESS A OR TAP', '#ffe08a', true]] });
    } else if (S.phase === 'over') {
      drawOverlay(ctx, k, { title: 'GAME OVER', color: '#ff5d5d', lines: [
        [`SCORE ${S.score}`, '#ffe08a'], submitted?.best ? ['NEW BEST!', '#7ce07a'] : [`BEST ${k.scores.best}`], ['PRESS A', '#d8dce6', true]] });
    } else if (S.phase === 'win') {
      drawOverlay(ctx, k, { title: 'THE DOMINION FALLS', color: '#ffe08a', lines: [
        ['ALL THREE MISSIONS DONE', '#7ce07a'], [`SCORE ${S.score}`, '#ffe08a'], submitted?.best ? ['NEW BEST!', '#7ce07a'] : [`BEST ${k.scores.best}`], ['PRESS A', '#d8dce6', true]] });
    }
  },
};

// For the tests (tools/tests/bots/rivet.mjs).
export const _debug = {
  get S() { return sim.S; },
  get L() { return sim.L; },
  sim,
  begin: (k) => begin(k),
  buildLevel,
};
