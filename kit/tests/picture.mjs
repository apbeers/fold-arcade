// kit/picture.js (k.picture): painted once, as sharp as the screen, and painted again only when the screen gets sharper.
// And kit/fx.js in a game that scrolls: sparks stay at their place in the world.
//
//   node kit/tests/picture.mjs

import { check, done } from '../../tools/tests/lib/kit-stub.mjs';
import { createPictures } from '../picture.js';
import { createFx } from '../fx.js';

let sharp = 2.09, painted = 0;
const picture = createPictures(() => sharp);
const get = (name = 'pad') => picture(name, 40, 30, () => { painted++; });
const first = get();
check('a picture has the pixels the screen shows', first.width === 120 && first.height === 90, `${first.width} × ${first.height}`);
check('painted once, however often it is asked for', get() === first && painted === 1);
check('another name is another picture', get('pad:brown') !== first && painted === 2);
sharp = 1; check('on a smaller screen the same one does', get() === first);
sharp = 4; check('on a sharper screen it is painted again', get().width === 160 && painted === 3);
sharp = 40; check('…but never without end', get().width === 240);

const fx = createFx(), at = [];
const ctx = { fillText: (t, x, y) => at.push([x, y]), fillRect() {} };
fx.text(500, 300, '+1');
fx.camera(400, 200); fx.draw(ctx);
fx.camera(420, 210); fx.draw(ctx);
fx.clear(); fx.text(50, 60, '+1'); fx.draw(ctx);
check('sparks stay in the world as the picture scrolls', `${at[0]}` === '100,100' && `${at[1]}` === '80,90', JSON.stringify(at));
check('…and without a camera they are on the screen', `${at[2]}` === '50,60');
done();
