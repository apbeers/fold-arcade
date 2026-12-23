// Continue (kit/continue.js): the game's words are kept, and shown only while there is something to go back to.
//
//   node kit/tests/continue.mjs

import { check, done } from '../../tools/tests/lib/kit-stub.mjs';
import { createContinue, continueOf, continueList, continueUrl } from '../continue.js';

// a vault with what continue.js asks of it
function fakeVault() {
  const m = new Map(), key = (...a) => a.join('/');
  let writes = 0;
  return {
    get: (s, st, k, d) => m.get(key(s, st, k)) ?? d, set: (s, st, k, val) => { writes++; m.set(key(s, st, k), val); },
    get writes() { return writes; },
    metas: [], sync: { meta: { all: async () => v.metas } }, store: () => ({ get: async () => 'data:pic' }),
  };
}
const v = fakeVault(), k = { worlds: { current: null } };
let says = { title: 'Level 3', line: '1,200 points' };
const c = createContinue({ id: 'g', game: { continue: () => says }, k, v });
const slot = (on) => v.set('g', 'stats', 'save', on ? { at: 1, v: 1 } : { cleared: true, at: 2 });

slot(true); c.saved(true);
check('what the game says is kept', continueOf('g', v)?.title === 'Level 3' && continueOf('g', v).line === '1,200 points', JSON.stringify(continueOf('g', v)));
const n = v.writes; c.saved(true);
check('the same words again are not written again', v.writes === n);
slot(false);
check('the save cleared (game over): nothing to continue', continueOf('g', v) === null);
slot(true); says = null; c.saved(false);
check('null: nothing to go on with', continueOf('g', v) === null);
says = { title: `  A very\nlong ${'x'.repeat(200)}` }; c.saved(true);
check('words are kept short, on one line, and a missing line is empty', continueOf('g', v).title.length === 48 && !/\n/.test(continueOf('g', v).title) && continueOf('g', v).line === '');

k.worlds.current = { id: 'w1' }; says = { title: 'Misty Heath', line: 'Day 3' }; c.saved(false); slot(false);
check('in a world: that world, whether or not there is a save to resume', continueOf('g', v)?.world === 'w1');
k.worlds.current = null; says = undefined; c.saved(false);
check('undefined (the game’s own title): what was said last stands', continueOf('g', v)?.world === 'w1');
check('…listed with the world’s picture', (await continueList(['none', 'g'], v)).map((x) => `${x.id} ${x.picture}`).join() === 'g data:pic');
v.metas = [['w:g/world.w1', { archived: true }]];
check('…and not once the world was deleted or left', (await continueList(['g'], v)).length === 0);

const quiet = createContinue({ id: 'plain', game: {}, k, v }); quiet.saved(true);
check('a game without the hook has none, and nothing is written', v.get('plain', 'stats', 'continue', null) === null && continueOf('plain', v) === null);
createContinue({ id: 'bad', game: { continue() { throw new Error('oops'); } }, k, v }).saved(true);
check('a hook that throws doesn’t stop the save', continueOf('bad', v) === null);
check('the link', continueUrl('g') === 'play.html?g=g&continue=1');
done();
