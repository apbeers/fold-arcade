// The two-phone local link is a platform setting (Settings → Two-phone play, off by default; read through
// k.localPlay): with it off no game's menu mentions it, with it on every game offers it. Online play and
// invites are separate and unchanged. Also the setting itself: off unless switched on, kept on this device.
//
//   node tools/tests/bots/kit-localplay.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';

// a canvas that records every string drawn
function recorder() {
  const seen = [];
  const note = (t) => { if (typeof t === 'string') seen.push(t); };
  const ctx = new Proxy({}, { get: (o, p) => (p === 'fillText' || p === 'strokeText' ? (t) => note(t) : p in o ? o[p] : p === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h }) : p === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : () => ({ addColorStop() {} })), set: (o, p, v) => { o[p] = v; return true; } });
  return { ctx, seen };
}
globalThis.OffscreenCanvas ||= class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return recorder().ctx; } };
const mentions = (seen) => seen.some((t) => /two phones/i.test(t));

for (const id of ['knockabout', 'rivet', 'karts']) {
  for (const on of [false, true]) {
    const g = await loadGame(id);
    const { ctx, seen } = recorder();
    g.k.localPlay = on;
    g.k.scores = { best: 0, submit: () => ({ best: false, rank: 1 }) };
    g.k.ui = { ...g.k.ui, text: (c, t) => seen.push(String(t)), hud() {}, panel() {}, blink: () => true };
    g.game.init(g.k);
    for (let i = 0; i < 5; i++) g.game.update(1 / 60, g.k);
    if (id === 'knockabout') g.tap('a');   // its first screen is "press A", then the menu
    for (let i = 0; i < 3; i++) g.game.update(1 / 60, g.k);
    try { g.game.draw(ctx, g.k); } catch (e) { check(`${id}: draws its title`, false, e.message); }
    if (g.k.menu.open) seen.push(...g.k.menu.items().map((it) => String(it.label)));   // (a game whose title is a page on the kit's menu)
    check(`${id}: the title ${on ? 'offers' : 'does not mention'} two phones when the setting is ${on ? 'on' : 'off'}`, mentions(seen) === on, seen.join(' | ').slice(0, 200));
  }
}

// Cragmoor: Multiplayer (Host / Join a game) only with the setting on; its own pages
{
  for (const on of [false, true]) {
    const g = await loadGame('cragmoor');
    g.k.localPlay = on;
    g.game.init(g.k);
    for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
    const M = g.k.menu;
    const labels = () => M.items().map((i) => i.label);
    check(`cragmoor: the main menu ${on ? 'has' : 'has no'} Multiplayer when the setting is ${on ? 'on' : 'off (and no online here)'}`, labels().includes('Multiplayer') === on, labels().join(', '));
    if (on) {
      M.choose('Multiplayer');
      check('cragmoor: …and Multiplayer offers Host a game and Join a game', labels().includes('Host a game') && labels().includes('Join a game'), labels().join(', '));
    }
  }
}

// the setting: off by default, on this device only
{
  globalThis.localStorage ??= { _m: new Map(), getItem(k) { return this._m.get(k) ?? null; }, setItem(k, v) { this._m.set(k, String(v)); }, removeItem(k) { this._m.delete(k); }, key(i) { return [...this._m.keys()][i] ?? null; }, get length() { return this._m.size; } };
  const { settings } = await import('../../../kit/storage.js');
  check('Two-phone play is off until switched on', settings.get('localPlay') === false);
  settings.set('localPlay', true);
  check('…and stays on once switched on', settings.get('localPlay') === true);
  settings.set('localPlay', false);
}
done();
