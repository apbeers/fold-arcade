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
//                        With a mouse it also says { mouse: true, button: 0 left | 1 middle | 2 right, shift, ctrl }.
//   input.held('bag')    a game's own action (game.keys) works like a button: held, pressed, released
//   input.keyHeld(code), keyPressed(code)   a raw keyboard key by its KeyboardEvent.code ('KeyE',
//                        'ShiftLeft'), for what a binding can't say (Ctrl+Q, Enter in a menu)
//   input.wheel()        mouse wheel notches this step over the game (+ down / toward you, - up)
//   input.hover()        {x, y, over, shift, ctrl} the mouse over the game screen in game pixels, even
//                        with no button down (computers: tooltips, a held item following the mouse)
//
// Keyboard and mouse: every name a game reads (the kit's buttons, and the game's own actions from
// game.keys) has a list of keys. KEYS below are the kit's defaults; a game may change a button's
// keys and add actions (game.keys: { a: ['Space'], bag: { keys: ['KeyE'], label: 'Bag' } }); the
// player changes them in Settings (the kit's buttons, every game) or a game's Controls (that game).
// A kit button given only a label ({ b: { label: 'Brake' } }) keeps its keys and is named that way.
// Mouse buttons and the wheel are keys too: 'Mouse0' left, 'Mouse1' middle, 'Mouse2' right,
// 'WheelUp', 'WheelDown'. They reach the game while the mouse is captured (mouse look), and always
// for the wheel's notches (wheel()). Keys typed into a text box never do.

// zl / zr are the triggers (controller), the look pad's hold / tap ('fps' controller) and the mouse buttons.
import { buttonOf, familyOf } from './controller.js';
import { PLATFORM } from './vault.js';
import { makePrefs } from './prefs.js';

export const BUTTONS = ['up', 'down', 'left', 'right', 'a', 'b', 'x', 'y', 'l', 'r', 'zl', 'zr', 'start', 'select'];
const AXES = ['lx', 'ly', 'rx', 'ry'];

// The kit's keyboard and mouse defaults, per button.
export const KEYS = {
  up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  a: ['KeyZ', 'KeyJ', 'Space'], b: ['KeyX', 'KeyK'], x: ['KeyC', 'KeyU'], y: ['KeyV', 'KeyI'],
  l: ['KeyQ'], r: ['KeyE'], zl: ['Mouse2'], zr: ['Mouse0'],
  start: ['Enter'], select: ['ShiftLeft', 'ShiftRight', 'Backspace'],
};
// What each button is called in Controls and Settings when the game doesn't say.
export const BUTTON_NAMES = {
  up: 'Up', down: 'Down', left: 'Left', right: 'Right', a: 'A', b: 'B', x: 'X', y: 'Y', l: 'L', r: 'R',
  zl: 'ZL (trigger)', zr: 'ZR (trigger)', start: 'START', select: 'SELECT',
};
// Kept and synced for the player's computers and phones apart (prefs.js):
// { buttons: { a: [codes] }, games: { <id>: { name: [codes] } }, sens, invert, ui }
export function loadKeys() {
  const v = makePrefs(PLATFORM).get('keys', {});
  return v && typeof v === 'object' ? v : {};
}
export function saveKeys(v) { makePrefs(PLATFORM).set('keys', v); }

// A key's name for players: 'KeyE' -> 'E', 'Mouse0' -> 'Left click'.
const KEY_NAMES = {
  Space: 'Space', Enter: 'Enter', Escape: 'Esc', Backspace: 'Backspace', Tab: 'Tab', CapsLock: 'Caps Lock',
  ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Alt', AltRight: 'Right Alt',
  MetaLeft: 'Cmd', MetaRight: 'Right Cmd', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse back', Mouse4: 'Mouse forward',
  WheelUp: 'Wheel up', WheelDown: 'Wheel down', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';',
  Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`', Delete: 'Delete', Insert: 'Insert',
  Home: 'Home', End: 'End', PageUp: 'Page Up', PageDown: 'Page Down',
};
export function keyName(code) {
  if (!code) return '';
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad/.test(code)) return 'Num ' + code.slice(6);
  return code;
}
const MOUSE_CODES = /^(Mouse\d|Wheel(Up|Down))$/;
// A key typed into a text box (chat, a world's name) is the box's, never the game's.
// (a checkbox, slider or button is not a text box: keys still play)
const typing = (t) => !!t && (t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName || '') || (t.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|reset|color|file)$/i.test(t.type || '')));
// Browser shortcuts with Ctrl kept working even when the key is bound (reload, new tab, zoom, ...).
const CTRL_FREE = new Set(['KeyR', 'KeyT', 'KeyN', 'KeyW', 'KeyL', 'Tab', 'Minus', 'Equal', 'Digit0', 'F5']);

const DEADZONE = 0.2;
const STICK_AS_DPAD = 0.5;

export class Input {
  constructor() {
    this.touch = new Set();          // held by the on-screen controller
    this.keys = new Set();           // held by the keyboard
    this.gamepad = new Set();        // held by a real controller
    this.onPad = null;               // kit hook: a button of a real controller went down
    this.by = null;                  // what was used last: 'pad' (a real controller), 'keys', or null (touch, nothing yet)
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

    this.codes = new Set();          // keys (and captured mouse buttons) held, by code
    this.codeLatch = new Set();      // went down since the last step
    this.byCode = new Map();         // code -> the names it presses (setBindings)
    this.binds = {};                 // name -> [codes]
    this.labels = {};                // name -> what players call it (Controls)
    this.gameNames = [];             // the game's own actions, in its order
    this.wheelAcc = 0; this.wheelStep = 0;
    this.hov = { x: 0, y: 0, over: false };
    this.onKey = null;               // kit hook: a key down (before the game sees it); return true to keep it
    this.mouseSens = 1; this.mouseInvert = false;
    this.setBindings();

    addEventListener('keydown', (e) => {
      if (e.code === 'Escape') { this.onSystem?.('menu', 'escape'); return; }   // (from a text box too: it closes)
      if (typing(e.target)) return;   // typed into a text box: never the game's
      if (e.metaKey) return;          // Cmd shortcuts are the computer's
      if (this.onKey?.(e)) { e.preventDefault(); return; }
      // a focused button or link: Enter and Space press it (the kit's own menus), not the game
      if ((e.code === 'Enter' || e.code === 'Space') && /^(BUTTON|A|SUMMARY)$/.test(e.target?.tagName || '')) return;
      const bound = this.byCode.has(e.code);
      if (bound && !(e.ctrlKey && CTRL_FREE.has(e.code))) e.preventDefault();
      if (!e.repeat) this.pressCode(e.code);
    });
    addEventListener('keyup', (e) => this.releaseCode(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.touch.clear(); this.codes.clear(); });
  }

  // Which keys press which names: the kit's defaults, the game's (game.keys), and the player's own
  // (Settings for the kit's buttons, Controls for one game; KEYS_STORE). A key the game (or the player,
  // for this game) gave to a name is taken off every other name that only had it by default.
  setBindings(gameId = null, gameKeys = {}) {
    const stored = loadKeys(), lists = {}, gameLevel = new Set(), labels = {};
    const codesOf = (v) => (Array.isArray(v) ? v : Array.isArray(v?.keys) ? v.keys : []).filter((c) => typeof c === 'string');
    for (const b of BUTTONS) { lists[b] = [...KEYS[b]]; labels[b] = BUTTON_NAMES[b]; }
    for (const [b, v] of Object.entries(stored.buttons || {})) if (lists[b]) lists[b] = codesOf(v);
    this.gameNames = []; this.ownLabels = new Set();
    for (const [name, v] of Object.entries(gameKeys || {})) {
      if (v?.label) labels[name] = v.label;
      // a label alone ({ label: 'Brake' }) names a kit button for this game and keeps its keys
      if (BUTTONS.includes(name) && !Array.isArray(v) && !Array.isArray(v?.keys)) { this.ownLabels.add(name); continue; }
      lists[name] = codesOf(v); gameLevel.add(name);
      if (!BUTTONS.includes(name)) { this.gameNames.push(name); labels[name] ||= name; }
    }
    for (const [name, v] of Object.entries((gameId && stored.games?.[gameId]) || {})) if (lists[name]) { lists[name] = codesOf(v); gameLevel.add(name); }
    const claimed = new Set([...gameLevel].flatMap((n) => lists[n]));
    for (const n of Object.keys(lists)) if (!gameLevel.has(n)) lists[n] = lists[n].filter((c) => !claimed.has(c));
    this.gameId = gameId; this.gameKeys = gameKeys || {};
    this.binds = lists; this.labels = labels;
    this.byCode = new Map();
    for (const [n, codes] of Object.entries(lists)) for (const c of codes) this.byCode.set(c, [...(this.byCode.get(c) || []), n]);
    this.codes.clear();
  }

  // Change one name's keys and keep it on this device: for one game (gameId) or the kit's buttons
  // everywhere (null). codes null: back to the default. Recomputes the bindings.
  setKeys(gameId, name, codes) {
    const st = loadKeys(), scope = gameId ? ((st.games ||= {})[gameId] ||= {}) : (st.buttons ||= {});
    if (codes) scope[name] = [...codes]; else delete scope[name];
    saveKeys(st);
    this.setBindings(this.gameId, this.gameKeys);
  }
  resetKeys(gameId) {
    const st = loadKeys();
    if (gameId) delete st.games?.[gameId]; else delete st.buttons;
    saveKeys(st);
    this.setBindings(this.gameId, this.gameKeys);
  }
  keysOf(name) { return this.binds[name] || []; }

  pressCode(code) {
    if (this.codes.has(code)) return;
    this.codes.add(code); this.codeLatch.add(code); this.by = 'keys';
    for (const n of this.byCode.get(code) || []) this.latched.add(this.map(n));
  }
  releaseCode(code) { this.codes.delete(code); }
  // The wheel: notches this step for wheel(), and WheelUp / WheelDown as one-step presses when the
  // game gets mouse buttons (feed: true).
  addWheel(dy, feed) {
    const n = Math.sign(dy);
    if (!n) return;
    this.wheelAcc += n;
    if (feed) for (const name of this.byCode.get(n < 0 ? 'WheelUp' : 'WheelDown') || []) this.latched.add(this.map(name));
  }
  setHover(x, y, over, mods = {}) { this.hov = { x, y, over, shift: !!mods.shift, ctrl: !!mods.ctrl }; }
  // a mouse key (button or wheel)?
  static isMouse(code) { return MOUSE_CODES.test(code); }

  down(source, b) {
    if (!this[source].has(b)) { this[source].add(b); this.latched.add(this.map(b)); }
  }

  up(source, b) { this[source].delete(b); }
  map(b) { return this.remap[b] || b; }

  // Look pad / mouse movement, added up until the next step.
  addLook(dx, dy) { this.lookAcc.x += dx; this.lookAcc.y += dy; }
  // The captured mouse (pixels moved), with the player's speed and invert (Settings → Keyboard and mouse).
  addMouseLook(dx, dy) { this.addLook(dx / 700 * this.mouseSens, dy / 700 * this.mouseSens * (this.mouseInvert ? -1 : 1)); }

  // The game screen (desktop.js feeds these, already in game pixels).
  // info (computers): { mouse: true, button: 0 | 1 | 2, shift, ctrl }, kept in pointer() while it's down
  // primary: a first finger (or the mouse) arriving. If an older touch is still "down" because its release
  // never reached us (the page lost it as a menu opened), it is let go first, never left holding the pointer.
  pointerDown(id, x, y, info = null, primary = false) {
    if (this.ptr.down) { if (!primary || this.ptr.id === id) return; this.pointerUp(this.ptr.id); }
    this.ptr = { x, y, down: true, id, info };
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
    const held = this.gamepad;
    this.gamepad = new Set();
    this.padAxes = { lx: 0, ly: 0, rx: 0, ry: 0 };
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      const family = familyOf(gp.id);
      gp.buttons.forEach((btn, i) => { const b = btn.pressed && buttonOf(i, family); if (b) this.gamepad.add(b); });
      if (gp.buttons[16]?.pressed && !this.homeWasDown) this.onSystem?.('menu');
      this.homeWasDown = !!gp.buttons[16]?.pressed;
      AXES.forEach((name, i) => {
        const v = gp.axes[i] || 0;
        if (Math.abs(v) > Math.abs(this.padAxes[name])) this.padAxes[name] = Math.abs(v) < DEADZONE ? 0 : v;
      });
    }
    if (AXES.some((n) => Math.abs(this.padAxes[n]) > STICK_AS_DPAD)) this.by = 'pad';
    if ([...this.gamepad].some((b) => !held.has(b))) { this.by = 'pad'; this.onPad?.(); }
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
    this.ptrStep = { x: p.x, y: p.y, down: p.down || this.ptrDownLatch, pressed: this.ptrDownLatch, released: this.ptrUpLatch, ...(p.info || {}) };
    this.ptrDownLatch = this.ptrUpLatch = false;
    this.wheelStep = this.wheelAcc; this.wheelAcc = 0;
    this.codeStep = this.codeLatch; this.codeLatch = new Set();
    const fromCodes = [];
    for (const c of this.codes) for (const n of this.byCode.get(c) || []) fromCodes.push(n);
    this.now = new Set([...this.touch, ...this.keys, ...this.gamepad, ...fromCodes].map((b) => this.map(b)));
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
  keyHeld(code) { return this.enabled && this.codes.has(code); }
  keyPressed(code) { return this.enabled && !!this.codeStep?.has(code); }
  wheel() { return this.enabled ? this.wheelStep : 0; }
  hover() { return this.hov; }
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
    this.codes.clear();
    this.codeLatch.clear(); this.codeStep = new Set();
    this.wheelAcc = 0; this.wheelStep = 0;
    this.latched.clear();
    this.touchAxes = { lx: 0, ly: 0, rx: 0, ry: 0 };
    this.lookAcc = { x: 0, y: 0 };
    this.lookStep = { x: 0, y: 0 };
    this.ptr = { ...this.ptr, down: false, id: null };
    this.ptrDownLatch = this.ptrUpLatch = false;
    this.ptrStep = { x: this.ptr.x, y: this.ptr.y, down: false, pressed: false, released: false };
  }
}
