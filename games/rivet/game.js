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
//
// Two phones: "Play a friend" on the title links them with a code over the internet (k.online.duo), then
// both run the same mission in lockstep (k.net.Lockstep): only button presses cross the link, and the
// simulation (sim.js) is deterministic, so each phone plays the identical game. Player 1 (the
// host) is Rook, player 2 is Wren. Two-phone games aren't saved.

import * as sim from './sim.js';
import { buildLevel } from './levels.js';
import { V } from './vfx.js';
import { drawWorld, drawHUD, drawTitle, drawOverlay, MENU_Y, MENU_X, BACK_BOX } from './draw.js';

let k0 = null;
let music = null;
let submitted = null;
let launched = false;     // the launch's game (k.launch.world) was joined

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
// ui.screen: 'title' (One player / Play a friend), 'net' (Host / Join), 'lobby' (paired, waiting
// to start), 'game' (a mission is on: S.phase says which part). ui.net, on two phones:
// { link, ls, me, pending }.
let ui = { screen: 'title', cursor: 0, net: null, pairing: false };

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

function toTitle(k, toast = null) {
  sim.setState(sim.newState((Date.now() * 2654435761) >>> 0));
  V.clear();
  music = null; submitted = null;
  ui.screen = 'title'; ui.cursor = 0; ui.pairing = false;
  if (toast) k.notice(toast, { tone: 'warn' });
}

// ---------------------------------------------------------------- menus

function menuFor(k) {
  const n = ui.net;
  switch (ui.screen) {
    case 'title': return { rows: [{ label: 'ONE PLAYER', act: (k) => begin(k) }, ...(k?.online ? [{ label: 'PLAY A FRIEND', act: () => go('net') }] : [])] };
    case 'net': return {
      rows: [{ label: 'HOST A GAME', act: (k) => pair(k, true) }, { label: 'JOIN WITH A CODE', act: (k) => pair(k, false) }],
      lines: [['TWO PHONES, ONE MISSION', '#ffe08a']],
      help: ['Needs the internet. The host shows a code; the other phone scans or types it.',
        'Host plays Rook (red), the other phone Wren (blue). Score, lives and continues are shared;',
        'the screen only scrolls when you both move on. Only one of you fits in a Strider.'],
    };
    case 'lobby': return n?.link.isHost
      ? { rows: [{ label: 'START MISSION 1', act: (k) => startNet(k) }, { label: 'LEAVE', act: (k) => leaveNet(k) }],
        lines: [['CONNECTED! YOU ARE ROOK (P1)', '#7ce07a']], help: ['Start when you are both ready.'] }
      : { rows: [{ label: 'WAITING FOR HOST…', idle: true }, { label: 'LEAVE', act: (k) => leaveNet(k) }],
        lines: [['CONNECTED! YOU ARE WREN (P2)', '#8ab8ff']], help: ['The host starts the mission.'] };
    default: return { rows: [] };
  }
}

function go(screen) { ui.screen = screen; ui.cursor = 0; }

function back(k) {
  if (ui.screen === 'net') go('title');
  else if (ui.screen === 'lobby') leaveNet(k);
  k.sound.play('select');
}

const inBox = (p, b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;

function menuUpdate(k) {
  const inp = k.input, p = inp.pointer();
  if (ui.pairing) return;   // the kit's pairing screen is up
  const m = menuFor(k), rows = m.rows;
  if (inp.pressed('down')) { ui.cursor = (ui.cursor + 1) % rows.length; k.sound.play('select'); }
  if (inp.pressed('up')) { ui.cursor = (ui.cursor - 1 + rows.length) % rows.length; k.sound.play('select'); }
  if (inp.pressed('a') || inp.pressed('start')) { rows[ui.cursor]?.act?.(k); return; }
  if (inp.pressed('b') && ui.screen !== 'title') { back(k); return; }
  if (p.released) {
    if (ui.screen !== 'title' && inBox(p, BACK_BOX)) { back(k); return; }
    const i = rows.findIndex((r, j) => MENU_Y[j] != null && p.y >= MENU_Y[j] - 9 && p.y < MENU_Y[j] + 9 && p.x >= MENU_X[0] - 8 && p.x < MENU_X[1] + 8);
    if (i >= 0) { ui.cursor = i; rows[i].act?.(k); k.sound.play('select'); }
    else if (ui.screen === 'title') begin(k);   // a tap anywhere else starts, as before
  }
}

// ---------------------------------------------------------------- two phones

function pair(k, host, world = null) {
  if (ui.pairing) return;
  const mine = (ui.pairing = {});
  k.online.duo({ host, world, title: 'Play Rivet Raid' }).then((link) => {
    if (ui.pairing !== mine) { link?.close(); return; }
    ui.pairing = false;
    if (!link) return;                  // closed the code screen
    ui.net = { link, ls: null, me: link.isHost ? 0 : 1, pending: 0 };
    go('lobby');
    k.sound.play('power');
  }).catch((e) => { if (ui.pairing === mine) ui.pairing = false; k.notice(e.message, { tone: 'bad' }); });
}

function leaveNet(k, toast = null) {
  const n = ui.net;
  if (n) { try { n.link.send({ t: 'bye' }); n.link.close(); } catch { /* already gone */ } }
  ui.net = null;
  toTitle(k, toast);
}

function lost(k, why) {
  leaveNet(k, why);
  k.sound.play('die');
}

function startNet(k) {
  const seed = ((Date.now() * 2654435761) >>> 0) | 1;
  ui.net.link.send({ t: 'start', seed });
  beginNet(k, seed);
}

function beginNet(k, seed) {
  const n = ui.net;
  sim.setState(sim.newState(seed, 2));
  V.clear();
  n.ls = new k.net.Lockstep(n.link);
  n.pending = 0;
  begin(k);
}

// Lobby: watch for the host's start (and anything that came with it).
function lobbyUpdate(k) {
  const n = ui.net;
  const msgs = n.link.receive();
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    if (m?.t === 'bye') { lost(k, 'The other phone left.'); return; }
    if (m?.t === 'start' && !n.link.isHost) {
      n.link.queue?.unshift(...msgs.slice(i + 1));   // inputs that came with it belong to the game
      beginNet(k, m.seed);
      return;
    }
  }
}

const PRESS_BITS = sim.IN.PA | sim.IN.PB | sim.IN.PX | sim.IN.PY | sim.IN.GO;

function netUpdate(k, tap) {
  const n = ui.net, ls = n.ls;
  ls.poll();
  for (const m of ls.messages()) {
    if (m?.t === 'bye') { lost(k, ['over', 'win'].includes(sim.S.phase) ? null : 'The other phone left the game.'); return; }
  }
  // presses wait until the lockstep takes them, so a tap is never dropped
  const b = sim.bitsFrom(k.input, tap);
  n.pending |= b & PRESS_BITS;
  const before = ls.nextLocal;
  ls.local((b & ~PRESS_BITS) | n.pending);
  if (ls.nextLocal !== before) n.pending = 0;
  let steps = 0;
  while (ls.ready() && steps < 4 && ui.net) {
    const pads = ls.inputs().map(sim.padFromBits);
    const any = pads.some((p) => p.go);
    frame(k, pads, any, any);
    if (!ui.net) return;   // the game ended
    ls.advance(sim.hashState());
    steps++;
  }
  n.stalled = ls.stalled > 0.25;
  n.desync = ls.desync != null;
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
    if (S.phaseT > 1.2 && go) { if (ui.net) leaveNet(k); else toTitle(k); }
  }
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
    if (ui.net) leaveNet(k);   // New game from the menu ends a two-phone game
    toTitle(k);
  },

  save() {
    const S = sim.S;
    if (!S || S.hero2 || ui.net || !['play', 'clear', 'continue'].includes(S.phase)) return null;
    return { S: JSON.parse(JSON.stringify(S, (key, v) => (v === Infinity ? null : v))) };
  },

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
    // opened from Join on a friend (play.html?world=): straight into their game
    if (k.launch?.world && !launched) { launched = true; if (k.online && !ui.net) { ui.screen = 'net'; pair(k, false, k.launch.world); } }
    const S = sim.S, inp = k.input;
    const tap = inp.pointer().released;
    if (ui.net) {
      if (ui.net.link.closed) { lost(k, ['over', 'win'].includes(S.phase) && ui.screen === 'game' ? null : 'Lost the other phone. Check the connection and join again.'); return; }
      if (ui.screen === 'lobby') { lobbyUpdate(k); if (ui.screen === 'lobby') menuUpdate(k); return; }
      if (ui.screen === 'game') { netUpdate(k, tap); return; }
    }
    if (S.phase === 'title' || ui.screen !== 'game') {
      S.phaseT += dt;
      if (ui.screen === 'game') ui.screen = 'title';
      menuUpdate(k);
      return;
    }
    const go = inp.pressed('a') || inp.pressed('start') || tap;
    frame(k, [inp], go, inp.pressed('a') || tap);
  },

  draw(ctx, k) {
    const S = sim.S;
    if (S.phase === 'title' || ui.screen !== 'game') {
      const m = menuFor(k);
      drawTitle(ctx, k, k.scores.best, { screen: ui.screen, cursor: ui.cursor, rows: m.rows, lines: m.lines, help: m.help });
      return;
    }
    const me = ui.net ? ui.net.me : 0;
    drawWorld(ctx, k);
    drawHUD(ctx, k, me);
    const n = ui.net;
    if (n?.stalled) drawOverlayText(ctx, 'WAITING FOR THE OTHER PHONE…', 70, '#9fc3ff');
    if (n?.desync) drawOverlayText(ctx, 'OUT OF SYNC: THE PHONES DISAGREE', 80, '#ff9a8a');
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

function drawOverlayText(ctx, str, y, color) {
  ctx.font = `800 7px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000000c0'; ctx.fillText(str, 161, y + 1);
  ctx.fillStyle = color; ctx.fillText(str, 160, y);
}

// For the tests (tools/tests/bots/rivet.mjs).
export const _debug = {
  get S() { return sim.S; },
  get L() { return sim.L; },
  sim,
  begin: (k) => begin(k),
  buildLevel,
  get ui() { return ui; },
  beginNet: (k, seed) => beginNet(k, seed),
};
