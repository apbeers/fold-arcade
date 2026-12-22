// Cragmoor checks, in plain Node: weather (rain and snow, light to heavy, settled snow): it changes on its own, eases in and
// out, is saved with the world, speeds up crops, and Creative can pick it.
//
//   node tools/tests/bots/cragmoor-weather.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { startGame, run, flatSpot } from '../lib/cragmoor.mjs';

const g = await startGame();
const d = g.debug, S = d.S;
d.setTime(0.3); S.timeLock = true;
S.setMode('peaceful');        // monsters come out in storms: nobody here to fend them off for a minute

check('a new world starts with clear skies', S.weather && S.weather.kind === 'clear' && d.wetness() === 0);

// it changes on its own when its time runs out, and eases in rather than snapping
S.weather.t = 0.01;
run(g, 1);
check('clear skies turn to rain, a storm or snow after a while', ['rain', 'storm', 'snow'].includes(S.weather.kind));
check('it starts gently', S.weather.amt > 0 && S.weather.amt < 0.2);
run(g, 30);
check('and builds up to full', S.weather.amt > 0.99);
check('the screen gets overcast and it falls', d.weatherView().wet > 0.5 && d.weatherView().precip > 0.1);
check('rain lasts minutes, not forever', S.weather.t > 30 && S.weather.t < 400);
S.weather.t = 0.01;
run(g, 1);
check('then it clears again', S.weather.kind === 'clear');
run(g, 30);
check('and the clouds go', d.wetness() === 0);

// Creative's Weather option goes from light to heavy, of rain and of snow, at once
d.setWeather('clear', { now: true });
const row = () => d.optionRows().find((r) => r.label === 'Weather');
S.creative = true;
const names = [], views = [];
for (let i = 0; i < 7; i++) { names.push(row().value); views.push(d.weatherView()); row().change(1); }
S.creative = false;
check('Creative picks from clear, rain and snow, light to heavy', names.join() === 'Clear,Light rain,Rain,Thunderstorm,Light snow,Snow,Snowstorm' && S.weather.kind === 'clear', names.join());
const [, light, mid, storm] = views;
check('more falls the heavier it is', light.precip < mid.precip && mid.precip < storm.precip && light.wet < mid.wet && mid.wet <= storm.wet);
check('only a heavy storm turns the day dark', !light.dark && !mid.dark && storm.dark > 0.9);
d.setWeather('storm', { now: true });
let flashed = false;
for (let i = 0; i < 60 * 40 && !flashed; i++) { g.game.update(1 / 60, g.k); flashed = d.weatherView().flash > 0.5; }
check('a storm has lightning', flashed);
d.setWeather('rain', { now: true, hard: 0.6 }); run(g, 3);
flashed = false;
for (let i = 0; i < 60 * 30; i++) { g.game.update(1 / 60, g.k); flashed ||= d.weatherView().flash > 0.5; }
check('plain rain has none', !flashed);

// snow settles as it falls, and melts in the sun
{
  const { settle, newWeather, FROZEN, readWeather, wireWeather, weatherFromWire } = await import('../../../games/cragmoor/weather.js');
  const w = Object.assign(newWeather(), { kind: 'snow', amt: 1, hard: 1 });
  for (let i = 0; i < 90; i++) settle(w, 1, 1);
  check('a snowstorm covers the ground in a minute or so', w.lay > 0.5 && w.cold > FROZEN, w.lay.toFixed(2));
  const slow = Object.assign(newWeather(), { kind: 'snow', amt: 1, hard: 0.2 });
  for (let i = 0; i < 90; i++) settle(slow, 1, 1);
  check('light snow only dusts it', slow.lay > 0.05 && slow.lay < 0.2, slow.lay.toFixed(2));
  Object.assign(w, { kind: 'clear', amt: 0 });
  const was = w.lay;
  for (let i = 0; i < 200; i++) settle(w, 1, 0);
  check('it stays through the night', w.lay === was);
  for (let i = 0; i < 200; i++) settle(w, 1, 1);
  check('and melts in the sun', w.lay === 0);
  for (let i = 0; i < 2000; i++) settle(w, 1, 1);
  check('frozen land always has some', w.cold === FROZEN);
  const old = weatherFromWire(['storm', 1]);
  check('a host on an older version: a heavy storm, no settled snow', old.hard > 0.7 && old.lay === 0 && old.cold === FROZEN);
  const back = weatherFromWire(JSON.parse(JSON.stringify(wireWeather({ kind: 'snow', amt: 1, hard: 0.8, lay: 0.42, cold: 0.6 }))));
  check('friends get the strength and the snow with the weather', back.kind === 'snow' && back.hard === 0.8 && back.lay === 0.42 && back.cold === 0.6);
  const { F } = await import('../../../games/cragmoor/formats.js');
  const up = F.saveSteps[4]({ weather: { kind: 'storm', t: 50, amt: 1 }, seed: 1 });
  check('an older save\'s weather is converted', up.weather.hard === 0.9 && up.weather.lay === 0 && up.weather.t === 50 && !F.saveSteps[4]({ seed: 1 }).weather);
}

// where it lies
{
  const { climate, depthAt, snowMesh } = await import('../../../games/cragmoor/settle.js');
  const { buildRegion, computeLight } = await import('../../../games/cragmoor/mesh.js');
  const { B, SEA } = await import('../../../games/cragmoor/defs.js');
  check('hot land never has snow, frozen land and high mountains always, the rest while it lasts', climate(0.5, SEA + 5) === 0 && climate(-0.5, SEA + 5) === 1 && climate(0, SEA + 60) === 1 && climate(0, SEA + 5) === 0.5
    && depthAt(0.5, 0, 0.42) === 0 && depthAt(1, 0, 0.42) === 0.42 && depthAt(0.5, 0.7, 0.42) === 0.7 && depthAt(0, 1, 1) === 0);
  // a flat field of turf with a flower, a roof over part of it, a torch and a pond
  const flat = () => { const c = new Uint8Array(16 * 16 * 128); for (let i = 0; i < 256; i++) c[i + 40 * 256] = B.turf; return c; };
  const set = (c, x, y, z, id) => { c[x + z * 16 + y * 256] = id; };
  const seedAt = (() => { for (let s = 1; ; s++) if (climate(0, 40) === 0.5) return s; })();
  const mk = (edit) => { const cs = Array.from({ length: 9 }, flat); edit?.(cs[4]); const rb = buildRegion(cs), L = computeLight(rb); return snowMesh(rb, L.sky, L.blk, seedAt, 0, 0); };
  const area = (m) => { let a = 0; for (let i = 0; i < m.index.length; i += 6) { const p = [0, 1, 2].map((k) => m.index[i + k]); if (m.normal[p[0] * 3 + 1] !== 127) continue; const X = (q) => m.pos[q * 3] / 256, Z = (q) => m.pos[q * 3 + 2] / 256; a += Math.abs((X(p[1]) - X(p[0])) * (Z(p[2]) - Z(p[0])) - (X(p[2]) - X(p[0])) * (Z(p[1]) - Z(p[0]))); } return a; };
  const plain = mk();
  if (plain.most) {
    check('open ground is covered, in few faces', area(plain) === 256 && plain.index.length / 6 < 40, `${area(plain)}, ${plain.index.length / 6}`);
    check('a flower pokes up through it', area(mk((c) => set(c, 5, 41, 5, B.redbloom))) === 256);
    const pond = mk((c) => { for (let x = 4; x < 8; x++) set(c, x, 40, 5, B.water); });
    check('none on water', area(pond) === 252, area(pond));
    check('none round a torch', area(mk((c) => set(c, 8, 41, 8, B.torch))) < 250);
    const shed = mk((c) => { for (let x = 4; x < 8; x++) for (let z = 4; z < 8; z++) set(c, x, 44, z, B.ashplanks); });
    const low = [...shed.pos].filter((_, i) => i % 3 === 1 && shed.normal[i] === 127);
    check('a roof has it on top, the floor under it none', area(shed) === 256 && low.filter((y) => y === 45 * 256).length === 4, area(shed));
  } else check('the test\'s land can have snow', false);
}

// saved with the world
d.setWeather('storm', { now: true });
const saved = JSON.parse(JSON.stringify(g.game.save(g.k)));
d.setWeather('clear', { now: true });
g.game.load(saved, g.k);
check('the weather is saved with the world', d.S.weather.kind === 'storm' && d.wetness() === 1);
delete saved.weather;
g.game.load(saved, g.k);
check('older saves without weather still load', d.S.weather && d.S.weather.kind === 'clear');

// crops grow faster in the rain
const S2 = d.S;
S2.growers = { a: 100 }; d.setWeather('clear', { now: true });
run(g, 5);
const dry = 100 - S2.growers.a;
S2.growers = { a: 100 }; d.setWeather('rain', { now: true });
run(g, 5);
const wet = 100 - S2.growers.a;
check('crops grow faster in the rain', wet > dry * 1.4, `${dry.toFixed(2)} vs ${wet.toFixed(2)}`);

done();
