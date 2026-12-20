// Cragmoor checks, in plain Node: weather and seasons.
//   - the weather changes on its own, eases in and out, is saved with the world, speeds up crops, and Creative
//     can pick any kind;
//   - each kind comes with the right climate (sandstorms in deserts, blizzards in the cold, downpours in
//     jungles, sleet near freezing...), and a recipe's weather settings change how often;
//   - hail stings gently, a rainbow follows rain, Options -> Weather effects draws less and changes nothing else;
//   - seasons turn on the 28-day year, a fixed season holds, leaves turn and fall bare, snow settles in winter
//     and melts in spring, ponds freeze and thaw, crops follow the season;
//   - a guest gets the host's weather, an online server's host decides it, saves keep it all;
//   - repairRecipe mends junk weather and seasons; the world maker's prompts still fit.
//
//   node tools/tests/bots/cragmoor-weather.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { startGame, run, flatSpot, levelGround } from '../lib/cragmoor.mjs';
import { startCopy, joinCopies, until, both } from '../lib/twocopies.mjs';
import { B, DECIDUOUS, SEA } from '../../../games/cragmoor/defs.js';
import {
  WEATHER, weatherMix, pickWeather, formAt, temperature, climateAt, seasonAt, seasonsOf, leafLook, cropSeason, CLIMATE_CLASSES, windFor,
} from '../../../games/cragmoor/climate.js';
import { K } from '../../../games/cragmoor/land2.js';
import { repairRecipe, RECIPE_SCHEMA, compactSchema, recipeCatalog, builtinRecipe } from '../../../games/cragmoor/recipe.js';
import { worldSchema, worldMessages, storyMessages, promptTokens, PROMPT_BUDGET, closestRecipe, WORLD_EXAMPLE, WORLD_EXAMPLE2 } from '../../../games/cragmoor/maker.js';

const g = await startGame();
const d = g.debug;
let S = d.S;                  // (a world loaded from a save is a new S)
d.setTime(0.3); S.timeLock = true;
S.setMode('peaceful');        // monsters come out in storms: nobody here to fend them off for a minute
const RAINY = ['drizzle', 'rain', 'storm'];
const setRecipe = (r) => { S.recipe = repairRecipe(r).recipe; };
const noRecipe = S.recipe;

// ---------------------------------------------------------------- the weather changes, eases, clears
check('a new world starts with clear skies', S.weather && S.weather.kind === 'clear' && d.wetness() === 0);
S.weather.t = 0.01;
run(g, 1);
check('clear skies change on their own after a while', S.weather.kind !== 'clear', S.weather.kind);
let changes = 0;
while (!RAINY.includes(S.weather.kind) && changes++ < 60) { d.setWeather('clear', { now: true }); S.weather.t = 0.01; run(g, 0.1); }
check('…and sooner or later it rains', RAINY.includes(S.weather.kind), `${changes} changes: ${S.weather.kind}`);
d.setWeather(S.weather.kind, { now: false }); S.weather.amt = 0; S.weather.from = null;
run(g, 1);
check('the rain starts gently', d.wetness() > 0 && d.wetness() < 0.2, d.wetness().toFixed(3));
d.setWeather('rain'); S.weather.amt = 0.05;
run(g, 30);
d.settleWeatherView();
check('and builds up to full', d.wetness() > 0.99);
check('the screen gets overcast and it falls', d.weatherView().wet > 0.5 && d.weatherView().precip > 0.9, JSON.stringify(d.weatherView()).slice(0, 120));
check('rain lasts minutes, not forever', S.weather.t > 30 && S.weather.t < 400, S.weather.t.toFixed(0));
changes = 0;
do { S.weather.t = 0.01; run(g, 0.1); } while (!['clear', 'partly'].includes(S.weather.kind) && changes++ < 40);
check('then the sun comes out again', ['clear', 'partly'].includes(S.weather.kind), `${changes} changes`);
d.setWeather('clear');
run(g, 30);
check('and the clouds go', d.wetness() === 0);

// Creative's Weather option goes through every kind, at once
d.setWeather('clear', { now: true });
d.cycleWeather(1);
check('Creative can make it rain right away', S.weather.kind === 'rain' && d.wetness() === 1);
d.cycleWeather(1);
check('and start a thunderstorm', S.weather.kind === 'storm');
let flashed = false;
for (let i = 0; i < 60 * 40 && !flashed; i++) { g.game.update(1 / 60, g.k); flashed = d.weatherView().flash > 0.5; }
check('a storm has lightning', flashed);
const seen = new Set([S.weather.kind]);
for (let i = 0; i < WEATHER.length - 1; i++) { d.cycleWeather(1); seen.add(S.weather.kind); }
check(`Creative's Weather goes through all ${WEATHER.length} kinds`, seen.size === WEATHER.length, [...seen].join(' '));
for (let i = 0; i < WEATHER.length && S.weather.kind !== 'clear'; i++) d.cycleWeather(1);
check('and back to clear', S.weather.kind === 'clear');

// crops grow faster in the rain
S.growers = { a: 100 }; d.setWeather('clear', { now: true });
run(g, 5);
const dry = 100 - S.growers.a;
S.growers = { a: 100 }; d.setWeather('rain', { now: true });
run(g, 5);
const wet = 100 - S.growers.a;
check('crops grow faster in the rain', wet > dry * 1.4, `${dry.toFixed(2)} vs ${wet.toFixed(2)}`);

// ---------------------------------------------------------------- climates: each kind where it belongs
function share(c, season, rw, temp, n = 6000) {
  const out = {};
  let x = 1;
  const r = () => { x = (x * 16807) % 2147483647; return x / 2147483647; };      // the same draws every run
  for (let i = 0; i < n; i++) { const k = pickWeather(c, season, rw, temp, r); out[k] = (out[k] || 0) + 1 / n; }
  return out;
}
const SEAS = (i) => ({ idx: i, yp: i + 0.5 });
const at = (kind, fam, season, rw = null, y = SEA) => { const c = climateAt(kind, fam, rw); return [c, temperature(c, season, y)]; };
const of = (kind, season, rw) => { const [c, t] = at(kind, 0, season, rw); return share(c, season, rw, t); };
const desert = of(K.DESERT, SEAS(1)), jungle = of(K.JUNGLE, SEAS(1)), glacier = of(K.GLACIER, SEAS(3)), meadowSummer = of(K.MEADOW, SEAS(1));
const meadowWinter = of(K.MEADOW, SEAS(3)), coast = of(K.SHORE, SEAS(2)), meadowAutumn = of(K.MEADOW, SEAS(2));
const sum = (o, ks) => ks.reduce((a, k) => a + (o[k] || 0), 0);
check('deserts are dry: sandstorms, mostly sun, little rain and never snow',
  desert.sandstorm > 0.05 && sum(desert, ['clear', 'partly']) > 0.6 && sum(desert, RAINY) < 0.1 && !sum(desert, ['snow', 'flurries', 'blizzard', 'sleet']), JSON.stringify(desert));
check('jungles get downpours and storms, more than a meadow', sum(jungle, ['rain', 'storm']) > 0.3 && sum(jungle, ['rain', 'storm']) > sum(meadowSummer, ['rain', 'storm']) * 1.5 && !jungle.sandstorm, JSON.stringify(jungle));
check('glaciers get blizzards and snow, never rain', glacier.blizzard > 0.08 && sum(glacier, ['snow', 'flurries']) > 0.15 && !sum(glacier, RAINY), JSON.stringify(glacier));
check('a temperate summer has thunderstorms and hail, and no snow', meadowSummer.storm > 0.03 && meadowSummer.hail > 0.01 && !sum(meadowSummer, ['snow', 'flurries', 'blizzard']), JSON.stringify(meadowSummer));
check('a temperate winter snows instead of raining', sum(meadowWinter, ['snow', 'flurries']) > 0.1 && !sum(meadowWinter, RAINY), JSON.stringify(meadowWinter));
check('coasts have sea fog, more than inland', coast.fog > 0.08 && coast.fog > (meadowSummer.fog || 0) * 2, `${coast.fog?.toFixed(3)} vs ${meadowSummer.fog?.toFixed(3)}`);
check('autumn is foggier and wetter than summer', meadowAutumn.fog > (meadowSummer.fog || 0) && sum(meadowAutumn, ['rain', 'drizzle']) > sum(meadowSummer, ['rain', 'drizzle']));
check('sleet falls near freezing', formAt('rain', 1.5, { cls: 'temperate' }) === 'sleet' && formAt('rain', -2, { cls: 'temperate' }) === 'snow' && formAt('snow', 8, { cls: 'temperate' }) === 'rain');
check('a sandstorm blows only over dry land', formAt('sandstorm', 30, { cls: 'dry' }) === 'sandstorm' && formAt('sandstorm', 10, { cls: 'temperate' }) !== 'sandstorm');
const everywhere = new Set();
for (const kind of [K.DESERT, K.JUNGLE, K.GLACIER, K.MEADOW, K.SHORE, K.HIGH, K.TAIGA]) for (let s = 0; s < 4; s++) for (const y of [SEA, SEA + 30]) {
  const [c, t] = at(kind, 0, SEAS(s), null, y);
  for (const k of Object.keys(share(c, SEAS(s), null, t, 1500))) everywhere.add(k);
}
check(`all ${WEATHER.length} kinds of weather happen somewhere, some season`, WEATHER.every((k) => everywhere.has(k)), WEATHER.filter((k) => !everywhere.has(k)).join(' '));
check('every land has a climate', CLIMATE_CLASSES.length >= 6 && Object.values(K).every((k) => typeof k !== 'number' || climateAt(k, 0, null).cls));
const galeWind = windFor('blizzard', null, 'normal', () => 0.5), calmWind = windFor('clear', null, 'normal', () => 0.5);
check('a blizzard blows harder than a clear day', galeWind > calmWind * 2, `${galeWind.toFixed(2)} vs ${calmWind.toFixed(2)}`);

// ---------------------------------------------------------------- a recipe changes the weather
const wetter = of(K.MEADOW, SEAS(1), { frequency: { rain: 3 } }), noStorms = of(K.MEADOW, SEAS(1), { frequency: { storm: 0, hail: 0 } });
check('a recipe\'s frequency makes rain more common', sum(wetter, ['rain', 'drizzle']) > sum(meadowSummer, ['rain', 'drizzle']) * 1.8, `${sum(wetter, ['rain', 'drizzle']).toFixed(2)} vs ${sum(meadowSummer, ['rain', 'drizzle']).toFixed(2)}`);
check('…and 0 turns a kind off', !noStorms.storm && !noStorms.hail && !noStorms.sleet);
const noSnow = of(K.GLACIER, SEAS(3), { frequency: { snow: 0, blizzard: 0 } });
check('…even where the cold turns rain to snow', !sum(noSnow, ['snow', 'flurries', 'blizzard']), JSON.stringify(noSnow));
const dryWorld = of(K.MEADOW, SEAS(1), { climate: 'dry' }), stormyWorld = of(K.MEADOW, SEAS(1), { climate: 'stormy' }), calmWorld = of(K.MEADOW, SEAS(1), { climate: 'calm' });
check('a dry climate rains less, a stormy one storms more, a calm one less',
  sum(dryWorld, RAINY) < sum(meadowSummer, RAINY) * 0.5 && stormyWorld.storm > meadowSummer.storm * 2 && calmWorld.storm < meadowSummer.storm * 0.5);
const coldWorld = at(K.MEADOW, 0, SEAS(1), { climate: 'cold' });
check('a cold climate is below freezing even in summer', coldWorld[1] < 0, coldWorld[1].toFixed(1));
const jungleDry = at(K.JUNGLE, 0, SEAS(1), { climate: 'wet', biomes: { jungle: 'dry' } })[0];
check('one kind of land can have its own climate', jungleDry.mod === 'dry' && at(K.MEADOW, 0, SEAS(1), { climate: 'wet', biomes: { jungle: 'dry' } })[0].mod === 'wet');
check('a windy recipe blows harder, a still one hardly at all', windFor('rain', { wind: 3 }, 'normal', () => 0.5) > windFor('rain', { wind: 1 }, 'normal', () => 0.5) * 2 && windFor('rain', { wind: 0 }, 'normal', () => 0.5) === 0);
// in the game: the host picks by its recipe
setRecipe({ weather: { frequency: { clear: 0, cloudy: 0, rain: 0, storm: 0, hail: 0, fog: 3, snow: 0, blizzard: 0, sandstorm: 0 } } });
const picked = new Set();
for (let i = 0; i < 12; i++) { S.weather.t = 0.01; d.tickWeather(0.02); picked.add(S.weather.kind); }
check('the host\'s weather follows the world\'s recipe', [...picked].every((k) => k === 'fog' || k === 'clear' || k === 'overcast') && picked.has('fog'), [...picked].join(' '));
S.recipe = noRecipe;

// ---------------------------------------------------------------- the look: rainbow, hail, effects option, wind
d.setWeather('rain', { now: true }); run(g, 2);
d.setWeather('clear'); run(g, 2);
d.settleWeatherView(); run(g, 3);
check('a rainbow after the rain, when the sun is out', d.weatherView().rainbow > 0, d.weatherView().rainbow);
d.setTime(0.75); run(g, 1);
check('…but not at night', d.weatherView().rainbow === 0);
d.setTime(0.3);
S.opts.weatherFx = 'off';
d.setWeather('snow', { now: true }); run(g, 1); d.settleWeatherView();
const offView = d.weatherView(), offWet = d.wetness();
S.opts.weatherFx = 'full'; run(g, 0.1);
check('Options → Weather effects Off draws no snow, and the weather is still the same', offView.precip === 0 && d.weatherView().precip > 0 && offWet === d.wetness() && S.weather.kind === 'snow');
d.setWeather('blizzard', { now: true });
check('a blizzard brings the wind up', d.windNow()[2] > 0.5, d.windNow()[2]);
d.setWeather('clear', { now: true });

// hail stings a little, through harmPlayer, never below a few hearts; not in Creative
setRecipe({ seasons: { fixed: 'summer' } });
const P = S.player;
flatSpot(d);
S.setMode('survival');
P.hp = 20; d.setWeather('hail', { now: true }); run(g, 2); d.settleWeatherView();
const hailHere = d.weatherHere();
let low = P.hp;
for (let i = 0; i < 40; i++) { run(g, 1); low = Math.min(low, P.hp); }       // (health creeps back between stings: the lowest counts)
const stung = 20 - low;
check('hail stings a little out in the open', hailHere === 'hail' && stung >= 0.5 && stung <= 4, `${hailHere}: ${stung} hearts`);
P.hp = 4.5; run(g, 40);
check('…but never takes you below a few hearts', P.hp >= 4, P.hp);
S.setMode('creative'); P.hp = 20; run(g, 30);
check('…and not at all in Creative', P.hp === 20);
S.setMode('peaceful');
d.setWeather('clear', { now: true });
S.recipe = noRecipe;

// ---------------------------------------------------------------- seasons
const cfg = seasonsOf(null);
const names = [0, 7, 14, 21, 28].map((day) => seasonAt(day, 0.3, cfg).name);
check('seasons turn every 7 days on the 28-day year', names.join(' ') === 'Spring Summer Autumn Winter Spring', names.join(' '));
S.day = 0; run(g, 1);
check('a new world begins in spring, and the time line says so', d.seasonLabel() === 'Spring');
S.day = 13; run(g, 0.2);                       // (summer, from the first day)
S.time = 0.9995; S.timeLock = false; S.toast = null;
run(g, 1);
check('a toast when the season turns', S.day === 14 && d.seasonLabel() === 'Autumn' && /Autumn/.test(S.toast?.text || ''), S.toast?.text);
S.timeLock = true; d.setTime(0.3);
setRecipe({ seasons: { fixed: 'winter' } });
let held = true;
for (let day = 0; day < 60; day += 3) { S.day = day; if (d.seasonNow().name !== 'Winter') held = false; }
check('a fixed season holds, whatever the day', held);
setRecipe({ seasons: { length: 2, start: 'autumn' } });
check('a recipe sets how long seasons last and where the year begins', ['Autumn', 'Autumn', 'Winter', 'Winter', 'Spring'].every((n, i) => { S.day = i; return d.seasonNow().name === n; }));
setRecipe({ seasons: false });
check('…or turns them off', d.seasonNow() === null && d.seasonLabel() === '');
S.day = 0;

// leaves: broadleaf trees turn and go bare; the evergreens don't
const meadow = { cls: 'temperate' };
const look = (i) => leafLook(SEAS(i), meadow);
check('leaves are fresh in spring, red and gold in autumn, bare in winter', look(0).fresh > 0.5 && look(2).autumn > 0.9 && look(3).bare > 0.9 && look(1).autumn === 0 && look(1).bare === 0);
check('…and a new world doesn\'t start with bare trees', leafLook(seasonAt(0, 0, seasonsOf(null)), meadow).bare === 0);
check('…but not in lands without seasons, or the cold lands', leafLook(SEAS(2), { cls: 'tropical' }).autumn === 0 && leafLook(SEAS(3), { cls: 'cold' }).bare === 0);
check('oak, birch and cherry leaves are broadleaf; pine is evergreen', [B.ashleaves, B.birchleaves, B.cherryleaves].every((b) => DECIDUOUS.has(b)) && !DECIDUOUS.has(B.pineleaves) && !DECIDUOUS.has(B.mangroveleaves));
setRecipe({ seasons: { fixed: 'autumn' } }); run(g, 15);
const autumnView = d.seasonView().season;
setRecipe({ seasons: { fixed: 'winter' } }); run(g, 15);
const winterView = d.seasonView().season;
check('in the game, the leaves turn in autumn and go bare in winter', autumnView.autumn > 0.8 && winterView.bare > 0.8, `${JSON.stringify(autumnView)} ${JSON.stringify(winterView)}`);
check('…and the ground goes white in a temperate winter', winterView.snow > 0.5 && d.localClimate().temp <= 0, `${winterView.snow} at ${d.localClimate().temp.toFixed(1)}`);

// crops grow by the season
const growth = {};
for (const s of ['spring', 'summer', 'autumn', 'winter']) {
  setRecipe({ seasons: { fixed: s } }); run(g, 1.2);
  S.growers = { a: 100 }; d.setWeather('clear', { now: true });
  run(g, 5);
  growth[s] = 100 - S.growers.a;
}
check('crops grow fastest in summer and slowest in winter, never stopping', growth.summer > growth.spring && growth.spring > growth.autumn && growth.autumn > growth.winter && growth.winter > 0, JSON.stringify(growth));
setRecipe({ seasons: { fixed: 'winter', winterCrops: 0 } }); run(g, 1.2);
S.growers = { a: 100 }; run(g, 5);
check('…unless the recipe says crops wait for spring', S.growers.a === 100);
check('lands without seasons grow the same all year', cropSeason(SEAS(3), { cls: 'tropical' }, cfg) === cropSeason(SEAS(1), { cls: 'tropical' }, cfg));

// snow settles in winter and melts in spring
setRecipe({ seasons: { fixed: 'winter' } });
const [fx, fy, fz] = flatSpot(d);
levelGround(d, [fx, fy, fz], 10);
run(g, 1.2);
d.setWeather('snow', { now: true });
run(g, 60);
const layers = () => { let n = 0; for (let dz = -24; dz <= 24; dz++) for (let dx = -24; dx <= 24; dx++) { const y = d.world.surface(fx + dx, fz + dz); if (d.world.get(fx + dx, y + 1, fz + dz) === B.snowlayer) n++; } return n; };
const snowy = layers();
check('snow layers settle on the ground while it snows in winter', snowy > 30 && d.groundState().snowed >= snowy, `${snowy} layers, ${d.groundState().snowed} known`);
check('…on the ground, under the open sky, thin (you walk through them)', d.world.get(fx, fy + 1, fz) === 0 || d.world.get(fx, fy + 1, fz) === B.snowlayer);
// saved with the world: the season (the day), the weather and its wind, the snow it made
d.setWeather('blizzard', { now: true }); S.weather.dir = 1.25;
S.day = 22;
const save = JSON.parse(JSON.stringify(g.game.save(g.k)));
d.setWeather('clear', { now: true }); S.day = 3; S.snowed = {};
g.game.load(save, g.k); S = d.S;
check('a save keeps the weather, its wind and the day of the year', d.S.weather.kind === 'blizzard' && d.S.weather.amt > 0.5 && Math.abs(d.S.weather.dir - 1.25) < 0.01 && d.S.weather.wind > 0.4 && d.S.day === 22 && d.seasonNow().name === 'Winter', JSON.stringify([d.S.weather, d.S.day, d.seasonNow()?.name]));
check('…and the snow the weather made', Object.keys(d.S.snowed).length === Object.keys(save.snowed || {}).length && Object.keys(d.S.snowed).length >= snowy);
const old = JSON.parse(JSON.stringify(save)); delete old.weather; delete old.snowed; delete old.frozen;
g.game.load(old, g.k); S = d.S;
check('older saves without weather or snow still load', d.S.weather && d.S.weather.kind === 'clear' && typeof d.S.snowed === 'object');
g.game.load(save, g.k); S = d.S;
const S3 = d.S;
d.setWeather('clear', { now: true });
setRecipe({ seasons: { fixed: 'spring' } }); S3.recipe = S.recipe;
run(g, 90);
check('in spring the snow melts away', layers() === 0 && d.groundState().snowed === 0, `${layers()} layers, ${d.groundState().snowed} known`);

// ponds freeze in winter and thaw in spring
{
  const [px, py, pz] = flatSpot(d);
  levelGround(d, [px, py, pz], 12);
  const pond = [];
  const mid = [px + 6, py, pz];                       // a 9 x 9 pond: its middle 3 x 3 is more than 3 from the shore
  for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) { d.world.set(px + 6 + dx, py, pz + dz, B.water, 0); if (Math.max(Math.abs(dx), Math.abs(dz)) >= 2) pond.push([px + 6 + dx, py, pz + dz]); }
  run(g, 1);
  const s3 = d.S;
  s3.recipe = repairRecipe({ seasons: { fixed: 'winter' } }).recipe;
  d.setWeather('clear', { now: true });
  run(g, 1.2);
  let iced = 0;
  for (let t = 0; t < 300 && iced < pond.length; t += 5) { run(g, 5); iced = pond.filter(([x, y, z]) => d.world.get(x, y, z) === B.ice).length; }
  check('a still pond freezes over in winter', iced >= pond.length - 2, `${iced} of ${pond.length}: ${pond.filter(([x, y, z]) => d.world.get(x, y, z) !== B.ice).map(([x, y, z]) => `${x - px},${z - pz} ${d.world.get(x, y, z)}/${d.world.getMeta(x, y, z)} above ${d.world.get(x, y + 1, z)} sky ${d.world.light(x, y + 1, z).sky}`).join('; ')}`);
  check('…round its shore, not out in the middle of the water (lakes and the sea stay open)', d.world.get(...mid) === B.water);
  s3.recipe = repairRecipe({ seasons: { fixed: 'summer' } }).recipe;
  run(g, 1.2);
  let water = 0;
  for (let t = 0; t < 120 && water < pond.length; t += 5) { run(g, 5); water = pond.filter(([x, y, z]) => d.world.get(x, y, z) === B.water).length; }
  check('…and thaws in the warmth', water === pond.length && pond.every(([x, y, z]) => !d.S.frozen[`${x},${y},${z}`]), `${water} of ${pond.length}`);
}
d.S.recipe = noRecipe;

// ---------------------------------------------------------------- repair: junk weather and seasons
const junk = [
  { weather: { wind: 'gale', climate: 'arctic', frequency: { snow: 'lots', rain: 'none', thunder: 2, sunny: 9, junk: 1 }, biomes: { desert: 'rainy', nowhere: 'cold' }, foo: 1 } },
  { weather: 'stormy', seasons: 'always winter' }, { seasons: false }, { seasons: { length: -4, fixed: 'fall', start: 7, winterCrops: 9, on: 'yes' } },
  { weather: 7, seasons: [1, 2] }, { weather: { frequency: 'often' } }, { seasons: { length: 1000 } },
];
const fixed = junk.map((j) => repairRecipe(j));
const errs = (r) => { const w = r.weather, s = r.seasons; return !(w && typeof w.wind === 'number' && w.wind >= 0 && w.wind <= 3 && RECIPE_SCHEMA.properties.weather.properties.climate.enum.includes(w.climate) && Object.values(w.frequency).every((v) => v >= 0 && v <= 3) && s && typeof s.on === 'boolean' && s.length >= 1 && s.length <= 56 && Number.isInteger(s.length) && (s.fixed === null || ['spring', 'summer', 'autumn', 'winter'].includes(s.fixed)) && s.winterCrops >= 0 && s.winterCrops <= 1); };
check('repairRecipe mends junk weather and seasons into valid ones', fixed.every((f) => !errs(f.recipe)), fixed.filter((f) => errs(f.recipe)).map((f) => JSON.stringify([f.recipe.weather, f.recipe.seasons])).join(' / '));
const [a0, a1, a2, a3] = fixed.map((f) => f.recipe);
check('…understanding the words: a gale, arctic, lots of snow, none of the rain, thunder, sunny', a0.weather.wind === 3 && a0.weather.climate === 'cold' && a0.weather.frequency.snow > 1 && a0.weather.frequency.rain === 0 && a0.weather.frequency.storm === 2 && a0.weather.frequency.clear === 3 && a0.weather.biomes.desert === 'wet' && !('nowhere' in a0.weather.biomes), JSON.stringify(a0.weather));
check('…"stormy", "always winter", seasons off, "fall"', a1.weather.climate === 'stormy' && a1.seasons.fixed === 'winter' && a2.seasons.on === false && a3.seasons.fixed === 'autumn' && a3.seasons.on === true && a3.seasons.length === 1 && a3.seasons.winterCrops === 1, JSON.stringify([a1.seasons, a2.seasons, a3.seasons]));
check('…and says what it changed', fixed[0].notes.length >= 2 && fixed[3].notes.length >= 2);
check('a recipe without weather or seasons has the game as designed', JSON.stringify(repairRecipe({}).recipe.weather) === JSON.stringify({ frequency: {}, wind: 1, climate: 'normal', biomes: {} }) && repairRecipe({}).recipe.seasons.on === true && repairRecipe({}).recipe.seasons.length === 7);
const frozen = builtinRecipe('frozen'), cozy = builtinRecipe('cozy');
check('Frozen Isles is cold and windy; Cozy Village Life is calm', frozen.weather.climate === 'cold' && frozen.weather.wind >= 2 && cozy.weather.climate === 'calm' && cozy.weather.wind < 1);
check('the schema, the compact schema and the catalog have weather and seasons', !!RECIPE_SCHEMA.properties.weather && !!RECIPE_SCHEMA.properties.seasons && !!compactSchema().properties.weather && !!compactSchema().properties.seasons && /weather/.test(recipeCatalog()) && /seasons/.test(recipeCatalog({ compact: true })));

// the world maker: its schema and prompt know them, and still fit
const ws = worldSchema(), wm = worldMessages('A windy coast where it is always winter');
check('the world maker\'s schema has weather and seasons', !!ws.properties.weather?.properties?.climate && !!ws.properties.seasons?.properties?.fixed);
check('…its prompt names them, with an example', /weather: climate/.test(wm[0].content) && /seasons:/.test(wm[0].content) && !!WORLD_EXAMPLE.recipe.weather && !!WORLD_EXAMPLE2.recipe.seasons);
const wt = promptTokens(wm), st = promptTokens(storyMessages(builtinRecipe('frozen'), 'A windy coast'));
check(`…and both prompts still fit under ${PROMPT_BUDGET} tokens`, wt < PROMPT_BUDGET && st < PROMPT_BUDGET, `${wt}, ${st}`);
const near = closestRecipe('an endless winter on windy islands');
check('without the model, "endless winter" and "windy" are understood', near.recipe.seasons.fixed === 'winter' && near.recipe.weather.wind >= 2, JSON.stringify([near.key, near.recipe.weather, near.recipe.seasons]));

// ---------------------------------------------------------------- a guest gets the host's weather
{
  const host = await startCopy(5151), guest = await startCopy(6262);
  check('a guest joins', await joinCopies(host, guest));
  host.debug.setWeather('storm', { now: true }); host.debug.S.weather.dir = 2.5;
  const got = await until(host, guest, () => guest.debug.S.weather?.kind === 'storm', 6);
  check('the guest gets the host\'s weather', got && guest.debug.wetness() > 0.9, guest.debug.S.weather?.kind);
  check('…and its wind', Math.abs((guest.debug.S.weather.wind || 0) - host.debug.S.weather.wind) < 0.05 && Math.abs(guest.debug.S.weather.dir - host.debug.S.weather.dir) < 0.05);
  check('…and has the same season', guest.debug.seasonLabel() === host.debug.seasonLabel());
  const gk = guest.debug.S.weather.kind;
  guest.debug.S.weather.t = 0.01;
  await both(host, guest, 1);
  check('a guest\'s weather is the host\'s, never its own', guest.debug.S.weather.kind === host.debug.S.weather.kind && gk === 'storm');
  host.debug.setWeather('clear', { now: true });
  check('…and clears when the host\'s does', await until(host, guest, () => guest.debug.S.weather?.kind === 'clear', 6));
}

// an online server's host decides the weather by where its players are (none: it waits)
{
  const T = d.T, was = T.dedicated, others = S.others;
  T.dedicated = true;
  S.others = [];
  d.setWeather('clear', { now: true }); S.weather.t = 0.01;
  d.tickWeather(0.02);
  const waited = S.weather.kind === 'clear' && S.weather.t > 1;
  S.others = [{ x: S.player.x, y: S.player.y, z: S.player.z, dead: false }];
  S.recipe = repairRecipe({ weather: { frequency: { clear: 0, cloudy: 0, rain: 3, storm: 0, hail: 0, fog: 0, snow: 0, blizzard: 0, sandstorm: 0 } }, seasons: { fixed: 'summer' } }).recipe;
  S.weather.t = 0.01; d.tickWeather(0.02);
  check('an online server\'s host picks the weather where its players are', waited && ['rain', 'drizzle'].includes(S.weather.kind), S.weather.kind);
  T.dedicated = was; S.others = others; S.recipe = noRecipe;
}

done();
