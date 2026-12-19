// Cragmoor checks, in plain Node: the goals for new players: ticked off as you play, shown in the Guide and
// as a hint on the HUD, and saved with the world.
//
//   node tools/tests/bots/cragmoor-goals.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { B, I, toolId } from '../../../games/cragmoor/defs.js';
import { GOALS } from '../../../games/cragmoor/goals.js';
import { startGame, run, flatSpot } from '../lib/cragmoor.mjs';

let texts = [];
const ctx = new Proxy({}, { get: (o, p) => p in o ? o[p] : p === 'measureText' ? (s) => ({ width: String(s).length * 4 }) : (...a) => { if (p === 'fillText') texts.push(String(a[0])); }, set: (o, p, v) => { o[p] = v; return true; } });
const draw = (g) => { texts = []; g.game.draw(ctx, g.k); return texts; };

const g = await startGame();
const d = g.debug, S = d.S, P = S.player;
d.setTime(0.3); S.timeLock = true;
run(g, 1);
check('there are goals, from the first log to the Cragmaw', GOALS.length >= 12 && GOALS[0][0] === 'wood' && GOALS.at(-1)[0] === 'heart');
check('a new world starts with none done', Object.keys(S.goals || {}).length === 0);
check('goal hints are off in a new world', S.goalHints === false && !draw(g).some((t) => t.startsWith('Goal:')));
// Options → Goal hints turns them on for this world
d.openScreen(S, 'options'); g.game.update(1 / 60, g.k);
const hintRow = d.optionY('Goal hints');
g.ctl.ptr = { x: 150, y: hintRow, down: true, pressed: true, released: false }; g.game.update(1 / 60, g.k);
g.ctl.ptr = { x: 150, y: hintRow, down: false, pressed: false, released: true }; g.game.update(1 / 60, g.k);
g.ctl.ptr = null; g.tap('b');
check('Options → Goal hints turns them on for this world', hintRow != null && S.goalHints === true && S.opts.goalHints === undefined);
check('the HUD shows the first goal', draw(g).includes('Goal: Get wood'));

d.give(B.ashlog, 2); run(g, 1);
check('getting wood ticks off the first goal', S.goals.wood === 1);
check('with a message', S.toast?.text === 'Goal done: Get wood!');
check('and the hint moves on', draw(g).includes('Goal: Make planks'));
d.give(B.ashplanks, 4); d.give(toolId('pick', 1), 1); run(g, 1);
check('planks and a pickaxe count', S.goals.planks && S.goals.pick && !S.goals.bench);
// building: the workbench goal counts what you put down
const [x, y, z] = flatSpot(d, { clear: 8 });
d.give(B.workbench, 1);
P.hand = P.inv.findIndex((s) => s?.id === B.workbench);
d.place({ id: B.turf, x: x + 2, y, z, face: [0, 1, 0] }, g.k);
run(g, 1);
check('putting down a Workbench counts', S.goals.bench === 1);
// eating
P.food = 10; d.give(I.apple, 1); P.hand = P.inv.findIndex((s) => s?.id === I.apple);
g.ctl.held = new Set(['x']); g.tap('x'); run(g, 2); g.ctl.held = new Set();
check('eating counts', S.goals.eat === 1);

// the Guide's first topic lists them with ticks
g.tap('y'); for (let i = 0; i < 6 && S.ui?.screen !== 'guide'; i++) g.tap('r');
const shown = draw(g);
check('the Guide opens on Goals', S.ui?.screen === 'guide' && shown.includes('Goals'));
check('with ticks for the done ones', shown.some((t) => t.startsWith('✓ Get wood')) && shown.some((t) => t.startsWith('○')));
check('and the HUD hint hides while a menu is open', !shown.some((t) => t.startsWith('Goal:')));
for (let i = 0; i < 15; i++) { g.ctl.y = 1; g.game.update(1 / 60, g.k); g.ctl.y = 0; run(g, 0.1); }
draw(g);
check('the topic list scrolls to reach every topic', S.ui.cursor === 15 && texts.includes('▲'), `cursor ${S.ui.cursor}, ${texts.filter((t) => t.length < 3)}`);
g.tap('b');

// the hint can be turned off
S.goalHints = false;
check('Options can hide the goal hint', !draw(g).some((t) => t.startsWith('Goal:')));
S.goalHints = true;

// saved with the world
const saved = JSON.parse(JSON.stringify(g.game.save(g.k)));
g.game.load(saved, g.k);
check('goals are saved with the world', d.S.goals.wood && d.S.goals.bench && d.S.seen[B.ashlog]);
check('goal hints are saved with the world', saved.goalHints === true && d.S.goalHints === true);
delete saved.goals; delete saved.seen; delete saved.placedKinds; delete saved.goalHints;
g.game.load(saved, g.k);
check('older saves still load, with goal hints off', d.S.goals && Object.keys(d.S.goals).length === 0 && d.S.goalHints === false);
// creative has no goals
d.S.creative = true; run(g, 1);
check('Creative shows no goal hint', !draw(g).some((t) => t.startsWith('Goal:')));
done();
