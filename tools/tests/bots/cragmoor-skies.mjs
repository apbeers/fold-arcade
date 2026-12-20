// Cragmoor checks, in plain Node: the sky's weather (games/cragmoor/weather/).
//   - weather systems drift on the prevailing wind, the same from the seed and the clock on every phone;
//     the recipe's skies.systems and weather.frequency set how many and which;
//   - a front shows before the weather changes: the sky darkens first, the clouds upwind are the next
//     weather's (towering and dark for a storm), forecast() and weatherNow() say what's coming;
//   - shelter from slanted rain: a wall upwind keeps you dry, the windward side is wet;
//   - the weather on you: cold and wet chill you in Survival (never below two hearts), a fire warms you,
//     Peaceful players are spared unless they turn it on, the recipe can turn it off;
//   - snow drifts pile up in the lee of a wall in a blizzard and melt in the warmth;
//   - thunder comes later from farther bolts; the music quietens in a storm;
//   - the recipe's skies section repairs and the world maker's words set it; saves keep it all.
//
//   node tools/tests/bots/cragmoor-skies.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { startGame, run, flatSpot } from '../lib/cragmoor.mjs';
import { cellsNear, prevailing, arriving, STYLE, skiesOf } from '../../../games/cragmoor/weather/sky.js';
import { repairRecipe } from '../../../games/cragmoor/recipe.js';
import { closestRecipe } from '../../../games/cragmoor/maker.js';
import { B } from '../../../games/cragmoor/defs.js';

const g = await startGame(), d = g.debug, wx = d.wx;
let S = d.S;
d.setTime(0.3); S.timeLock = true;

// ---------------------------------------------------------------- weather systems
{
  const a = cellsNear(1234, 0, 0, 50000, 1500), b = cellsNear(1234, 0, 0, 50000, 1500);
  check('weather systems are the same from the same seed and time (every phone agrees)', a.length > 0 && JSON.stringify(a) === JSON.stringify(b), a.length);
  const later = cellsNear(1234, 0, 0, 50060, 1500), c0 = a.find((c) => later.some((l) => l.id === c.id)), c1 = later.find((l) => l.id === c0?.id);
  const moved = c0 && c1 ? [c1.x - c0.x, c1.z - c0.z] : null, wind = prevailing(1234, parseInt(c0?.id) * 420);    // (the wind when it set off)
  check('a system drifts with the prevailing wind', moved && Math.hypot(...moved) > 60 && (moved[0] * Math.cos(wind) + moved[1] * Math.sin(wind)) / Math.hypot(...moved) > 0.99, JSON.stringify(moved));
  check('another seed has other systems', JSON.stringify(cellsNear(99, 0, 0, 50000, 1500)) !== JSON.stringify(a));
  check('skies.systems 0: none; 3: more', !cellsNear(1234, 0, 0, 50000, 1500, { amount: 0 }).length && cellsNear(1234, 0, 0, 50000, 1500, { amount: 3 }).length > a.length);
  check('a world without storms has no storm systems', !cellsNear(1234, 0, 0, 50000, 3000, { allow: (k) => k !== 'storm' }).some((c) => c.kind === 'storm'));
  const c = a.find((x) => x.env > 0.6) || a[0], ahead = arriving([c], c.x + c.vx * 100, c.z + c.vz * 100, 300);
  check('a system downwind of you is seen arriving, with when', ahead && Math.abs(ahead.in - 100) < 2, JSON.stringify(ahead));
}

// ---------------------------------------------------------------- a front
{
  S.recipe = repairRecipe({ skies: { systems: 0 } }).recipe;      // (just the front: no systems drifting about)
  d.setWeather('clear', { now: true }); S.weather.next = 'storm'; S.weather.t = 400;
  run(g, 3);
  check('far off, no front yet', d.wx.frontNow() === null);
  const before = d.weatherView().wet;
  S.weather.t = 30; run(g, 8);
  const f = d.wx.frontNow(), wet = d.weatherView().wet;
  check('in the last minutes a front shows, nearer as the change comes', f && f.next === 'storm' && f.prog > 0.75, JSON.stringify(f));
  check('the sky darkens before the first drops', wet > before + 0.2 && S.weather.kind === 'clear', `${before.toFixed(2)} -> ${wet.toFixed(2)}`);
  const fc = d.wx.forecast();
  check('forecast() says what is coming and when, in words too (villagers say it); weatherNow() what it is', /storm/i.test(fc.text || '') && fc.next?.kind === 'storm' && fc.next.in > 10 && fc.next.in < 30 && fc.now.kind === 'clear' && typeof fc.now.temp === 'number', JSON.stringify(fc));
  // the cloud field: upwind (the storm coming) dark and tall, downwind fair
  const cv = wx.clouds.buildCloudsNow(), P = S.player, [ux, uz] = d.windNow();
  const side = (sgn) => { let n = 0, dark = 0, top = 0; for (let i = 0; i < cv.boxes.length; i += 8) { const x = cv.boxes[i] + cv.drift[0] + cv.boxes[i + 2] / 2, z = cv.boxes[i + 1] + cv.drift[1] + 7, s = (x - P.x) * ux + (z - P.z) * uz; if (s * sgn > 120) { n++; dark += cv.boxes[i + 6]; top = Math.max(top, cv.boxes[i + 4] + cv.boxes[i + 5]); } } return { n, dark: dark / Math.max(1, n), top }; };
  const up = side(-1), down = side(1);
  check('upwind the storm\'s clouds: darker and towering', up.dark > down.dark + 0.3 && up.top > 200 && up.top > down.top + 60, `${JSON.stringify(up)} vs ${JSON.stringify(down)}`);
  S.weather.t = 0.01; run(g, 1);
  check('then the storm arrives', S.weather.kind === 'storm');
  d.setWeather('storm', { now: true }); run(g, 1);
  const storm = wx.clouds.buildCloudsNow(), anvils = [];
  for (let i = 0; i < storm.boxes.length; i += 8) if (storm.boxes[i + 2] === 70 && storm.boxes[i + 3] === 70) anvils.push(i);
  check('a storm\'s thunderheads carry anvils, with rain curtains under them', anvils.length > 0 && storm.shafts.length > 0, `${anvils.length} anvils, ${storm.shafts.length / 8} curtains`);
  S.recipe = repairRecipe({ skies: { fronts: false } }).recipe;
  S.weather.next = 'clear'; S.weather.t = 20; run(g, 1);
  check('a recipe can turn fronts off (skies.fronts false)', d.wx.frontNow() === null);
  S.recipe = repairRecipe({}).recipe;
  d.setWeather('clear', { now: true });
}

// ---------------------------------------------------------------- shelter from slanted rain
const P = S.player;
{
  flatSpot(d, { clear: 8 });
  S.setMode('creative');
  const x0 = Math.floor(P.x), z0 = Math.floor(P.z), y0 = Math.floor(P.y);
  // a tall wall east of you (x0 + 2), the wind blowing west (from the east)
  for (let z = -6; z <= 6; z++) for (let h = 0; h < 7; h++) d.world.set(x0 + 2, y0 + h, z0 + z, 1, 0);
  d.setWeather('storm', { now: true }); S.weather.dir = S.weather.dirT = Math.PI; S.weather.wind = S.weather.windT = 0.9;
  run(g, 1);
  check('in a storm with a wall upwind of you, the rain doesn\'t reach you', wx.exposure().exposed === 0, JSON.stringify(wx.exposure()));
  Object.assign(P, { x: x0 + 3.5 });
  run(g, 1);
  check('…while on its windward side it does', wx.exposure().exposed === 1, JSON.stringify(wx.exposure()));
  Object.assign(P, { x: x0 + 0.5 });
  S.weather.dir = S.weather.dirT = 0; run(g, 1);
  check('…and when the wind turns round, you\'re in it again', wx.exposure().exposed === 1);
  for (let z = -6; z <= 6; z++) for (let h = 0; h < 7; h++) d.world.set(x0 + 2, y0 + h, z0 + z, 0, 0);
}

// ---------------------------------------------------------------- the weather on you
{
  d.setWeather('clear', { now: true });
  const COLD = { seasons: { fixed: 'winter' }, weather: { climate: 'cold' }, creatures: { hostile: false } };    // (no monsters: just the cold)
  S.recipe = repairRecipe(COLD).recipe;
  S.mobs.length = 0;
  S.setMode('survival'); d.setTime(0.95);
  P.hp = 20; P.food = 20; P.chill = 0; P.wet = 0;
  d.setWeather('blizzard', { now: true });
  run(g, 20);
  check('Survival in a blizzard: you get wet and cold', P.wet > 0.05 && P.chill > 0.03, JSON.stringify(wx.body.bodyState()));
  let low = 20;
  P.chill = 0.97;           // (five minutes on: nearly frozen)
  for (let i = 0; i < 150; i++) { run(g, 1); low = Math.min(low, P.hp); P.food = 20; }
  check('freezing hurts, but never below two hearts', P.chill >= 1 && low < 20 && low >= 3.5, `chill ${P.chill.toFixed(2)}, lowest ${low}`);
  // a campfire beside you warms you up
  const x = Math.floor(P.x) + 1, z = Math.floor(P.z), y = Math.floor(P.y);
  d.world.set(x, y - 1, z, 1, 0); d.world.set(x, y, z, B.campfire, 0);
  const c0 = P.chill; run(g, 60);
  check('a campfire beside you warms you up', P.chill < c0 - 0.3 && wx.body.bodyState().warm > 5, `${c0.toFixed(2)} -> ${P.chill.toFixed(2)}`);
  d.world.set(x, y, z, 0, 0);
  S.setMode('peaceful'); P.chill = 0; P.wet = 0; run(g, 30);
  check('Peaceful players don\'t feel it by default', P.chill === 0 && !wx.body.weatherMatters());
  S.weatherBody = true; run(g, 30);
  check('…unless they turn it on (Options -> Weather on you)', P.chill > 0 && wx.body.weatherMatters());
  S.setMode('survival'); S.weatherBody = null;
  S.recipe = repairRecipe({ ...COLD, skies: { weatherMatters: false } }).recipe;
  check('a recipe can turn it off for everyone (skies.weatherMatters false)', !wx.body.weatherMatters());
  S.setMode('creative');
  S.recipe = repairRecipe(COLD).recipe;
  check('never in Creative', !wx.body.weatherMatters());
}

// ---------------------------------------------------------------- drifts
{
  const x0 = Math.floor(P.x), z0 = Math.floor(P.z), y0 = d.world.surface(x0, z0);
  for (let x = -8; x <= 8; x++) for (let h = 1; h <= 5; h++) d.world.set(x0 + x, y0 + h, z0 - 3, 1, 0);
  d.setWeather('blizzard', { now: true }); S.weather.dir = S.weather.dirT = Math.PI / 2; S.weather.wind = S.weather.windT = 0.95;
  run(g, 150);
  const n = wx.ground.driftCount();
  let lee = 0;
  for (const k of Object.keys(S.drifted)) { const [, , z] = k.split(',').map(Number); if (z > z0 - 3 && z <= z0 + 1) lee++; }
  check('a blizzard piles snow drifts in the lee of a wall', n > 0 && lee > 0, `${n} drift blocks, ${lee} just downwind of the wall`);
  S.recipe = repairRecipe({ seasons: { fixed: 'summer' } }).recipe;
  d.setWeather('clear', { now: true }); d.setTime(0.3);
  run(g, 150);
  check('…and they melt in the warmth', wx.ground.driftCount() < n, `${n} -> ${wx.ground.driftCount()}`);
}

// ---------------------------------------------------------------- sounds
{
  const th = wx.sounds;
  th.thunder(1000); th.thunder(100);
  const q = th.weatherSoundState();
  check('thunder waits for its sound to come (farther bolts later)', q.thunder >= 2);
  d.setWeather('storm', { now: true }); S.phase = 'play';
  run(g, 8);
  check('the music plays quieter in a storm', th.weatherSoundState().duck < 0.7, th.weatherSoundState().duck);
  d.setWeather('clear', { now: true }); run(g, 30);
  check('…and comes back after', th.weatherSoundState().duck > 0.95, th.weatherSoundState().duck);
}

// ---------------------------------------------------------------- the recipe and the maker
{
  const r = repairRecipe({ skies: { clouds: 'lots', systems: 9, weatherMatters: 'no', bogus: 1 } });
  check('skies repair: words to numbers, clamped, unknowns noted', r.recipe.skies.clouds === 2.2 && r.recipe.skies.systems === 3 && r.recipe.skies.weatherMatters === false && r.notes.some((n) => /bogus/.test(n)), JSON.stringify(r.recipe.skies));
  check('a recipe without skies has the defaults', JSON.stringify(repairRecipe({}).recipe.skies) === JSON.stringify(skiesOf({})));
  check('"weatherMatters" at the top or in rules finds its home', repairRecipe({ weatherMatters: false }).recipe.skies.weatherMatters === false && repairRecipe({ rules: { weatherMatters: false } }).recipe.skies.weatherMatters === false);
  const storms = closestRecipe('a world of endless storms'), gentle = closestRecipe('gentle weather only');
  check('"a world of endless storms": storms and towering clouds', storms.recipe.weather.frequency.storm === 3 && storms.recipe.skies.systems === 3, JSON.stringify(storms.recipe.skies));
  check('"gentle weather only": calm, no storms, weather won\'t hurt', gentle.recipe.weather.climate === 'calm' && gentle.recipe.weather.frequency.storm === 0 && gentle.recipe.skies.weatherMatters === false);
  check('the styles have every kind of weather', Object.keys(STYLE).length === 13);
}

// ---------------------------------------------------------------- saves keep it
{
  d.setWeather('rain', { now: true }); S.weather.next = 'storm'; S.weather.t = 77; S.weatherBody = false;
  const saved = JSON.parse(JSON.stringify(g.game.save(g.k)));
  check('the save has the coming weather and the player\'s choice', saved.weather.next === 'storm' && saved.weatherBody === false);
  delete saved.weather.next; delete saved.weather.dirT; delete saved.weatherBody;     // an older save
  g.game.load(saved, g.k); S = d.S; run(g, 0.5);
  check('an older save (no next weather, no choice) opens and plays', S.weather.kind === 'rain' && S.weatherBody === null && typeof S.weather.next === 'string');
}

done();
