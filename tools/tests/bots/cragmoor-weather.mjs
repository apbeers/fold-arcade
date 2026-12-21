// Cragmoor checks, in plain Node: weather (rain, thunderstorms, snow): it changes on its own, eases in and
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
check('clear skies turn to rain or a storm after a while', S.weather.kind === 'rain' || S.weather.kind === 'storm');
check('the rain starts gently', d.wetness() > 0 && d.wetness() < 0.2);
run(g, 30);
check('and builds up to full', d.wetness() > 0.99);
check('the screen gets overcast and it falls', d.weatherView().wet > 0.5 && d.weatherView().precip > 0.9);
check('rain lasts minutes, not forever', S.weather.t > 30 && S.weather.t < 400);
S.weather.t = 0.01;
run(g, 1);
check('then it clears again', S.weather.kind === 'clear');
run(g, 30);
check('and the clouds go', d.wetness() === 0);

// Creative's Weather option cycles clear -> rain -> storm, at once
d.setWeather('clear', { now: true });
d.cycleWeather(1);
check('Creative can make it rain right away', S.weather.kind === 'rain' && d.wetness() === 1);
d.cycleWeather(1);
check('and start a thunderstorm', S.weather.kind === 'storm');
let flashed = false;
for (let i = 0; i < 60 * 40 && !flashed; i++) { g.game.update(1 / 60, g.k); flashed = d.weatherView().flash > 0.5; }
check('a storm has lightning', flashed);
d.cycleWeather(1);
check('and back to clear', S.weather.kind === 'clear');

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
