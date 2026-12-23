// __TITLE__: its rules, played in plain Node through a stand-in for the kit. Add a check for each rule you add.
//
//   node games/__ID__/tests/play.mjs

import { loadGame, check, done } from '../../../tools/tests/lib/kit-stub.mjs';

const { game, k, ctl, debug } = await loadGame('__ID__');
const step = (n) => { for (let i = 0; i < n; i++) game.update(1 / 60, k); };      // n steps of a 60th of a second
const s = () => debug.state;

game.init(k);
check('it starts on its title', s().state === 'title' && game.inMenu());
k.menu.choose('Play');
check('Play starts a game', s().state === 'play' && s().score === 0);

const x = s().x;
s().dots = [];
ctl.x = 1; step(30); ctl.x = 0;
check('the stick moves you', s().x > x + 50, `${x} to ${s().x}`);

s().dots = [{ x: s().x, y: s().y, kind: 'gold' }];
step(1);
check('a gold dot is worth 10 points', s().score === 10 && s().gold === 1, `${s().score}`);

const saved = JSON.parse(JSON.stringify(game.save(k)));
game.init(k); game.load(saved, k);
check('a save goes on where it was', s().state === 'play' && s().score === 10);

s().dots = [{ x: s().x, y: s().y, kind: 'red' }];
step(1);
check('a red dot ends the game', s().state === 'over' && game.save(k) === null);
done();
