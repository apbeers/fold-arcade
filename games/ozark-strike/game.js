// Ozark Strike NWA: the kit's game. The flight engine is engine/core.js (the original game, moved here as it was,
// with the page's parts replaced by engine/env.js). This file connects it to the kit: the title and result menus
// (k.menu), the controller (k.input) and the frame (the kit's update).
//
// The engine draws its own 3D frame on the kit's canvas (k.three.canvas), so the kit's own render is switched off.

import { start } from './engine/core.js';
import { createEnv } from './engine/env.js';

const CREDITS = 'Terrain and photos: USGS 3DEP and NAIP. Buildings: FEMA USA Structures. I-49: © OpenStreetMap contributors and Arkansas DOT. Surfaces: ambientCG and Poly Haven. Hills are drawn 1.5 times their real height.';

// For the platform's checks: which screen the game is on (the state the engine is in: menu, play, over, …).
export const _debug = {
  get state() { return { state: game ? game.state() : null }; },
  get controls() {
    const i = game?.input;
    return i ? { yaw: i.yaw, throttle: i.throttle, pitch: i.pitch, roll: i.roll, fire: i.fire, burner: i.ab } : null;
  },
};

const JETS = { vector: 'Vector Mk1', f22: 'F-22 Raptor', a10: 'A-10 Thunderbolt' };
const PLACES = { rogers: 'Rogers', xna: 'Bentonville', springdale: 'Springdale', drake: 'Fayetteville' };
// The settings the game has, in the order it shows them: [key, label, kind, options or range].
const SETTINGS = [
  ['scheme', 'Flight controls', 'choice', [['bf6', 'Standard'], ['simple', 'Simplified'], ['point', 'Follow the pointer'], ['hold', 'Mouse as joystick']]],
  ['invert', 'Pull back to climb', 'toggle'],
  ['sens', 'Mouse sensitivity', 'range', [10, 150, 1]],
  ['balloons', 'Balloons on the map', 'range', [40, 500, 10]],
  ['low', 'Low-altitude balloons', 'range', [0, 220, 5]],
  ['rainbow', 'Drifting rainbow balloons', 'range', [0, 150, 5]],
  ['rainspeed', 'Rainbow balloon speed', 'range', [0, 1500, 25]],
  ['traffic', 'Enemy vehicles on the roads', 'range', [0, 160, 1]],
  ['nolimits', 'No overheating or reloads', 'toggle'],
  ['shadows', 'Building and tree shadows', 'toggle'],
  ['shadowQuality', 'Shadow detail', 'choice', [['auto', 'Automatic'], ['0', 'Standard'], ['1', 'High'], ['2', 'Ultra']]],
  ['cinematic', 'Cinematic extras', 'toggle'],
  ['sams', 'SAM launchers shoot back', 'toggle'],
  ['time', 'Time of day', 'choice', [['day', 'Daytime'], ['golden', 'Golden hour'], ['dusk', 'Dusk'], ['night', 'Night']]],
  ['rain', 'Rain', 'choice', [['off', 'Off'], ['light', 'Light rain'], ['heavy', 'Heavy rain']]],
  ['labels', 'Place names', 'toggle'],
  ['quality', 'Graphics', 'choice', [['auto', 'Automatic'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]],
  ['vol', 'Volume', 'range', [0, 100, 1]],
];

let env = null;
let game = null;
let shown = null;          // the state the menus were last shown for
let k0 = null;             // the kit, kept for the menu callbacks

const text = (id) => env?.elements.get(id)?.textContent || '';

// The kit's title page: the game's own choices, same as the screen it replaces.
function titlePage() {
  const jet = game.jet();
  const place = game.place();
  return {
    title: 'Ozark Strike',
    text: 'Pick a jet and fly over Northwest Arkansas, from Bella Vista to Fayetteville. Ammo and fuel never run out.',
    back: null,
    items: [
      { label: 'Free flight', sub: 'Start in the air over Beaver Lake', main: true, pick: () => game.begin('free', 'air') },
      { label: 'Take off', sub: 'Rogers Executive Airport', pick: () => game.begin('free', 'runway') },
      { label: 'Balloon blitz', sub: 'Three-minute score attack', pick: () => game.begin('blitz', 'air') },
      { label: 'Jet', value: JETS[jet] || JETS.vector, change: (d) => cycle(Object.keys(JETS), jet, d, (v) => game.setJet(v)) },
      { label: 'Where to start', value: PLACES[place] || PLACES.rogers, change: (d) => cycle(Object.keys(PLACES), place, d, (v) => game.setPlace(v)) },
      { label: 'Settings', pick: () => showSettings() },
      { label: CREDITS, kind: 'note' },
    ],
    hint: text('best'),
  };
}

function cycle(keys, current, d, apply) {
  const i = keys.indexOf(current);
  apply(keys[(i + d + keys.length) % keys.length]);
  k0.menu.show(titlePage());
}

// The settings, as kit rows. Each change is kept the way the game keeps it, and applied at once.
function settingsPage() {
  const s = game.settings;
  const set = (key, value) => {
    s[key] = value;
    game.apply(key);
    game.persist();
    k0.menu.show(settingsPage());
  };
  return {
    title: 'Settings',
    items: SETTINGS.map(([key, label, kind, opt]) => {
      const v = s[key];
      if (kind === 'toggle') return { label, value: v ? 'On' : 'Off', pick: () => set(key, !v) };
      if (kind === 'choice') {
        const i = opt.findIndex(([val]) => String(val) === String(v));
        const shown = opt[Math.max(0, i)][1];
        return { label, value: shown, change: (d) => { const n = opt[(Math.max(0, i) + d + opt.length) % opt.length][0]; set(key, typeof v === 'number' ? +n : n); } };
      }
      const [min, max, step] = opt;
      return { label, value: String(Math.round(v)), change: (d) => set(key, Math.max(min, Math.min(max, +v + d * step))) };
    }),
    back: () => k0.menu.show(titlePage()),
  };
}

function showSettings() { k0.menu.show(settingsPage()); }

function resultPage() {
  return {
    title: text('res-score') || '0',
    text: text('res-line'),
    back: null,
    items: [
      { label: 'Fly it again', main: true, pick: () => game.begin('blitz', 'air') },
      { label: 'Main menu', pick: () => game.toMenu() },
    ],
  };
}

// The engine moves between screens; the kit shows the matching menu.
function follow(k) {
  const state = game.state();
  if (state === shown) return;
  shown = state;
  if (state === 'menu') k.menu.show(titlePage());
  else if (state === 'over') k.menu.show(resultPage());
  else if (state === 'play') k.menu.close();
}

// The controller, as the engine reads it: sticks and buttons become its keys, held and pressed.

// Two sticks, as the engine's touch controls expect them: the left stick is yaw and throttle, the right is roll and pitch.
// The right side is the look pad (a drag, which springs back to the middle). Fire, burner and zoom are held buttons;
// flares and heat seekers are pressed buttons. Shoulders L and R: zoom.
const PRESSED = { x: 'Digit3', y: 'Digit2' };    // flares, heat seekers
let rightX = 0, rightY = 0;
function feed(k) {
  const input = game.input;
  if (!input) return;
  input.touch.on = true;
  input.tryLock = false;
  const look = k.input.look();
  rightX = Math.max(-1, Math.min(1, rightX * 0.85 + look.x * 0.6));
  rightY = Math.max(-1, Math.min(1, rightY * 0.85 + look.y * 0.6));
  input.touch.l = [k.input.axis('lx'), k.input.axis('ly')];
  input.touch.r = [rightX, rightY];
  input.touch.b = { fire: k.input.held('a'), ab: k.input.held('b'), zoom: k.input.held('r') };
  for (const [button, code] of Object.entries(PRESSED)) {
    if (k.input.pressed(button)) env.dispatch('keydown', { code, repeat: false, preventDefault() {}, ctrlKey: false, metaKey: false, altKey: false });
    if (k.input.released(button)) env.dispatch('keyup', { code });
  }
}

export default {
  title: 'Ozark Strike NWA',
  pad: 'fps',
  padLabels: { a: 'FIRE', b: 'BURNER', x: 'FLARES', y: 'HEAT', r: 'ZOOM' },
  background: '#16241c',
  renderer: 'three',
  mouseLook: false,
  resumePlaying: false,
  inMenu: () => game !== null && game.state() === 'menu',

  init(k) {
    k0 = k;
    k.three.render = () => {};                         // the engine draws its own frame
    env = createEnv(k, k.three.THREE);
    game = start(k, env);
    shown = null;
  },

  update(dt, k) {
    if (!game) return;
    feed(k);
    follow(k);
    if (game.kills() > 0) k.achieve('first_kill');
    if (game.streak() >= 3) k.achieve('streak3');
    if (game.mode() === 'blitz' && game.score() >= 100) k.achieve('blitz100');
    env.frame(performance.now());
  },

  // The flight instruments (drawn by the engine on its own canvas), then the score and the weapons, in game pixels.
  draw(ctx) {
    if (!game || !env || game.state() !== 'play') return;
    ctx.drawImage(env.hudCanvas, 0, 0, 320, 225);
    const mode = game.mode();
    const w = game.weapons();
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f4f7f5';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(`Score ${game.score().toLocaleString()}`, 312, 60);
    ctx.fillText(`Destroyed ${game.kills()}`, 312, 76);
    if (game.streak()) ctx.fillText(`Streak ${game.streak()}`, 312, 92);
    if (mode === 'blitz') {
      const t = Math.max(0, Math.ceil(game.clock()));
      ctx.fillText(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, 312, 108);
    }
    if (w && w.order) {
      ctx.font = 'bold 12px sans-serif';
      let y = 126;
      for (const n of w.order) {
        const st = w.st[n];
        ctx.fillStyle = w.cur === n ? '#ffb347' : '#f4f7f5';
        ctx.fillText(n === 'gun' ? 'Cannon' : `${n} ${st.n}`, 312, y);
        y += 14;
      }
    }
  },
};
