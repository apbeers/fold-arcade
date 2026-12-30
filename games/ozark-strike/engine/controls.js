// The buttons, sticks and mouse, turned into what the jet and the camera want this moment: pitch, roll, yaw, throttle,
// fire, burner, zoom, looking about. read() runs in the game's steps, take() once per picture.
//
// Three ways to fly, from what is in the player's hands:
//   touch   the stick steers and the jet banks by itself (or flies like a real stick: "Expert"); B burner, L brake
//   keys    the mouse or the arrows pitch and roll, WASD is throttle and rudder
//   pad     a real controller: right stick pitch and roll, left stick throttle and rudder

import { clamp, ease } from './maths.js';

const PX = 700;                      // (input.look() is in look pads; a look pad is this many pixels of mouse)
export const SLOTS = 6;

// Named actions of a computer's keyboard: rows of the pause menu's Controls.
export const KEYS = {
  up: { keys: ['ArrowUp'], label: 'Steer' }, down: { keys: ['ArrowDown'], label: 'Steer: down' },
  left: { keys: ['ArrowLeft'], label: 'Steer: roll left' }, right: { keys: ['ArrowRight'], label: 'Steer: roll right' },
  a: { keys: ['Space'], label: 'Fire' }, zr: { keys: ['Mouse0'], label: 'Fire (mouse)' },
  r: { keys: ['KeyZ'], label: 'Zoom' }, zl: { keys: ['Mouse2'], label: 'Zoom (mouse)' },
  faster: { keys: ['KeyW'], label: 'Throttle' }, slower: { keys: ['KeyS'], label: 'Throttle' },
  rudderL: { keys: ['KeyA'], label: 'Rudder' }, rudderR: { keys: ['KeyD'], label: 'Rudder' },
  b: { keys: ['ShiftLeft', 'ShiftRight'], label: 'Afterburner' },
  y: { keys: ['KeyF', 'WheelDown'], label: 'Next weapon' }, before: { keys: ['WheelUp'], label: 'Weapon before' },
  x: { keys: ['Digit3', 'KeyE'], label: 'Flares' },
  select: { keys: ['KeyC'], label: 'Cockpit' }, map: { keys: ['KeyM'], label: 'Map' }, wide: { keys: ['KeyN'], label: 'Map: wider' },
  level: { keys: ['KeyX'], label: 'Level out' }, look: { keys: ['KeyV'], label: 'Look around (hold)' }, reload: { keys: ['KeyR'], label: 'Reload' },
  l: { keys: ['KeyQ'], label: 'Brake' },
  slot1: { keys: ['Digit1'], label: 'Weapon 1' }, slot2: { keys: ['Digit2'], label: 'Weapon 2' }, slot4: { keys: ['Digit4'], label: 'Weapon 4' },
  slot5: { keys: ['Digit5'], label: 'Weapon 5' }, slot6: { keys: ['Digit6'], label: 'Weapon 6' },
};

export class Controls {
  constructor(set) { this.set = set; this.clear(); this.lookX = this.lookY = 0; }
  // set: the player's settings, and `steer` ('easy' | 'expert' | 'hold')
  clear() {
    Object.assign(this, { mode: 'keys', pitch: 0, roll: 0, yaw: 0, throttle: 0, ab: false, fire: false, pressed: false, zoom: false, free: false, level: false,
      simple: false, dx: 0, dy: 0, sx: 0, sy: 0, mx: 0, my: 0, tap: false, events: [], at: null });
  }

  read(k) {
    const i = k.input, own = (n) => (i.pressed(n) ? this.events.push(n) : 0);
    const lk = i.look();
    this.mx += lk.x * PX; this.my += lk.y * PX;
    if (i.pressed('a') || i.pressed('zr')) this.tap = true;
    for (const n of ['x', 'y', 'before', 'select', 'map', 'wide', 'reload']) own(n);
    for (let n = 1; n <= SLOTS; n++) own(`slot${n}`);
    const p = i.pointer();
    if (p.pressed && p.button == null) this.at = { x: p.x, y: p.y };
    this.i = i; this.touch = !k.desktop && i.by !== 'pad' && i.by !== 'keys';
  }

  // t: seconds since the last picture; zoomed: finer steering
  take(t, zoomed, ground) {
    const i = this.i;
    if (!i) return [];
    const h = (n) => (i.held(n) ? 1 : 0), inv = this.set.invert ? -1 : 1;
    const pad = i.by === 'pad', steer = this.touch ? this.set.steer : this.set.steer === 'easy' ? 'easy' : this.set.steer;
    this.mode = this.touch ? 'touch' : pad ? 'pad' : 'keys';
    this.simple = steer === 'easy';
    this.free = !!h('look');
    this.dx = this.dy = 0;
    let pitch = 0, roll = 0, yaw = h('rudderR') - h('rudderL'), throttle = h('faster') - h('slower') - h('l');

    if (this.touch || pad) {
      const l = [i.axis('lx'), i.axis('ly')], r = pad ? [i.axis('rx'), i.axis('ry')] : l;
      if (pad) { yaw += l[0]; throttle -= l[1]; }
      // on the ground the same stick steers along the runway
      if (this.touch && ground) yaw += l[0];
      const fine = zoomed ? 0.5 : 1;
      if (this.simple) { this.dx += r[0] * t * 1.5 * fine; this.dy -= r[1] * t * 1.2 * inv * fine; }
      else { roll += bend(r[0]) * fine; pitch -= bend(r[1]) * inv * fine; }
    } else {
      // (the arrows are also the kit's d-pad, which a real controller's left stick moves: only here are they the arrows)
      const y = (h('up') - h('down')) * inv, x = h('right') - h('left');
      if (this.simple) { this.dx += x * t * 1.2; this.dy += y * t; } else { pitch += y; roll += x; }
    }
    const mx = this.mx, my = this.my, s = zoomed ? 0.55 : 1;
    this.mx = this.my = 0;
    if (mx || my || this.sx || this.sy) {
      if (this.free) { this.lookX = clamp(this.lookX + mx * 0.004, -2.6, 2.6); this.lookY = clamp(this.lookY + my * 0.004, -1.2, 1.2); }
      else if (this.simple) { this.dx += mx * 0.0016 * s; this.dy -= my * 0.0016 * s * inv; }
      else {
        const stays = steer === 'hold', by = (stays ? 0.0032 : 0.0072) * s, off = Math.exp(-t / (stays ? 1.8 : 0.15));
        const from = (v) => (stays ? Math.sign(v) * Math.max(0, Math.abs(v) - 0.07) / 0.93 : v);
        this.sx = clamp(this.sx + mx * by, -1, 1); this.sy = clamp(this.sy - my * by * 1.1 * inv, -1, 1);
        roll += from(this.sx); pitch += from(this.sy);
        this.sx = Math.abs(this.sx * off) < 0.001 ? 0 : this.sx * off; this.sy = Math.abs(this.sy * off) < 0.001 ? 0 : this.sy * off;
      }
    }
    if (!this.free) { this.lookX = ease(this.lookX, 0, 9, t); this.lookY = ease(this.lookY, 0, 9, t); }

    this.pitch = clamp(pitch, -1, 1); this.roll = clamp(roll, -1, 1); this.yaw = clamp(yaw, -1, 1); this.throttle = clamp(throttle, -1, 1);
    this.ab = !!h('b'); this.fire = !!(h('a') || h('zr')); this.zoom = !!(h('r') || h('zl')); this.level = !!h('level');
    this.pressed = this.tap; this.tap = false;
    const ev = this.events; this.events = [];
    return ev;
  }
}
const bend = (v) => v * Math.sqrt(Math.abs(v));
