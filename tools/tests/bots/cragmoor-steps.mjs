// Cragmoor checks, in plain Node: what you walk on is what you hear. Every block has a material, each material
// its own sound, louder sprinting and landing, softer sneaking; digging, breaking and placing match; friends and
// animals nearby are heard, further off not.
//
//   node tools/tests/bots/cragmoor-steps.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { B, BLOCKS } from '../../../games/cragmoor/defs.js';
import { startGame, run, flatSpot } from '../lib/cragmoor.mjs';

const g = await startGame();
const d = g.debug, S = d.S, P = S.player, w = d.world;
const { materialOf, groundAt } = await g.own('sounds.js');
d.setTime(0.3); S.timeLock = true; S.mobs = [];
let heard = [];
g.k.sound.noise = (o) => heard.push(['n', o.dur, o.vol, o.filter || 0]);
g.k.sound.tone = (o) => { if (o.type !== 'sine' || o.vol > 0.03) heard.push(['t', o.dur, o.vol, o.freq]); };      // (not the birds)
const loud = () => heard.reduce((s, h) => s + h[2], 0);
// what it is by its shape in time, whatever the pitch
const shape = () => [...new Set(heard.map((h) => `${h[0]}${h[1].toFixed(3)}`))].sort().join(' ');

// (no weather, nothing settled)
const bare = (lay = 0) => { S.weather = { kind: 'clear', t: 9999, amt: 0, hard: 0.5, lay, cold: lay }; };
bare();
const none = BLOCKS.filter((b) => b.id && !materialOf(b.id)).map((b) => b.key);
check('every block has a material', !none.length, none.join(' '));
const want = { turf: 'grass', ashleaves: 'grass', dirt: 'dirt', farmland: 'dirt', sand: 'sand', gravel: 'sand', sandstone: 'stone', brick: 'stone', ironore: 'stone', ashplanks: 'wood', plankslab: 'wood', chest: 'wood', snow: 'snow', snowturf: 'snow', wool_red: 'wool', carpet_blue: 'wool', ice: 'glass', water: 'water' };
const wrong = Object.entries(want).filter(([key, m]) => materialOf(B[key]) !== m).map(([key]) => `${key}: ${materialOf(B[key])}`);
check('blocks are the material they look like', !wrong.length, wrong.join(', '));

// a strip of each, walked along
const [x0, y0, z0] = flatSpot(d);
const top = y0 + 16;      // (over the trees, under where mountains keep their snow)
const walk = (id, { held = [], over = 0, lay = 0 } = {}) => {
  for (let z = -12; z <= 1; z++) for (let x = -1; x <= 1; x++) { w.set(x0 + x, top, z0 + z, id, 0); w.set(x0 + x, top + 1, z0 + z, over, 0); }
  S.mobs = [];
  Object.assign(P, { x: x0 + 0.5, y: top + 1.01, z: z0 + 0.5, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, fallPeak: null, stepDist: 0, hp: 20, food: 20 });
  run(g, 0.2); heard = []; bare(lay);
  g.ctl.y = -1; g.ctl.held = new Set(held); run(g, 1.2); g.ctl.y = 0; g.ctl.held = new Set();
  const out = { shape: shape(), loud: loud() };
  bare(); run(g, 0.3); bare();
  return out;
};
const by = {};
for (const [m, id, over] of [['grass', B.turf], ['dirt', B.dirt], ['sand', B.sand], ['stone', B.stone], ['wood', B.ashplanks], ['snow', B.snow], ['wool', B.wool_red]]) {
  if (id === B.sand) { for (let z = -12; z <= 1; z++) for (let x = -1; x <= 1; x++) w.set(x0 + x, top - 1, z0 + z, B.stone, 0); }
  by[m] = walk(id, { over: over || 0 });
}
check('walking on each material is heard', Object.values(by).every((r) => r.loud > 0), JSON.stringify(Object.fromEntries(Object.entries(by).map(([m, r]) => [m, +r.loud.toFixed(2)]))));
check('each sounds different', new Set(Object.values(by).map((r) => r.shape)).size === 7);
const carpet = walk(B.stone, { over: B.carpet_red });
check('a carpet on stone sounds like wool', carpet.shape === by.wool.shape, carpet.shape);
check('settled snow crunches, whatever is under it', walk(B.stone, { lay: 0.8 }).shape === by.snow.shape);
const wet = walk(B.stone, { over: B.water });
check('wading through shallow water splashes', groundAt(P.x, top + 1.01, P.z) === 'water' && wet.shape !== by.stone.shape && wet.loud > 0, wet.shape);
const walking = walk(B.stone).loud, sneak = walk(B.stone, { held: ['sneak'] }).loud, sprint = walk(B.stone, { held: ['sprint'] }).loud;
check('sprinting is louder, sneaking hardly heard', sprint > walking * 1.2 && sneak < walking * 0.3, `${sneak.toFixed(3)} ${walking.toFixed(3)} ${sprint.toFixed(3)}`);

// landing, breaking, placing
walk(B.turf); P.y = top + 3; P.vy = 0; heard = []; run(g, 1);
check('landing sounds like the ground', heard.length > 0 && heard.every((h) => h[0] === 'n'), shape());
const { snd } = await g.own('sounds.js');
const one = (fn) => { heard = []; fn(); return { shape: shape(), loud: loud() }; };
const step = one(() => snd.step(g.k, 'sand')), brk = one(() => snd.break(g.k, B.sand)), brkStone = one(() => snd.break(g.k, B.stone));
check('breaking is louder than stepping, and by material', brk.loud > step.loud * 1.5 && brk.shape !== brkStone.shape);
check('placing is by material too', one(() => snd.place(g.k, B.wool_red)).shape !== one(() => snd.place(g.k, B.stone)).shape);

// a cow close by, and one far off
const cowSteps = (off) => {
  walk(B.stone);
  const cow = d.spawnMob('cow', P.x + off, P.y, P.z); S.mobs = [cow];
  heard = []; const { othersSteps } = mod;
  w.set(Math.floor(cow.x), top, Math.floor(cow.z), B.stone, 0);
  for (let i = 0; i < 120; i++) { cow.vx = 1.5; cow.vz = 0; othersSteps(1 / 60, g.k); }
  S.mobs = [];
  return loud();
};
const mod = await g.own('sounds.js');
const near = cowSteps(1), far = cowSteps(14);
check('an animal’s steps are heard close by, softly, and not from afar', near > 0 && near < walking && far === 0, `${near.toFixed(3)} ${far}`);
done();
