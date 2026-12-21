// One input layer for every game. Touch controller, keyboard and real Bluetooth/USB
// controllers all feed the same named buttons, so a game never cares which is used.
//
//   input.held('a')      button is down this step
//   input.pressed('a')   went down since the last step (never missed, even for a quick tap)
//   input.released('a')  went up since the last step
//   input.anyPressed()   any button went down (title screens)
//   input.axis('lx')     analog stick -1..1 (lx, ly, rx, ry)
//   input.dir()          {x, y} from the d-pad, or the left stick when the d-pad is idle
//   input.look()         {x, y} camera movement this step, from the look pad ('fps' controller)
//                        or the mouse (desktop, games with mouseLook). 1 = a full look-pad width.
//                        A real controller's right stick stays in axis('rx'/'ry').
//   input.remap          { a: 'b', b: 'a' }: a button does another's job (Settings → Buttons;
//                        every source: touch, keyboard, controllers)
//   input.pointer()      the game screen itself is a touch screen too: {x, y, down, pressed,
//                        released} in game pixels for the first finger on it (or the mouse on a
//                        computer). pressed / released are for this step and never miss a quick tap.

// zl / zr are the triggers (controller), the look pad's hold / tap ('fps' controller) and the mouse buttons.
export const BUTTONS = ['up', 'down', 'left', 'right', 'a', 'b', 'x', 'y', 'l', 'r', 'zl', 'zr', 'start', 'select'];
const AXES = ['lx', 'ly', 'rx', 'ry'];

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  KeyZ: 'a', KeyJ: 'a', Space: 'a',
  KeyX: 'b', KeyK: 'b',
  KeyC: 'x', KeyU: 'x',
  KeyV: 'y', KeyI: 'y',
  KeyQ: 'l', KeyE: 'r',
  Enter: 'start',
  ShiftLeft: 'select', ShiftRight: 'select', Backspace: 'select',
};

// "Standard" Gamepad API mapping (Xbox / PlayStation / MFi controllers on iOS).
const PAD_BUTTONS = { 0: 'a', 1: 'b', 2: 'x', 3: 'y', 4: 'l', 5: 'r', 6: 'zl', 7: 'zr', 8: 'select', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const DEADZONE = 0.2;
const STICK_AS_DPAD = 0.5;

export class Input {
  constructor() {
    this.touch = new Set();          // held by the on-screen controller
    this.keys = new Set();           // held by the keyboard
    this.gamepad = new Set();        // held by a real controller
    this.touchAxes = { lx: 0, ly: 0, rx: 0, ry: 0 };
    this.padAxes = { lx: 0, ly: 0, rx: 0, ry: 0 };
    this.latched = new Set();        // went down since the last step (catches taps shorter than a frame)
    this.now = new Set();
    this.prev = new Set();
    this.axes = { lx: 0, ly: 0, rx: 0, ry: 0 };
    this.onSystem = null;            // kit hook: called with 'menu' for Escape / controller home
    this.lookAcc = { x: 0, y: 0 };   // look movement since the last step
    this.lookStep = { x: 0, y: 0 };
    this.enabled = true;
    this.remap = {};                 // physical button -> the button the game sees
    this.ptr = { x: 0, y: 0, down: false, id: null };      // live, from the kit's game-screen events
    this.ptrDownLatch = false; this.ptrUpLatch = false;
    this.ptrStep = { x: 0, y: 0, down: false, pressed: false, released: false };

    addEventListener('keydown', (e) => {
      if (e.code === 'Escape') { this.onSystem?.('menu'); return; }
      const b = KEYMAP[e.code];
      if (!b) return;
      e.preventDefault();
      if (!e.repeat) this.down('keys', b);
    });
    addEventListener('keyup', (e) => { const b = KEYMAP[e.code]; if (b) this.up('keys', b); });
    addEventListener('blur', () => { this.keys.clear(); this.touch.clear(); });
  }

  down(source, b) {
    if (!this[source].has(b)) { this[source].add(b); this.latched.add(this.map(b)); }
  }

  up(source, b) { this[source].delete(b); }
  map(b) { return this.remap[b] || b; }

  // Look pad / mouse movement, added up until the next step.
  addLook(dx, dy) { this.lookAcc.x += dx; this.lookAcc.y += dy; }

  // The game screen (kit.js feeds these, already in game pixels).
  pointerDown(id, x, y) {
    if (this.ptr.down) return;
    this.ptr = { x, y, down: true, id };
    this.ptrDownLatch = true;
  }
  pointerMove(id, x, y) { if (this.ptr.down && this.ptr.id === id) { this.ptr.x = x; this.ptr.y = y; } }
  pointerUp(id, x, y) {
    if (!this.ptr.down || this.ptr.id !== id) return;
    if (x != null) { this.ptr.x = x; this.ptr.y = y; }
    this.ptr.down = false; this.ptr.id = null;
    this.ptrUpLatch = true;
  }

  setTouchAxes(stick, x, y) {
    this.touchAxes[stick + 'x'] = x;
    this.touchAxes[stick + 'y'] = y;
  }

  pollGamepads() {
    this.gamepad.clear();
    this.padAxes = { lx: 0, ly: 0, rx: 0, ry: 0 };
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      gp.buttons.forEach((btn, i) => { if (btn.pressed && PAD_BUTTONS[i]) this.gamepad.add(PAD_BUTTONS[i]); });
      if (gp.buttons[16]?.pressed && !this.homeWasDown) this.onSystem?.('menu');
      this.homeWasDown = !!gp.buttons[16]?.pressed;
      AXES.forEach((name, i) => {
        const v = gp.axes[i] || 0;
        if (Math.abs(v) > Math.abs(this.padAxes[name])) this.padAxes[name] = Math.abs(v) < DEADZONE ? 0 : v;
      });
    }
  }

  // Called by the kit before each fixed update step.
  beginStep() {
    this.pollGamepads();
    for (const name of AXES) {
      const t = this.touchAxes[name], p = this.padAxes[name];
      this.axes[name] = Math.abs(t) > Math.abs(p) ? t : p;
    }
    this.lookStep = this.lookAcc;
    this.lookAcc = { x: 0, y: 0 };
    const p = this.ptr;
    this.ptrStep = { x: p.x, y: p.y, down: p.down || this.ptrDownLatch, pressed: this.ptrDownLatch, released: this.ptrUpLatch };
    this.ptrDownLatch = this.ptrUpLatch = false;
    this.now = new Set([...this.touch, ...this.keys, ...this.gamepad].map((b) => this.map(b)));
    // The left stick also drives the d-pad buttons, so d-pad games work with sticks.
    const { lx, ly } = this.axes;
    if (lx <= -STICK_AS_DPAD) this.now.add('left');
    if (lx >= STICK_AS_DPAD) this.now.add('right');
    if (ly <= -STICK_AS_DPAD) this.now.add('up');
    if (ly >= STICK_AS_DPAD) this.now.add('down');
    if (!this.enabled) this.now.clear();
  }

  // Called by the kit after each fixed update step.
  endStep() {
    this.prev = this.now;
    this.latched.clear();
  }

  held(b) { return this.now.has(b); }
  pressed(b) { return this.enabled && (this.latched.has(b) || (this.now.has(b) && !this.prev.has(b))); }
  released(b) { return this.prev.has(b) && !this.now.has(b); }
  anyPressed(list = BUTTONS) { return list.some((b) => this.pressed(b)); }
  axis(name) { return this.enabled ? this.axes[name] || 0 : 0; }
  look() { return this.enabled ? this.lookStep : { x: 0, y: 0 }; }
  pointer() { return this.enabled ? this.ptrStep : { x: this.ptr.x, y: this.ptr.y, down: false, pressed: false, released: false }; }

  dir() {
    const x = (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0);
    const y = (this.held('down') ? 1 : 0) - (this.held('up') ? 1 : 0);
    if (x || y) return { x, y };
    return { x: this.axis('lx'), y: this.axis('ly') };
  }

  // Drop everything held (used when a menu opens so buttons don't stick).
  reset() {
    this.touch.clear();
    this.keys.clear();
    this.latched.clear();
    this.touchAxes = { lx: 0, ly: 0, rx: 0, ry: 0 };
    this.lookAcc = { x: 0, y: 0 };
    this.lookStep = { x: 0, y: 0 };
    this.ptr = { ...this.ptr, down: false, id: null };
    this.ptrDownLatch = this.ptrUpLatch = false;
    this.ptrStep = { x: this.ptr.x, y: this.ptr.y, down: false, pressed: false, released: false };
  }
}
