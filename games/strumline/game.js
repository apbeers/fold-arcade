// Strumline: a fret-and-strum rhythm game. Notes ride down a four-lane highway; hold the
// matching coloured fret(s) and strum as each note crosses the line. The band (songs.js) is
// generated in code, and the notes are its lead line (chart.js), so what you play is what you
// hear. Music is scheduled on the audio clock, and the game's own clock follows it, so notes
// stay in time with the sound; an audio offset (set by tapping along to a click) covers the
// phone's output delay.
//
// Controls ('frets' controller): A B X Y are the green, red, yellow and blue frets; strum by
// touching or swiping the strum zone (keyboard: arrow keys; controller: d-pad up / down).
// Starred notes fill the Surge meter; L / R (or a tap on the game screen) releases it for
// double points. Menus: strum (up / down) moves, A (green) picks, B (red) goes back, or tap.

import { SONGS, makeSong, randomSong, NOTE_HZ } from './songs.js';
import { DIFFS, buildChart } from './chart.js';

const W = 320;
const FONT = 'ui-rounded, system-ui, sans-serif';
const LANE_BTN = ['a', 'b', 'x', 'y'];
const LANE_COLORS = ['#3ccf6e', '#f0414f', '#f4c430', '#3a8cff'];
const SURGE_COLOR = '#7ff0ff';
const NEAR_Y = 198, FAR_Y = 30;                       // strike line, far end of the highway
const VANISH_Y = (FAR_Y - 0.25 * NEAR_Y) / 0.75;      // so z = 1 lands on FAR_Y
const LEAD_IN = 1.2;          // seconds before the song's first beat
const AHEAD = 0.2;            // schedule sound this far ahead of the clock
const STRUM = ['up', 'down', 'zl', 'zr'];
const DEFAULTS = { diff: 1, offset: 0, noFail: false };
const CALIB = { bpm: 100, first: 1.2, taps: 10 };

let s;

function text(ctx, str, x, y, { size = 9, color = '#e8ecf2', align = 'left', weight = 'bold' } = {}) {
  ctx.font = `${weight} ${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000b'; ctx.fillText(str, x + 0.7, y + 0.7);
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
const starsText = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);

// ---------------------------------------------------------------- clock
// Song time in seconds. With sound on it follows the audio clock (WebAudio currentTime), so
// notes and music can't drift apart; without it (before the first touch, or in tests) it
// counts steps. A pause (the kit's menu) is skipped over, so the song picks up where it was.
function newClock(t = 0) { return { t, base: null, last: null }; }
function tickClock(c, k, dt) {
  const ac = k.sound.audio?.();
  if (ac) {
    const now = ac.currentTime;
    if (c.base == null) c.base = now - c.t;
    else if (now - c.last > 0.25) c.base += now - c.last - dt;   // paused: skip the gap
    c.last = now;
    c.t = now - c.base;
  } else { c.base = null; c.last = null; c.t += dt; }
  return c.t;
}

// ---------------------------------------------------------------- the band
function drum(k, kind, delay) {
  const snd = k.sound;
  if (kind === 'k') snd.tone({ freq: 140, to: 42, dur: 0.14, type: 'sine', vol: 0.32, delay });
  else if (kind === 's') { snd.noise({ dur: 0.11, vol: 0.11, delay }); snd.tone({ freq: 200, to: 150, dur: 0.06, type: 'triangle', vol: 0.08, delay }); }
  else if (kind === 'h') snd.noise({ dur: 0.025, vol: 0.03, delay });
  else if (kind === 'c') snd.noise({ dur: 0.5, vol: 0.045, delay });
  else if (kind === 'click') snd.tone({ freq: 1500, dur: 0.04, type: 'square', vol: 0.09, delay });
}

function schedule(k, p) {
  const t = p.clock.t, until = t + AHEAD;
  const live = !p.demo && !!k.sound.audio?.();
  const song = p.song;
  for (const track of ['drums', 'bass', 'chords', 'lead']) {
    const evs = song[track];
    let i = p.ptr[track];
    while (i < evs.length && evs[i].t < until) {
      const e = evs[i++];
      if (!live || e.t < t - 0.03) continue;
      const delay = Math.max(0, e.t - t);
      if (track === 'drums') drum(k, e.kind, delay);
      else if (track === 'bass') k.sound.tone({ freq: NOTE_HZ(e.midi), dur: e.dur * 0.95, type: 'triangle', vol: 0.17, delay });
      else if (track === 'chords') for (const m of e.midis) k.sound.tone({ freq: NOTE_HZ(m), dur: e.dur, type: song.voice.rhythm.type, vol: song.voice.rhythm.vol, delay });
      else {
        const v = song.voice.lead, vol = v.vol * p.leadVol;
        k.sound.tone({ freq: NOTE_HZ(e.midi), dur: Math.max(0.12, e.dur), type: v.type, vol, delay, voice: 'lead', at: e.t });
        if (e.dyad) k.sound.tone({ freq: NOTE_HZ(e.midi + 7), dur: Math.max(0.12, e.dur), type: v.type, vol: vol * 0.8, delay, voice: 'lead2' });
      }
    }
    p.ptr[track] = i;
  }
}

// ---------------------------------------------------------------- a song being played
function newPlay(def, diffIx, demo = false) {
  const song = makeSong(def);
  const diff = DIFFS[diffIx];
  const notes = buildChart(song, diff);
  // the title's demo skips the intro, straight to the notes
  const t0 = demo ? notes[0].t - diff.travel * 0.8 : -LEAD_IN;
  const ptr = (evs) => (demo ? evs.findIndex((e) => e.t >= t0) : 0);
  return {
    def, song, diff, diffIx, demo, notes, clock: newClock(t0),
    ptr: { drums: ptr(song.drums), bass: ptr(song.bass), chords: ptr(song.chords), lead: ptr(song.lead) }, next: 0,
    score: 0, streak: 0, bestStreak: 0, hits: 0, misses: 0, overstrums: 0, energy: 0.6,
    surge: 0, surgeOn: false, leadVol: 1, judge: null, lastHit: -9, held: [false, false, false, false],
    flash: [0, 0, 0, 0], miss: [0, 0, 0, 0], failed: false, ended: false, result: null,
  };
}

function startSong(k, def, diffIx = s.opts.diff) {
  s.play = newPlay(def, diffIx);
  s.screen = 'play';
  k.fx.clear?.();
  k.sound.play('start');
}

const mult = (p) => Math.min(4, 1 + Math.floor(p.streak / 10));
const chartTime = (p) => p.clock.t - (p.demo ? 0 : s.opts.offset / 1000);

function fretsMatch(lanes, held, L) {
  if (lanes.length === 1) {
    const l = lanes[0];
    if (!held[l]) return false;
    for (let i = l + 1; i < L; i++) if (held[i]) return false;   // lower frets may stay held
    return true;
  }
  for (let i = 0; i < L; i++) if (held[i] !== lanes.includes(i)) return false;
  return true;
}

const laneX = (p, lane, sc = 1) => {
  const L = p.diff.lanes, lw = L === 3 ? 50 : 40;
  return W / 2 + (lane - (L - 1) / 2) * lw * sc;
};

function hit(k, p, n) {
  n.state = 1;
  p.hits++;
  p.streak++;
  p.bestStreak = Math.max(p.bestStreak, p.streak);
  p.score += 50 * n.lanes.length * mult(p) * (p.surgeOn ? 2 : 1);
  p.energy = Math.min(1, p.energy + 0.025);
  p.leadVol = 1;
  p.lastHit = chartTime(p);
  if (n.star) { p.surge = Math.min(1, p.surge + 0.035); }
  const off = Math.abs(n.t - chartTime(p));
  p.judge = { text: off < p.diff.window * 0.45 ? 'PERFECT' : 'GOOD', color: off < p.diff.window * 0.45 ? '#ffe46b' : '#bfe8ff', t: 0.4 };
  for (const l of n.lanes) {
    p.flash[l] = 0.15;
    if (!p.demo) k.fx.burst(laneX(p, l), NEAR_Y, p.surgeOn ? SURGE_COLOR : LANE_COLORS[l], { n: 10, speed: 70, life: 0.35 });
  }
  if (!p.demo) {
    if (p.streak % 50 === 0) { k.fx.text(W / 2, 120, `${p.streak} NOTE STREAK!`, '#ffe46b', { size: 11, life: 1.2 }); k.sound.play('coin'); }
    if (p.streak >= 100) k.achieve?.('streak');
  }
}

function miss(k, p, n, why = 'MISS') {
  n.state = -1;
  p.misses++;
  p.streak = 0;
  p.energy -= p.diffIx === 0 ? 0.045 : 0.065;
  p.leadVol = 0.25;     // the lead drops out until the next hit
  p.judge = { text: why, color: '#ff6b7a', t: 0.4 };
  for (const l of n.lanes) p.miss[l] = 0.2;
  if (!p.demo) k.sound.tone({ freq: 92, dur: 0.12, type: 'sawtooth', vol: 0.05 });
}

function overstrum(k, p) {
  p.overstrums++;
  p.streak = 0;
  p.energy -= 0.03;
  p.judge = { text: 'OOPS', color: '#ff9b6b', t: 0.3 };
  if (!p.demo) k.sound.play('bump');
}

// The perfect player behind the title screen: frets for the next note,
// a strum when it's on the line.
function autoInput(p, ct, dt) {
  const n = p.notes.slice(p.next).find((x) => x.state === 0);
  const held = [false, false, false, false];
  let strum = false;
  if (n) {
    for (const l of n.lanes) held[l] = true;
    strum = Math.abs(n.t - ct) <= dt / 2 + 1e-9 || (n.t < ct && n.t > ct - p.diff.window * 0.5);
  }
  return { held, strum, surge: p.surge >= 0.5 && !p.surgeOn };
}

function playStep(k, p, dt) {
  if (p.ended) return;
  tickClock(p.clock, k, dt);
  schedule(k, p);
  const ct = chartTime(p), inp = k.input, L = p.diff.lanes, Wn = p.diff.window;
  for (let i = 0; i < 4; i++) { p.flash[i] = Math.max(0, p.flash[i] - dt); p.miss[i] = Math.max(0, p.miss[i] - dt); }
  if (p.judge) { p.judge.t -= dt; if (p.judge.t <= 0) p.judge = null; }

  const ins = p.demo ? autoInput(p, ct, dt) : {
    held: LANE_BTN.map((b, i) => i < L && inp.held(b)),
    strum: STRUM.some((b) => inp.pressed(b)),
    surge: ['l', 'r', 'select'].some((b) => inp.pressed(b)) || inp.pointer().pressed,
  };
  p.held = ins.held;

  // notes that went past the line
  const notes = p.notes;
  while (p.next < notes.length && (notes[p.next].state !== 0 || notes[p.next].t < ct - Wn)) {
    if (notes[p.next].state === 0) miss(k, p, notes[p.next]);
    p.next++;
  }
  if (ins.strum) {
    let cand = null;
    for (let i = p.next; i < notes.length && notes[i].t <= ct + Wn; i++) if (notes[i].state === 0) { cand = notes[i]; break; }
    if (cand) { if (fretsMatch(cand.lanes, ins.held, L)) hit(k, p, cand); else miss(k, p, cand, 'WRONG'); }
    else if (ct - p.lastHit > 0.1 && ct > 0) overstrum(k, p);     // a swipe's wobble right after a hit is forgiven
  }
  // Surge
  if (ins.surge && p.surge >= 0.5 && !p.surgeOn) {
    p.surgeOn = true;
    if (!p.demo) { k.sound.play('power'); k.shake(2); k.fx.text(W / 2, 110, 'SURGE!', SURGE_COLOR, { size: 14, life: 1 }); }
  }
  if (p.surgeOn) {
    p.surge -= dt / (16 * 60 / p.song.bpm);       // a full meter lasts 16 beats
    if (p.surge <= 0) { p.surge = 0; p.surgeOn = false; }
  }
  if (p.energy <= 0) {
    p.energy = 0;
    if (!s.opts.noFail && !p.demo) { p.failed = true; endSong(k, p); return; }
  }
  const last = notes.length ? notes[notes.length - 1].t : 0;
  if (ct > Math.max(p.song.length, last + 1) + 0.3) endSong(k, p);
}

function endSong(k, p) {
  p.ended = true;
  const total = p.notes.length;
  const acc = total ? p.hits / total : 0;
  const stars = p.failed ? 0 : acc >= 0.97 ? 5 : acc >= 0.88 ? 4 : acc >= 0.72 ? 3 : acc >= 0.5 ? 2 : 1;
  p.result = { acc, stars, total, newBest: false, rank: null };
  if (p.demo) return;
  if (!p.failed) {
    k.achieve?.('encore');
    if (stars === 5 && p.diff.id === 'hard') k.achieve?.('hard5');
    if (!p.def.random) {
      const fin = new Set(k.store.get('finished', []));
      fin.add(p.def.id);
      k.store.set('finished', [...fin]);
      if (SONGS.every((d) => fin.has(d.id))) k.achieve?.('setlist');
    }
  }
  if (!p.def.random) {
    const best = k.store.get('best', {}) || {};
    const key = `${p.def.id}:${p.diff.id}`;
    const old = best[key];
    if (!old || p.score > old.score || stars > old.stars) {
      best[key] = { score: Math.max(p.score, old?.score || 0), stars: Math.max(stars, old?.stars || 0) };
      p.result.newBest = !old || p.score > old.score;
      k.store.set('best', best);
    }
  }
  if (p.score > 0) p.result.rank = k.scores?.submit(p.score, { song: p.def.name, diff: p.diff.name })?.rank ?? null;
  k.sound.play(p.failed ? 'die' : 'clear');
  s.screen = 'results'; s.cursor = 0;
}

// ---------------------------------------------------------------- menus
function go(screen) { s.screen = screen; s.cursor = 0; }
function saveOpts(k) { k.store.set('opts', s.opts); }

function rowsFor(k) {
  const o = s.opts;
  switch (s.screen) {
    case 'menu': return [
      { label: 'Play a song', act: () => go('songs'), big: true },
      { label: 'Difficulty', value: DIFFS[o.diff].name, change: (d) => { o.diff = (o.diff + d + 3) % 3; saveOpts(k); } },
      { label: 'Audio offset', value: `${o.offset > 0 ? '+' : ''}${o.offset} ms`, change: (d) => { o.offset = Math.max(-300, Math.min(400, o.offset + d * 10)); saveOpts(k); } },
      { label: 'Tap along to set the offset', act: () => startCalib(k) },
      { label: 'Crowd can walk out', value: o.noFail ? 'Off' : 'On', change: () => { o.noFail = !o.noFail; saveOpts(k); } },
      { label: 'How to play', act: () => go('help') },
    ];
    case 'songs': {
      const best = k.store.get('best', {}) || {}, d = DIFFS[o.diff].id;
      return [
        ...SONGS.map((def) => ({ label: def.name, value: best[`${def.id}:${d}`] ? starsText(best[`${def.id}:${d}`].stars) : '', style: def.style, act: () => startSong(k, def) })),
        { label: 'Random song', value: 'new every time', act: () => startSong(k, randomSong()) },
      ];
    }
    case 'results': return [
      { label: 'Play again', act: () => startSong(k, s.play.def, s.play.diffIx), big: true },
      { label: 'Pick a song', act: () => go('songs') },
      { label: 'Menu', act: () => go('menu') },
    ];
    default: return [];
  }
}

const BACK = { x: 6, y: 43, w: 46, h: 15 };
const ROWS = { menu: [86, 18], songs: [66, 15.5], results: [168, 17] };
const rowY = (i) => ROWS[s.screen][0] + i * ROWS[s.screen][1];
const inBox = (p, b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;

function backFrom(k) {
  const to = { menu: 'title', songs: 'menu', help: 'menu', calib: 'menu', results: 'songs' }[s.screen];
  if (to) go(to);
  k.sound.play('select');
}

function menuUpdate(k) {
  const inp = k.input, p = k.ui.menuPoint ? k.ui.menuPoint(inp.pointer()) : inp.pointer();
  if (s.screen === 'title') {
    if (inp.pressed('a') || inp.pressed('start') || p.released) { go('menu'); k.sound.play('start'); }
    return;
  }
  if (s.screen === 'help') { if (inp.pressed('a') || inp.pressed('b') || p.released) backFrom(k); return; }
  if (s.screen === 'calib') { calibStep(k); return; }
  const rows = rowsFor(k);
  if (s.cursor >= rows.length) s.cursor = rows.length - 1;
  if (inp.pressed('down') || inp.pressed('zr')) { s.cursor = (s.cursor + 1) % rows.length; k.sound.play('select'); }
  if (inp.pressed('up') || inp.pressed('zl')) { s.cursor = (s.cursor - 1 + rows.length) % rows.length; k.sound.play('select'); }
  const row = rows[s.cursor];
  if (row?.change && (inp.pressed('left') || inp.pressed('right'))) { row.change(inp.pressed('left') ? -1 : 1); k.sound.play('select'); }
  if (inp.pressed('a')) { k.sound.play('select'); if (row?.act) row.act(); else row?.change?.(1); return; }
  if (inp.pressed('b')) { backFrom(k); return; }
  if (p.released) {
    if (inBox(p, BACK)) { backFrom(k); return; }
    const h = ROWS[s.screen][1] / 2;
    for (let i = 0; i < rows.length; i++) {
      const y = rowY(i), r = rows[i];
      if (p.y >= y - h && p.y < y + h && p.x > 24 && p.x < 296) {
        s.cursor = i;
        k.sound.play('select');
        if (r.act) r.act(); else r.change(p.x < 160 ? -1 : 1);   // the left half steps down
        return;
      }
    }
  }
}

// ---------------------------------------------------------------- calibration
// A click every beat; strum (or tap) on each one. The middle of the taps' lateness is the offset.
function startCalib(k) {
  s.calib = { clock: newClock(0), next: 0, diffs: [], done: 0 };
  go('calib');
}

function calibStep(k) {
  const c = s.calib, inp = k.input;
  if (inp.pressed('b')) { backFrom(k); return; }
  tickClock(c.clock, k, 1 / 60);
  const t = c.clock.t, beat = 60 / CALIB.bpm;
  const live = !!k.sound.audio?.();
  // schedule clicks
  while (CALIB.first + c.next * beat < t + AHEAD) {
    const bt = CALIB.first + c.next * beat;
    if (live && bt >= t - 0.03) drum(k, 'click', Math.max(0, bt - t));
    c.next++;
  }
  if (c.done) { c.done -= 1 / 60; if (c.done <= 0) go('menu'); return; }
  const tap = STRUM.some((b) => inp.pressed(b)) || inp.pressed('a') || inp.pointer().pressed;
  if (tap && t > CALIB.first - beat / 2) {
    const n = Math.round((t - CALIB.first) / beat);
    const d = t - (CALIB.first + n * beat);
    if (Math.abs(d) < beat * 0.45) {
      c.diffs.push(d);
      c.last = d;
      if (c.diffs.length >= CALIB.taps) {
        const sorted = c.diffs.slice(2).sort((a, b) => a - b);   // the first taps are finding the beat
        const mid = sorted[Math.floor(sorted.length / 2)];
        s.opts.offset = Math.max(-300, Math.min(400, Math.round(mid * 100) * 10));
        saveOpts(k);
        c.done = 1.5;
        k.sound.play('clear');
      }
    }
  }
}

// ---------------------------------------------------------------- drawing
function proj(z) {
  const sc = 1 / (1 + 3 * z);
  return { y: VANISH_Y + (NEAR_Y - VANISH_Y) * sc, sc };
}

function drawStage(ctx, k, p, energy) {
  const g = ctx.createLinearGradient(0, 0, 0, 225);
  g.addColorStop(0, '#120a24'); g.addColorStop(1, '#2a0f33');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, 225);
  // stage lights
  const t = s.time;
  ctx.globalAlpha = 0.08 + 0.06 * energy;
  for (let i = 0; i < 4; i++) {
    const x = 40 + i * 80, a = Math.sin(t * 0.7 + i * 1.7) * 40;
    ctx.fillStyle = ['#ff4fa3', '#5ad1ff', '#ffd34d', '#8cff7a'][i];
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + a - 30, 225); ctx.lineTo(x + a + 30, 225); ctx.closePath(); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // the crowd: bouncing more as they get into it
  const bpm = p ? p.song.bpm : 120;
  const ph = (p ? p.clock.t : t) * bpm / 60 * Math.PI * 2;
  for (let i = 0; i < 18; i++) {
    const left = i < 9, j = i % 9;
    const x = left ? 4 + j * 8 : 252 + j * 8;
    const bounce = Math.max(0, Math.sin(ph + i * 1.3)) * 4 * energy;
    const y = 215 - (j % 2) * 4 - bounce;
    ctx.fillStyle = j % 3 === 0 ? '#3b2152' : '#2b1840';
    ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(x - 5, y + 3, 10, 12);
    if (energy > 0.7 && (i + Math.floor(ph / Math.PI)) % 4 === 0) ctx.fillRect(x - 1 + (left ? -3 : 3), y - 9, 2, 7);   // hands up
  }
}

function drawHighway(ctx, k, p) {
  const ct = chartTime(p), L = p.diff.lanes, lw = L === 3 ? 50 : 40, travel = p.diff.travel;
  const half = L * lw / 2 + 6;
  const near = proj(-0.16), far = proj(1);
  // the board
  ctx.beginPath();
  ctx.moveTo(W / 2 - half * far.sc, far.y); ctx.lineTo(W / 2 + half * far.sc, far.y);
  ctx.lineTo(W / 2 + half * near.sc, near.y); ctx.lineTo(W / 2 - half * near.sc, near.y); ctx.closePath();
  const g = ctx.createLinearGradient(0, far.y, 0, near.y);
  g.addColorStop(0, '#0d0b18'); g.addColorStop(1, '#231d38');
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = p.surgeOn ? SURGE_COLOR : '#8a7bb8'; ctx.lineWidth = p.surgeOn ? 2 : 1; ctx.stroke();
  // lane lines
  ctx.strokeStyle = '#ffffff22'; ctx.lineWidth = 1;
  for (let i = 1; i < L; i++) {
    const off = (i - L / 2) * lw;
    ctx.beginPath(); ctx.moveTo(W / 2 + off * far.sc, far.y); ctx.lineTo(W / 2 + off * near.sc, near.y); ctx.stroke();
  }
  // beat lines
  const beat = 60 / p.song.bpm;
  for (let b = Math.ceil((ct - 0.2) / beat); b * beat < ct + travel; b++) {
    const z = (b * beat - ct) / travel;
    if (z < -0.16) continue;
    const { y, sc } = proj(z);
    ctx.strokeStyle = b % 4 === 0 ? '#ffffff40' : '#ffffff18';
    ctx.lineWidth = b % 4 === 0 ? 1.5 * sc : sc;
    ctx.beginPath(); ctx.moveTo(W / 2 - half * sc, y); ctx.lineTo(W / 2 + half * sc, y); ctx.stroke();
  }
  // strike line
  ctx.strokeStyle = '#ffffff55'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(W / 2 - half, NEAR_Y); ctx.lineTo(W / 2 + half, NEAR_Y); ctx.stroke();
  for (let i = 0; i < L; i++) {
    const x = laneX(p, i), rx = lw * 0.36;
    ctx.beginPath(); ctx.ellipse(x, NEAR_Y, rx, 6.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = p.miss[i] > 0 ? '#ff3b4f88' : p.held[i] ? LANE_COLORS[i] : '#0008';
    ctx.fill();
    ctx.strokeStyle = p.flash[i] > 0 ? '#fff' : LANE_COLORS[i]; ctx.lineWidth = p.flash[i] > 0 ? 3 : 2; ctx.stroke();
  }
  // notes, far first
  const vis = [];
  for (let i = Math.max(0, p.next - 8); i < p.notes.length; i++) {
    const n = p.notes[i];
    if (n.t > ct + travel) break;
    if (n.state === 1 || n.t < ct - travel * 0.16) continue;
    vis.push(n);
  }
  for (let j = vis.length - 1; j >= 0; j--) {
    const n = vis[j];
    const { y, sc } = proj((n.t - ct) / travel);
    if (n.lanes.length > 1) {
      ctx.strokeStyle = '#ffffffaa'; ctx.lineWidth = 2 * sc;
      ctx.beginPath(); ctx.moveTo(laneX(p, n.lanes[0], sc), y); ctx.lineTo(laneX(p, n.lanes[n.lanes.length - 1], sc), y); ctx.stroke();
    }
    for (const l of n.lanes) drawGem(ctx, laneX(p, l, sc), y, sc * lw / 40, n.state === -1 ? '#4a4458' : p.surgeOn ? SURGE_COLOR : LANE_COLORS[l], n.star && n.state === 0);
  }
  if (p.judge && !p.demo) text(ctx, p.judge.text, W / 2, 166, { size: 11, color: p.judge.color, align: 'center' });
}

function drawGem(ctx, x, y, sc, color, star) {
  const rx = 13 * sc, ry = 6 * sc;
  if (star) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, r = (i % 2 ? 0.45 : 1) * 11 * sc;
      ctx.lineTo(x + Math.cos(a) * r * 1.25, y + Math.sin(a) * r * 0.75);
    }
    ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5 * sc; ctx.stroke();
    return;
  }
  ctx.beginPath(); ctx.ellipse(x, y + 1.5 * sc, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = '#000a'; ctx.fill();
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  ctx.strokeStyle = '#ffffffcc'; ctx.lineWidth = 1.2 * sc; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(x - 2 * sc, y - 2 * sc, rx * 0.45, ry * 0.35, 0, 0, Math.PI * 2); ctx.fillStyle = '#ffffff88'; ctx.fill();
}

function drawHud(ctx, k, p) {
  const name = p.def.name.length > 15 ? p.def.name.slice(0, 14) + '…' : p.def.name;
  text(ctx, name, 6, 50, { size: 8 });
  text(ctx, `${p.song.styleName} · ${p.diff.name}`, 6, 61, { size: 7, color: '#a99cc8', weight: 'normal' });
  text(ctx, String(p.score), 6, 80, { size: 15, color: '#fff' });
  text(ctx, `STREAK ${p.streak}`, 6, 96, { size: 8, color: '#c8bde6' });
  // multiplier ring
  const m = mult(p), cx = 26, cy = 122;
  const mc = p.surgeOn ? SURGE_COLOR : ['#ffffff', '#ffd34d', '#ff9f43', '#ff4fa3'][m - 1];
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#ffffff22'; ctx.beginPath(); ctx.arc(cx, cy, 13, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = mc; ctx.beginPath(); ctx.arc(cx, cy, 13, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (m === 4 ? 1 : (p.streak % 10) / 10)); ctx.stroke();
  text(ctx, `×${m * (p.surgeOn ? 2 : 1)}`, cx, cy, { size: 10, color: mc, align: 'center' });
  // Surge meter
  text(ctx, 'SURGE', 6, 148, { size: 7, color: SURGE_COLOR });
  ctx.fillStyle = '#ffffff1a'; ctx.fillRect(6, 154, 62, 6);
  ctx.fillStyle = p.surgeOn ? '#ffffff' : SURGE_COLOR; ctx.fillRect(6, 154, 62 * p.surge, 6);
  ctx.fillStyle = '#000'; ctx.fillRect(6 + 31, 154, 1, 6);
  if (p.surge >= 0.5 && !p.surgeOn && k.ui.blink(3)) text(ctx, 'READY: L / R', 6, 168, { size: 7, color: SURGE_COLOR });
  // crowd meter (right column, under the phone's status bar pill if there is one)
  const top = Math.max(48, k.cover && k.cover.x < 300 ? k.cover.y + k.cover.h + 6 : 48);
  const x = 292, y0 = top + 10, h = 150 - top;
  text(ctx, 'CROWD', x + 4, top, { size: 7, color: '#c8bde6', align: 'center' });
  const g = ctx.createLinearGradient(0, y0 + h, 0, y0);
  g.addColorStop(0, '#ff3b4f'); g.addColorStop(0.35, '#ffd34d'); g.addColorStop(1, '#4cd47f');
  ctx.globalAlpha = 0.35; ctx.fillStyle = g; ctx.fillRect(x, y0, 8, h);
  ctx.globalAlpha = 1; ctx.fillRect(x, y0 + h * (1 - p.energy), 8, h * p.energy);
  ctx.fillStyle = '#fff'; ctx.fillRect(x - 3, y0 + h * (1 - p.energy) - 1, 14, 2);
  if (p.energy < 0.2 && !s.opts.noFail && k.ui.blink(4)) text(ctx, 'BOO!', x + 4, y0 + h + 10, { size: 8, color: '#ff6b7a', align: 'center' });
  // song progress
  const prog = Math.max(0, Math.min(1, p.clock.t / p.song.length));
  ctx.fillStyle = '#ffffff22'; ctx.fillRect(254, 178, 60, 3);
  ctx.fillStyle = '#ff4fa3'; ctx.fillRect(254, 178, 60 * prog, 3);
}

function drawRows(ctx, k, rows) {
  rows.forEach((r, i) => {
    const y = rowY(i), sel = i === s.cursor;
    const rh = ROWS[s.screen][1];
    if (sel) { ctx.fillStyle = '#ff4fa333'; ctx.fillRect(24, y - rh / 2 + 1, 272, rh - 2); ctx.fillStyle = '#ff4fa3'; ctx.fillRect(24, y - rh / 2 + 1, 3, rh - 2); }
    const size = r.big ? 11 : s.screen === 'songs' ? 9 : 9;
    if (r.value != null) {
      text(ctx, r.label, 34, y, { size, color: sel ? '#fff' : '#cfc6e6' });
      if (r.style) text(ctx, r.style, 186, y, { size: 7, color: '#8f84ad', weight: 'normal' });
      text(ctx, r.change ? `‹ ${r.value} ›` : r.value, 288, y, { size: r.value.startsWith('★') || r.value.startsWith('☆') ? 8 : 8, color: r.value.includes('★') ? '#ffd34d' : '#a99cc8', align: 'right' });
    } else text(ctx, r.label, W / 2, y, { size, color: sel ? '#fff' : '#cfc6e6', align: 'center' });
  });
}

function drawBack(ctx) {
  ctx.fillStyle = '#ffffff14'; ctx.fillRect(BACK.x, BACK.y, BACK.w, BACK.h);
  text(ctx, '‹ BACK', BACK.x + BACK.w / 2, BACK.y + BACK.h / 2, { size: 8, color: '#cfc6e6', align: 'center' });
}

function dim(ctx, k, a = 0.72) {
  ctx.fillStyle = `rgba(10,6,20,${a})`; ctx.fillRect(0, k.insetTop, W, 225 - k.insetTop);
}

const HELP = [
  ['Hold the coloured fret, then strum as its note', '#fff'],
  ['crosses the line. Two notes joined: hold both.', '#fff'],
  'Touch: frets on the left; tap or swipe up and',
  'down on the strum zone on the right.',
  'Keys: Z X C V frets, ↑ ↓ strum, Q / E Surge.',
  'Controller: A B X Y frets, d-pad strum, L / R Surge.',
  ['Starred notes fill Surge; half full, press L / R', SURGE_COLOR],
  ['(or tap this screen) for double points.', SURGE_COLOR],
  'Every 10 notes in a row raise the multiplier, to ×4.',
  'Single notes let lower frets stay held.',
  'Miss a lot and the crowd walks out (see menu).',
];

function drawMenus(ctx, k) {
  const sc = s.screen;
  if (sc === 'title') {
    dim(ctx, k, 0.45);
    text(ctx, 'STRUMLINE', W / 2, 96, { size: 30, color: '#ff4fa3', align: 'center' });
    text(ctx, 'hold the frets · strum the notes', W / 2, 120, { size: 9, color: '#e6dcff', align: 'center' });
    for (let i = 0; i < 4; i++) { ctx.fillStyle = LANE_COLORS[i]; ctx.beginPath(); ctx.ellipse(W / 2 - 45 + i * 30, 140, 10, 5, 0, 0, Math.PI * 2); ctx.fill(); }
    text(ctx, 'Frets: A B X Y (keys Z X C V) · Strum: swipe or ↑ ↓', W / 2, 160, { size: 7.5, color: '#a99cc8', align: 'center' });
    if (k.ui.blink()) text(ctx, 'PRESS A OR TAP TO START', W / 2, 184, { size: 10, color: '#fff', align: 'center' });
    return;
  }
  dim(ctx, k);
  drawBack(ctx);
  if (sc === 'menu') {
    text(ctx, 'STRUMLINE', W / 2, 62, { size: 16, color: '#ff4fa3', align: 'center' });
    drawRows(ctx, k, rowsFor(k));
    text(ctx, 'strum or ↑ ↓ to move · A pick · B back', W / 2, 200, { size: 7, color: '#8f84ad', align: 'center' });
  } else if (sc === 'songs') {
    text(ctx, `SET LIST · ${DIFFS[s.opts.diff].name.toUpperCase()}`, W / 2, 51, { size: 9, color: '#ff4fa3', align: 'center' });
    drawRows(ctx, k, rowsFor(k));
  } else if (sc === 'help') {
    text(ctx, 'HOW TO PLAY', W / 2, 52, { size: 11, color: '#ff4fa3', align: 'center' });
    HELP.forEach((l, i) => { const [str, c] = Array.isArray(l) ? l : [l, '#cfc6e6']; text(ctx, str, W / 2, 70 + i * 13, { size: 8, color: c, align: 'center', weight: i < 2 ? 'bold' : 'normal' }); });
    text(ctx, 'A, B or tap to go back', W / 2, 216, { size: 7, color: '#8f84ad', align: 'center' });
  } else if (sc === 'calib') {
    const c = s.calib;
    text(ctx, 'TAP ALONG', W / 2, 58, { size: 13, color: '#ff4fa3', align: 'center' });
    text(ctx, 'Listen, and strum (or tap) on every click.', W / 2, 80, { size: 9, color: '#fff', align: 'center' });
    text(ctx, 'This sets how early the notes are shown.', W / 2, 94, { size: 8, color: '#a99cc8', align: 'center' });
    if (!k.sound.audio?.()) text(ctx, 'No sound yet: is Sound on in the ☰ menu?', W / 2, 110, { size: 8, color: '#ff9b6b', align: 'center' });
    for (let i = 0; i < CALIB.taps; i++) {
      ctx.fillStyle = i < c.diffs.length ? '#ff4fa3' : '#ffffff22';
      ctx.beginPath(); ctx.arc(W / 2 - (CALIB.taps - 1) * 7 + i * 14, 132, 4, 0, Math.PI * 2); ctx.fill();
    }
    if (c.last != null) text(ctx, `last tap ${c.last >= 0 ? '+' : ''}${Math.round(c.last * 1000)} ms`, W / 2, 152, { size: 9, color: '#cfc6e6', align: 'center' });
    if (c.done) text(ctx, `Saved: ${s.opts.offset > 0 ? '+' : ''}${s.opts.offset} ms`, W / 2, 176, { size: 12, color: '#4cd47f', align: 'center' });
    text(ctx, 'B to stop', W / 2, 210, { size: 7, color: '#8f84ad', align: 'center' });
  } else if (sc === 'results') {
    const p = s.play, r = p.result;
    text(ctx, p.failed ? 'THE CROWD WALKED OUT' : p.def.name, W / 2, 60, { size: p.failed ? 13 : 15, color: p.failed ? '#ff6b7a' : '#fff', align: 'center' });
    text(ctx, starsText(r.stars), W / 2, 82, { size: 18, color: '#ffd34d', align: 'center' });
    text(ctx, `${p.score}`, W / 2, 104, { size: 16, color: '#fff', align: 'center' });
    if (r.newBest) text(ctx, 'NEW BEST!', W / 2 + 70, 104, { size: 9, color: '#ffd34d', align: 'center' });
    text(ctx, `${Math.round(r.acc * 100)}% hit (${p.hits}/${r.total})   best streak ${p.bestStreak}`, W / 2, 124, { size: 9, color: '#cfc6e6', align: 'center' });
    text(ctx, `${p.song.styleName} · ${p.diff.name}${p.def.random ? ' · random song' : ''}`, W / 2, 140, { size: 8, color: '#a99cc8', align: 'center' });
    drawRows(ctx, k, rowsFor(k));
  }
}

// ---------------------------------------------------------------- the game
export default {
  title: 'Strumline',
  pad: 'frets',
  keys: { a: { label: 'Green fret' }, b: { label: 'Red fret' }, x: { label: 'Yellow fret' }, y: { label: 'Blue fret' }, up: { label: 'Strum' } },   // a computer's key hint (their keys stay the kit's)
  padLabels: { l: 'SURGE', r: 'SURGE' },
  background: '#120a24',
  saveVersion: 1,

  init(k) {
    s = { screen: 'title', cursor: 0, time: 0, opts: { ...DEFAULTS, ...(k.store.get('opts', {}) || {}) }, play: null, calib: null };
    s.demo = newPlay(SONGS[0], 1, true);
  },

  save() { return null; },   // songs are short: nothing to resume

  update(dt, k) {
    s.time += dt;
    if (s.screen === 'play') { playStep(k, s.play, dt); return; }
    if (s.screen === 'title' || s.screen === 'menu' || s.screen === 'help') {
      playStep(k, s.demo, dt);
      if (s.demo.ended) s.demo = newPlay(SONGS[(SONGS.indexOf(s.demo.def) + 1) % SONGS.length], 1, true);
    }
    menuUpdate(k);
  },

  draw(ctx, k) {
    const p = s.screen === 'play' || s.screen === 'results' ? s.play : s.demo;
    drawStage(ctx, k, p, p ? Math.max(0.3, p.energy) : 0.5);
    if (p) { drawHighway(ctx, k, p); if (s.screen === 'play') drawHud(ctx, k, p); }
    if (s.screen !== 'play') k.ui.fitMenu(ctx, () => drawMenus(ctx, k));
  },
};

export const _debug = {
  get s() { return s; },
  SONGS, DIFFS, makeSong, buildChart, randomSong, fretsMatch, newPlay, startSong, newClock, tickClock, autoInput, LANE_BTN,
};
