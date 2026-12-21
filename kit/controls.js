// Controls (computers): the pause menu's list of every key and mouse button the game uses, and
// changing them. A row per name (the kit's buttons the game uses, then the game's own actions from
// game.keys): click it (or Enter) and press the new key or click a mouse button. Changes are this
// game's, kept on this device (input.setKeys); Settings → Keyboard and mouse changes the kit's
// buttons for every game. Mouse speed and invert are here too.
//
//   createControls({ parent, input, gameId, title, labels, area, onClose, onMouse, mouse, look, ui })
//     mouse: false hides mouse buttons and wheel (the game doesn't get them); look: false hides mouse speed;
//     ui: true shows Interface size (a wideView game: its HUD and menus smaller on a big screen; kept with
//     the keys as `ui`, 1 to 0.5, for every such game on this device; onMouse is called on a change)
//     .show() / .close(force) / .open / .key(e) (a key while open: true when used)
//   keySection(input, padLabels, mouse) -> { title, body }   the manual's "Keyboard and mouse" page
//   keyHint(input, padLabels, mouse) -> 'WASD / arrows: move · Space: Jump · … · Esc: menu'   the line over the game

import { BUTTONS, keyName, loadKeys, saveKeys } from './input.js';

const MOVE = ['up', 'down', 'left', 'right'];
const nice = (s) => s.charAt(0) + s.slice(1).toLowerCase();

// The names to list, with what players call them: movement, the buttons the game names (padLabels,
// game.keys) or that have keys, then the game's own actions.
// mouse: false for a game that never gets mouse buttons or the wheel (no mouseLook, no mouseButtons):
// those codes are left out of what's shown.
const MOUSE = /^(Mouse|Wheel)/;
const shown = (input, name, mouse) => input.keysOf(name).filter((c) => mouse !== false || !MOUSE.test(c));
export function rows(input, padLabels = {}, mouse = true) {
  const out = [];
  for (const b of BUTTONS) {
    const own = input.gameKeys?.[b]?.label || (padLabels?.[b] ? nice(padLabels[b]) : null);
    if (!own && !shown(input, b, mouse).length) continue;
    out.push({ name: b, label: own || input.labels[b] || b, move: MOVE.includes(b) });
  }
  for (const n of input.gameNames) out.push({ name: n, label: input.labels[n] || n });
  return out;
}

const keysText = (codes) => (codes.length ? codes.map(keyName).join(', ') : '(none)');

export function keySection(input, padLabels, mouse = true) {
  const list = rows(input, padLabels, mouse);
  const move = list.filter((r) => r.move).map((r) => shown(input, r.name, mouse).map(keyName)).flat();
  const lines = [`Move: ${move.join(', ')}.`];
  for (const r of list) if (!r.move && shown(input, r.name, mouse).length) lines.push(`${r.label}: ${keysText(shown(input, r.name, mouse))}.`);
  lines.push('Esc: pause menu (and lets go of the mouse). F11: full screen. F3: stats.',
    'Change any key in the pause menu → Controls (this game), or Settings → Keyboard and mouse (every game).');
  return { title: 'Keyboard and mouse', body: lines.join('\n') };
}

// The one-line key hint over the game on a computer (kit.js): moving, then the buttons the game names
// (padLabels, game.keys labels; their first words), each with its first key, then Esc. Kit buttons the game
// doesn't name are listed by their letters (A, B) only when the game names none.
export function keyHint(input, padLabels, mouse = true) {
  const list = rows(input, padLabels, mouse), out = [];
  const first = (r) => shown(input, r.name, mouse)[0];
  const move = list.filter((r) => r.move).map((r) => shown(input, r.name, mouse)).flat();
  const arrows = move.some((c) => /^Arrow/.test(c)), wasd = ['KeyW', 'KeyA', 'KeyS', 'KeyD'].every((c) => move.includes(c));
  if (move.length) out.push(`${wasd && arrows ? 'WASD / arrows' : wasd ? 'WASD' : arrows ? 'Arrows' : move.map(keyName).join(' ')}: ${(input.gameKeys?.up?.label || 'move').toLowerCase()}`);
  const short = (label) => String(label).split(/ · | \(/)[0].replace(/ [◀▶]$|^[◀▶] /, '');
  // in the order the game lists them (game.keys), then the rest
  const order = Object.keys(input.gameKeys || {}), rank = (r) => (order.includes(r.name) ? order.indexOf(r.name) : order.length);
  const named = list.filter((r) => !r.move && first(r) && (input.gameKeys?.[r.name]?.label || padLabels?.[r.name] || !BUTTONS.includes(r.name)));
  named.sort((a, b) => rank(a) - rank(b));
  const pick = named.length ? named : list.filter((r) => !r.move && first(r) && ['a', 'b', 'x', 'y'].includes(r.name));
  // a button's first key (and Space too where it has it); buttons with the same name share an entry (Q / E: Shield)
  const keyOf = (r) => { const c = shown(input, r.name, mouse); return [c[0], ...(c[0] !== 'Space' && c.includes('Space') ? ['Space'] : [])].map(keyName).join(' / '); };
  const merged = new Map();
  for (const r of pick) { const l = short(r.label); merged.set(l, merged.has(l) ? `${merged.get(l)} / ${keyOf(r)}` : keyOf(r)); }
  for (const [l, keys] of [...merged].slice(0, 7)) out.push(`${keys.replace('Wheel up / Wheel down', 'Wheel')}: ${l}`);
  if (!named.length && list.some((r) => r.name === 'start' && first(r))) out.push(`${keyName(first(list.find((r) => r.name === 'start')))}: START`);
  out.push('Esc: menu');
  return out.join('   ·   ');
}

function h(tag, attrs = {}, ...kids) { const n = document.createElement(tag); Object.assign(n, attrs); n.append(...kids); return n; }

export function createControls({ parent, input, gameId, title, labels = {}, area, onClose, onMouse, mouse = true, look = true, ui = false }) {
  const box = h('div', { id: 'fa-controls', hidden: true });
  parent.append(box);
  let list = [], sel = 0, listening = null, mouseAt = -1e9;
  box.addEventListener('contextmenu', (e) => e.preventDefault());
  box.addEventListener('mousedown', (e) => {
    if (!listening || !mouse) return;   // a game without the mouse: clicks don't assign (Esc cancels)
    e.preventDefault(); e.stopPropagation();
    mouseAt = performance.now();
    assign(`Mouse${e.button}`);
  });
  box.addEventListener('wheel', (e) => { if (listening && mouse && e.deltaY) { e.preventDefault(); assign(e.deltaY < 0 ? 'WheelUp' : 'WheelDown'); } }, { passive: false });

  function assign(code) {
    const name = listening;
    listening = null;
    if (code) {
      // a key does one job in this game: off whatever else had it
      for (const r of list) if (r.name !== name && input.keysOf(r.name).includes(code)) input.setKeys(gameId, r.name, input.keysOf(r.name).filter((c) => c !== code));
      input.setKeys(gameId, name, [code]);
    } else input.setKeys(gameId, name, []);
    render();
  }

  const scrollSel = () => box.querySelector('.fa-ctl-row.sel')?.scrollIntoView?.({ block: 'nearest' });
  function render() {
    list = rows(input, labels, mouse);
    sel = Math.max(0, Math.min(sel, list.length - 1));
    const r = area();
    Object.assign(box.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    box.innerHTML = '';
    const st = loadKeys();
    const close = h('button', { className: 'fa-ctl-close', textContent: '✕', title: 'Close (Esc)', onclick: () => api.close() });
    const table = h('div', { className: 'fa-ctl-list' });
    list.forEach((row, i) => {
      const b = h('button', { className: `fa-ctl-row${i === sel ? ' sel' : ''}${listening === row.name ? ' wait' : ''}` },
        h('span', { className: 'fa-ctl-name', textContent: row.label }),
        h('span', { className: 'fa-ctl-keys', textContent: listening === row.name ? 'Press a key or click…' : keysText(shown(input, row.name, mouse)) }));
      b.dataset.name = row.name;
      b.addEventListener('click', (e) => { if (listening || performance.now() - mouseAt < 500) return; e.stopPropagation(); sel = i; listening = row.name; render(); });
      b.addEventListener('pointerenter', () => { if (!listening && sel !== i) { sel = i; mark(); } });
      table.append(b);
    });
    const sens = h('input', { type: 'range', min: 1, max: 10, step: 1, value: +st.sens || 5, className: 'fa-ctl-sens' });
    sens.addEventListener('input', () => { const s = loadKeys(); s.sens = +sens.value; saveKeys(s); onMouse?.(); });
    const inv = h('input', { type: 'checkbox', checked: !!st.invert });
    inv.addEventListener('change', () => { const s = loadKeys(); s.invert = inv.checked; saveKeys(s); onMouse?.(); });
    const size = h('select', { className: 'fa-ctl-ui' }, ...[1, 0.85, 0.7, 0.55].map((v) => h('option', { value: v, textContent: `${Math.round(v * 100)}%`, selected: Math.abs((+st.ui || 1) - v) < 0.01 })));
    size.addEventListener('change', () => { const s = loadKeys(); s.ui = +size.value; saveKeys(s); onMouse?.(); });
    const mouseRow = h('div', { className: 'fa-ctl-mouse' }, h('label', {}, 'Mouse speed ', sens), h('label', {}, inv, ' Invert mouse'),
      ...(ui ? [h('label', {}, 'Interface size ', size)] : []));
    const reset = h('button', { textContent: 'Reset keys', onclick: () => { input.resetKeys(gameId); render(); } });
    box.append(close, h('div', { className: 'fa-ctl-title', textContent: `${title}: controls` }),
      h('div', { className: 'fa-ctl-help', textContent: listening ? (mouse ? 'Press the new key, or click a mouse button' : 'Press the new key') + ' · Backspace: no key · Esc: cancel' : 'Click a row (or Enter) to change its key' }),
      table, ...(look || ui ? [mouseRow] : []), h('div', { className: 'fa-ctl-bar' }, reset));
    scrollSel();
  }
  const mark = () => box.querySelectorAll('.fa-ctl-row').forEach((b, i) => b.classList.toggle('sel', i === sel));

  const api = {
    get open() { return !box.hidden; },
    get listening() { return listening; },
    show() { listening = null; sel = 0; box.hidden = false; render(); },
    close(force = false) {
      if (box.hidden) return;
      if (listening && !force) { listening = null; render(); return; }
      listening = null; box.hidden = true;
      if (!force) onClose?.();
    },
    // a key while it's open (the kit's keydown, before the game): true when used here
    key(e) {
      if (listening) {
        if (e.code === 'Backspace' || e.code === 'Delete') assign(null);
        else if (!/^(Meta|OS)/.test(e.code)) assign(e.code);
        return true;
      }
      if (e.code === 'ArrowDown' || (e.code === 'Tab' && !e.shiftKey)) { sel = (sel + 1) % list.length; mark(); scrollSel(); return true; }
      if (e.code === 'ArrowUp' || e.code === 'Tab') { sel = (sel + list.length - 1) % list.length; mark(); scrollSel(); return true; }
      if (e.code === 'Enter' || e.code === 'NumpadEnter') { listening = list[sel]?.name || null; render(); return true; }
      if (e.code === 'Backspace') { api.close(); return true; }
      return true;   // nothing reaches the game while Controls is open
    },
  };
  return api;
}
