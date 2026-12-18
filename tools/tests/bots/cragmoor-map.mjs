// Cragmoor checks, in plain Node: the compass and the map: crafting them, holding them (the dial and the
// small map draw), opening the big map with X, zooming with A, closing with B or a tap outside, and vaults
// you've been near showing on it.
//
//   node tools/tests/bots/cragmoor-map.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { I, RECIPES } from '../../../games/cragmoor/defs.js';
import { startGame, run } from '../lib/cragmoor.mjs';

// a canvas that accepts anything and counts what's drawn
let drawn = 0, texts = [];
const ctx = new Proxy({}, { get: (o, p) => p in o ? o[p] : p === 'measureText' ? () => ({ width: 10 }) : (...a) => { drawn++; if (p === 'fillText') texts.push(a[0]); }, set: (o, p, v) => { o[p] = v; return true; } });
const draw = (g) => { drawn = 0; texts = []; g.game.draw(ctx, g.k); return drawn; };

const g = await startGame();
const d = g.debug, S = d.S, P = S.player;
d.setTime(0.3); S.timeLock = true;
run(g, 1);

check('a compass and a map can be made', [I.compass, I.map].every((id) => RECIPES.some((r) => r.out === id && r.at === 'bench')));
P.inv.fill(null); P.inv[0] = { id: I.compass, n: 1 }; P.inv[1] = { id: I.map, n: 1 }; P.hand = 0;
draw(g); const withCompass = texts.slice();
check('holding a compass shows a dial with the way home', withCompass.includes('N') && withCompass.some((t) => /^Home \d+/.test(t)));
P.hand = 1; draw(g);
check('holding a map shows a small map', texts.includes('X: open map'));
g.tap('x'); run(g, 0.1);
check('X opens the big map', !!S.mapView);
draw(g);
check('the big map draws the land around you', drawn > 75 * 75 && texts.some((t) => /A zoom/.test(t)));
g.tap('a'); run(g, 0.1);
check('A zooms out', S.mapView?.zoom === 2);
const x0 = P.x;
g.ctl.held = new Set(['up']); run(g, 0.5); g.ctl.held = new Set();
check('you stay put while the map is open', Math.abs(P.x - x0) < 0.3);
g.tap('b'); run(g, 0.1);
check('B closes it', !S.mapView);
g.tap('x'); run(g, 0.1);
P.hand = 0; run(g, 0.1);
check('putting the map away closes it', !S.mapView);
P.hand = 1; g.tap('x'); run(g, 0.1);
g.ctl.ptr = { x: 5, y: 120, down: true, pressed: true, released: false }; run(g, 1 / 60); g.ctl.ptr = null; run(g, 0.1);
check('a tap outside closes it', !S.mapView);

// vaults you pass near go on the map, and are saved
const v = d.nearestStructure('vault')[0];
Object.assign(P, { x: v.x + 8, z: v.z + 8, y: 90, flying: true });
run(g, 3);
check('a vault you pass near goes on the map', S.seenVaults.includes(v.key));
const saved = JSON.parse(JSON.stringify(g.game.save(g.k)));
g.game.load(saved, g.k);
check('and stays on it after a save', d.S.seenVaults.includes(v.key));
done();
