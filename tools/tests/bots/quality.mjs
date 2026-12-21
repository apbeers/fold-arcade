// Auto graphics quality (kit/quality.js, k.quality) and Cragmoor's ladder on it (games/cragmoor/quality.js), with
// pretend frames: Auto holds full quality while frames are on time, steps down a level at a time under slow
// frames (never two at once, never flickering), steps back up after steady headroom and waits longer after a
// step up that had to be taken back; a fixed level is never changed; the target follows setTarget (VR) and the
// display's refresh rate on a computer; frames held (menus, title) count for nothing. Cragmoor's levels only
// ever lower the player's options, and its presets sit on the ladder. Back to Auto starts again from the top.
//
//   node tools/tests/bots/quality.mjs

import { createQuality } from '../../../kit/quality.js';
import { ladder, capOpts, scaleFor, PRESET, GRAPHICS } from '../../../games/cragmoor/quality.js';

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };

const LEVELS = [{ name: 'Ultra' }, { name: 'High' }, { name: 'Medium' }, { name: 'Low' }];
// a pretend clock: run `secs` of frames of `ms` each (a function of the frame number for jitter)
function make(opts) {
  const q = createQuality(opts), log = [];
  q.define(LEVELS, { onChange: (l, i) => log.push([l.name, i.why]) });
  let now = 0;
  const run = (secs, ms, work = null) => { const end = now + secs * 1000; let i = 0; while (now < end) { const m = typeof ms === 'function' ? ms(i++) : ms; now += m; if (work != null) q.work(work); q.frame(m, now); } };
  return { q, log, run, at: () => now };
}

// ---- on time: full quality kept
{
  const { q, log, run } = make();
  run(60, 16.7);
  check('frames on time for a minute: Auto stays at the top level', q.level === 0 && log.length === 0, JSON.stringify(log));
  run(30, (i) => (i % 40 === 0 ? 40 : 16.7));
  check('…and an odd slow frame (one in 40) changes nothing', q.level === 0 && log.length === 0, JSON.stringify(q.info()));
  check('the target is 60 frames a second on a phone', q.target === 60);
}
// ---- slow frames: down one level at a time, then up again after headroom
{
  const { q, log, run } = make();
  run(2, 16.7);
  run(4, 28);       // ~36 fps
  check('frames slow for 4 s: one level down, not more', q.level === 1, JSON.stringify(log));
  run(10, 28);
  const lv = q.level;
  check('kept slow: further down, a level at a time, at least 3 s apart', lv >= 2 && log.every((l) => l[1] === 'slow'), JSON.stringify(log));
  run(60, 28);
  check('never below the last level', q.level === LEVELS.length - 1);
  const before = q.level;
  run(5, 16.7);
  check('on time again: no step up at once (hysteresis)', q.level === before);
  run(12, 16.7, 4);
  check('steady headroom (on time, little work): a level back up', q.level === before - 1, JSON.stringify(log.slice(-2)));
  run(40, 16.7, 4);
  check('…and on up, a level at a time, to the top', q.level === 0, JSON.stringify(q.info()));
}
// ---- on time but the frame's own work near the budget: no step up (it would only miss again)
{
  const { q, run } = make();
  run(6, 30);
  const lv = q.level;
  run(40, 16.7, 14);
  check('on time but busy (14 of 16.7 ms of work): stays down', lv > 0 && q.level === lv, `${lv} → ${q.level}`);
}
// ---- a step up taken back: the next try waits longer, so it doesn't flicker
{
  const { q, log, run } = make();
  run(4, 30);                 // down to 1
  run(10, 16.7, 4);           // up to 0
  const ups1 = log.filter((l) => l[1] === 'headroom').length;
  run(4, 30);                 // down again soon after
  const downAt = log.length;
  run(10, 16.7, 4);           // 10 s of headroom: not enough now (16 s)
  const flick = log.slice(downAt).filter((l) => l[1] === 'headroom').length;
  run(10, 16.7, 4);
  const later = log.slice(downAt).filter((l) => l[1] === 'headroom').length;
  check('a step up that had to be taken back: the next waits twice as long', ups1 === 1 && flick === 0 && later === 1, JSON.stringify(log));
  const f = make();
  f.q.define([...LEVELS, ...LEVELS.map((l) => ({ name: l.name + '2' }))], { onChange: (l, i) => f.log.push([l.name, i.why]) });
  f.run(120, (i) => (Math.floor(i / 300) % 2 ? 1000 / 40 : 16.7), 4);   // ~6 s at 40 a second, then 5 s on time, for 2 minutes
  const ups = f.log.filter((l) => l[1] === 'headroom').length;
  check('frames going slow and fine every few seconds for 2 minutes: no up and down (no flicker)', ups === 0 && f.log.every((l) => l[1] === 'slow'), JSON.stringify(f.log));
}
// ---- a fixed level is kept, whatever the frames
{
  const { q, log, run } = make();
  q.setMode('High');
  check('a fixed level by name: in use at once', q.level === 1 && q.mode === 1);
  run(30, 40);
  check('…and kept through slow frames', q.level === 1, JSON.stringify(log));
  run(60, 16.7, 2);
  check('…and through headroom', q.level === 1);
  q.setMode(3); check('a fixed level by number', q.level === 3);
  q.setMode('auto');
  check('back to Auto: it starts again from the top level', q.level === 0 && q.auto, JSON.stringify(q.info()));
  run(4, 30);
  check('…and steps down again only when frames are missed', q.level === 1, JSON.stringify(q.info()));
}
// ---- the target: setTarget (VR), a computer's display
{
  const { q, log, run } = make();
  q.setTarget(90);
  check('setTarget(90): the target is 90', q.target === 90);
  run(4, 16.7);
  check('at 90 Hz, frames at 60 a second are slow: a level down', q.level === 1, JSON.stringify(log));
  q.setTarget(null);
  check('setTarget(null): back to 60', q.target === 60);
  const pc = make({ desktop: true });
  pc.run(4, 1000 / 144);
  check('a computer on a 144 Hz display: the target is capped at 120', pc.q.target === 120, JSON.stringify(pc.q.info()));
  const pc2 = make({ desktop: true });
  pc2.run(4, 16.7);
  check('a computer on a 60 Hz display: 60', pc2.q.target === 60);
  pc2.run(60, 16.7, 3);
  check('…held there with no change', pc2.q.level === 0 && pc2.log.length === 0);
}
// ---- held: nothing measured
{
  const { q, run } = make();
  q.hold(true); run(30, 50);
  check('held (title screen, photo mode): slow frames change nothing', q.level === 0);
  q.hold(false); run(5, 50);
  check('let go: measured again', q.level >= 1);
  const { q: q2, run: run2 } = make();
  run2(10, 2000);
  check('frames over a second apart (back from a pause) are not measured', q2.level === 0);
}
// ---- Cragmoor's ladder
{
  const L = ladder(false), D = ladder(true);
  check('Cragmoor: a ladder of levels, best first, the computer\'s longer (sharpness to 60%)', L.length >= 8 && D.length === L.length + 2 && D[D.length - 1].scale === 0.6);
  check('…phones never under 80% sharpness', L.every((s) => (s.scale ?? 1) >= 0.8));
  const mine = { shaders: true, shadows: true, farLand: 3, view: 2 };
  check('the top level changes none of your options', JSON.stringify(capOpts(mine, L[0])) === JSON.stringify(mine));
  let ok = true;
  for (const s of D) { const e = capOpts(mine, s); if ((e.shadows && !mine.shadows) || (e.shaders && !mine.shaders) || e.farLand > mine.farLand || e.view > mine.view) ok = false; }
  const off = { shaders: false, shadows: false, farLand: 0, view: 0 };
  for (const s of D) { const e = capOpts(off, s); if (e.shaders || e.shadows || e.farLand > 0 || e.view > 0 || e.looks) ok = false; }
  check('every level only ever lowers your options, never raises them', ok);
  let mono = true;
  for (let i = 1; i < D.length; i++) { const a = capOpts(mine, D[i - 1]), b = capOpts(mine, D[i]); if (b.farLand > a.farLand || b.view > a.view || (b.shaders && !a.shaders) || (b.shadows && !a.shadows) || (D[i].scale ?? 1) > (D[i - 1].scale ?? 1)) mono = false; }
  check('each level is no better than the one above it', mono);
  check('presets Low, Medium, High, Ultra sit on the ladder, in order', PRESET.ultra === 0 && PRESET.ultra < PRESET.high && PRESET.high < PRESET.medium && PRESET.medium < PRESET.low && PRESET.low < L.length && GRAPHICS[0] === 'auto');
  check('sharpness follows the level (full at the top)', scaleFor(L[0]) === 1 && scaleFor(L[2]) === 0.9);
  check('Low turns Shaders off and brings the distant land to Near; Medium keeps Shaders, without shadows', !capOpts(mine, L[PRESET.low]).shaders && capOpts(mine, L[PRESET.low]).farLand === 1 && capOpts(mine, L[PRESET.medium]).shaders && !capOpts(mine, L[PRESET.medium]).shadows);
}
// ---- Cragmoor in play: the Graphics option drives k.quality, and the options in effect follow the level
{
  const { startGame, run } = await import('../lib/cragmoor.mjs');
  const g = await startGame(), d = g.debug, k = g.k;
  g.step = (secs) => run(g, secs / 60);
  check('the running game defines its ladder on k.quality', k.quality.levels.length >= 8, k.quality.levels.length);
  d.S.opts.graphics = 'low'; d.S.optsChanged = true; g.step(3);
  check('Options → Graphics Low: the fixed level in use', k.quality.level === PRESET.low && !k.quality.auto, JSON.stringify(k.quality.info()));
  d.S.opts.graphics = 'auto'; d.S.optsChanged = true; g.step(3);
  check('Options → Graphics Auto: Auto again', k.quality.auto);
}
console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
