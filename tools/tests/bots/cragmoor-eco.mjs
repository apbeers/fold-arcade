// Cragmoor checks, in plain Node: battery saver (games/cragmoor/eco.js, the scheduler's eco policies in
// sched.js). Every system declares what it does in eco; 'off' ones stop, 'slower' and 'summary' ones run less
// often with the time added up (and owed time arrives when eco goes off); the phone's looks are capped
// (shadows, shaders, distant land, view distance, weather effects) without touching the saved options; and
// the game comes out the same: crops grow by the same time, a house fire burns down and out, a broken town
// wall is built back (by summary, no builders walking), and villagers' replies use the game's own lines.
// The savings themselves are measured in the browser (browser/cragmoor-eco.cjs).
//
//   node tools/tests/bots/cragmoor-eco.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { startGame, run, flatSpot, levelGround, SEED } from '../lib/cragmoor.mjs';
import { B, BLOCKS } from '../../../games/cragmoor/defs.js';
import { bigSite } from '../../../games/cragmoor/sites.js';
import { isNatural } from '../../../games/cragmoor/sim/jobs.js';

const g = await startGame(), d = g.debug, S = () => d.S, w = () => d.world, sched = d.sched, eco = d.eco;
run(g, 2);
d.setTime(0.3); S().timeLock = true;
d.setWeather('clear', { now: true });
S().setMode('peaceful');

// ---------------------------------------------------------------- every system says what it does in eco
{
  const all = [...sched.systems('frame'), ...sched.systems('host')];
  const bad = all.filter((s) => !sched.ECO_POLICIES.includes(s.eco));
  check('every system declares its battery saver policy (run, slower, summary or off)', all.length > 40 && !bad.length, bad.map((s) => s.name).join(', '));
  const by = (p) => all.filter((s) => s.eco === p).map((s) => s.name);
  check('the player, physics, creatures, fire and spawning always run', ['survival', 'mobs', 'fire', 'spawning', 'villagers', 'loose'].every((n) => by('run').includes(n)), by('run').join(' '));
  check('speech bubbles stop; towns\' days and builders catch up by summary; crops and soil run slower', by('off').includes('barks') && ['townLife', 'townWork'].every((n) => by('summary').includes(n)) && ['growers', 'soil'].every((n) => by('slower').includes(n)));
}

// ---------------------------------------------------------------- the scheduler: time adds up
{
  let got = { slower: 0, off: 0, run: 0 }, calls = { slower: 0, off: 0, run: 0 };
  for (const p of ['slower', 'off', 'run']) sched.system(`ecoTest-${p}`, { eco: p, order: 9990, budget: 1, tick: (dt) => { got[p] += dt; calls[p]++; } });
  eco.setEco(true);
  run(g, 2);
  const steps = calls.run;
  check('eco: a slower host system runs one step in four, with the time of all four', Math.abs(calls.slower - steps / 4) <= 1 && Math.abs(got.slower - got.run) <= 3 / 60 + 1e-9, `${calls.slower} of ${steps} steps, ${got.slower.toFixed(3)} s vs ${got.run.toFixed(3)} s`);
  check('eco: an off system doesn\'t run', calls.off === 0);
  eco.setEco(false);
  run(g, 1);
  check('eco off again: the slower system has every second (owed time arrives)', Math.abs(got.slower - got.run) < 1e-6, `${got.slower.toFixed(4)} vs ${got.run.toFixed(4)}`);
  check('…and the off one runs again', calls.off > 0);
  for (const p of ['slower', 'off', 'run']) sched.system(`ecoTest-${p}`, { eco: p, order: 9990, when: () => false, tick() {} });
}

// ---------------------------------------------------------------- looks: capped, the saved options untouched
{
  const o = S().opts;
  Object.assign(o, { shadows: true, shaders: true, farLand: 3, view: 4, weatherFx: 'full' });
  const saved = JSON.stringify(o);
  eco.setEco(true);
  const e = eco.effOpts(o);
  check('eco: shadows and shaders off, distant land Near, view Normal, weather effects Light, villagers quiet', !e.shadows && !e.shaders && e.farLand === 1 && e.view === 1 && e.weatherFx === 'light' && e.villagers === 'quiet', JSON.stringify(e));
  run(g, 0.2);
  check('…while the player\'s own options stay as they set them (and as stored)', JSON.stringify(S().opts) === saved && JSON.stringify(g.k.store.get('opts')) === saved, JSON.stringify(g.k.store.get('opts')));
  check('…and the world loads a smaller radius', w().radius === 4, `radius ${w().radius}`);
  check('the limits: a town shows as many people as on a low phone', sched.limits().villagers <= sched.TIERS.low.villagers);
  eco.setEco(false);
  run(g, 0.2);
  check('eco off: the options draw as set again', w().radius > 4 && eco.effOpts(o) === o, `radius ${w().radius}`);
  Object.assign(o, { shadows: false, shaders: false, farLand: 2, view: 1 });
}

// ---------------------------------------------------------------- crops grow by the same time
const at = flatSpot(d, { clear: 8 });
const [X, Y, Z] = at;
levelGround(d, at, 12);
{
  const keys = [];
  for (let i = 0; i < 10; i++) {
    const x = X - 5 + i, z = Z - 4;
    w().set(x, Y, z, B.farmland, 1); w().set(x, Y + 1, z, B.grain0, 0); w().set(x, Y, z - 1, B.water, 0);   // (watered soil)
    const key = `${x},${Y + 1},${z}`; S().growers[key] = 1000; keys.push(key);
  }
  const sum = () => keys.reduce((a, k) => a + S().growers[k], 0) / keys.length;
  let t0 = sum(); run(g, 20); const off = t0 - sum();
  eco.setEco(true);
  t0 = sum(); run(g, 20); const on = t0 - sum();
  check('crops grow the same in 20 s with eco on as off (the time adds up)', off > 15 && Math.abs(on - off) < 0.1, `${off.toFixed(3)} s off, ${on.toFixed(3)} s on`);
  for (const k of keys) S().growers[k] = 3;
  run(g, 5);
  const grown = keys.filter((k) => { const [x, y, z] = k.split(',').map(Number); return w().get(x, y, z) !== B.grain0; }).length;
  check('…and with eco on they come up when due', grown === keys.length, `${grown}/${keys.length}`);
  eco.setEco(false);
}

// ---------------------------------------------------------------- a house fire burns the same way
{
  for (let dz = -12; dz <= 12; dz++) for (let dx = -12; dx <= 12; dx++) for (let h = 1; h <= 8; h++) if (w().get(X + dx, Y + h, Z + dz) !== 0) w().set(X + dx, Y + h, Z + dz, 0, 0);
  const hx = X + 3, hz = Z + 3;
  for (let dz = 0; dz < 5; dz++) for (let dx = 0; dx < 5; dx++) for (let h = 1; h <= 4; h++) if (h === 4 || dx === 0 || dx === 4 || dz === 0 || dz === 4) w().set(hx + dx, Y + h, hz + dz, B.ashplanks, 0);
  const count = () => { let n = 0; for (let dz = 0; dz < 5; dz++) for (let dx = 0; dx < 5; dx++) for (let h = 1; h <= 4; h++) if (w().get(hx + dx, Y + h, hz + dz) === B.ashplanks) n++; return n; };
  const full = count();
  eco.setEco(true);
  d.fire.setFire(hx + 1, Y + 1, hz + 2); d.fire.setFire(hx + 1, Y + 1, hz + 1); d.fire.setFire(hx + 2, Y + 1, hz + 1);
  let most = 0;
  for (let t = 0; t < 240 && (t < 10 || d.fireCount() > 0); t++) { run(g, 1); most = Math.max(most, d.fireCount()); }
  check('eco: a plank house fire spreads, burns the house down and burns out', most > 15 && count() < full * 0.3 && d.fireCount() === 0, `${count()}/${full} planks left, at most ${most} burning, ${d.fireCount()} still`);
  eco.setEco(false);
}

// ---------------------------------------------------------------- a town mends a broken wall by summary
{
  const tw = d.towns;
  let village = null;
  for (let rz = -6; rz <= 6; rz++) for (let rx = -6; rx <= 6; rx++) {
    const s = bigSite(SEED, rx, rz);
    if (s?.kind === 'village' && s.variant === 'plain' && (!village || Math.hypot(s.x, s.z) < Math.hypot(village.x, village.z))) village = s;
  }
  const P = S().player;
  Object.assign(P, { x: village.x + 0.5, y: village.y + 6, z: village.z + 0.5, vx: 0, vy: 0, vz: 0, flying: true });
  S().creative = true;
  const people = () => S().mobs.filter((m) => m.type === 'villager' && m.village === village.key && m.hp > 0);
  for (let i = 0; i < 30 && people().length < 3; i++) run(g, 1);
  run(g, 6);
  const T0 = () => tw.TW.t[village.key];
  check('a village near you is lively', !!T0());
  const h = village.houses[1], blocks = [];
  for (let y = h.y + 1; y <= h.y + 3; y++) for (let x = h.x0; x <= h.x1; x++) for (const z of [h.z0, h.z1]) { const id = w().get(x, y, z); if (id > 0 && id !== B.glass && !BLOCKS[id]?.crop && !isNatural(id) && !(id >= B.doorlo && id <= B.doorhi)) blocks.push([x, y, z, id]); }
  const wall = blocks.slice(0, 12);
  for (const [x, y, z] of wall) w().set(x, y, z, 0);
  S().timeLock = false; d.setTime(0.05);
  eco.setEco(true);
  let walking = 0, planned = 0;
  for (let i = 0; i < 70; i++) { run(g, 1); walking = Math.max(walking, people().filter((m) => m.work).length); planned = Math.max(planned, people().filter((m) => m.life).length); }
  const back = wall.filter(([x, y, z, id]) => w().get(x, y, z) === id).length;
  check('eco: the broken wall is built back in the same minute or so, by summary', back === wall.length, `${back}/${wall.length}`);
  check('…with no builders walking about, and villagers keeping no daily rounds', walking === 0 && planned === 0, `${walking} builders, ${planned} with plans`);
  eco.setEco(false);
  run(g, 4);
  check('eco off: villagers take up their days again', people().some((m) => m.life), people().map((m) => m.prof).join(' '));
  S().timeLock = true;
}

// ---------------------------------------------------------------- talk: the game's own lines
{
  const tk = d.talk;
  const ready = { status: () => ({ state: 'ready' }), generate: async () => ({ say: 'x', suggestions: ['a', 'b'], actions: [] }) };
  const was = g.k.helper;
  g.k.helper = ready;
  const before = tk.modelReady?.();
  eco.setEco(true);
  const during = tk.modelReady?.();
  eco.setEco(false);
  g.k.helper = was;
  check('eco: villagers answer with the game\'s own lines, not the on-device model', before === true && during === false, `${before} → ${during}`);
}

done();
