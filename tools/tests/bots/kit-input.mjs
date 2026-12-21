// Contract of kit/input.js (k.input), in plain Node with a stand-in window: keys reach the game as named
// buttons; pressed() never misses a tap shorter than a step; held / released follow the steps; the left stick
// drives the d-pad buttons and dir(); a controller's sticks have a dead zone; remapping swaps a button's job
// for every source; disabled input reads as nothing; the game-screen pointer latches quick taps; reset() drops
// everything held. Fast (well under a second): run it for any change to kit/input.js.
//
//   node tools/tests/bots/kit-input.mjs

import { check, done } from '../lib/kit-stub.mjs';

const listeners = {};
globalThis.addEventListener = (type, fn) => { (listeners[type] ||= []).push(fn); };
let pads = [];
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true });
const key = (type, code, repeat = false) => { let prevented = false; for (const fn of listeners[type] || []) fn({ code, repeat, preventDefault: () => { prevented = true; } }); return prevented; };
const { Input } = await import('../../../kit/input.js');

const input = new Input();
const step = (fn = () => {}) => { input.beginStep(); const r = fn(); input.endStep(); return r; };

// ---- keyboard → buttons, held / pressed / released over steps
{
  const prevented = key('keydown', 'KeyZ');
  const first = step(() => [input.held('a'), input.pressed('a')]);
  const second = step(() => [input.held('a'), input.pressed('a')]);
  key('keyup', 'KeyZ');
  const third = step(() => [input.held('a'), input.released('a')]);
  check('a key held: held every step, pressed only the first, released once let go', first.join() === 'true,true' && second.join() === 'true,false' && third.join() === 'false,true',
    JSON.stringify({ first, second, third }));
  check('the kit takes the key from the page (no scrolling, no typing)', prevented);
  check('arrows and WASD are the d-pad, Enter is START', ['ArrowUp', 'KeyW', 'ArrowLeft', 'KeyD', 'Enter'].every((c, i) => {
    key('keydown', c); const ok = step(() => input.held(['up', 'up', 'left', 'right', 'start'][i])); key('keyup', c); step(); return ok;
  }));
  check('a key the kit does not use is left to the page', key('keydown', 'F12') === false);
}
// ---- a tap shorter than one step is never missed
{
  key('keydown', 'KeyX'); key('keyup', 'KeyX');
  const r = step(() => [input.pressed('b'), input.held('b')]);
  const after = step(() => input.pressed('b'));
  check('a tap between two steps still reads as pressed once', r[0] === true && r[1] === false && after === false, JSON.stringify(r));
  key('keydown', 'KeyX'); key('keydown', 'KeyX', true);
  step(); const rep = step(() => input.pressed('b')); key('keyup', 'KeyX'); step();
  check('key repeat does not press again', rep === false);
}
// ---- the left stick drives the d-pad and dir(); dead zone on controllers
{
  input.setTouchAxes('l', -0.8, 0.1);
  const r = step(() => [input.held('left'), input.held('up'), input.dir(), input.axis('lx')]);
  check('the left stick pushed far presses the d-pad button that way', r[0] === true && r[1] === false, JSON.stringify(r));
  check('dir() is the d-pad when held, else the stick', r[2].x === -1 && r[2].y === 0, JSON.stringify(r[2]));
  input.setTouchAxes('l', 0.3, 0.2);
  const soft = step(() => [input.dir(), input.held('right')]);
  check('a gentle push gives an analog dir() and no d-pad press', Math.abs(soft[0].x - 0.3) < 1e-9 && Math.abs(soft[0].y - 0.2) < 1e-9 && soft[1] === false, JSON.stringify(soft));
  input.setTouchAxes('l', 0, 0);
  pads = [{ buttons: [{ pressed: true }], axes: [0.1, -0.9, 0, 0] }];
  const pad = step(() => [input.held('a'), input.axis('lx'), input.axis('ly')]);
  pads = []; step();
  check('a controller: its A button, a stick inside the dead zone reads 0, outside it reads as is', pad[0] === true && pad[1] === 0 && pad[2] === -0.9, JSON.stringify(pad));
}
// ---- remapping, disabling, the pointer, reset
{
  input.remap = { a: 'b', b: 'a' };
  key('keydown', 'KeyZ');
  const r = step(() => [input.held('b'), input.held('a'), input.pressed('b')]);
  key('keyup', 'KeyZ'); step(); input.remap = {};
  check('remapped: the A key does B’s job (held and pressed)', r.join() === 'true,false,true', JSON.stringify(r));
  input.enabled = false; key('keydown', 'KeyZ');
  const off = step(() => [input.held('a'), input.pressed('a'), input.axis('lx')]);
  key('keyup', 'KeyZ'); input.enabled = true; step();
  check('disabled input (a menu is open) reads as nothing', off.join() === 'false,false,0', JSON.stringify(off));
  input.pointerDown(1, 100, 50); input.pointerUp(1, 102, 51);
  const p = step(() => input.pointer());
  const p2 = step(() => input.pointer());
  check('a quick tap on the game screen: pressed and released in one step, at its spot', p.pressed && p.released && p.down && p.x === 102 && p.y === 51 && !p2.pressed && !p2.down, JSON.stringify(p));
  input.pointerDown(1, 10, 10); input.pointerDown(2, 200, 200);
  const one = step(() => input.pointer());
  check('a second finger does not take the pointer over', one.x === 10 && one.y === 10 && one.down);
  key('keydown', 'KeyC'); input.addLook(0.5, 0);
  input.reset();
  const r2 = step(() => [input.held('x'), input.look().x, input.pointer().down]);
  check('reset() drops held buttons, look movement and the pointer', r2.join() === 'false,0,false', JSON.stringify(r2));
}
// ---- Escape asks for the menu instead of being a button
{
  let sys = null; input.onSystem = (s) => { sys = s; };
  key('keydown', 'Escape');
  check('Escape opens the kit’s menu', sys === 'menu');
}

done();
