// Cragmoor checks, in plain Node: what the weather does beyond the sky (games/cragmoor/weather/).
//   - life: rain waters open soil and fills barrels in the open, crops grow sooner in the rain, the soil dries
//     after a dry spell, animals out in the rain head under trees, villagers stay in through a storm, bugs
//     follow the weather; the recipe's skies.life turns it all off;
//   - sky events: the same nights on every phone (seed and day), meteor nights drop star fragments, a red moon
//     brings more monsters, an eclipse darkens midday; skies.events 0: none;
//   - lightning: sand struck turns to storm glass, a lightning rod takes strikes near it;
//   - winter: skating on ice, sledding on snow, snowballs, building a snowman (it melts in the warmth);
//   - forecasting: the vane, the barometer before a storm, the almanac;
//   - microclimates and the seasons' character: jungle afternoon downpours, windy peaks, desert dust devils,
//     summer heatwaves, more blizzards in winter; the sea's state in a storm; deep winter freezes lakes over.
//
//   node tools/tests/bots/cragmoor-wonders.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { startGame, run, flatSpot } from '../lib/cragmoor.mjs';
import { repairRecipe } from '../../../games/cragmoor/recipe.js';
import { B, I, RECIPES } from '../../../games/cragmoor/defs.js';
import { microWeather, windUp, devilNow } from '../../../games/cragmoor/weather/micro.js';
import { weatherMix, SEASON_CHARACTER } from '../../../games/cragmoor/climate.js';

const g = await startGame(), d = g.debug, wx = d.wx, W = d.world;
const S = d.S, P = S.player;
d.setTime(0.3); S.timeLock = true;
S.setMode('creative');
const spot = flatSpot(d, { clear: 8 });
const [x0, y0, z0] = spot;
const recipe = (r) => { S.recipe = repairRecipe(r).recipe; };

// ---------------------------------------------------------------- life
{
  recipe({});
  d.setWeather('clear', { now: true }); S.rainedAt = null;
  // tilled soil 8 blocks from any water, open to the sky
  const fx = x0 + 2, fz = z0 + 2;
  W.set(fx, y0, fz, B.farmland, 0);
  check('dry tilled soil with no water near is dry', !d.soilWet(fx, y0, fz));
  d.setWeather('rain', { now: true }); run(g, 3);
  check('rain falling here is noted (S.rainedAt)', S.rainedAt != null && wx.life.rainingNow());
  check('rain waters tilled soil under the open sky', d.soilWet(fx, y0, fz));
  check('crops in the rain grow sooner', wx.life.growRate(fx, y0 + 1, fz) < 1, wx.life.growRate(fx, y0 + 1, fz));
  // a roof over it: the rain doesn't reach it (a barrel in the open beside it does)
  W.set(fx, y0 + 3, fz, B.stone, 0); run(g, 1);
  const roofed = d.soilWet(fx, y0, fz);
  W.set(fx + 2, y0 + 1, fz, B.barrel, 0); run(g, 1);
  check('soil under a roof stays dry, but a rain-filled barrel in the open waters soil near it', !roofed && d.soilWet(fx, y0, fz), `roofed ${roofed}`);
  d.setWeather('clear', { now: true });
  S.rainedAt -= wx.life.barrelKeeps() + 10; run(g, 3);
  check('after a long dry spell the soil and the barrel are dry again (drought)', !d.soilWet(fx, y0, fz));
  W.set(fx + 2, y0 + 1, fz, 0, 0); W.set(fx, y0 + 3, fz, 0, 0);
  d.setWeather('rain', { now: true }); run(g, 3);
  recipe({ skies: { life: false } });
  check('skies.life false: rain doesn\'t water soil', !d.soilWet(fx, y0, fz) && wx.life.growRate(fx, y0 + 1, fz) === 1);
  recipe({});
  // an animal out in the rain heads for the leaves
  for (let h = 3; h <= 4; h++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) W.set(x0 - 5 + dx, y0 + h, z0 + dz, B.ashleaves, 0);
  const cow = d.spawnMob('cow', x0 + 3.5, y0 + 1, z0 + 0.5); cow.kept = true; S.mobs.push(cow);
  let goal = null;
  for (let i = 0; i < 40 && !goal; i++) { cow.shelT = 0; goal = wx.life.shelterGoal(cow); }
  check('an animal out in the rain looks for shelter under leaves', goal && Math.abs(goal.x - (x0 - 4.5)) <= 1.5, JSON.stringify(goal));
  run(g, 25);
  check('…and goes there', Math.hypot(cow.x - (x0 - 4.5), cow.z - (z0 + 0.5)) < 3, `${cow.x.toFixed(1)},${cow.z.toFixed(1)}`);
  S.mobs.splice(S.mobs.indexOf(cow), 1);
  d.setWeather('storm', { now: true }); run(g, 1);
  check('villagers stay home through a storm', wx.life.stormKeepsIn());
  const butterfly = { when: 'day', shape: 'butterfly' }, firefly = { when: 'night', shape: 'firefly' };
  check('butterflies hide from the rain, fireflies too', wx.life.bugWeather(butterfly) < 0.5 && wx.life.bugWeather(firefly) === 0);
  d.setWeather('clear', { now: true });
}

// ---------------------------------------------------------------- sky events
{
  const ev = wx.events;
  const nights = [], again = [];
  for (let day = 0; day < 200; day++) { nights.push(ev.eventsOf(day)); again.push(ev.eventsOf(day)); }
  check('sky events are the same from the seed and the day (every phone agrees)', JSON.stringify(nights) === JSON.stringify(again));
  const count = (k) => nights.filter((n) => n.night === k || n.day === k).length;
  check('meteor showers some nights, eclipses rarely, red moons rarer still', count('meteors') > 5 && count('eclipse') >= 1 && count('red') < count('meteors'), `${count('meteors')} meteor nights, ${count('eclipse')} eclipses, ${count('red')} red moons in 200 days`);
  recipe({ skies: { events: 0 } });
  check('skies.events 0: no sky events', !Array.from({ length: 200 }, (_, i) => ev.eventsOf(i)).some((n) => n.night || n.day));
  recipe({ skies: { redMoon: false, events: 3 } });
  check('skies.redMoon false: never a red moon', !Array.from({ length: 300 }, (_, i) => ev.eventsOf(i)).some((n) => n.night === 'red'));
  recipe({});
  // a meteor night: a star lands near you
  const mday = nights.findIndex((n) => n.night === 'meteors');
  S.day = mday; d.setTime(0.75); S.timeLock = true;
  const before = S.loose.filter((l) => l.item === I.starfragment).length;
  ev.eventsDebug.E.fallT = 0; run(g, 2);
  check('a meteor shower: a falling star lands near you, as a Star Fragment', ev.skyEvent() === 'meteors' && S.loose.filter((l) => l.item === I.starfragment).length > before, ev.skyEvent());
  // an eclipse
  const eday = nights.findIndex((n) => n.day === 'eclipse');
  S.day = eday; d.setTime(0.25); run(g, 1);
  check('an eclipse darkens the middle of the day', ev.eclipseNow() > 0.8 && d.weatherView().sky.eclipse > 0.8, ev.eclipseNow());
  // a red moon: more monsters may come (Survival players about)
  const rday = Array.from({ length: 400 }, (_, i) => ev.eventsOf(i)).findIndex((n) => n.night === 'red');
  S.day = rday; d.setTime(0.75); S.setMode('survival'); run(g, 1);
  check('a red moon rises (with a Survival player about)', ev.redMoon(), rday);
  S.setMode('peaceful'); run(g, 1);
  check('…but never while everyone is Peaceful', !ev.redMoon());
  S.setMode('creative');
  S.day = 3; d.setTime(0.3);
  // lightning
  const sx = x0 + 4, sz = z0 - 4, sy = W.surface(sx, sz);
  W.set(sx, sy, sz, B.sand, 0);
  ev.strikeAt(sx, sy, sz);
  check('lightning striking sand fuses it into storm glass', W.get(sx, sy, sz) === B.stormglass);
  W.set(x0 - 3, y0 + 1, z0 - 3, B.lightningrod, 0);
  const hit = ev.strikeAt(sx, sy, sz);
  check('a lightning rod near takes the strike', hit.rod && hit.x === x0 - 3 && hit.z === z0 - 3, JSON.stringify(hit));
  W.set(x0 - 3, y0 + 1, z0 - 3, 0, 0);
}

// ---------------------------------------------------------------- winter
{
  recipe({});
  S.setMode('survival'); S.mobs.length = 0;
  P.hp = 20; P.food = 20;
  // ice: skating
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) W.set(x0 + dx, y0, z0 + dz, B.ice, 0);
  Object.assign(P, { x: x0 + 0.5, y: y0 + 1, z: z0 + 0.5, vx: 0, vz: 0, flying: false }); run(g, 0.5);
  const f = wx.winter.groundFeel(P);
  check('on ice you glide (skating): faster, and slow to stop', f.speed > 1.2 && f.accel < 0.5, JSON.stringify(f));
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) W.set(x0 + dx, y0, z0 + dz, B.snow, 0);
  P.inv[P.hand] = { id: I.sled, n: 1 }; run(g, 0.5);
  const s = wx.winter.groundFeel(P);
  check('holding a Sled on snow you slide, faster', s.speed > 1.5, JSON.stringify(s));
  P.inv[P.hand] = { id: I.snowball, n: 8 };
  // a snowman: a snowball on two Snow blocks
  W.set(x0 + 2, y0 + 1, z0, B.snow, 0); W.set(x0 + 2, y0 + 2, z0, B.snow, 0);
  const built = wx.winter.buildSnowman({ id: B.snow, x: x0 + 2, y: y0 + 2, z: z0 }, g.k);
  const sm = S.mobs.find((m) => m.type === 'snowman');
  check('a snowball on two stacked Snow blocks builds a snowman', built && sm && W.get(x0 + 2, y0 + 1, z0) === 0 && P.inv[P.hand].n === 7);
  // throw a snowball, and one landing on a cow
  const ok = d.throwEgg(g.k, I.snowball);
  check('X throws a snowball from your hand', ok && P.inv[P.hand].n === 6);
  const cow = d.spawnMob('cow', x0 + 0.5, y0 + 1, z0 - 3.5); S.mobs.push(cow); cow.vz = 0;
  S.eggs.push({ id: 1, x: cow.x, y: cow.y + 0.5, z: cow.z - 1.2, vx: 0, vy: 0, vz: 12, life: 4, item: I.snowball });
  let pushed = 0;
  for (let i = 0; i < 20; i++) { run(g, 1 / 60); pushed = Math.max(pushed, cow.vz); }
  check('a snowball that hits a creature bowls it back', pushed > 1, pushed);
  S.mobs.splice(S.mobs.indexOf(cow), 1);
  recipe({ seasons: { fixed: 'summer' }, weather: { climate: 'dry' } });
  const balls = () => S.loose.filter((l) => l.item === I.snowball).length + P.inv.filter((x) => x?.id === I.snowball).reduce((n, x) => n + x.n, 0);
  const b0 = balls();
  run(g, 70);
  check('a snowman melts away in the warmth, leaving snowballs', !S.mobs.includes(sm) && balls() > b0, `${b0} -> ${balls()} snowballs`);
  recipe({ skies: { winter: false } });
  check('skies.winter false: no skating, no snowmen', wx.winter.groundFeel(P).speed === 1 && !wx.winter.buildSnowman({ id: B.snow, x: x0, y: y0, z: z0 }));
  recipe({});
  S.setMode('creative');
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) W.set(x0 + dx, y0, z0 + dz, B.turf, 0);
  W.set(x0 + 2, y0 + 1, z0, 0, 0); W.set(x0 + 2, y0 + 2, z0, 0, 0);
}

// ---------------------------------------------------------------- forecasting
{
  const F = wx.forecasting;
  d.setWeather('clear', { now: true }); S.weather.dir = S.weather.dirT = 0; S.weather.wind = S.weather.windT = 0.5;   // blowing toward +x: from the west
  check('the weather vane names where the wind comes from', F.windFrom().from === 'west', JSON.stringify(F.windFrom()));
  S.weather.next = 'storm'; S.weather.t = 60; run(g, 2);
  const p = F.pressure();
  check('the barometer falls fast before a storm', p.trend === 'falling fast' && p.hpa < 1015, JSON.stringify(p));
  check('…and the sunset warns of it (a washed-out sky)', F.skySign() === -1);
  S.weather.next = null; S.weather.t = 999;
  check('the almanac lists the sky to come', F.almanacLines().length > 0, F.almanacLines().join(' | '));
  check('the vane, barometer, almanac and sled can be made', [B.weathervane, I.barometer, I.almanac, I.sled, B.lightningrod].every((id) => RECIPES.some((r) => r.out === id)));
}

// ---------------------------------------------------------------- microclimates, seasons, the sea
{
  const jungle = { cls: 'tropical', temp: 26 };
  let rainy = 0;
  for (let day = 0; day < 20; day++) if (microWeather(7, day, 0.34, jungle, 'clear', 0)?.form === 'rain') rainy++;
  check('jungles get an afternoon downpour most days', rainy >= 8 && !microWeather(7, 1, 0.1, jungle, 'clear', 0), `${rainy}/20 days`);
  check('peaks are windier', windUp(150) > 1.6 && windUp(70) === 1);
  check('hot still desert days raise dust devils', devilNow({ cls: 'dry', temp: 30 }, 'clear', 0.1, 1) > 0.9 && devilNow({ cls: 'temperate', temp: 30 }, 'clear', 0.1, 1) === 0);
  const temperate = { cls: 'temperate', mod: 'normal' }, cold = { cls: 'cold', mod: 'normal' }, winter = { idx: 3 }, spring = { idx: 0 };
  check('winters have more blizzards, springs more thunderstorms (skies.seasonal)', weatherMix(cold, winter, {}, SEASON_CHARACTER[3]).blizzard > weatherMix(cold, winter, {}).blizzard && weatherMix(temperate, spring, {}, SEASON_CHARACTER[0]).storm > weatherMix(temperate, spring, {}).storm);
  recipe({ seasons: { fixed: 'summer' } });
  let hot = 0;
  for (let day = 0; day < 30; day++) if (wx.heatwave(day) > 0) hot++;
  check('some summer days are heatwaves', hot > 2 && hot < 20, `${hot}/30`);
  recipe({ seasons: { fixed: 'summer' }, skies: { seasonal: false } });
  check('skies.seasonal false: no heatwaves', Array.from({ length: 30 }, (_, i) => wx.heatwave(i)).every((h) => h === 0));
  recipe({});
  d.setWeather('storm', { now: true }); run(g, 1);
  check('a storm whips the sea up (bigger waves, rocking boats)', d.weatherView().sea > 0.5, d.weatherView().sea);
  recipe({ skies: { sea: false } });
  check('skies.sea false: a calm sea', d.weatherView().sea === 0);
  recipe({});
  d.setWeather('clear', { now: true });
}

done();
