// Shardfront: its rules and its two views, played in plain Node through a stand-in for the kit (no 3D).
//
//   node games/shardfront/tests/play.mjs

import { loadGame, check, done, cpuMs, fakeCtx } from '../../../tools/tests/lib/kit-stub.mjs';

const { game, k, ctl, debug, tap, own } = await loadGame('shardfront');
const sim = await own('sim.js'), map = await own('map.js');
const step = (n) => { for (let i = 0; i < n; i++) { game.update(1 / 60, k); k.time += 1 / 60; } };
const run = (S, secs, each) => { for (let i = 0; i < secs * 60 && !S.over; i++) { each?.(S, i); sim.step(S, 1 / 60); } };
const s = () => debug.state;
const alone = (...us) => { const S = sim.newBattle(); S.units = []; S.help = S.wave = 1e9; return [S, ...us.map(([kind, x, z]) => sim.spawn(S, kind, x, z))]; };

// ---------------------------------------------------------------- the land
check('the map is the same turned round', map.ROCKS.every((o) => map.ROCKS.some((p) => Math.hypot(p.x + o.x, p.z + o.z) < 0.01 && p.r === o.r)));
check('every nest can be walked to', sim.NESTS.every((n) => map.reachable(map.PAD.x, map.PAD.z, n.x, n.z)));

// ---------------------------------------------------------------- orders
{
  const [S, a, b, c] = alone(['rifle', -46, 0], ['rifle', -44, 3], ['buggy', -48, 3]);
  sim.spawn(S, 'nest', 56, 40, { hatch: 1e9 });
  sim.orders.go(S, { ids: [a.id, b.id, c.id], x: 20, z: -10 });
  let inRock = false;
  run(S, 25, () => { for (const u of [a, b, c]) if (map.ROCKS.some((o) => Math.hypot(o.x - u.x, o.z - u.z) < o.r)) inRock = true; });
  const far = [a, b, c].map((u) => Math.hypot(u.x - 20, u.z + 10));
  check('a group walks round the rocks to where it was sent', far.every((d) => d < 8) && !inRock, far.map((d) => d.toFixed(1)).join(', '));
  check('and nobody stands in anybody', Math.min(Math.hypot(a.x - b.x, a.z - b.z), Math.hypot(a.x - c.x, a.z - c.z), Math.hypot(b.x - c.x, b.z - c.z)) > 2);
}
{ // who beats whom, at the same worth of units
  const fight = (mine, foes) => { let won = 0; for (let i = 0; i < 9; i++) { const [S] = alone(...mine.map((kind, j) => [kind, -48, 24 + j * 4]), ...foes.map((kind, j) => [kind, -36, 24 + j * 4])); S.units.forEach((u) => { u.raid = 1; }); for (let n = 0; n < 60 * 60 && new Set(S.units.map((u) => u.side)).size > 1; n++) { sim.step(S, 1 / 60); S.over = null; } if (S.units[0]?.side === 0) won++; } return won; };
  const a = fight(['rifle', 'rifle'], ['lancer', 'lancer']), b = fight(['buggy', 'buggy'], ['skitter', 'skitter', 'skitter', 'skitter']), c = fight(['buggy'], ['lancer', 'lancer']);
  check('squads beat lancers, buggies beat skitters, lancers beat a buggy', a >= 6 && b >= 6 && c <= 3, `won ${a}, ${b}, ${c} of 9`);
}

// ---------------------------------------------------------------- in a unit
{
  const [S, u, foe] = alone(['rifle', -46, 0], ['lancer', -46, 12]);
  sim.orders.enter(S, { id: u.id, by: 'me' });
  const eye = { x: u.x, y: u.y + 1.72, z: u.z }, yaw = Math.PI / 2, mid = foe.y + 2.3;
  const at = sim.look(S, eye, yaw, Math.atan2(mid - eye.y, 12)), off = sim.look(S, eye, yaw + 0.08, Math.atan2(mid - eye.y, 12));
  check('aim finds the core, and beside it only the foe', at.id === foe.id && at.core && off.id === foe.id && !off.core);
  const hurt = (a) => { u.cool = 0; const hp = foe.hp; sim.orders.fire(S, { by: 'me', yaw: a, pitch: Math.atan2(mid - eye.y, 12), eye }); return hp - foe.hp; };
  const side = hurt(yaw + 0.08), core = hurt(yaw);
  check('a hit in the core does double', Math.abs(core - side * 2) < 0.01 && side > 0, `${side.toFixed(1)}, ${core.toFixed(1)}`);
  check('nothing is seen through a rock', sim.look(S, { x: -10, y: 1.7, z: 0 }, 0, 0).far < 9);
}
{
  const [S, u] = alone(['buggy', -46, 26]);
  sim.orders.enter(S, { id: u.id, by: 'me' });
  let top = 0, flew = false;
  for (let i = 0; i < 150; i++) { sim.drive(u, { x: 0, y: -1, yaw: -0.18, boost: true }, 1 / 60); top = Math.max(top, Math.hypot(u.vx, u.vz)); if (u.y > map.height(u.x, u.z) + 0.3) flew = true; }
  check('the buggy drives fast, and jumps off a mound', top > 16 && flew, `${top.toFixed(1)} m/s`);
  Object.assign(u, { x: -46, z: 12, y: map.height(-46, 12), a: 1.5, vx: 0, vz: 6, vy: 0 });
  const was = u.a;
  for (let i = 0; i < 60; i++) sim.drive(u, { x: 0, y: -1, yaw: was + 1.2 }, 1 / 60);
  check('it turns toward where you look', Math.abs(sim.wrap(u.a - was - 1.2)) < 0.3);
}

// ---------------------------------------------------------------- the game's own buttons
game.init(k);
check('it starts on its title', s().state === 'title' && game.inMenu() && game.save(k) === null);
k.menu.choose('New battle');
check('a battle starts, with six to command and three nests', s().state === 'play' && sim.mine(s().S).length === 6 && sim.nests(s().S).length === 3);
s().S.wave = 1e9;
const first = sim.mine(s().S)[0];
Object.assign(s().cam, { x: first.x, z: first.z });
tap('a');
check('A picks the squad in the middle', s().sel.size === 1 && s().sel.has(first.id));
const was = { x: first.x, z: first.z };
Object.assign(s().cam, { x: first.x + 14, z: first.z - 14 });
tap('x'); step(90);
check('X sends it there', Math.hypot(first.x - was.x, first.z - was.z) > 4);
tap('l');
check('L picks all of them', s().sel.size === sim.mine(s().S).length);
tap('b');
check('B lets them go', s().sel.size === 0);
Object.assign(s().cam, { x: first.x, z: first.z });
tap('a'); tap('y'); step(50);
check('Y jumps into it', s().in === first.id && first.by === 'me' && s().blend === 1 && k.achieved.has('jumpin'));
const at = { x: first.x, z: first.z };
ctl.y = -1; step(40); ctl.y = 0;
check('the stick walks', Math.hypot(first.x - at.x, first.z - at.z) > 3);
tap('x');
check('X calls those near to follow', s().S.units.some((u) => u.order?.do === 'follow' && u.order.who === first.id));
game.draw(fakeCtx(), k);
const mid = JSON.parse(JSON.stringify(game.save(k)));
tap('y'); step(50);
check('Y goes back up, over it', s().in === null && !first.by && s().blend === 0 && Math.hypot(s().cam.x - first.x, s().cam.z - first.z) < 1);
tap('y'); step(5);
first.hp = 0.01; s().S.units.find((u) => u.id === s().in).hp = 0; step(2);
check('going down puts you back up, and in again only after a moment', s().in === null && s().S.back > 3);

game.init(k); game.load(mid, k);
check('a battle left while in a unit goes on from above', s().state === 'play' && s().in === null && s().S.units.length === mid.S.units.length && s().S.units.every((u) => !u.by));
step(60);
game.init(k); game.load(mid, k, { opening: true });
check('opened again it asks on its title, and still has the battle', s().state === 'title' && game.save(k).S.units.length === mid.S.units.length);
k.menu.choose('Crowd test');
check('the crowd test has sixty, and leaves your battle alone', s().state === 'crowd' && s().S.units.length === 60 && game.save(k).S.mode === 'map');
step(20 * 60);
check('they stay sixty', s().S.units.length === 60);
step(5 * 60);
check('and it ends by itself with what it measured', s().state === 'over' && !!s().crowdSaid);

// ---------------------------------------------------------------- any buttons, in any order
{
  game.init(k); k.menu.choose('New battle');
  const ctx = fakeCtx(), B = ['a', 'b', 'x', 'y', 'l', 'r', 'zl', 'zr'];
  let bad = null, ins = 0, fights = 1;
  for (let i = 0; i < 180 * 60 && !bad; i++) {
    if (i % 15 === 0) { ctl.held = new Set([B[Math.floor(Math.random() * 8)]]); ctl.pressed = new Set(ctl.held); ctl.x = Math.random() * 2 - 1; ctl.y = Math.random() * 2 - 1; ctl.lookX = (Math.random() - 0.5) * 0.04; ctl.lookY = (Math.random() - 0.5) * 0.02; }
    game.update(1 / 60, k); k.time += 1 / 60; ctl.pressed = new Set();
    if (i % 10 === 0) game.draw(ctx, k);
    if (s().in != null) ins++;
    if (s().state === 'over') { k.menu.choose('Play again'); fights++; }
    if (s().S.units.some((u) => !Number.isFinite(u.x + u.y + u.z + u.a + u.hp)) || !Number.isFinite(s().cam.x + s().cam.z + s().yaw)) bad = `at step ${i}`;
  }
  Object.assign(ctl, { held: new Set(), x: 0, y: 0, lookX: 0, lookY: 0 });
  check('three minutes of random buttons break nothing', !bad && ins > 600, bad || `${Math.round(ins / 60)}s in units, ${fights} battles`);
}

// ---------------------------------------------------------------- a whole battle, played simply
{
  // squads keep together and go for the nests one by one: winnable from above alone, but not for free
  const play = () => { const S = sim.newBattle(); run(S, 900, (B, i) => { if (i % 120) return; const n = sim.nests(B)[0], us = sim.mine(B); if (n && us.length > 3) sim.orders.attack(B, { ids: us.filter((u) => u.order?.do !== 'attack').map((u) => u.id), foe: n.id }); }); return S; };
  const all = Array.from({ length: 5 }, play), won = all.filter((S) => S.over === 'won');
  check('a plain attack from above can win', won.length >= 2, all.map((S) => `${S.over} ${Math.round(S.t)}s, lost ${S.lost}`).join('; '));
  const idle = sim.newBattle(); run(idle, 900);
  check('doing nothing doesn\'t', idle.over !== 'won', `${idle.over} ${Math.round(idle.t)}s`);
}
{
  const S = sim.newBattle('crowd');
  run(S, 3);
  const t = cpuMs(); run(S, 10); const ms = (cpuMs() - t) / 600;
  check('sixty units cost little to think for', ms < 2.5, `${ms.toFixed(2)} ms a step`);
  check('no number is lost', S.units.every((u) => Number.isFinite(u.x + u.z + u.a + u.hp)));
}
{
  game.init(k); k.menu.choose('New battle');
  s().S.units = s().S.units.filter((u) => u.kind !== 'nest'); step(2);
  check('no nests left: won, and nothing left to go on with', s().state === 'over' && k.achieved.has('win') && game.save(k) === null);
}
done();
