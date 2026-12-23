// A real controller (Bluetooth or USB). In a game it is one more source of k.input (input.js), and a game does nothing
// for it. Here: what kind it is and what is printed on its buttons, the line over a game that says what they do, and
// the arcade's own pages (Home, Settings, Achievements) worked with it.
//
//   connected()              { name: 'Xbox controller', family } or null. (Safari only tells once a button was pressed)
//   familyOf(id)             'xbox' | 'playstation' | 'nintendo' | 'other', from what the browser calls it
//   buttonOf(i, family)      the kit's button for number i of it, or undefined
//   printed(button, family)  what the player sees on it: 'A', '✕', 'RT'
//   asPrinted(text)          'A pick' in the words of the one in use: '✕ pick'
//   padHint(input, game, family) -> 'Stick: move · A: Jump · ☰: menu'
//   mountPagePad({ onChange })   for a page: the stick or d-pad moves to what is next that way, A picks, B goes back
//                            (a page's a.back), X is a right click (a game's details), L and R scroll. What is open
//                            over the page (a fixed panel) has it to itself, and sees the arrows, Enter and Escape first.

import { setController } from './layout.js';

// The "standard" mapping of the Gamepad API goes by place: 0 is the lowest button. On a Nintendo controller that one says
// B, and the one to its right A: there the kit goes by what is printed, so "press A" in a game is the button that says A.
const BUTTONS = { 0: 'a', 1: 'b', 2: 'x', 3: 'y', 4: 'l', 5: 'r', 6: 'zl', 7: 'zr', 8: 'select', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const NINTENDO = { ...BUTTONS, 0: 'b', 1: 'a', 2: 'y', 3: 'x' };
const PRINTED = {
  xbox: { l: 'LB', r: 'RB', zl: 'LT', zr: 'RT', start: '☰', select: 'View' },
  playstation: { a: '✕', b: '○', x: '□', y: '△', l: 'L1', r: 'R1', zl: 'L2', zr: 'R2', start: 'Options', select: 'Create' },
  nintendo: { l: 'L', r: 'R', zl: 'ZL', zr: 'ZR', start: '+', select: '−' },
  other: { start: 'Start', select: 'Select' },
};
const NAMES = { xbox: 'Xbox controller', playstation: 'PlayStation controller', nintendo: 'Nintendo controller', other: 'Controller' };

export function familyOf(id = '') {
  if (/dualsense|dualshock|playstation|054c|^wireless controller/i.test(id)) return 'playstation';
  if (/joy-?con|nintendo|switch|057e|^pro controller/i.test(id)) return 'nintendo';
  if (/xbox|xinput|045e/i.test(id)) return 'xbox';
  return 'other';
}
export const pads = () => { try { return [...(navigator.getGamepads?.() || [])].filter(Boolean); } catch { return []; } };
export const buttonOf = (i, family) => (family === 'nintendo' ? NINTENDO : BUTTONS)[i];
export const printed = (b, family) => PRINTED[family]?.[b] || b.toUpperCase();
// 'A pick · B back' as it is on the controller in use: '✕ pick · ○ back'
export const asPrinted = (text) => { const c = connected(); return c ? text.replace(/\b(?:[ABXYLR]|START)\b/g, (b) => printed(b.toLowerCase(), c.family)) : text; };
export function connected() {
  const p = pads()[0];
  if (!p) return null;
  const family = familyOf(p.id);
  return { family, name: NAMES[family] };
}

// What the game calls its buttons: padLabels, or a label in its keys. Buttons that do the same share an entry.
export function padHint(input, game, family) {
  const label = (b) => String(game.keys?.[b]?.label || game.padLabels?.[b] || '').split(/ · | \(/)[0].replace(/ [◀▶]$|^[◀▶] /, '');
  const nice = (s) => (s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s), jobs = new Map();
  // (what the player moved to another button in Settings is told where it is now)
  const at = (b) => Object.keys(input.remap || {}).find((from) => input.remap[from] === b) || b;
  for (const b of ['a', 'b', 'x', 'y', 'l', 'r', 'zl', 'zr', 'select']) if (label(b)) jobs.set(nice(label(b)), [...(jobs.get(nice(label(b))) || []), printed(at(b), family)]);
  return [`Stick: ${(game.keys?.up?.label || 'move').toLowerCase()}`, ...[...jobs].map(([what, on]) => `${on.join(' / ')}: ${what}`), `${printed('start', family)}: menu`].join('   ·   ');
}

// ---------------------------------------------------------------- the arcade's pages
const AGAIN_MS = 400, EVERY_MS = 130, STICK = 0.5;
const PICKS = 'a[href], button, input, select, textarea, summary, .row.nav, [role=button]';
const TEXT = /^(text|search|email|url|number|password|)$/;
const isText = (e) => e?.tagName === 'TEXTAREA' || (e?.tagName === 'INPUT' && TEXT.test(e.getAttribute('type') || ''));

export function mountPagePad({ onChange = () => {} } = {}) {
  let at = null, left = null, before = null, dir = '', dirAt = 0, polling = false, line = null;
  // what shows for it: a switch or a radio button is its whole row
  const boxOf = (e) => { const row = !isText(e) && e.tagName === 'INPUT' && e.closest('label'); return row || e; };
  const seen = (e) => { const b = boxOf(e), r = b.getBoundingClientRect(); return !e.disabled && r.width > 0 && r.height > 0 && (b.checkVisibility?.({ visibilityProperty: true }) ?? true); };
  // a panel over the page has the controller to itself
  // (and what was marked on the page when it opened, `left`, is marked again when it closes)
  function over() {
    let top = null;
    for (let n = document.elementFromPoint(innerWidth / 2, innerHeight / 2); n && n !== document.body; n = n.parentElement) if (getComputedStyle(n).position === 'fixed') top = n;
    if (top && at && !top.contains(at)) left = at;
    return top;
  }
  const all = (scope) => [...(scope || document.body).querySelectorAll(PICKS)].filter(seen);
  function mark(e) {
    if (at) boxOf(at).classList.remove('pad-at');
    at = e;
    if (!e) return;
    boxOf(e).classList.add('pad-at');
    if (!isText(e)) e.focus({ preventScroll: true });
    boxOf(e).scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  // A page's own keys first (a menu, a question, a scanner): true when it was used there
  const key = (name) => { const on = document.activeElement || document.body; return !on.dispatchEvent(new KeyboardEvent('keydown', { key: name, code: name, bubbles: true, cancelable: true })); };
  const say = (e, ...types) => { for (const t of types) e.dispatchEvent(new Event(t, { bubbles: true })); };
  // Where we are: marked, or what has the focus. A page that drew itself again has the same thing under its id.
  function here(scope) {
    if (at && !at.isConnected) { const id = at.id; at = null; if (id) mark(document.getElementById(id)); }
    if (!scope && left) { const e = left; left = null; if (e.isConnected) mark(e); }
    const inside = (e) => e && e !== document.body && (scope || document.body).contains(e) && e.matches(PICKS) && seen(e);
    return inside(at) ? at : inside(document.activeElement) ? document.activeElement : null;
  }
  function move(name) {
    const scope = over(), d = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[name];
    if (scope && key(`Arrow${name[0].toUpperCase()}${name.slice(1)}`)) { mark(null); return; }
    const from = here(scope);
    if (from && d[0] && change(from, d[0])) return;
    const list = all(scope);
    if (!from) { mark(list.find((e) => e.matches('.game, .main')) || list.find((e) => boxOf(e).getBoundingClientRect().top >= 0) || list[0]); return; }
    const a = boxOf(from).getBoundingClientRect(), gap = (a0, a1, b0, b1) => Math.max(0, b0 - a1, a0 - b1);
    let best = null, least = Infinity;
    for (const e of list) {
      if (e === from) continue;
      const b = boxOf(e).getBoundingClientRect();
      const along = d[0] ? ((b.left + b.right) - (a.left + a.right)) / 2 * d[0] : ((b.top + b.bottom) - (a.top + a.bottom)) / 2 * d[1];
      const off = d[0] ? gap(a.top, a.bottom, b.top, b.bottom) : gap(a.left, a.right, b.left, b.right);
      if (along < 4 || (d[0] && off > 0)) continue;
      const mid = d[0] ? 0 : Math.abs(a.left - b.left) * 0.1, far = along + off * 0.3 + mid;      // (the next row even when it isn't straight on, and there what starts where this does)
      if (far < least) { least = far; best = e; }
    }
    if (best) mark(best);
    else if (d[1] && !scope) scrollBy({ top: d[1] * 200, behavior: 'smooth' });
  }
  // left and right on a slider or a list of choices change it
  function change(e, by) {
    if (e.type === 'range') { const was = e.value; if (by > 0) e.stepUp(); else e.stepDown(); if (e.value !== was) say(e, 'input', 'change'); return true; }
    if (e.tagName !== 'SELECT') return false;
    e.selectedIndex = (e.selectedIndex + by + e.options.length) % e.options.length;
    say(e, 'input', 'change');
    return true;
  }
  function pick() {
    const scope = over();
    if (scope && key('Enter')) return;
    const e = here(scope);
    if (!e) { move('down'); return; }
    if (e.tagName === 'SELECT') change(e, 1); else if (isText(e)) e.focus(); else e.click();
  }
  function back() {
    if (isText(document.activeElement)) { document.activeElement.blur(); return; }
    const scope = over();
    const used = key('Escape');
    if (scope) { mark(null); requestAnimationFrame(() => { if (!over()) here(null); }); return; }
    if (used) return;
    document.querySelector('a.back')?.click();
  }
  const does = { a: pick, b: back, x: () => { const e = here(over()); e?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); },
    l: () => scrollBy({ top: -innerHeight * 0.8, behavior: 'smooth' }), r: () => scrollBy({ top: innerHeight * 0.8, behavior: 'smooth' }) };

  function poll(now) {
    const list = pads();
    if (!list.length) { polling = false; return; }
    requestAnimationFrame(poll);
    const held = new Set();
    let ry = 0;
    for (const p of list) {
      const family = familyOf(p.id);
      p.buttons.forEach((b, i) => { const n = b.pressed && buttonOf(i, family); if (n) held.add(n); });
      const [x = 0, y = 0] = p.axes;
      if (Math.max(Math.abs(x), Math.abs(y)) > STICK) held.add(Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down');
      if (Math.abs(p.axes[3] || 0) > 0.2) ry = p.axes[3];
    }
    if (ry) scrollBy(0, ry * 18);
    const way = ['up', 'down', 'left', 'right'].find((n) => held.has(n)) || '';
    // (what is still held from the page before does nothing here)
    if (before) {
      for (const n of held) if (!before.has(n) && does[n]) does[n]();
      if (way && (way !== dir || now >= dirAt)) { move(way); dirAt = now + (way !== dir ? AGAIN_MS : EVERY_MS); }
    }
    dir = way; before = held;
  }
  function changed() {
    const c = connected();
    setController(!!c);
    if (!c) { mark(null); before = null; line?.remove(); line = null; } else {
      if (!line) { line = document.createElement('div'); line.className = 'pad-line'; line.setAttribute('aria-hidden', 'true'); document.body.append(line); }
      const on = (b) => printed(b, c.family);
      line.textContent = [`${on('a')} pick`, document.querySelector('a.back') ? `${on('b')} back` : `${on('x')} details`].join('  ·  ');
      if (!polling) { polling = true; requestAnimationFrame(poll); }
    }
    onChange(c);
  }
  addEventListener('gamepadconnected', changed);
  addEventListener('gamepaddisconnected', changed);
  addEventListener('pointerdown', () => { mark(null); left = null; }, true);
  changed();
}
