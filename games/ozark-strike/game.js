// Ozark Strike NWA: fly a jet over the real Northwest Arkansas. This file is the game as the arcade sees it: its menus, its
// buttons, what it keeps. The flying is engine/world.js, loaded once Three.js is there (engine/three.js says why).
//
//   engine/world.js     the flight: everything moved on and drawn, once a picture     engine/controls.js  the buttons and the mouse
//   engine/settings.js  the player's choices, the graphics levels                      engine/hud.js       the flight display

import { useThree } from './engine/three.js';
import { AMOUNTS, CHOICES, LEVELS, PRESET, START, keep, readSettings } from './engine/settings.js';
import { Controls, KEYS } from './engine/controls.js';
import { createSounds } from './engine/sound.js';

const JETS = { vector: 'Vector Mk1', f22: 'F-22 Raptor', a10: 'A-10 Thunderbolt' };
const PLACES = { rogers: ['Rogers', 'Rogers Executive Airport'], xna: ['Bentonville', 'Northwest Arkansas National'], springdale: ['Springdale', 'Springdale Municipal'], drake: ['Fayetteville', 'Drake Field'] };
const STEER = { easy: 'Easy', expert: 'Expert', hold: 'Mouse as joystick' };
const STEER_SAYS = { easy: 'Point where to go: the jet banks by itself', expert: 'Roll and pull, like a real one', hold: 'Roll and pull: the mouse stays where you leave it' };
const CREDITS = 'Land and photos: USGS 3DEP and NAIP. Buildings: FEMA USA Structures. I-49: © OpenStreetMap contributors and Arkansas DOT. Surfaces: ambientCG and Poly Haven. The hills are drawn 1.5 times their height.';

// The land and the jets are opened once and stay, whatever happens to a flight.
let world = null, opening = null, share = 0, wrong = null;
let kept, set, input;
let flight = null;                   // a flight to go on with, as world.pack() made it
let at = 'title';                    // 'title' | 'play' | 'over'
let last = 0;                        // when the last picture was drawn

function open(k) {
  if (opening) return opening;
  wrong = null;
  useThree(k.three.THREE);
  const start = PRESET[k.graphics.mode] ?? START[k.desktop ? 'computer' : 'phone'];
  k.quality.define(LEVELS, { start });
  opening = import('./engine/world.js').then((m) => m.openWorld({
    k, settings: set, kept, input, sounds: createSounds(k), start,
    loading: (f) => { share = f; if (at === 'title') k.menu.refresh?.(); },
    said: (what, d) => { if (what === 'over') ended(k, d); },
  })).then((w) => { world = w; k.menu.refresh?.(); return w; }, (e) => {
    opening = null; wrong = e;
    k.problem(`the land did not open: ${e?.message || e}`);
    k.menu.refresh?.();
    throw e;
  });
  opening.catch(() => {});
  return opening;
}

// ---------------------------------------------------------------- menus

const next = (names, now, d) => names[(names.indexOf(now) + d + names.length) % names.length];
function choose(k, name, value) {
  set[name] = value;
  const { steer, ...same } = set;     // (how to steer is the device's own: k.prefs)
  if (name === 'steer') k.prefs.set('steer', steer); else kept.set('settings', same);
  world?.changed(name);
}
const row = (k) => ([name, label, kind, opt]) => {
  const v = set[name];
  if (kind === 'toggle') return { label, value: v ? 'On' : 'Off', change: () => choose(k, name, !v) };
  if (kind === 'choice') return { label, value: (opt.find(([o]) => o === v) || opt[0])[1], change: (d) => choose(k, name, next(opt.map(([o]) => o), v, d)) };
  return { label, value: String(Math.round(v)), change: (d) => choose(k, name, Math.max(opt[0], Math.min(opt[1], Math.round(+v / opt[2]) * opt[2] + d * opt[2]))) };
};
const steers = (k) => Object.keys(STEER).filter((s) => k.desktop || s !== 'hold');
const settingsPage = (k) => ({
  title: 'Settings',
  items: [
    { label: 'Steering', value: STEER[set.steer], sub: STEER_SAYS[set.steer], change: (d) => choose(k, 'steer', next(steers(k), set.steer, d)) },
    ...CHOICES.map(row(k)),
    { label: 'Targets', sub: 'How many of everything', pick: () => k.menu.push(() => ({ title: 'Targets', items: AMOUNTS.map(row(k)) })) },
    { label: 'Graphics', value: k.graphics.label(), pick: () => k.graphics.open() },
    { label: CREDITS, kind: 'note' },
  ],
});
function titlePage(k) {
  const jet = world?.jet || kept.get('jet', 'vector'), place = world?.place || kept.get('place', 'rogers'), best = kept.get('best', {});
  const [town, strip] = PLACES[place] || PLACES.rogers;
  const pick = (name, value) => { if (world) world[name === 'jet' ? 'setJet' : 'setPlace'](value); else kept.set(name, value); };
  return {
    title: 'Ozark Strike', back: null, look: 'clear',
    text: world ? 'Over Northwest Arkansas, from Bella Vista to Fayetteville' : wrong ? null : `Unfolding the map… ${Math.round(share * 100)}%`,
    warn: wrong ? 'The map didn’t open. Pick a flight to try again.' : null,
    items: [
      flight && { label: 'Continue', main: true, sub: says(flight), pick: () => go(k, (w) => w.goOn(flight)) },
      { label: 'Free flight', main: !flight, sub: `In the air near ${town}`, pick: () => go(k, (w) => w.begin('free', 'air')) },
      { label: 'Take off', sub: strip, pick: () => go(k, (w) => w.begin('free', 'runway')) },
      { label: 'Balloon blitz', sub: best.blitz ? `Three minutes · best ${best.blitz.toLocaleString()}` : 'Three minutes, as many as you can', pick: () => go(k, (w) => w.begin('blitz', 'air')) },
      { label: 'Jet', value: JETS[jet] || JETS.vector, change: (d) => pick('jet', next(Object.keys(JETS), jet, d)) },
      { label: 'Near', value: town, change: (d) => pick('place', next(Object.keys(PLACES), place, d)) },
      { label: 'Settings', pick: () => k.menu.push(() => settingsPage(k)) },
    ],
  };
}
const says = (f) => `${f.mode === 'blitz' ? `Blitz, ${Math.ceil(f.clock)} seconds left` : JETS[f.jet] || 'Free flight'} · ${f.score.toLocaleString()} points`;

function toTitle(k) {
  at = 'title';
  world?.toMenu();
  k.mouseLook = false;
  k.menu.show(() => titlePage(k));
}
// Into the air: at once, or as soon as the land is there.
async function go(k, start) {
  if (!world) {
    const w = await k.going.to({ title: 'Unfolding the map', words: 'The land comes from the phone, not the internet.', secs: 60, most: 240, atOnce: true,
      run: async (g) => {
        const t = setInterval(() => g.say(`${Math.round(share * 100)}%`), 300);
        try { return await open(k); } finally { clearInterval(t); }
      },
      failed: () => 'The map didn’t open. Is there room left on this device?' });
    if (!w) { toTitle(k); return; }
  }
  k.menu.close();
  start(world);
  flight = null;
  at = 'play';
  k.mouseLook = true;
}
function ended(k, { score, kills, first, best }) {
  at = 'over';
  flight = null;
  k.save.clear();
  k.scores.submit(score);
  k.mouseLook = false;
  k.sound.play(first ? 'win' : 'select');
  k.menu.show({
    title: score.toLocaleString(), back: null, look: 'clear',
    text: [`${kills} target${kills === 1 ? '' : 's'} in three minutes`, first ? 'Your best yet!' : `Best: ${best.toLocaleString()}`],
    items: [{ label: 'Fly it again', main: true, pick: () => go(k, (w) => w.begin('blitz', 'air')) }, { label: 'Title', pick: () => toTitle(k) }],
  });
}

// ---------------------------------------------------------------- the game

export default {
  title: 'Ozark Strike NWA',
  pad: 'stick-abxy',
  padLabels: { a: 'FIRE', b: 'BURNER', x: 'FLARES', y: 'WEAPON', l: 'BRAKE', r: 'ZOOM', select: 'COCKPIT' },
  keys: KEYS,
  renderer: 'three', wideView: true, mouseLook: true, graphics: { resolution: true },
  background: '#16241c',
  noticeRow: 84,

  init(k) {
    kept ||= keep(k);
    if (!set) {
      set = readSettings(kept);
      const old = { simple: 'easy', point: 'easy', hold: 'hold' }[set.scheme];
      set.steer = k.prefs.get('steer') || (k.desktop ? old || 'expert' : 'easy');
      k.graphics.adopt({ mode: set.quality });
      input = new Controls(set);
    }
    if (k.three) {
      k.three.render = () => picture(k);
      open(k);
    }
    toTitle(k);
  },
  inMenu: () => at !== 'play',

  save: () => (at === 'play' ? world.pack() : flight),
  load(d, k, how = {}) {
    if (!d || !Number.isFinite(d.score) || !JETS[d.jet]) throw new Error('not a flight');
    flight = d;
    if (how.opening && k.launch?.continue) go(k, (w) => w.goOn(d)); else k.menu.refresh?.();
  },
  continue: () => { const f = at === 'play' ? world.pack() : flight; return f ? { title: PLACES[f.place]?.[0] || 'In the air', line: says(f) } : null; },
  saveVersion: 1,

  update(dt, k) {
    if (at !== 'play') return;
    input.read(k);
    if (world.kills > 0) k.achieve('first_kill');
    if (world.streak >= 3) k.achieve('streak3');
    if (world.mode === 'blitz' && world.score >= 100) k.achieve('blitz100');
    if (world.flight.did) { k.achieve(world.flight.did); world.flight.did = null; }
  },

  // (k.three.render draws the 3D, after this)
  draw(ctx, k) {
    if (at !== 'play') return;
    const d = devicePixelRatio || 1, scale = ctx.getTransform().a / d, W = ctx.canvas.width / d, H = ctx.canvas.height / d;
    if (input.at) {
      const what = world.hud.pick((input.at.x - k.view.x) * scale, (input.at.y - k.view.y) * scale);
      input.at = null;
      if (what) world.act(what);
    }
    ctx.save();
    world.display(ctx, k.paused ? 0 : Math.min(0.05, k.time - shown), { W, H, d, top: k.desktop ? 0 : k.insetTop * scale, touch: !k.desktop });
    ctx.restore();
    shown = k.time;
  },
};
let shown = 0;

function picture(k) {
  const t = performance.now(), dt = k.paused ? 0 : Math.min(0.05, (t - last) / 1000);
  last = t;
  if (!world) { k.three.renderer.clear(); return; }
  k.quality.setMode(PRESET[k.graphics.mode] ?? 'auto');
  k.quality.hold(at !== 'play');
  world.setLevel(k.quality.current);
  k.renderScale = k.desktop && k.graphics.resolution !== 'auto' ? k.graphics.resolution : k.quality.current.scale;
  if (k.paused) world.keepBest();
  world.draw(dt);
}

// For the platform's checks.
export const _debug = {
  get state() { return { state: at, ready: !!world, wrong: wrong && String(wrong.stack || wrong) }; },
  get world() { return world; },
  get controls() { return input; },
};
