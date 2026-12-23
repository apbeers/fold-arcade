// Contract of kit/input.js (k.input), in plain Node with a stand-in window: keys reach the game as named
// buttons; pressed() never misses a tap shorter than a step; held / released follow the steps; the left stick
// drives the d-pad buttons and dir(); a controller's sticks have a dead zone; remapping swaps a button's job
// for every source; disabled input reads as nothing; the game-screen pointer latches quick taps; reset() drops
// everything held; the key hint and Controls' rows name a game's buttons; a changed key (one game's, or the kit's
// for every game) is kept on this device and goes back with reset; mouse speed and Invert mouse (off at first). Fast (well under a second): run it for any change to kit/input.js.
//
//   node kit/tests/input.mjs

import { check, done } from '../../tools/tests/lib/kit-stub.mjs';

const listeners = {};
globalThis.addEventListener = (type, fn) => { (listeners[type] ||= []).push(fn); };
let pads = [];
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true });
const key = (type, code, repeat = false) => { let prevented = false; for (const fn of listeners[type] || []) fn({ code, repeat, preventDefault: () => { prevented = true; } }); return prevented; };
const { Input, KEYS, loadKeys } = await import('../input.js');
const { keyHint, rows } = await import('../controls.js');
const { familyOf, padHint } = await import('../controller.js');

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
// ---- real controllers: what is printed on them, and the line that says what they do
{
  const low = (id) => { pads = [{ id, buttons: [{ pressed: true }], axes: [0, 0, 0, 0] }]; const r = step(() => ['a', 'b'].filter((b) => input.held(b)).join()); pads = []; step(); return r; };
  const ids = { xbox: ['Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', 'Xbox Wireless Controller Extended Gamepad'], playstation: ['DualSense Wireless Controller Extended Gamepad', 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)'],
    nintendo: ['Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 'Joy-Con (L/R) Extended Gamepad'], other: ['8BitDo Zero', ''] };
  check('which kind a controller is', Object.entries(ids).every(([f, l]) => l.every((id) => familyOf(id) === f)), JSON.stringify(Object.values(ids).flat().map(familyOf)));
  check('A is the button that says A: the lowest one, on a Nintendo controller the one that says B there', low(ids.xbox[0]) === 'a' && low(ids.playstation[0]) === 'a' && low(ids.nintendo[0]) === 'b', `${low(ids.xbox[0])} ${low(ids.nintendo[0])}`);
  const game = { padLabels: { a: 'JUMP', b: 'BRAKE' }, keys: { up: { label: 'Drive' }, x: { label: 'Jump' } } };
  const hint = padHint(input, game, 'playstation');
  check('the line names its own buttons and what the game does with them', hint === 'Stick: drive   ·   ✕ / □: Jump   ·   ○: Brake   ·   Options: menu', hint);
  input.remap = { a: 'b', b: 'a' };
  check('…where the player moved them in Settings', padHint(input, { padLabels: { a: 'JUMP' } }, 'xbox').includes('B: Jump')); input.remap = {};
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
  // a touch whose release never arrived (a menu closed over it) never keeps the pointer: the next first finger takes over
  input.pointerDown(7, 20, 20, null, true); step(() => input.pointer());
  input.pointerDown(8, 90, 40, null, true);
  const fresh = step(() => input.pointer());
  check('a first finger arriving lets go of a stale touch', fresh.down && fresh.x === 90 && fresh.pressed, JSON.stringify(fresh));
  input.pointerDown(9, 5, 5, null, false);
  check('a second finger still does not take it', step(() => input.pointer()).x === 90);
  input.reset();
}
// ---- the keys a game and the player choose (Controls, Settings → Keyboard and mouse), kept on this device
{
  // a game names a kit button ({ a: { label: 'Start' } }): the kit's keys stay, the hint names it
  input.setBindings('dots', { a: { label: 'Start' } });
  const hint = keyHint(input, {});
  check('the key hint: WASD / arrows to move, the game\'s named button with its first key and Space, Esc', /^WASD \/ arrows: move/.test(hint) && /Z \/ Space: Start/.test(hint) && /Esc: menu$/.test(hint), hint);
  check('Controls lists the moves and the named button', rows(input, {}).some((r) => r.name === 'a' && r.label === 'Start') && rows(input, {}).filter((r) => r.move).length === 4);
  // Controls: this game's A becomes P, kept for this game only
  input.setKeys('dots', 'a', ['KeyP']);
  key('keydown', 'KeyP'); const p = step(() => input.pressed('a')); key('keyup', 'KeyP'); step();
  key('keydown', 'KeyZ'); const z = step(() => input.held('a')); key('keyup', 'KeyZ'); step();
  const kept = loadKeys().games?.dots?.a;
  const again = new Input(); again.setBindings('dots', { a: { label: 'Start' } });
  const other = new Input(); other.setBindings('menus', {});
  check('Controls: a game\'s A changed to P presses A, Z no longer does, kept on this device for that game only', p && !z && JSON.stringify(kept) === '["KeyP"]' && again.keysOf('a').join() === 'KeyP' && other.keysOf('a').includes('KeyZ'),
    JSON.stringify({ p, z, kept, again: again.keysOf('a'), other: other.keysOf('a') }));
  // Settings: the kit's B becomes N for every game; a game's own claim on a key takes it off the default
  input.setKeys(null, 'b', ['KeyN']);
  const b2 = new Input(); b2.setBindings('menus', { bag: { keys: ['KeyZ'], label: 'Bag' } });
  check('Settings: B changed to N for every game; a game\'s own action takes its key off the kit\'s default button', b2.keysOf('b').join() === 'KeyN' && b2.keysOf('bag').join() === 'KeyZ' && !b2.keysOf('a').includes('KeyZ'),
    JSON.stringify({ b: b2.keysOf('b'), a: b2.keysOf('a') }));
  input.resetKeys('dots'); input.resetKeys(null);
  check('…and both go back to the defaults', input.keysOf('a').includes('KeyZ') && input.keysOf('b').join() === KEYS.b.join() && !loadKeys().games?.dots && !loadKeys().buttons);
  input.setBindings();
}
// ---- the mouse: speed and Invert mouse (off at first)
{
  const look = (dx, dy) => { input.addMouseLook(dx, dy); return step(() => input.look()); };
  const plain = look(70, 70);
  check('a fresh device: mouse speed 1, Invert mouse off; moving the mouse down looks down (+y)', input.mouseSens === 1 && input.mouseInvert === false && plain.x > 0 && plain.y > 0, JSON.stringify(plain));
  input.mouseInvert = true;
  const inv = look(70, 70);
  input.mouseSens = 2;
  const fast = look(70, 0);
  input.mouseInvert = false; input.mouseSens = 1;
  check('Invert mouse turns up and down the other way (not left and right); a faster speed turns further', inv.y === -plain.y && inv.x === plain.x && fast.x === plain.x * 2, JSON.stringify({ inv, fast }));
}
// ---- Escape asks for the menu instead of being a button
{
  let sys = null; input.onSystem = (s) => { sys = s; };
  key('keydown', 'Escape');
  check('Escape opens the kit’s menu', sys === 'menu');
}

done();
