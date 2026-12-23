// Mud Monster physics bot. Drives every stage with a simple driver (full gas, keep the
// truck level with the ground ahead, back up when stuck) at several upgrade levels.
// Checks: nothing goes NaN, every stage can be finished, ramp coin arcs line up with
// real jumps, and the truck actually leaves the ground over bumps.
//
//   node games/trucks/tests/play.mjs

import { loadGame, check, done } from '../../../tools/tests/lib/kit-stub.mjs';

async function drive(stage, level, { flip = false, seconds = 120 } = {}) {
  const { game, debug, k, ctl, store, tap } = await loadGame('trucks');
  store.upgrades = { engine: level, tires: level, susp: level, air: level };
  store.unlocked = 4; store.stage = stage;
  game.init(k); tap('a');
  const s = debug.state, st = debug.stage, ys = st.ys;
  const airCoins = st.coins.map((c, i) => [c, i]).filter(([c]) => c.y < ys[Math.floor(c.x / 8)] - 40).map(([, i]) => i);
  let hops = 0, air = 0, maxAir = 0, wrecks = 0, nan = false, flips = 0;
  for (let f = 0; f < 60 * seconds; f++) {
    const T = s.truck;
    if (!Number.isFinite(T.x + T.y + T.a)) { nan = true; break; }
    const i = Math.min(ys.length - 2, Math.floor((T.x + 30) / 8));
    const slope = Math.atan2(ys[i + 1] - ys[i], 8), diff = Math.atan2(Math.sin(slope - T.a), Math.cos(slope - T.a));
    // Flip mode: spin back in the air until nearly round, then level out like normal driving.
    ctl.x = flip && T.air > 0.08 && Math.abs(T.airRot) < 5.2 ? -1 : Math.max(-1, Math.min(1, diff * 2.5 - T.w * 0.4));
    ctl.held = new Set([s.stuck > 2 ? 'b' : 'a']);
    game.update(1 / 60, k);
    if (!T.grounded) air += 1 / 60; else { if (air > 0.12) hops++; air = 0; }
    maxAir = Math.max(maxAir, T.air); flips = Math.max(flips, s.flips || 0);
    if (s.state === 'wrecked') { wrecks++; if (wrecks > 5) break; for (let j = 0; j < 40; j++) game.update(1 / 60, k); tap('a'); }
    if (s.state === 'finished') break;
  }
  return { state: s.state, time: s.time, nan, wrecks, hops, maxAir, flips, airCoins: airCoins.filter((i) => s.taken.includes(i)).length, airTotal: airCoins.length, name: debug.STAGES[stage].name };
}

for (const level of [0, 2, 5]) {
  for (let stage = 0; stage < 4; stage++) {
    const r = await drive(stage, level);
    check(`${r.name} finishes at upgrade level ${level}`, !r.nan && r.state === 'finished',
      `${r.state} in ${r.time.toFixed(1)} s, ${r.wrecks} wrecks, longest air ${r.maxAir.toFixed(2)} s, jump coins ${r.airCoins}/${r.airTotal}`);
    if (level === 2 && stage === 1) check('Big Air Canyon: most jump coins reachable at level 2', r.airCoins >= r.airTotal * 0.5, `${r.airCoins}/${r.airTotal}`);
    if (level === 0 && stage === 0) check('Dusty Hills: truck leaves the ground over bumps', r.hops >= 10, `${r.hops} hops`);
  }
}
const f = await drive(1, 2, { flip: true, seconds: 60 });
check('flips are scored', f.flips > 0 && !f.nan, `${f.flips} flips`);

// The menus by touch: taps on the game screen
{
  const { game, debug, k, ctl, store } = await loadGame('trucks');
  store.unlocked = 4; store.stage = 0; store.coins = 500;
  game.init(k);
  const tapAt = (x, y) => { ctl.ptr = { x, y, down: false, pressed: false, released: true }; game.update(1 / 60, k); ctl.ptr = null; game.update(1 / 60, k); };
  const s = debug.state;
  tapAt(300, 130);
  check('touch: a tap at the right edge picks the next stage', s.stageIndex === 1 && s.state === 'title');
  tapAt(160, 212);
  check('touch: the GARAGE button opens the garage', s.state === 'garage');
  check('the garage is a page on the kit menu', k.menu.open && k.menu.page().title === 'Garage' && k.menu.items().length === 4);
  // (the frame's own tap/click is a pick; the bot drives its model like a controller does)
  ctl.pressed = new Set(['down']); game.update(1 / 60, k); ctl.pressed = new Set(['down']); game.update(1 / 60, k); ctl.pressed = new Set();
  game.update(1 / 60, k);
  check('garage: down moves to an upgrade', s.garageIndex === 2 && !(s.up.susp > 0), `index ${s.garageIndex}`);
  k.menu.choose('SUSPENSION'); game.update(1 / 60, k);
  check('garage: picking it buys it', s.up.susp === 1 && s.wallet === 470, `suspension ${s.up.susp}, coins ${s.wallet}`);
  check('garage: the buy says so on the notice pill', k.notices.some((n) => /SUSPENSION level 1/.test(n[0])));
  k.menu.back(); game.update(1 / 60, k);
  check('garage: ✕ / B closes the garage', s.state === 'title' && !k.menu.open);
  tapAt(160, 120);
  check('touch: a tap in the middle drives', s.state === 'run' && s.stageIndex === 1);
}
// a save from before the wheels had their own motion converts and loads (every older version has a way up)
{
  const { game, k, debug, tap } = await loadGame('trucks');
  game.init(k); tap('a');
  const mine = JSON.parse(JSON.stringify(game.save(k)));
  const old = { ...mine, truck: { ...mine.truck } };
  delete old.truck.wheels;
  let d = old;
  for (let n = 2; n <= game.saveVersion; n++) d = game.saveMigrations[n](d);
  game.init(k); game.load(d, k);
  const T = debug.state.truck;
  check('a v1 save converts and loads with fresh wheels', Array.isArray(T.wheels) && T.wheels.length === 2 && Number.isFinite(T.wheels[0].d) && T.x === mine.truck.x);
}
done();
