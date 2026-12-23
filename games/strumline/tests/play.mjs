// Strumline in Node: every song's chart is its lead line (same times, played by the band on the
// audio clock at those times), a perfect player hits every note for five stars, a player who
// never strums misses everything, difficulty sets the lanes, Surge doubles points, the clock
// skips a pause, tap-along calibration sets the offset, and menus work by tap and by controller.
//
//   node games/strumline/tests/play.mjs

import { check, done, loadGame } from '../../../tools/tests/lib/kit-stub.mjs';

const { game, debug, k, ctl, store } = await loadGame('strumline');
const { SONGS, DIFFS, makeSong, buildChart, randomSong } = debug;
const achieved = new Set();
const submitted = [];
k.achieve = (id) => achieved.add(id);
k.scores = { best: 0, submit: (score, extra) => { submitted.push({ score, extra }); return { rank: 1, best: true }; } };
k.ui.blink = () => true;
k.fx.clear = () => {};
const DT = 1 / 60;
const step = () => { game.update(DT, k); ctl.pressed = new Set(); ctl.ptr = null; };
const press = (...b) => { ctl.pressed = new Set(b); step(); };
const tapAt = (x, y) => { ctl.ptr = { x, y, down: false, pressed: false, released: true }; step(); };
const s = () => debug.s;

game.init(k);

// ---------------------------------------------------------------- charts = lead line
{
  const defs = [...SONGS, randomSong(1234), randomSong(98765), randomSong(5)];
  let ok = true, grid = true, lanesOk = true, chordsOk = true, hardAll = true, detail = '';
  for (const def of defs) {
    const song = makeSong(def);
    const leadT = new Set(song.lead.map((n) => n.t));
    for (const [di, diff] of DIFFS.entries()) {
      const notes = buildChart(song, diff);
      if (!notes.length || notes.some((n) => !leadT.has(n.t) || song.lead[n.lead].t !== n.t)) { ok = false; detail ||= `${def.name} ${diff.id}`; }
      if (notes.some((n) => n.lanes.some((l) => l < 0 || l >= diff.lanes))) lanesOk = false;
      if (!diff.chords && notes.some((n) => n.lanes.length > 1)) chordsOk = false;
      if (diff.chords && notes.some((n) => n.lanes.length > 1 && !song.lead[n.lead].dyad)) chordsOk = false;
      if (di === 2 && notes.length !== song.lead.length) hardAll = false;
      for (let i = 1; i < notes.length; i++) if (notes[i].t - notes[i - 1].t < diff.minGap - 1e-6) lanesOk = false;
    }
    if (song.lead.some((n) => Math.abs(n.t / song.step - Math.round(n.t / song.step)) > 1e-6)) grid = false;
    // the same seed makes the same song
    if (JSON.stringify(makeSong(def).lead) !== JSON.stringify(song.lead)) ok = false;
  }
  check('every song\'s notes are lead-line notes, at the same times', ok, detail || `${defs.length} songs × 3 difficulties`);
  check('lead notes sit on the beat grid (16ths)', grid);
  check('lanes stay on the frets the difficulty has, and fast notes are thinned on Easy / Normal', lanesOk);
  check('chords only on Hard, and only where the lead plays two notes', chordsOk);
  check('Hard charts every lead note', hardAll);
  const lens = SONGS.map((d) => makeSong(d).length);
  check('songs are a minute or so each', lens.every((l) => l > 45 && l < 110), lens.map((l) => l.toFixed(0)).join(', ') + ' s');
  check('eight named songs in five styles', SONGS.length === 8 && new Set(SONGS.map((d) => d.style)).size === 5 && new Set(SONGS.map((d) => d.name)).size === 8);
  const hard = buildChart(makeSong(SONGS[0]), DIFFS[2]);
  check('Hard has chords, and starred notes for Surge', hard.some((n) => n.lanes.length === 2) && hard.some((n) => n.star));
}

// ---------------------------------------------------------------- play a song with a bot
// perfect: holds the next note's frets and strums when it reaches the line (as k.input sees it)
function playSong(def, diffIx, { perfect = true, strum = true, audio = null, onStep = null } = {}) {
  s().opts.diff = diffIx;
  debug.startSong(k, def, diffIx);
  const p = s().play;
  let steps = 0;
  while (s().screen === 'play' && steps < 60 * 200) {
    const ct = p.clock.t + DT - s().opts.offset / 1000;   // the time this step will see
    const n = p.notes.slice(p.next).find((x) => x.state === 0);
    ctl.held = new Set();
    ctl.pressed = new Set();
    if (perfect && n) {
      for (const l of n.lanes) ctl.held.add(debug.LANE_BTN[l]);
      if (strum && Math.abs(n.t - ct) <= DT / 2 + 1e-9) ctl.pressed.add(steps % 2 ? 'up' : 'down');
    }
    if (p.surge >= 0.5 && !p.surgeOn && perfect) ctl.pressed.add('r');
    if (audio) audio.currentTime += DT;
    onStep?.(p, steps);
    game.update(DT, k);
    steps++;
  }
  ctl.held = new Set(); ctl.pressed = new Set();
  return p;
}

{
  // a fake audio clock: record where every lead note lands
  const tones = [];
  const ac = { currentTime: 100 };
  k.sound.audio = () => ac;
  k.sound.tone = (o) => { if (o.voice === 'lead') tones.push({ at: ac.currentTime + o.delay, t: o.at }); };
  const def = SONGS[1];
  const p = playSong(def, 1, { audio: ac });
  const base = p.clock.base;
  const leadAudio = new Map(tones.map((x) => [Math.round(x.t * 1e6), x.at]));
  const off = p.notes.map((n) => Math.abs((leadAudio.get(Math.round(n.t * 1e6)) ?? 1e9) - (base + n.t)));
  check('the band plays each note on the audio clock exactly when it reaches the line', Math.max(...off) < 1e-6, `${p.notes.length} notes, worst ${(Math.max(...off) * 1000).toFixed(3)} ms`);
  check('perfect bot on the audio clock hits them all', p.hits === p.notes.length && p.result.stars === 5, `${p.hits}/${p.notes.length}`);
  // a pause: the audio clock runs on 5 s while update isn't called; the song carries on from where it was
  delete k.sound.audio;
  k.sound.tone = () => {};
}

{
  const ac = { currentTime: 50 };
  k.sound.audio = () => ac;
  let before = null, after = null;
  playSong(SONGS[0], 1, {
    audio: ac,
    onStep: (p, n) => {
      if (n === 600) { before = p.clock.t; ac.currentTime += 5; }
      if (n === 601) after = p.clock.t;
    },
  });
  check('a pause (the menu) doesn\'t skip ahead in the song', after - before < 0.05, `clock moved ${(after - before).toFixed(3)} s`);
  delete k.sound.audio;
}

for (const [di, d] of DIFFS.entries()) {
  const lanesUsed = new Set();
  let allHit = true, five = true, total = 0;
  for (const def of SONGS) {
    const p = playSong(def, di, { onStep: (pp) => pp.notes.forEach((n) => n.lanes.forEach((l) => lanesUsed.add(l))) });
    total += p.notes.length;
    if (p.hits !== p.notes.length || p.misses || p.overstrums) allHit = false;
    if (p.result.stars !== 5 || p.failed) five = false;
    if (s().screen !== 'results') five = false;
  }
  check(`${d.name}: a perfect player hits every note of every song`, allHit, `${total} notes`);
  check(`${d.name}: five stars on every song`, five);
  check(`${d.name}: ${d.lanes} lanes`, s().play.diff.lanes === d.lanes && lanesUsed.size === d.lanes, [...lanesUsed].sort().join(''));
}
check('achievements: finish, 100 streak, five stars on Hard, every song', ['encore', 'streak', 'hard5', 'setlist'].every((a) => achieved.has(a)), [...achieved].join(' '));
check('high scores: per song in the game\'s store, totals to the arcade', Object.keys(store.best || {}).length === SONGS.length * 3 && submitted.length >= SONGS.length * 3);

{
  // Surge doubles the points while it lasts
  let prev = null, doubled = 0, wrong = 0, used = false;
  playSong(SONGS[0], 2, {
    onStep: (p) => {
      if (prev && p.hits === prev.hits + 1) {
        const want = 50 * prev.lanes * Math.min(4, 1 + Math.floor((prev.streak + 1) / 10)) * (prev.surgeOn ? 2 : 1);
        if (p.score - prev.score !== want) wrong++;
        if (prev.surgeOn) doubled++;
      }
      if (p.surgeOn) used = true;
      const n = p.notes.slice(p.next).find((x) => x.state === 0);
      prev = { hits: p.hits, score: p.score, streak: p.streak, surgeOn: p.surgeOn, lanes: n ? n.lanes.length : 1 };
    },
  });
  check('Surge fills from starred notes, and doubles each hit while it runs', used && doubled > 5 && wrong === 0, `${doubled} doubled hits, ${wrong} scored wrong`);
}

{
  // never strums: everything missed (crowd walk-out off), or walked out early (on)
  s().opts.noFail = true;
  const p = playSong(SONGS[2], 1, { strum: false });
  check('a player who never strums misses every note', p.hits === 0 && p.misses === p.notes.length && p.result.stars === 1, `${p.misses}/${p.notes.length} missed`);
  s().opts.noFail = false;
  const q = playSong(SONGS[2], 1, { perfect: false });
  check('...and with walk-outs on, the crowd leaves early', q.failed && q.result.stars === 0 && q.misses < q.notes.length, `after ${q.misses} misses`);
}

{
  // wrong fret, and strumming with no note
  s().opts.noFail = true;
  debug.startSong(k, SONGS[0], 1);
  const p = s().play;
  while (p.notes[0].t - p.clock.t > 0.5) { ctl.held = new Set(); step(); }
  press('down');
  check('a strum with no note near breaks the streak (overstrum)', p.overstrums === 1);
  const n = p.notes[0];
  while (Math.abs(n.t - (p.clock.t + DT)) > DT / 2) step();
  ctl.held = new Set([debug.LANE_BTN[(n.lanes[0] + 1) % 4]]);
  press('down');
  ctl.held = new Set();
  check('a strum with the wrong fret misses the note', n.state === -1 && p.hits === 0);
  check('fret rules: lower frets may stay held for single notes, chords are exact',
    debug.fretsMatch([2], [true, false, true, false], 4) && !debug.fretsMatch([2], [false, false, true, true], 4)
    && debug.fretsMatch([1, 2], [false, true, true, false], 4) && !debug.fretsMatch([1, 2], [true, true, true, false], 4));
  s().opts.noFail = false;
}

{
  // audio offset: notes are judged that much later
  s().opts.offset = 80;
  const p = playSong(SONGS[4], 1);
  check('with an audio offset the perfect player still hits everything', p.hits === p.notes.length);
  s().opts.offset = 0;
}

// ---------------------------------------------------------------- menus, by tap and controller
{
  game.init(k);
  check('starts on the title, with the band playing behind it', s().screen === 'title' && !!s().demo);
  for (let i = 0; i < 240; i++) step();
  check('the title\'s demo player plays along', s().demo.hits > 0 && s().demo.misses === 0, `${s().demo.hits} hits`);
  tapAt(160, 150);
  const M = k.menu;
  check('tap the title: menu, on the kit\'s menu frame', s().screen === 'menu' && M.open && M.page().title === 'Strumline');
  press('b');
  check('B (or ✕, or a tap outside): title', s().screen === 'title' && !M.open);
  press('a');
  check('A on the title: menu', s().screen === 'menu' && M.items()[M.focus].label === 'Play a song');
  press('down');   // a strum moves the cursor
  check('strum down moves to Difficulty', s().cursor === 1);
  const d0 = s().opts.diff;
  press('a');
  check('A changes the difficulty, and it is kept', s().opts.diff === (d0 + 1) % 3 && store.opts.diff === s().opts.diff);
  M.choose('Difficulty', -1);   // a tap on the left half of its value
  check('tapping the left half of a setting steps it back', s().opts.diff === d0);
  M.choose('Audio offset', 1);
  check('tapping the right half of Audio offset: +10 ms, kept', s().opts.offset === 10 && store.opts.offset === 10);
  press('up'); press('up');
  check('strum up moves back up', s().cursor === 0);
  // help: open by tap, close by tap; and by controller
  M.choose('How to play'); step();
  check('tap How to play: help', s().screen === 'help' && M.page().title === 'How to play' && M.page().text.length > 5);
  M.choose('Back'); step();
  check('its Back closes help', s().screen === 'menu');
  for (let i = 0; i < 5; i++) press('down');
  press('a');
  check('controller opens help', s().screen === 'help');
  press('b');
  check('B closes help', s().screen === 'menu');
  // song list
  s().cursor = 0; step();
  press('a');
  check('Play a song: the set list', s().screen === 'songs' && s().cursor === 0 && M.page().title.startsWith('Set list'));
  press('b');
  check('B from the set list: menu', s().screen === 'menu');
  M.choose('Play a song'); step();
  M.choose(SONGS[2].name); step();
  check('tap a song: it starts, and the menu goes', s().screen === 'play' && s().play.def.id === SONGS[2].id && !M.open);
  check('the chosen difficulty sets the lanes', s().play.diff.lanes === DIFFS[s().opts.diff].lanes);
  // random song
  game.init(k);
  press('a'); press('a');
  for (let i = 0; i < 8; i++) press('down');
  press('a');
  check('Random song plays a new song', s().screen === 'play' && s().play.def.random && s().play.notes.length > 20, s().play.def.name);
  check('settings survive a restart', (() => { game.init(k); return s().opts.offset === 10; })());
}

{
  // tap-along calibration: taps 60 ms after each click give a +60 ms offset
  game.init(k);
  press('a');
  s().cursor = 3; step(); press('a');
  check('calibration opens', s().screen === 'calib');
  press('b');
  check('B closes calibration', s().screen === 'menu');
  s().cursor = 3; step(); press('a');
  const beat = 60 / 100;
  let taps = 0;
  for (let i = 0; i < 60 * 12 && s().screen === 'calib'; i++) {
    const t = s().calib.clock.t + DT;
    const n = Math.round((t - 1.2) / beat);
    const due = 1.2 + n * beat + 0.06;
    if (n >= 0 && Math.abs(t - due) <= DT / 2 && taps < 10) { taps++; press('down'); } else step();
  }
  check('tapping along sets the offset', s().opts.offset >= 50 && s().opts.offset <= 70 && s().screen === 'menu', `${s().opts.offset} ms`);
}

check('save() keeps nothing (songs are short)', game.save(k) === null);
done();
