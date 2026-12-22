// Knockabout: an original platform fighter. Raise the other fighters' damage, then
// launch them off the screen. Versus the computer, a short Arcade run, or two phones
// playing the same match in lockstep (k.net.Lockstep; the kit's lobby: kit/together.js, `together` below).
//
// Controls (stick + A B X Y + L/R): stick moves (flick up to jump, flick + A for a smash
// attack), A attack, B special, X jump, Y grab, L / R shield (with a direction: roll,
// down: dodge; in the air: air dodge). Down on a thin platform drops through it.
//
// The match itself (sim.js) is deterministic: every phone given the same inputs plays
// the same match. This file is menus, input and the link between phones.

import { createMatch, step, hashMatch, IN } from './sim.js';
import { FIGHTERS } from './fighters.js';
import { STAGES } from './stages.js';
import { drawMatch, newCamera, moveCamera, newFx, fxEvents, drawPortrait, SLOT_COLORS } from './draw.js';

const W = 320, H = 225;
const FONT = 'ui-rounded, system-ui, sans-serif';
let s;

const DEFAULTS = { fighter: 0, cpus: 1, level: 1, stage: 0, stocks: 3, tapJump: true };

function text(ctx, str, x, y, { size = 8, color = '#e8ecf2', align = 'left', weight = 'bold' } = {}) {
  ctx.font = `${weight} ${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000a'; ctx.fillText(str, x + 0.6, y + 0.6);
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}

// ---------------------------------------------------------------- input -> bits
// Flicks: the stick (or a d-pad press) going from rest to hard within a few steps.
function readInput(k) {
  const inp = k.input, d = inp.dir(), st = s.stick;
  const mag = Math.hypot(d.x, d.y);
  if (mag < 0.35) st.restT = 0; else st.restT++;
  const flick = mag > 0.75 && st.restT <= 5;
  let b = 0;
  if (d.x < -0.4) b |= IN.LEFT;
  if (d.x > 0.4) b |= IN.RIGHT;
  if (d.y < -0.5) b |= IN.UP;
  if (d.y > 0.5) b |= IN.DOWN;
  if (inp.held('a')) b |= IN.A;
  if (inp.held('b')) b |= IN.B;
  if (inp.held('x')) b |= IN.JUMP;
  if (inp.held('y')) b |= IN.GRAB;
  if (inp.held('l') || inp.held('r') || inp.held('zl') || inp.held('zr')) b |= IN.SHIELD;
  // a smash: A pressed during a flick (or just after one)
  if (inp.pressed('a') && (flick || st.flickT > 0)) st.smash = true;
  if (!inp.held('a')) st.smash = false;
  if (st.smash) b |= IN.SMASH;
  st.flickT = flick ? 5 : Math.max(0, st.flickT - 1);
  // tap jump: a flick up jumps (unless it's an up smash)
  if (s.opts.tapJump && flick && d.y < -0.6 && st.restT <= 2 && !inp.held('a')) st.upJump = 4;
  if (st.upJump > 0) { st.upJump--; b |= IN.JUMP; b &= ~IN.UP; }
  return b;
}

// ---------------------------------------------------------------- screens
function go(screen, extra = {}) { s.screen = screen; s.cursor = 0; Object.assign(s, extra); }

function rowsFor(k) {
  const o = s.opts;
  const F = (i) => FIGHTERS[(i + FIGHTERS.length) % FIGHTERS.length];
  const wrap = (v, n) => (v + n) % n;
  switch (s.screen) {
    case 'menu': return [
      { label: 'Versus CPU', act: () => go('setup') },
      { label: 'Arcade', act: () => go('arcadepick') },
      ...(k.together?.available ? [{ label: 'Play a friend', act: () => k.together.open() }] : []),
      { label: `Up flick jumps: ${o.tapJump ? 'On' : 'Off'}`, act: () => { o.tapJump = !o.tapJump; save(k); } },
      { label: 'How to play', act: () => go('help') },
    ];
    case 'setup': return [
      { label: 'Fighter', value: F(o.fighter).name, change: (d) => { o.fighter = wrap(o.fighter + d, FIGHTERS.length); } },
      { label: 'Opponents', value: String(o.cpus), change: (d) => { o.cpus = wrap(o.cpus - 1 + d, 3) + 1; } },
      { label: 'CPU level', value: ['Easy', 'Normal', 'Hard'][o.level], change: (d) => { o.level = wrap(o.level + d, 3); } },
      { label: 'Stage', value: STAGES[o.stage].name, change: (d) => { o.stage = wrap(o.stage + d, STAGES.length); } },
      { label: 'Stocks', value: String(o.stocks), change: (d) => { o.stocks = wrap(o.stocks - 1 + d, 5) + 1; } },
      { label: 'Fight!', act: () => { save(k); startLocal(k); }, big: true },
    ];
    case 'arcadepick': return [
      { label: 'Fighter', value: F(o.fighter).name, change: (d) => { o.fighter = wrap(o.fighter + d, FIGHTERS.length); } },
      { label: 'Start arcade', act: () => { save(k); startArcade(k); }, big: true },
    ];
    case 'results': return s.arcade ? [
      { label: s.arcade.lost || s.arcade.done ? 'Menu' : 'Next fight', act: () => (s.arcade.lost || s.arcade.done ? go('menu', { arcade: null }) : nextArcade(k)), big: true },
    ] : s.net ? [
      { label: 'Back to setup', act: () => { Object.assign(s.net, { ls: null, ready: false, otherReady: false }); go('menu'); k.together.lobby(); sendPick(); }, big: true },
      { label: 'Leave', act: () => k.together.leave() },
    ] : [
      { label: 'Rematch', act: () => startLocal(k), big: true },
      { label: 'Change setup', act: () => go('setup') },
      { label: 'Menu', act: () => go('menu') },
    ];
    default: return [];
  }
}

const BACK = { x: 6, y: 42, w: 40, h: 14 };
const ROW_Y = (i) => 112 + i * 17 + (s?.screen === 'results' ? 30 : 0);
const inBox = (p, b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;

function backFrom(k) {
  const to = { setup: 'menu', arcadepick: 'menu', help: 'menu', results: 'menu', menu: 'title' }[s.screen];
  if (s.screen === 'results' && s.net) { rowsFor(k)[0].act(); return; }
  if (to) { if (s.screen === 'results' && s.arcade) s.arcade = null; go(to); }
  k.sound.play('select');
}

function menuUpdate(k) {
  const inp = k.input, p = inp.pointer();
  if (s.screen === 'title') {
    if (inp.pressed('a') || inp.pressed('start') || p.released) { go('menu'); k.sound.play('start'); }
    return;
  }
  if (s.screen === 'help') { if (inp.pressed('a') || inp.pressed('b') || p.released) backFrom(k); return; }
  const rows = rowsFor(k);
  if (s.cursor >= rows.length) s.cursor = rows.length - 1;
  if (inp.pressed('down')) { s.cursor = (s.cursor + 1) % rows.length; k.sound.play('select'); }
  if (inp.pressed('up')) { s.cursor = (s.cursor - 1 + rows.length) % rows.length; k.sound.play('select'); }
  const row = rows[s.cursor];
  if (row?.change && (inp.pressed('left') || inp.pressed('right'))) { row.change(inp.pressed('left') ? -1 : 1); k.sound.play('select'); }
  if (inp.pressed('a')) { if (row?.act) row.act(); else row?.change?.(1); k.sound.play('select'); }
  if (inp.pressed('b')) backFrom(k);
  if (p.released) {
    if (inBox(p, BACK)) { backFrom(k); return; }
    rows.forEach((r, i) => {
      const y = ROW_Y(i);
      if (p.y >= y - 8 && p.y < y + 8 && p.x > 60 && p.x < 260) {
        s.cursor = i;
        if (r.act) r.act(); else r.change(p.x < 160 ? -1 : 1);   // the left half steps back
        k.sound.play('select');
      }
    });
  }
}

// ---------------------------------------------------------------- local matches
function startLocal(k, cfg = null) {
  const o = s.opts;
  cfg = cfg || {
    fighters: [{ fighter: FIGHTERS[o.fighter].id, cpu: 0 }, ...Array.from({ length: o.cpus }, (_, i) => ({ fighter: FIGHTERS[(o.fighter + 1 + i) % FIGHTERS.length].id, cpu: o.level + 1 }))],
    stage: o.stage, stocks: o.stocks,
  };
  begin(k, cfg, (Date.now() & 0x7fffffff) | 1, ['YOU', 'CPU', 'CPU', 'CPU'], 0);
}

function begin(k, cfg, seed, labels, me) {
  s.match = createMatch({ ...cfg, seed });
  s.matchCfg = cfg;
  s.cam = newCamera(); s.fx = newFx();
  s.labels = labels; s.me = me;
  s.tags = s.match.fighters.map((f, i) => ({ text: labels[i], color: SLOT_COLORS[i] }));
  s.countdown = 150;
  go('match');
  for (const f of s.match.fighters) f.tapJump = false;
  s.match.fighters[me].tapJump = s.opts.tapJump;
}

// Arcade: beat each of the other fighters in turn, two stocks each, the CPU getting tougher.
function startArcade(k) {
  const o = s.opts;
  const order = FIGHTERS.map((_, i) => i).filter((i) => i !== o.fighter);
  s.arcade = { order, round: 0, score: 0, lost: false, done: false };
  nextArcade(k);
}

function nextArcade(k) {
  const a = s.arcade, o = s.opts;
  const foe = a.order[a.round];
  const cfg = { fighters: [{ fighter: FIGHTERS[o.fighter].id, cpu: 0 }, { fighter: FIGHTERS[foe].id, cpu: Math.min(3, 1 + a.round) }], stage: a.round % STAGES.length, stocks: 2 };
  begin(k, cfg, (Date.now() & 0x7fffffff) | 1, ['YOU', 'CPU'], 0);
}

function endMatch(k) {
  const m = s.match;
  const won = m.winner === s.me;
  s.resultWon = won;
  if (won) k.achieve?.('win');
  if (m.fighters.some((f, i) => i !== s.me && f.falls > 0)) k.achieve?.('ko');
  if (s.net) k.achieve?.('pair');
  if (s.arcade) {
    const a = s.arcade, secs = m.frame / 60;
    if (won) {
      const pts = 1000 + Math.max(0, Math.round(3000 - secs * 20)) + m.fighters[s.me].stocks * 500 + (2 - a.round) * 0;
      a.score += pts; a.last = pts; a.round++;
      if (a.round >= a.order.length) { a.done = true; a.score += 2000; k.achieve?.('arcade'); a.result = k.scores.submit(a.score, { fighter: FIGHTERS[s.opts.fighter].name }); }
    } else { a.lost = true; a.result = k.scores.submit(a.score, { fighter: FIGHTERS[s.opts.fighter].name }); }
  }
  k.sound.play(won ? 'clear' : 'die');
  go('results');
}

// ---------------------------------------------------------------- two phones
// The lobby and the pause menu in the logo's colours (the kit's menu theme: kit/frame.js)
const menuTheme = {
  title: '#ffb04a', panel: '#101626f5', panelLine: '#e0405a', panelRadius: '1.1em', item: '#1d2540', itemLine: '#34406a', itemRadius: '1em',
  selected: '#2f3d63', selectedLine: '#ffe28a', selectedGlow: '#ffe28a33', main: '#b8324a', mainLine: '#ff7a4a', mainSelected: '#d23c56', value: '#ffb04a', accent: '#ff7a4a',
};
// The kit's lobby (kit/together.js) with each player's fighter; the host picks the stage, stocks and extra CPUs.
const together = {
  what: 'match', max: 2, lockstep: true, startLabel: 'Fight!',
  join(k, link) {
    s.net = { link, ready: false, otherReady: false, otherFighter: 0, cpus: 0, ls: null };
    sendPick(); sendCfg();
  },
  message(k, m) {
    if (m.t === 'pick') { s.net.otherFighter = m.fighter; s.net.otherReady = !!m.ready; }
    else if (m.t === 'cfg') { s.opts.stage = m.stage; s.opts.stocks = m.stocks; s.net.cpus = m.cpus; }
  },
  rows() {
    const n = s.net, o = s.opts, wrap = (v, len) => (v + len) % len, them = FIGHTERS[n.otherFighter], me = FIGHTERS[o.fighter];
    const mine = { label: 'Your fighter', value: me.name, icon: me.color, change: (d) => { o.fighter = wrap(o.fighter + d, FIGHTERS.length); n.ready = false; sendPick(); } };
    const theirs = { label: `Friend: ${them.name}${n.link.isHost ? (n.otherReady ? ' · ready' : ' · choosing…') : ''}`, kind: 'note' };
    if (!n.link.isHost) return [mine, theirs, { label: `${STAGES[o.stage].name} · ${o.stocks} stocks${n.cpus ? ` · ${n.cpus} CPU` : ''}`, kind: 'note' }, { label: n.ready ? 'Ready ✓' : 'I’m ready', main: !n.ready, pick: () => { n.ready = !n.ready; sendPick(); } }];
    return [mine, theirs,
      { label: 'Stage', value: STAGES[o.stage].name, change: (d) => { o.stage = wrap(o.stage + d, STAGES.length); sendCfg(); } },
      { label: 'Stocks', value: String(o.stocks), change: (d) => { o.stocks = wrap(o.stocks - 1 + d, 5) + 1; sendCfg(); } },
      { label: 'Extra CPUs', value: String(n.cpus), change: (d) => { n.cpus = wrap(n.cpus + d, 3); sendCfg(); } }];
  },
  ready: () => s.net.otherReady || 'Waiting for your friend to be ready…',
  start() {
    const o = s.opts, n = s.net;
    const fighters = [{ fighter: FIGHTERS[o.fighter].id, cpu: 0 }, { fighter: FIGHTERS[n.otherFighter].id, cpu: 0 }];
    for (let i = 0; i < n.cpus; i++) fighters.push({ fighter: FIGHTERS[(o.fighter + 2 + i) % FIGHTERS.length].id, cpu: 2 });
    return { cfg: { fighters, stage: o.stage, stocks: o.stocks }, seed: (Date.now() & 0x7fffffff) | 1 };
  },
  begin: (k, link, { cfg, seed }) => beginNet(k, cfg, seed),
};
function sendPick() { s.net.link.send({ t: 'pick', fighter: s.opts.fighter, ready: s.net.ready }); }
function sendCfg() { const n = s.net; if (n.link.isHost) n.link.send({ t: 'cfg', stage: s.opts.stage, stocks: s.opts.stocks, cpus: n.cpus }); }

function beginNet(k, cfg, seed) {
  const n = s.net;
  n.ls = new k.net.Lockstep(n.link);
  const me = n.link.isHost ? 0 : 1;
  const labels = cfg.fighters.map((f, i) => (i === me ? 'YOU' : i < 2 ? (i === 0 ? 'P1' : 'P2') : 'CPU'));
  begin(k, cfg, seed, labels, me);
  s.match.fighters[me].tapJump = s.opts.tapJump;
  s.countdown = 120;
}

// ---------------------------------------------------------------- the game
export default {
  title: 'Knockabout',
  together,
  menuTheme,
  pad: 'stick-abxy',
  padLabels: { a: 'ATTACK', b: 'SPECIAL', x: 'JUMP', y: 'GRAB', l: 'SHIELD', r: 'SHIELD' },
  background: '#0b1230',
  saveVersion: 1,

  init(k) {
    s = { screen: 'title', cursor: 0, opts: { ...DEFAULTS, ...(k.store.get('opts', {}) || {}) }, stick: { restT: 9, flickT: 0, smash: false, upJump: 0 },
      match: null, cam: newCamera(), fx: newFx(), net: null, arcade: null, time: 0, demo: null };
    // a CPU match plays behind the title
    s.demo = createMatch({ fighters: [{ fighter: 'brick', cpu: 2 }, { fighter: 'wisp', cpu: 2 }, { fighter: 'fern', cpu: 2 }, { fighter: 'gearjack', cpu: 2 }], stage: 0, stocks: 99, seed: 12345 });
  },

  save() { return null; },   // matches are short: nothing to resume

  update(dt, k) {
    s.time += dt;
    if (s.screen !== 'match') {
      if (s.demo && (s.screen === 'title' || s.screen === 'menu')) { step(s.demo, []); moveCamera(s.cam, s.demo, dt); fxEvents(s.fx, s.demo, s.cam); }
      menuUpdate(k);
      if (k.input.pressed('start') && s.screen !== 'title') { /* the kit menu handles START */ }
      return;
    }

    // ---- a match
    const m = s.match;
    const bits = s.countdown > 0 ? 0 : readInput(k);
    if (s.net) {
      const ls = s.net.ls;
      ls.poll();
      if (s.countdown > 0) s.countdown--;
      ls.local(bits);
      let n = 0;
      while (ls.ready() && n < 4) {
        const [a, b] = ls.inputs();
        const ins = [a, b];
        step(m, ins);
        events(k, m);
        ls.advance(hashMatch(m));
        n++;
      }
    } else {
      if (s.countdown > 0) s.countdown--;
      else {
        const ins = m.fighters.map(() => 0); ins[s.me] = bits;
        step(m, ins);
        events(k, m);
      }
    }
    moveCamera(s.cam, m, dt);
    if (m.over && m.overT > 90) endMatch(k);
  },

  draw(ctx, k) {
    if (s.screen === 'match') {
      drawMatch(ctx, s.match, s.cam, s.fx, s.time, s.labels, s.tags);
      if (s.countdown > 0) {
        const n = Math.ceil(s.countdown / 50);
        text(ctx, s.countdown < 30 ? 'GO!' : n > 3 ? '' : String(n), W / 2, 100, { size: 30, align: 'center', color: '#ffe28a', weight: '900' });
      }
      if (s.match.over) text(ctx, s.match.winner === s.me ? 'YOU WIN!' : s.match.winner >= 0 ? 'GAME!' : 'DRAW', W / 2, 96, { size: 26, align: 'center', color: '#fff4c0', weight: '900' });
      return;
    }
    // menus over the demo match
    if (s.demo) drawMatch(ctx, s.demo, s.cam, s.fx, s.time, [], [], s.screen === 'title');
    ctx.fillStyle = s.screen === 'title' ? '#0b0f1870' : '#0b0f18c8'; ctx.fillRect(0, 0, W, H);
    drawLogo(ctx, s.screen === 'title' ? 92 : 66, s.screen === 'title' ? 1 : 0.62, k.hudRight / 2);   // clear of the outer screen's status bar
    if (s.screen === 'title') {
      text(ctx, 'Launch them off the screen.', W / 2, 122, { size: 8.5, align: 'center' });
      if (Math.floor(s.time * 2) % 2 === 0) text(ctx, 'PRESS A OR TAP', W / 2, 160, { size: 10, align: 'center', color: '#ffe28a' });
      return;
    }
    // back button
    ctx.fillStyle = '#263048'; ctx.fillRect(BACK.x, BACK.y, BACK.w, BACK.h);
    text(ctx, '‹ Back', BACK.x + BACK.w / 2, BACK.y + 7, { size: 7, align: 'center', color: '#c8d4ea' });
    if (s.screen === 'help') { drawHelp(ctx); return; }
    // fighter preview on screens that pick one
    if (['setup', 'arcadepick'].includes(s.screen)) {
      const F = FIGHTERS[s.opts.fighter];
      drawPortrait(ctx, s.opts.fighter, 34, 150, 1.5, s.time);
      text(ctx, F.name, 34, 160, { size: 8, align: 'center', color: F.color });
      text(ctx, F.blurb, W / 2, 96, { size: 6.5, align: 'center', color: '#9aa3b5' });
    }
    if (s.screen === 'results') drawResults(ctx);
    const rows = rowsFor(k);
    rows.forEach((r, i) => {
      const y = ROW_Y(i), on = i === s.cursor;
      ctx.fillStyle = on ? (r.big ? '#3a5a2e' : '#2f3d63') : r.big ? '#24361e' : '#161b26c0';
      ctx.fillRect(66, y - 7.5, 188, 15);
      if (on) { ctx.strokeStyle = '#ffe28a'; ctx.lineWidth = 1; ctx.strokeRect(66.5, y - 7, 187, 14); }
      if (r.value != null) {
        text(ctx, r.label, 74, y, { size: 7.5, color: on ? '#ffe28a' : '#e8ecf2' });
        text(ctx, `‹ ${r.value} ›`, 246, y, { size: 7.5, align: 'right', color: '#9fc3ff' });
      } else text(ctx, r.label, 160, y, { size: 8, align: 'center', color: on ? '#ffe28a' : '#e8ecf2' });
    });
    if (s.screen === 'menu' && k.scores.best) text(ctx, `Arcade best: ${k.scores.best}`, W / 2, 206, { size: 6.5, align: 'center', color: '#7d879a' });
  },
};

function drawLogo(ctx, y, scale, cx = W / 2) {
  ctx.save(); ctx.translate(cx, y); ctx.scale(scale, scale);
  ctx.font = `900 34px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#2a0f1a'; ctx.fillText('KNOCKABOUT', 2, 3);
  const g = ctx.createLinearGradient(0, -18, 0, 16); g.addColorStop(0, '#fff2a8'); g.addColorStop(0.5, '#ff9a3a'); g.addColorStop(1, '#e0405a');
  ctx.fillStyle = g; ctx.fillText('KNOCKABOUT', 0, 0);
  ctx.restore();
}

function drawHelp(ctx) {
  const lines = [
    'Hit the others to raise their damage %. The higher it is,',
    'the farther they fly. Knock them off the screen to score.',
    '',
    'Stick: move · flick up: jump · down on a ledge: drop',
    'A: attack (up / down / side change it; flick + A: smash)',
    'B: special (up B gets you back to the stage)',
    'X: jump (twice in the air) · Y: grab, then a direction: throw',
    'L / R: shield · + side: roll · + down: dodge · in the air: air dodge',
    'Falling near the stage edge grabs the ledge.',
  ];
  lines.forEach((l, i) => text(ctx, l, W / 2, 84 + i * 12, { size: 7, align: 'center', color: i < 2 ? '#e8ecf2' : '#b8c2d4' }));
  text(ctx, 'Tap, or press A or B, to go back', W / 2, 200, { size: 6.5, align: 'center', color: '#7d879a' });
}

function drawResults(ctx) {
  const m = s.match;
  const title = s.arcade ? (s.arcade.done ? 'ARCADE CLEAR!' : s.arcade.lost ? 'GAME OVER' : `ROUND ${s.arcade.round} WON`) : s.resultWon ? 'YOU WIN!' : m.winner >= 0 ? `${s.labels[m.winner] === 'CPU' ? FIGHTERS[m.fighters[m.winner].def].name : s.labels[m.winner]} WINS` : 'DRAW';
  text(ctx, title, W / 2, 98, { size: 14, align: 'center', color: '#fff4c0', weight: '900' });
  m.fighters.forEach((f, i) => {
    const y = 114 + i * 9;
    text(ctx, `${s.labels[i]} · ${FIGHTERS[f.def].name}`, 92, y, { size: 6.5, color: SLOT_COLORS[i] });
    text(ctx, `KOs ${f.kos}  falls ${f.falls}  dealt ${Math.round(f.dealt)}%`, 232, y, { size: 6.5, align: 'right', color: '#c8d0dc' });
  });
  if (s.arcade) text(ctx, `Score ${s.arcade.score}${s.arcade.result?.best ? '  NEW BEST!' : ''}`, W / 2, 114 + m.fighters.length * 9 + 4, { size: 8, align: 'center', color: '#ffe28a' });
}

function events(k, m) {
  fxEvents(s.fx, m, s.cam);
  for (const e of m.events) {
    switch (e.e) {
      case 'hit': k.sound.tone({ freq: 180 + Math.min(500, e.kb * 60), to: 90, dur: 0.07 + Math.min(0.15, e.kb * 0.02), type: e.strong ? 'square' : 'triangle', vol: 0.12 }); if (e.strong) k.shake(3); break;
      case 'block': k.sound.play('bump'); break;
      case 'ko': k.sound.play('explode'); k.sound.tone({ freq: 900, to: 120, dur: 0.6, type: 'sawtooth', vol: 0.08 }); break;
      case 'jump': case 'djump': if (m.fighters[e.i] && s.me === e.i) k.sound.tone({ freq: 340, to: 560, dur: 0.06, vol: 0.05 }); break;
      case 'grab': k.sound.tone({ freq: 220, dur: 0.05, type: 'square', vol: 0.06 }); break;
      case 'counter': k.sound.play('power'); break;
      case 'shieldbreak': k.sound.tone({ freq: 600, to: 100, dur: 0.5, type: 'square', vol: 0.1 }); break;
      case 'throw': case 'bolt': k.sound.tone({ freq: 700, to: 400, dur: 0.05, type: 'triangle', vol: 0.05 }); break;
      case 'vent': k.sound.play('explode'); break;
      case 'end': k.sound.play('clear'); break;
    }
  }
}

function save(k) { k.store.set('opts', s.opts); }

// For the tests (tools/tests/bots/knockabout.mjs).
export const _debug = {
  get s() { return s; },
  createMatch, step, hashMatch, IN, FIGHTERS, STAGES,
};
