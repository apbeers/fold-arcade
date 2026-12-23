// On-screen controller. Draws a d-pad or analog stick on the left, face buttons on
// the right, and START / SELECT / menu buttons, then turns touches into Input buttons.
//
// Touch zones are much bigger than the drawn controls: anything in the left half
// goes to the d-pad/stick, anything in the right half goes to the nearest face
// button, and a thumb can slide between directions or buttons without lifting.
//
// 'fps' is for first-person 3D games: a move stick on the left; on the right a look
// pad (drag anywhere to turn the camera: input.look()) with A B X Y on it, and L / R
// shoulder buttons on the top corners. On the look pad, holding the thumb still holds
// ZR (keep holding while you drag to aim), and a quick tap presses ZL. A B X Y on the pad
// keep holding too when the thumb drags off them, and the drag turns the camera. Games can label
// the buttons with padLabels: { a: 'JUMP', ... }.
//
// 'frets' is for rhythm games played like a guitar: four coloured fret buttons in a row on the
// left (A B X Y, left to right: green, red, yellow, blue) for the fingers to hold, several at once
// for chords, and a strum zone on the right for the other thumb. Touching the strum zone strums,
// and so does every change of direction while the thumb swipes up and down on it: a strum is a
// quick press of 'up' (swiping up) or 'down' (touching down, or swiping down), like a guitar
// controller's strum bar, so keyboards (arrow keys) and controllers (d-pad) strum the same way.
// L / R sit in the top corners; padLabels names them.

export const PAD_LAYOUTS = {
  'dpad-ab':    { left: 'dpad',  right: ['b', 'a'] },
  'dpad-abxy':  { left: 'dpad',  right: ['a', 'b', 'x', 'y'] },
  'dpad':       { left: 'dpad',  right: [] },
  'stick-ab':   { left: 'stick', right: ['b', 'a'] },
  'dual-stick': { left: 'stick', right: 'stick' },
  'fps':        { left: 'stick', right: 'look', face: ['a', 'b', 'x', 'y'], shoulders: true },
  'stick-abxy': { left: 'stick', right: ['a', 'b', 'x', 'y'], shoulders: true },
  'stick-face': { left: 'stick', right: ['a', 'b', 'x', 'y'] },                      // stick-abxy without L and R
  'frets':      { left: 'frets', right: 'strum', frets: ['a', 'b', 'x', 'y'], shoulders: true },
};

// 'frets' controller
const STRUM_SWIPE = 14;       // px the thumb moves back the other way to strum again


// Look pad gestures.
const LOOK_HOLD_MS = 260;     // thumb still this long: hold ZR
const LOOK_TAP_MS = 230;      // released sooner than this without moving: tap ZL
const LOOK_SLOP = 10;         // px a thumb may wander and still count as still

const DIRS8 = [
  ['right'], ['right', 'down'], ['down'], ['down', 'left'],
  ['left'], ['left', 'up'], ['up'], ['up', 'right'],
];

// lefty: mirror it, stick or d-pad on the right and buttons on the left. remap: { a: 'b' } shows each
// button as the one it now acts as (input.remap does the rest).
export function createPad(root, input, { layout = 'dpad-ab', fourWay = false, onMenu, labels = {}, lefty = false, remap = {} } = {}) {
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
    } else if (kind === 'look') {
      const area = el('pad-look');
      el('pad-look-hint', area, 'drag to look');
      const cluster = el('pad-face');
      const buttons = (spec.face || []).map((b) => ({ b, el: faceButton(cluster, b) }));
      sides[side] = { kind: 'look', el: area, cluster, buttons };
    } else if (kind === 'frets') {
      const row = el('pad-frets');
      const buttons = spec.frets.map((b, i) => {
        const n = faceButton(row, b);
        n.style.background = `var(--fa-fret-${i})`;
        return { b, el: n };
      });
      sides[side] = { kind: 'frets', el: row, buttons };
    } else if (kind === 'strum') {
      const area = el('pad-look pad-strum');
      el('pad-look-hint', area, 'swipe to strum');
      const mark = el('pad-strum-mark', area, '⇅');
      Object.assign(mark.style, { position: 'absolute', inset: '0', display: 'grid', placeItems: 'center', fontSize: '64px', color: 'var(--fa-pad-mark)', pointerEvents: 'none' });
      sides[side] = { kind: 'strum', el: area };
    } else if (Array.isArray(kind) && kind.length) {
      const cluster = el('pad-face');
      const buttons = kind.map((b) => ({ b, el: faceButton(cluster, b) }));
      sides[side] = { kind: 'face', el: cluster, buttons };
    }
  }
  function faceButton(cluster, b) {
    const as = remap[b] || b;
    const n = el(`pad-btn pad-btn-${as}`, cluster, as.toUpperCase());
    if (labels[as]) el('pad-btn-label', n, labels[as]);
    return n;
  }
  const shoulders = spec.shoulders
    ? Object.fromEntries(['l', 'r'].map((b) => { const as = remap[b] || b; return [b, el('pad-sys pad-shoulder', root, labels[as] || as.toUpperCase())]; }))
    : {};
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

    if (spec.right === 'look') {
      // Move stick a little further left, look pad over the rest of the right half,
      // face buttons in its lower right corner where the thumb rests.
      const ux = inset.left, uw = w - inset.left - inset.right, uh = h - inset.bottom;
      const top = mode === 'overlay' ? h * 0.45 : 14;
      size = mode === 'overlay' ? size : Math.min(uh * 0.55, uw * 0.36);
      geo.size = size;
      centers.left = mode === 'overlay' ? centers.left : [ux + uw * 0.2, uh * 0.56];
      const lx = zoneSplit[1] + 6, lw = ux + uw - 8 - lx;
      geo.look = { x: lx, y: top, w: lw, h: uh - top - 8 };
      centers.right = [lx + lw * 0.64, top + (uh - top) * 0.62];
      if (mode !== 'overlay') {
        sysPos.select = [ux + uw * 0.2 - 46, uh - 22];
        sysPos.start = [ux + uw * 0.2 + 46, uh - 22];
        sysPos.menu = [ux + uw / 2, 26];
        sysPos.l = [ux + 64, 26];
        sysPos.r = [ux + uw - 64, 26];
      }
    }
    if (spec.left === 'frets') {
      // Frets in a row across the left ~58%, the strum zone filling the rest; L / R / menu along
      // the top, SELECT / START under the frets.
      const ux = inset.left, uw = w - inset.left - inset.right, uh = h - inset.bottom;
      const overlay = mode === 'overlay';
      const top = overlay ? h * 0.5 : 52, bottom = overlay ? uh - 8 : uh - 44;
      const fx0 = ux + 8, fx1 = ux + uw * (overlay ? 0.4 : 0.58);
      const step = (fx1 - fx0) / 4;
      const d = Math.min(step * 0.9, (bottom - top) * 0.8);
      const fy = (top + bottom) / 2 + (overlay ? 0 : 6);
      geo.fretRow = { x0: fx0, x1: fx1, step, y: fy, d };
      geo.size = d;
      const sx = fx1 + (overlay ? uw * 0.2 : 10);
      geo.strum = { x: sx, y: overlay ? top : 50, w: ux + uw - 8 - sx, h: (overlay ? uh - 8 : uh - 8) - (overlay ? top : 50) };
      zoneSplit = [fx1 + 4, fx1 + 4];
      geo.zoneSplit = zoneSplit;
      centers.left = [(fx0 + fx1) / 2, fy];
      centers.right = [geo.strum.x + geo.strum.w / 2, geo.strum.y + geo.strum.h / 2];
      if (!overlay) {
        sysPos.select = [(fx0 + fx1) / 2 - 46, uh - 22];
        sysPos.start = [(fx0 + fx1) / 2 + 46, uh - 22];
        sysPos.menu = [ux + uw / 2, 26];
        sysPos.l = [ux + 64, 26];
        sysPos.r = [ux + uw - 64, 26];
      }
    }
    // Left-handed: mirror the stick / d-pad, the buttons and the look pad (shoulders stay put)
    if (lefty) {
      const mx = ([x, y]) => [w - x, y];
      centers = { left: mx(centers.left), right: mx(centers.right) };
      geo.centers = centers;
      if (geo.look) geo.look = { ...geo.look, x: w - geo.look.x - geo.look.w };
      if (geo.strum) geo.strum = { ...geo.strum, x: w - geo.strum.x - geo.strum.w };
      const sm = (sysPos.select[0] + sysPos.start[0]) / 2, half = (sysPos.start[0] - sysPos.select[0]) / 2;
      sysPos.select = [w - sm - half, sysPos.select[1]];
      sysPos.start = [w - sm + half, sysPos.start[1]];
    }
    geo.lefty = lefty; geo.w = w;
    // shoulder buttons on other layouts: the top corners of the controller
    if (shoulders.l && !sysPos.l) {
      const ux = inset.left, uw = w - inset.left - inset.right;
      sysPos.l = [ux + 64, mode === 'overlay' ? inset.top + 26 : 26];
      sysPos.r = [ux + uw - 64, mode === 'overlay' ? inset.top + 26 : 26];
    }

    for (const side of ['left', 'right']) {
      const s = sides[side];
      if (!s) continue;
      const [cx, cy] = centers[side];
      if (s.kind === 'frets') {
        const f = geo.fretRow;
        s.el.style.left = s.el.style.top = '0px';
        s.buttons.forEach((btn, i) => {
          let x = f.x0 + f.step * (i + 0.5);
          if (lefty) x = w - (f.x1 - (x - f.x0));   // mirrored side, same green-to-blue order
          place(btn.el, x, f.y, f.d);
          btn.el.style.fontSize = `${Math.round(f.d * 0.3)}px`;
          geo.buttons.push({ b: btn.b, x, y: f.y, r: f.d / 2 });
        });
      } else if (s.kind === 'strum') {
        const a = geo.strum;
        Object.assign(s.el.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${a.w}px`, height: `${a.h}px` });
      } else if (s.kind === 'look') {
        const a = geo.look;
        Object.assign(s.el.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${a.w}px`, height: `${a.h}px` });
        const d = size * 0.25, off = size * 0.27;
        const offsets = { a: [0, off], b: [off, 0], x: [-off, 0], y: [0, -off] };
        for (const btn of s.buttons) {
          const [ox, oy] = offsets[btn.b];
          place(btn.el, cx + ox, cy + oy, d);
          btn.el.style.fontSize = `${Math.round(d * 0.34)}px`;
          geo.buttons.push({ b: btn.b, x: cx + ox, y: cy + oy, r: d / 2 });
        }
      } else if (s.kind === 'dpad' || s.kind === 'stick') {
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
      const node = sys[name] || shoulders[name];
      if (!node) continue;
      const sw = name === 'menu' ? 44 : shoulders[name] ? 100 : 76, sh = name === 'menu' ? 44 : shoulders[name] ? 36 : 30;
      place(node, x, y, sw, sh);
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
    for (const [name, node] of [...Object.entries(sys), ...Object.entries(shoulders)]) {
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

  // A look-pad touch on (or right next to) a face button presses it; anywhere else looks.
  function faceAt(x, y) {
    for (const btn of geo.buttons) if (Math.hypot(x - btn.x, y - btn.y) < btn.r * 1.2) return btn.b;
    return null;
  }

  function nearestFace(x, y) {
    let best = null, bestD = Infinity;
    for (const btn of geo.buttons) {
      const d = Math.hypot(x - btn.x, y - btn.y);
      if (d < bestD) { bestD = d; best = btn; }
    }
    return best && bestD < geo.size * 0.75 ? best.b : null;
  }

  // Frets: the nearest one along the row (a finger anywhere above or below it still counts).
  function nearestFret(x) {
    let best = null, bestD = Infinity;
    for (const btn of geo.buttons) { const d = Math.abs(x - btn.x); if (d < bestD) { bestD = d; best = btn; } }
    return best ? best.b : null;
  }

  // A strum is a quick press: latched, so pressed('up' / 'down') sees it next step.
  let strumFlash = 0;
  function strum(b) {
    input.down('touch', b);
    input.up('touch', b);
    const s = sides.right;
    if (s?.kind === 'strum') {
      s.el.classList.add('on');
      clearTimeout(strumFlash);
      strumFlash = setTimeout(() => s.el.classList.remove('on'), 90);
    }
  }

  function sideAt(x) {
    if (geo.lefty) x = geo.w - x;
    if (x < geo.zoneSplit[0]) return 'left';
    if (x >= geo.zoneSplit[1]) return 'right';
    return null;
  }

  function update(p, x, y) {
    if (p.control === 'btn' && p.look) {
      // past a little slop (so a tap doesn't nudge the view), dragging looks
      if (!p.moved && Math.hypot(x - p.x0, y - p.y0) > LOOK_SLOP) { p.moved = true; p.lx = x; p.ly = y; }
      if (p.moved) { input.addLook((x - p.lx) / geo.look.w, (y - p.ly) / geo.look.w); p.lx = x; p.ly = y; }
    } else if (p.control === 'dpad') p.buttons = dpadButtons(p.side, x, y);
    else if (p.control === 'stick') stickMove(p.side, x, y);
    else if (p.control === 'face') { const b = nearestFace(x, y); p.buttons = new Set(b ? [b] : []); }
    else if (p.control === 'frets') { const b = nearestFret(x); p.buttons = new Set(b ? [b] : []); }
    else if (p.control === 'strum') {
      // the first move of a touch is the same strum as the touch; each turn back strums again
      const dy = y - p.anchor, dir = Math.sign(dy);
      if (!p.dir) { if (Math.abs(dy) > STRUM_SWIPE) { p.dir = dir; p.anchor = y; } }
      else if (dir === p.dir) p.anchor = y;
      else if (Math.abs(dy) > STRUM_SWIPE) { strum(dir < 0 ? 'up' : 'down'); p.dir = dir; p.anchor = y; }
    }
    else if (p.control === 'look') {
      input.addLook((x - p.lx) / geo.look.w, (y - p.ly) / geo.look.w);
      p.lx = x; p.ly = y;
      if (Math.hypot(x - p.x0, y - p.y0) > LOOK_SLOP) p.moved = true;
    }
  }

  // Look pad: a thumb that stays still holds ZR (and keeps holding it while it drags).
  function lookHoldCheck(id) {
    const p = pointers.get(id);
    if (p && p.control === 'look' && !p.moved && !p.buttons.size) { p.buttons = new Set(['zr']); sync(); }
  }

  function sync() {
    const next = new Set();
    for (const p of pointers.values()) for (const b of p.buttons) next.add(b);
    for (const b of next) if (!heldTouch.has(b)) input.down('touch', b);
    for (const b of heldTouch) if (!next.has(b)) input.up('touch', b);
    heldTouch = next;
    for (const s of Object.values(sides)) {
      if (s.kind === 'dpad') for (const [dir, arm] of Object.entries(s.arms)) arm.classList.toggle('on', next.has(dir));
      if (s.kind === 'face' || s.kind === 'frets') for (const btn of s.buttons) btn.el.classList.toggle('on', next.has(btn.b));
    }
    for (const s of Object.values(sides)) if (s.kind === 'look') {
      for (const btn of s.buttons) btn.el.classList.toggle('on', next.has(btn.b));
      s.el.classList.toggle('on', next.has('zr'));
    }
    sys.start.classList.toggle('on', next.has('start'));
    sys.select.classList.toggle('on', next.has('select'));
    for (const [name, node] of Object.entries(shoulders)) node.classList.toggle('on', next.has(name));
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
      const face = s.kind === 'look' ? faceAt(x, y) : null;
      // a face button on the look pad stays held while the thumb drags off it to look
      if (face) p = { control: 'btn', side, buttons: new Set([face]), look: true, x0: x, y0: y, lx: x, ly: y, moved: false };
      else if (s.kind === 'look') {
        p = { control: 'look', side, buttons: new Set(), x0: x, y0: y, lx: x, ly: y, t0: performance.now(), moved: false };
        setTimeout(() => lookHoldCheck(e.pointerId), LOOK_HOLD_MS);
      } else if (s.kind === 'strum') {
        p = { control: 'strum', side, buttons: new Set(), anchor: y, dir: 0 };
        strum('down');
      } else p = { control: s.kind, side, buttons: new Set() };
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
    if (p.control === 'look' && e.type === 'pointerup' && !p.moved && !p.buttons.size && performance.now() - p.t0 < LOOK_TAP_MS) {
      input.down('touch', 'zl');   // a tap: latched, so pressed('zl') sees it next step
      input.up('touch', 'zl');
    }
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
