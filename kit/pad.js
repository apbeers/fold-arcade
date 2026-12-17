// On-screen controller. Draws a d-pad or analog stick on the left, face buttons on
// the right, and START / SELECT / menu buttons, then turns touches into Input buttons.
//
// Touch zones are much bigger than the drawn controls: anything in the left half
// goes to the d-pad/stick, anything in the right half goes to the nearest face
// button, and a thumb can slide between directions or buttons without lifting.

export const PAD_LAYOUTS = {
  'dpad-ab':    { left: 'dpad',  right: ['b', 'a'] },
  'dpad-abxy':  { left: 'dpad',  right: ['a', 'b', 'x', 'y'] },
  'dpad':       { left: 'dpad',  right: [] },
  'stick-ab':   { left: 'stick', right: ['b', 'a'] },
  'dual-stick': { left: 'stick', right: 'stick' },
};

const DIRS8 = [
  ['right'], ['right', 'down'], ['down'], ['down', 'left'],
  ['left'], ['left', 'up'], ['up'], ['up', 'right'],
];

export function createPad(root, input, { layout = 'dpad-ab', fourWay = false, onMenu } = {}) {
  const spec = PAD_LAYOUTS[layout] || PAD_LAYOUTS['dpad-ab'];
  root.innerHTML = '';
  root.classList.add('pad');

  const el = (cls, parent = root, text = '') => {
    const d = document.createElement('div');
    d.className = cls;
    if (text) d.textContent = text;
    parent.appendChild(d);
    return d;
  };

  // ----- build controls
  const sides = {};
  for (const side of ['left', 'right']) {
    const kind = spec[side];
    if (kind === 'dpad') {
      const d = el('pad-dpad');
      const arms = {};
      for (const dir of ['up', 'down', 'left', 'right']) arms[dir] = el(`pad-arm pad-arm-${dir}`, d);
      el('pad-dpad-hub', d);
      sides[side] = { kind, el: d, arms };
    } else if (kind === 'stick') {
      const base = el('pad-stick');
      const knob = el('pad-knob', base);
      sides[side] = { kind, el: base, knob, stick: side === 'left' ? 'l' : 'r' };
    } else if (Array.isArray(kind) && kind.length) {
      const cluster = el('pad-face');
      const buttons = kind.map((b) => ({ b, el: el(`pad-btn pad-btn-${b}`, cluster, b.toUpperCase()) }));
      sides[side] = { kind: 'face', el: cluster, buttons };
    }
  }
  const sys = {
    select: el('pad-sys pad-select', root, 'SELECT'),
    start: el('pad-sys pad-start', root, 'START'),
    menu: el('pad-sys pad-menu', root, '☰'),
  };

  // ----- geometry (filled in by layout())
  let geo = null;

  function place(node, cx, cy, w, h = w) {
    node.style.left = `${cx - w / 2}px`;
    node.style.top = `${cy - h / 2}px`;
    node.style.width = `${w}px`;
    node.style.height = `${h}px`;
  }

  function layoutPad(rect, mode) {
    root.style.left = `${rect.x}px`;
    root.style.top = `${rect.y}px`;
    root.style.width = `${rect.w}px`;
    root.style.height = `${rect.h}px`;
    root.dataset.mode = mode;
    const { w, h } = rect;
    const inset = rect.inset || { top: 0, right: 0, bottom: 0, left: 0 };

    let size, centers, sysPos, zoneSplit;
    if (mode === 'overlay') {
      size = Math.min(h * 0.36, w * 0.2);
      const cy = h - inset.bottom - size * 0.72;
      centers = { left: [inset.left + size * 0.72, cy], right: [w - inset.right - size * 0.72, cy] };
      sysPos = {
        select: [w / 2 - 44, h - inset.bottom - 20],
        start: [w / 2 + 44, h - inset.bottom - 20],
        menu: [w - inset.right - 26, inset.top + 26],
      };
      zoneSplit = [w * 0.4, w * 0.6];
    } else {
      // Work inside the safe area; the background still fills the whole rect.
      const ux = inset.left, uw = w - inset.left - inset.right, uh = h - inset.bottom;
      // The whole bottom half of the Duo is the controller: big controls, centred a little
      // low where thumbs rest, SELECT / START under them and the menu button above.
      size = Math.min(uh * 0.6, uw * 0.4);
      const cy = uh * 0.53;
      centers = { left: [ux + uw * 0.25, cy], right: [ux + uw * 0.75, cy] };
      const sy = Math.min(uh - 20, cy + size / 2 + 34);
      const mx = ux + uw / 2;
      sysPos = { select: [mx - 46, sy], start: [mx + 46, sy], menu: [mx, Math.max(24, cy - size / 2 - 6)] };
      zoneSplit = [mx, mx];
    }

    geo = { size, centers, zoneSplit, buttons: [] };

    for (const side of ['left', 'right']) {
      const s = sides[side];
      if (!s) continue;
      const [cx, cy] = centers[side];
      if (s.kind === 'dpad' || s.kind === 'stick') {
        place(s.el, cx, cy, size * (s.kind === 'stick' ? 0.82 : 0.9));
        if (s.kind === 'stick') place(s.knob, (size * 0.82) / 2, (size * 0.82) / 2, size * 0.38);
      } else {
        place(s.el, cx, cy, size);
        const four = s.buttons.length === 4;
        const d = size * (four ? 0.36 : 0.42);
        const offsets = four
          ? { a: [0, 0.3], b: [0.3, 0], x: [-0.3, 0], y: [0, -0.3] }
          : { b: [-0.25, 0.13], a: [0.25, -0.13] };
        for (const btn of s.buttons) {
          const [ox, oy] = offsets[btn.b];
          place(btn.el, size / 2 + ox * size, size / 2 + oy * size, d);
          btn.el.style.fontSize = `${Math.round(d * 0.34)}px`;
          geo.buttons.push({ b: btn.b, x: cx + ox * size, y: cy + oy * size, r: d / 2 });
        }
      }
    }
    for (const [name, [x, y]] of Object.entries(sysPos)) {
      const sw = name === 'menu' ? 44 : 76, sh = name === 'menu' ? 44 : 30;
      place(sys[name], x, y, sw, sh);
    }
  }

  // ----- touch handling
  const pointers = new Map(); // id -> { control, side, buttons:Set }
  let heldTouch = new Set();

  function localPoint(e) {
    const r = root.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  function hitSys(x, y) {
    for (const [name, node] of Object.entries(sys)) {
      const l = parseFloat(node.style.left), t = parseFloat(node.style.top);
      const w = parseFloat(node.style.width), h = parseFloat(node.style.height);
      if (x >= l - 10 && x <= l + w + 10 && y >= t - 10 && y <= t + h + 10) return name;
    }
    return null;
  }

  function dpadButtons(side, x, y) {
    const [cx, cy] = geo.centers[side];
    const dx = x - cx, dy = y - cy;
    if (Math.hypot(dx, dy) < geo.size * 0.1) return new Set();
    let a = Math.atan2(dy, dx);
    if (fourWay) return new Set([DIRS8[(Math.round(a / (Math.PI / 2)) * 2 + 8) % 8][0]]);
    return new Set(DIRS8[(Math.round(a / (Math.PI / 4)) + 8) % 8]);
  }

  function stickMove(side, x, y) {
    const s = sides[side];
    const [cx, cy] = geo.centers[side];
    const max = geo.size * 0.3;
    let dx = x - cx, dy = y - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > max) { dx *= max / dist; dy *= max / dist; }
    const kr = geo.size * 0.82 / 2;
    place(s.knob, kr + dx, kr + dy, geo.size * 0.38);
    input.setTouchAxes(s.stick, dx / max, dy / max);
  }

  function stickRelease(side) {
    const s = sides[side];
    const kr = geo.size * 0.82 / 2;
    place(s.knob, kr, kr, geo.size * 0.38);
    input.setTouchAxes(s.stick, 0, 0);
  }

  function nearestFace(x, y) {
    let best = null, bestD = Infinity;
    for (const btn of geo.buttons) {
      const d = Math.hypot(x - btn.x, y - btn.y);
      if (d < bestD) { bestD = d; best = btn; }
    }
    return best && bestD < geo.size * 0.75 ? best.b : null;
  }

  function sideAt(x) {
    if (x < geo.zoneSplit[0]) return 'left';
    if (x >= geo.zoneSplit[1]) return 'right';
    return null;
  }

  function update(p, x, y) {
    if (p.control === 'dpad') p.buttons = dpadButtons(p.side, x, y);
    else if (p.control === 'stick') stickMove(p.side, x, y);
    else if (p.control === 'face') { const b = nearestFace(x, y); p.buttons = new Set(b ? [b] : []); }
  }

  function sync() {
    const next = new Set();
    for (const p of pointers.values()) for (const b of p.buttons) next.add(b);
    for (const b of next) if (!heldTouch.has(b)) input.down('touch', b);
    for (const b of heldTouch) if (!next.has(b)) input.up('touch', b);
    heldTouch = next;
    for (const s of Object.values(sides)) {
      if (s.kind === 'dpad') for (const [dir, arm] of Object.entries(s.arms)) arm.classList.toggle('on', next.has(dir));
      if (s.kind === 'face') for (const btn of s.buttons) btn.el.classList.toggle('on', next.has(btn.b));
    }
    sys.start.classList.toggle('on', next.has('start'));
    sys.select.classList.toggle('on', next.has('select'));
  }

  function onDown(e) {
    if (!geo) return;
    e.preventDefault();
    const [x, y] = localPoint(e);
    const sysHit = hitSys(x, y);
    let p;
    if (sysHit === 'menu') { sys.menu.classList.add('on'); p = { control: 'menu', buttons: new Set() }; }
    else if (sysHit) p = { control: 'sys', buttons: new Set([sysHit]) };
    else {
      const side = sideAt(x);
      const s = side && sides[side];
      if (!s) return;
      p = { control: s.kind, side, buttons: new Set() };
    }
    try { root.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    pointers.set(e.pointerId, p);
    update(p, x, y);
    sync();
  }

  function onMove(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    const [x, y] = localPoint(e);
    update(p, x, y);
    sync();
  }

  function onUp(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    if (p.control === 'stick') stickRelease(p.side);
    if (p.control === 'menu') {
      sys.menu.classList.remove('on');
      if (e.type === 'pointerup') onMenu?.();
    }
    sync();
  }

  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  // Cancelling the pointer event isn't enough on iOS: a held touch still brings up the
  // text-selection magnifier. Cancelling the touch itself stops it (pointer events still fire).
  root.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  root.addEventListener('touchend', (e) => e.preventDefault(), { passive: false });

  function releaseAll() {
    for (const [id, p] of pointers) { if (p.control === 'stick') stickRelease(p.side); pointers.delete(id); }
    sync();
  }

  return { layout: layoutPad, releaseAll };
}
