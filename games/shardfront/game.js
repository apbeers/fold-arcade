// Shardfront: command a small army from above, and jump into any one of them to fight or drive yourself, then back up.
// This first part is a small battle to find out whether that is fun: one map, two units, simple foes, no base yet.
//
//   map.js   the land: rocks, mounds, finding the way         view.js  all of the 3D
//   sim.js   the battle's rules, and every order there is     game.js  (here) the buttons, both views' controls, HUD, menus
//
// Over the battle the stick moves the view and what you point at is the middle of the screen (or the mouse); in a unit
// the same controller is a first-person one. Buttons and taps only ever become `orders` of sim.js.

import { newBattle, step, orders, drive, look, unitOf, mine, nests, pack, unpack, KINDS } from './sim.js';
import { HX, HZ, PAD, ROCKS } from './map.js';
import { createView, LEVELS, PRESET } from './view.js';

const W = 320, H = 225, ME = 'me';
const CROWD_SECS = 24;
const MOOD = { key: 50, scale: 'dorian', tempo: 66, prog: [[0, 3, 0, 4], [0, 5, 3, 4]], density: 0.28, bright: 0.35, bell: 0.25 };
let s, view = null;

const fresh = () => ({
  state: 'title', S: newBattle(), cam: { x: PAD.x + 8, z: PAD.z - 4, yaw: -0.7, dist: 34 }, sel: new Set(),
  in: null, blend: 0, eye: null, last: null, yaw: 0, pitch: 0, still: 0,     // in: the unit you are in; last: the one the camera is still leaving
  hold: 0, drag: null, aim: null, hit: 0, hurt: 0, kept: s?.kept || null, learned: new Set(), crowd: null, said: 0, drawn: 0, stats: { t: 0 },
});
const dir = (yaw) => ({ x: Math.cos(yaw), z: Math.sin(yaw) });
const act = (name, d) => orders[name](s.S, d);

// ---------------------------------------------------------------- menus

const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const HOW = [
  ['From above', 'The stick moves the view. A picks the squad in the middle, hold A to gather more. X sends them there, or at what you point at. On the screen: tap a squad, then tap where it should go.'],
  ['Jump in', 'Y puts you in a squad or a buggy, and Y takes you out again. The battle goes on, and the others keep their orders.'],
  ['On foot', 'Drag to look, hold to fire. Aim for the glowing core: it does double. X calls those near you to follow.'],
  ['In the buggy', 'It drives where you look. Hold B to boost, and run into small ones.'],
  ['Who beats whom', 'Rifle squads are good against floating lancers. Buggies are good against skitters. Lancers are good against buggies, skitters against squads.'],
];
const howPage = () => ({ title: 'How to play', long: true, items: HOW.map(([label, text]) => ({ label, items: [{ label: text, kind: 'note' }] })) });
function titleMenu(k) {
  const start = () => begin(k, newBattle());
  return {
    title: 'Shardfront', back: null, look: 'clear', text: 'Smash the three glass nests', items: [
      ...(s.kept ? [{ label: 'Go on', sub: `${3 - nests(s.kept.S).length} of 3 nests smashed`, main: true, pick: () => goOn(k) }] : []),
      { label: 'New battle', main: !s.kept, pick: () => (s.kept ? k.menu.confirm({ title: 'New battle?', text: 'The one you were in ends.', yes: 'New battle', go: start }) : start()) },
      { label: 'How to play', pick: () => k.menu.push(howPage()) },
      { label: 'Crowd test', sub: 'Sixty units: how smooth is this phone?', pick: () => begin(k, newBattle('crowd')) },
    ],
  };
}
function toTitle(k) {
  const kept = s.kept;
  s = fresh(); s.kept = kept;
  Object.assign(s.cam, { x: 0, z: 0, dist: 46 });
  k.mouseLook = false;
  view?.clear();
  k.menu.show(titleMenu(k));
}
function begin(k, S, more = {}) {
  const kept = S.mode === 'map' ? null : s.kept;
  s = fresh();
  Object.assign(s, more, { S, kept, state: S.mode === 'crowd' ? 'crowd' : 'play' });
  if (S.mode === 'crowd') { s.crowd = { t: 0, frames: [], last: 0 }; Object.assign(s.cam, { x: 0, z: 27, dist: 44, yaw: -Math.PI / 2 }); }
  k.mouseLook = false;
  view?.clear();
  k.menu.close();
  k.sound.play('start');
  k.music.play({ mood: MOOD });
}
const goOn = (k) => { const { S, cam } = s.kept; begin(k, S, { cam: { ...cam } }); };

function ended(k) {
  const S = s.S, won = S.over === 'won';
  s.state = 'over';
  s.kept = null;
  k.save.clear();
  k.mouseLook = false;
  const score = won ? Math.max(200, Math.round(6000 - S.t * 6 - S.lost * 120)) : S.downed * 10;
  if (won) k.achieve('win');
  const { best } = k.scores.submit(score);
  k.sound.play(won ? 'clear' : 'die');
  k.menu.show({
    title: won ? 'All nests smashed' : 'Your army is gone', back: null, look: 'clear',
    text: [`${clock(S.t)} · ${S.downed} downed, ${S.lost} lost`, `Score ${score}${best ? ': new best!' : `, best ${k.scores.best}`}`],
    items: [{ label: 'Play again', main: true, pick: () => begin(k, newBattle()) }, { label: 'Title', pick: () => toTitle(k) }],
  });
}

// ---------------------------------------------------------------- from above

const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
function chosen() {
  const us = [...s.sel].map((id) => unitOf(s.S, id)).filter(Boolean), b = us.filter((u) => u.kind === 'buggy').length, r = us.length - b;
  return us.length ? [r && count(r, 'squad'), b && (b === 1 ? '1 buggy' : `${b} buggies`)].filter(Boolean).join(', ') : '';
}
const nearest = (list, p, far) => { let best = null, d = far; for (const u of list) { const e = Math.hypot(u.x - p.x, u.z - p.z) - KINDS[u.kind].r; if (e < d) { d = e; best = u; } } return best; };
function pick(k, list, add = false) {
  if (!add) s.sel.clear();
  for (const u of list) s.sel.add(u.id);
  if (list.length) { k.sound.tone({ freq: 620, dur: 0.05, vol: 0.09 }); s.learned.add('pick'); }
}
function send(k, p) {
  const ids = [...s.sel];
  if (!ids.length) { k.notice('Pick a squad first'); return; }
  const foe = nearest(s.S.units.filter((u) => u.side === 1), p, 2.4);
  if (foe) act('attack', { ids, foe: foe.id }); else act('go', { ids, x: p.x, z: p.z });
  view?.mark(foe ? foe.x : p.x, foe ? foe.z : p.z, !!foe);
  k.sound.tone({ freq: foe ? 420 : 520, to: foe ? 300 : 780, dur: 0.08, vol: 0.09 });
  s.learned.add('send');
}
function jumpIn(k, p) {
  if (s.S.back > 0) { k.notice(`Ready again in ${Math.ceil(s.S.back)}`); return; }
  const u = nearest([...s.sel].map((id) => unitOf(s.S, id)).filter(Boolean), p, 999) || nearest(mine(s.S), p, 999);
  if (!u) return;
  act('enter', { id: u.id, by: ME });
  if (u.by !== ME) return;
  Object.assign(s, { in: u.id, last: u, yaw: u.face ?? u.a, pitch: u.kind === 'buggy' ? -0.12 : 0, still: 9, hurt: 0 });
  k.mouseLook = true;
  k.achieve('jumpin');
  k.sound.tone({ freq: 240, to: 720, dur: 0.35, vol: 0.1 });
  s.learned.add('in');
}
function jumpOut(k, fell = false) {
  const u = s.last;
  if (!fell) act('leave', { by: ME });
  s.in = null;
  Object.assign(s.cam, { x: u.x, z: u.z });
  s.sel.clear();
  if (!fell) s.sel.add(u.id);
  k.mouseLook = false;
  k.sound.tone({ freq: 720, to: 240, dur: 0.3, vol: 0.09 });
  s.learned.add('out');
}

function above(k, dt) {
  const i = k.input, c = s.cam, d = i.dir(), lk = i.look(), f = dir(c.yaw), v = c.dist * 0.95 * dt;
  c.x += (-d.y * f.x - d.x * f.z) * v; c.z += (-d.y * f.z + d.x * f.x) * v;
  c.yaw += lk.x * 2.4 + i.axis('rx') * 1.8 * dt;
  c.dist = k.util.clamp(c.dist * (1 + lk.y * 1.2 + i.axis('ry') * 0.9 * dt + (i.wheel?.() || 0) * 0.1), 18, 62);

  // what you point at: the middle, or the mouse while it is what you use
  const hover = k.desktop && i.by !== 'pad' ? i.hover?.() : null;
  s.aim = (hover?.over && view ? view.ground(hover.x, hover.y) : null) || { x: c.x, z: c.z, mid: true };

  // on the screen itself: tap a squad, tap where to; drag to move the view
  const p = i.pointer();
  if (p.pressed) s.drag = { x: p.x, y: p.y, far: false, right: p.button === 2 };
  if (s.drag && view) {
    if (p.down && (s.drag.far || Math.hypot(p.x - s.drag.x, p.y - s.drag.y) > 6)) {
      const a = view.ground(s.drag.x, s.drag.y), b = view.ground(p.x, p.y);
      if (a && b) { c.x += a.x - b.x; c.z += a.z - b.z; }
      Object.assign(s.drag, { x: p.x, y: p.y, far: true });
    }
    if (p.released) {
      const g = !s.drag.far && view.ground(p.x, p.y);
      if (g) {
        const own = s.drag.right ? null : nearest(mine(s.S), g, 1.8);
        if (own) pick(k, [own]); else if (s.sel.size) send(k, g);
      }
      s.drag = null;
    }
  }
  c.x = k.util.clamp(c.x, -HX, HX); c.z = k.util.clamp(c.z, -HZ, HZ);

  if (i.pressed('a')) { s.hold = 0; const u = nearest(mine(s.S), s.aim, 4); if (u) pick(k, [u]); }
  if (i.held('a')) {
    if ((s.hold += dt) > 0.25) { const more = mine(s.S).filter((u) => !s.sel.has(u.id) && Math.hypot(u.x - s.aim.x, u.z - s.aim.z) < 6); if (more.length) pick(k, more, true); }
  } else s.hold = 0;
  if (i.pressed('l')) pick(k, mine(s.S));
  if (i.pressed('r')) pick(k, mine(s.S).filter((u) => { const q = view?.onScreen(u.x, u.y + 1, u.z); return !view || (q && q.x > 0 && q.x < W && q.y > 0 && q.y < H); }));
  if (i.pressed('b')) s.sel.clear();
  if (i.pressed('x')) send(k, s.aim);
  if (i.pressed('y')) jumpIn(k, s.aim);
}

// ---------------------------------------------------------------- in a unit

const FOLLOW = 24;
function inside(k, dt) {
  const i = k.input, u = unitOf(s.S, s.in), d = i.dir(), lk = i.look();
  const rx = i.axis('rx'), ry = i.axis('ry');
  // on a foe the view turns a little slower: thumbs
  const calm = s.onFoe && i.by !== 'keys' ? 0.62 : 1;
  const dy = lk.x * 3.6 * calm + Math.sign(rx) * rx * rx * 3.2 * dt * calm, dp = -(lk.y * 3 * calm + Math.sign(ry) * ry * ry * 2.2 * dt * calm);
  s.yaw += dy; s.pitch = k.util.clamp(s.pitch + dp, -0.9, 0.9);
  s.still = dy || dp ? 0 : s.still + dt;
  const buggy = u.kind === 'buggy', v = Math.hypot(u.vx || 0, u.vz || 0);
  // driving without looking about: the view comes round behind the buggy
  if (buggy && s.still > 0.7 && v > 4 && d.y < 0.3 && !fires(i)) {
    const off = Math.atan2(Math.sin(u.a - s.yaw), Math.cos(u.a - s.yaw));
    s.yaw += off * Math.min(1, dt * 1.8);
    s.pitch += (-0.12 - s.pitch) * Math.min(1, dt);
  }
  const boost = buggy && i.held('b'), hop = !buggy && i.pressed('b');
  const landed = drive(u, { x: d.x, y: d.y, yaw: s.yaw, boost, hop }, dt);
  if (landed > 6) { k.shake(Math.min(4, landed * 0.3)); k.sound.noise({ dur: 0.12, vol: 0.12, filter: 300 }); }
  if (buggy && v > 7 && view && Math.random() < (boost ? 0.6 : 0.25)) view.dust(u, 1);
  u.aim = s.yaw;

  const e = eyeOf(u), ahead = e.back || 0, c = Math.cos(s.pitch), f = dir(s.yaw);
  // (from behind a buggy the aim starts at the buggy, or it would catch on what is between)
  const from = { x: e.x + f.x * c * ahead, y: e.y + Math.sin(s.pitch) * ahead, z: e.z + f.z * c * ahead };
  const at = look(s.S, from, s.yaw, s.pitch);
  s.onFoe = at.id != null; s.onCore = at.core;
  if (fires(i)) act('fire', { by: ME, yaw: s.yaw, pitch: s.pitch, eye: from });

  if (i.pressed('x')) {
    const with_ = s.S.units.filter((o) => o.order?.do === 'follow' && o.order.who === u.id).map((o) => o.id);
    const near = mine(s.S).filter((o) => o !== u && !with_.includes(o.id) && Math.hypot(o.x - u.x, o.z - u.z) < FOLLOW).map((o) => o.id);
    if (near.length) { act('follow', { ids: near, who: u.id }); k.notice(`${count(near.length, 'unit')} with you`); s.learned.add('follow'); }
    else if (with_.length) { act('stay', { ids: with_ }); k.notice('They stay here'); }
    else k.notice('Nobody near enough');
    k.sound.tone({ freq: 700, dur: 0.06, vol: 0.09 }); k.sound.tone({ freq: 930, dur: 0.08, vol: 0.09, delay: 0.08 });
  }
  if (i.pressed('y')) jumpOut(k);
}
const fires = (i) => i.held('a') || i.held('zr') || i.held('r') || i.pressed('zl');
const eyeOf = (u) => (view ? view.eye(u, s.yaw, s.pitch) : { x: u.x, y: u.y + 1.72, z: u.z, back: 0 });

// ---------------------------------------------------------------- what happened: sounds, sparks, words

function hear(k) {
  const ear = s.in != null && s.last ? s.last : s.cam, far = s.in != null ? 34 : 26 + s.cam.dist * 0.5;
  let shots = 0, bangs = 0;
  for (const n of s.S.news) {
    view?.news(n, ME);
    const p = n.at || n.from, vol = p ? Math.max(0, 1 - Math.hypot(p.x - ear.x, p.z - ear.z) / far) * (s.in != null ? 1 : 0.6) : 1;
    if (n.what === 'shot' && n.by === ME) k.sound.noise({ dur: 0.07, vol: 0.13, filter: 1900 });
    else if (n.what === 'shot' && vol > 0.05 && !shots++ && k.time - s.said > 0.08) { s.said = k.time; k.sound.noise({ dur: 0.05, vol: 0.06 * vol, filter: 1300 }); }
    else if (n.what === 'launch' && vol > 0.05) k.sound.tone(n.side ? { freq: 520, to: 260, dur: 0.18, type: 'triangle', vol: 0.07 * vol } : { freq: 190, to: 70, dur: 0.16, type: 'square', vol: (n.by === ME ? 0.1 : 0.05) * vol });
    else if (n.what === 'hit') {
      if (n.by === ME) {
        s.hit = 0.14;
        k.sound.tone({ freq: n.core ? 1250 : 820, dur: 0.035, vol: 0.09 });
        if (n.core) k.achieve('core');
      }
      if (n.mine === ME) { s.hurt = 0.4; k.shake(1.5); k.sound.noise({ dur: 0.1, vol: 0.14, filter: 600 }); }
      if (n.dead && vol > 0.05 && bangs++ < 2) {
        if (n.side) [1250, 1720, 2230].forEach((f, j) => k.sound.tone({ freq: f, to: f * 0.7, dur: 0.16, vol: 0.05 * vol, delay: j * 0.03 }));     // glass
        else k.sound.noise({ dur: 0.35, vol: 0.18 * vol, filter: 700 });
      }
      if (n.dead && n.kind === 'nest' && s.state === 'play') { const left = nests(s.S).filter((u) => u.hp > 0).length; if (left) k.notice(`Nest smashed: ${left} to go`, { tone: 'good' }); }
    } else if (n.what === 'wave') { k.notice('They are coming for you'); k.sound.tone({ freq: 150, to: 110, dur: 0.6, type: 'triangle', vol: 0.12 }); }
    else if (n.what === 'help') { k.notice(n.kind === 'buggy' ? 'A buggy has landed' : 'A squad has landed'); k.sound.play('power'); }
  }
}

// ---------------------------------------------------------------- the crowd test

function crowd(k, dt) {
  const c = s.crowd;
  c.t += dt;
  s.cam.yaw += dt * 0.12;
  // the first half from above, the second in the thick of it
  const u = unitOf(s.S, s.in);
  if (c.t > CROWD_SECS / 2 && !u) {
    s.S.back = 0;
    const n = nearest(mine(s.S).filter((o) => o.kind === 'rifle'), { x: 0, z: 27 }, 999);
    if (n) { act('enter', { id: n.id, by: ME }); Object.assign(s, { in: n.id, last: n, yaw: 0, pitch: 0 }); }
  } else if (u) {
    const foe = nearest(s.S.units.filter((o) => o.side === 1), u, 99);
    if (foe) { const a = Math.atan2(foe.z - u.z, foe.x - u.x); s.yaw += Math.atan2(Math.sin(a - s.yaw), Math.cos(a - s.yaw)) * dt * 2; }
    drive(u, { x: 0, y: 0, yaw: s.yaw }, dt);
    act('fire', { by: ME, yaw: s.yaw, pitch: s.pitch, eye: eyeOf(u) });
  }
  if (k.input.pressed('b') || k.input.pressed('y')) { toTitle(k); return; }
  if (c.t < CROWD_SECS) return;
  const ms = c.frames.slice().sort((a, b) => a - b), avg = ms.reduce((a, b) => a + b, 0) / (ms.length || 1), slow = ms.slice(-Math.ceil(ms.length / 20)), worst = slow.reduce((a, b) => a + b, 0) / (slow.length || 1);
  const fps = Math.round(1000 / (avg || 1)), low = Math.round(1000 / (worst || 1)), info = k.quality.info?.();
  s.state = 'over'; act('leave', { by: ME }); s.in = null;
  s.crowdSaid = { fps, low };
  k.menu.show({
    title: 'Crowd test', back: null, look: 'clear',
    text: [`${fps} pictures a second, with sixty units`, `${low} in the slowest moments`, `Graphics: ${info?.name || 'Auto'}`, fps >= 55 ? 'Smooth: this phone can take it.' : fps >= 40 ? 'Playable. It should be smoother.' : 'Too slow: tell whoever is building this.'],
    items: [{ label: 'Title', main: true, pick: () => toTitle(k) }, { label: 'Again', pick: () => begin(k, newBattle('crowd')) }],
  });
}

// ---------------------------------------------------------------- HUD

const TEAL = '#7df0dc', GOLD = '#ffd34d', RED = '#ff7a5a', PAPER = '#f3ead8';
function bar(ctx, x, y, w, f, color, h = 3) {
  ctx.fillStyle = '#000000a0'; ctx.fillRect(x - 0.5, y - 0.5, w + 1, h + 1);
  ctx.fillStyle = color; ctx.fillRect(x, y, w * Math.max(0, Math.min(1, f)), h);
}
function smallMap(ctx) {
  const w = 60, h = 44, x0 = 8, y0 = H - h - 8, X = (x) => x0 + (x + HX) / (HX * 2) * w, Y = (z) => y0 + (z + HZ) / (HZ * 2) * h;
  ctx.fillStyle = '#1b2530b8'; ctx.fillRect(x0 - 2, y0 - 2, w + 4, h + 4);
  ctx.fillStyle = '#8d6a55';
  for (const o of ROCKS) { ctx.beginPath(); ctx.arc(X(o.x), Y(o.z), o.r / 2, 0, 7); ctx.fill(); }
  for (const u of s.S.units) {
    const n = u.kind === 'nest' ? 5 : 2.2;
    ctx.fillStyle = u.id === s.in ? '#fff' : u.side ? TEAL : s.sel.has(u.id) ? GOLD : '#ff9a4a';
    ctx.fillRect(X(u.x) - n / 2, Y(u.z) - n / 2, n, n);
  }
  const c = s.in != null ? s.last : s.cam, f = dir(s.in != null ? s.yaw : s.cam.yaw);
  ctx.strokeStyle = '#ffffffc0'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.arc(X(c.x), Y(c.z), 3.4, 0, 7); ctx.moveTo(X(c.x) + f.x * 3.4, Y(c.z) + f.z * 3.4); ctx.lineTo(X(c.x) + f.x * 8, Y(c.z) + f.z * 8); ctx.stroke();
}
function hint() {
  const L = s.learned;
  if (s.in != null) return !L.has('out') && s.S.t < 200 ? (s.last.kind === 'buggy' ? 'It drives where you look · B boosts' : 'Hold A to fire · aim at the cores') : '';
  if (!L.has('pick')) return 'Stick moves the view · A picks a squad';
  if (!L.has('send')) return 'Point somewhere · X sends them';
  if (!L.has('in')) return 'Y: jump in and fight yourself';
  return '';
}
function hud(ctx, k) {
  const S = s.S, T = (str, x, y, o) => k.ui.text(ctx, str, x, y, { size: 9, shadow: true, color: PAPER, ...o });
  if (s.state === 'crowd') { k.ui.hud(ctx, { left: ['CROWD TEST', PAPER], right: [`${Math.ceil(CROWD_SECS - s.crowd.t)}`, PAPER] }); return; }
  ctx.fillStyle = '#18202a70'; ctx.fillRect(k.view.x, k.insetTop + 1, k.cover ? k.hudRight : k.view.w, 16);
  k.ui.hud(ctx, { left: [`ARMY ${mine(S).length}`, '#ffb066'], center: [`NESTS ${nests(S).length}`, TEAL], right: [clock(S.t), PAPER] });
  smallMap(ctx);
  if (s.in == null) {
    for (const u of S.units) {
      const full = KINDS[u.kind].hp;
      if (u.hp >= full && !s.sel.has(u.id)) continue;
      const p = view?.onScreen(u.x, u.y + (u.kind === 'nest' ? 5.6 : u.kind === 'lancer' ? 4.2 : 3), u.z);
      if (p) bar(ctx, p.x - 7, p.y, 14, u.hp / full, u.side ? TEAL : GOLD, 2);
    }
    if (s.aim && view) {
      const p = s.aim.mid ? { x: W / 2, y: H / 2 } : view.onScreen(s.aim.x, 0.3, s.aim.z);
      const over = nearest(S.units, s.aim, 2.4);
      if (p) {
        ctx.strokeStyle = !over ? PAPER : over.side ? RED : GOLD; ctx.lineWidth = 1.4;
        const r = s.hold > 0.25 ? 26 : 9;
        for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(p.x, p.y, r, i * 1.571 + 0.35, i * 1.571 + 1.22); ctx.stroke(); }
      }
      if (over && p) T(KINDS[over.kind].name, p.x, p.y + 18, { size: 8, color: over.side ? TEAL : GOLD });
    }
    const line = chosen();
    if (line) T(line, W / 2 + 10, H - 24, { color: GOLD });
    if (S.back > 0) T(`Jump in again in ${Math.ceil(S.back)}`, W / 2 + 10, H - 36, { color: RED });
  } else if (s.blend > 0.7) {
    const u = s.last, c = s.hit > 0 ? '#fff' : s.onCore ? GOLD : s.onFoe ? RED : PAPER;
    ctx.strokeStyle = c; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.arc(W / 2, H / 2, s.onCore ? 4 : 6, 0, 7); ctx.stroke();
    ctx.fillStyle = c; ctx.fillRect(W / 2 - 0.7, H / 2 - 0.7, 1.4, 1.4);
    if (s.hit > 0) for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { ctx.beginPath(); ctx.moveTo(W / 2 + a * 8, H / 2 + b * 8); ctx.lineTo(W / 2 + a * 12, H / 2 + b * 12); ctx.stroke(); }
    const f = u.hp / KINDS[u.kind].hp;
    bar(ctx, W / 2 - 30, H - 14, 60, f, f < 0.35 ? RED : GOLD, 5);
    T(KINDS[u.kind].name, W / 2, H - 21, { size: 8 });
    if (s.hurt > 0) { const g = ctx.createRadialGradient(W / 2, H / 2, 90, W / 2, H / 2, 200); g.addColorStop(0, '#ff5a3000'); g.addColorStop(1, `rgba(255,80,40,${s.hurt})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  }
  const h = hint();
  if (h) T(h, W / 2 + (s.in == null ? 10 : 0), s.in == null ? H - 10 : H - 34, { size: 8.5 });
}

// ---------------------------------------------------------------- the game

export default {
  title: 'Shardfront',
  pad: 'fps',
  padLabels: { a: 'PICK/FIRE', b: 'CLEAR/HOP', x: 'SEND', y: 'JUMP IN', l: 'ALL', r: 'IN VIEW' },
  keys: {
    a: { keys: ['Space', 'KeyZ'], label: 'Pick / fire' }, b: { keys: ['KeyX', 'KeyR'], label: 'Clear / hop, boost' }, x: { keys: ['KeyC'], label: 'Send / follow me' }, y: { keys: ['KeyF'], label: 'Jump in / out' },
    l: { label: 'Pick all' }, r: { label: 'Pick all in view' }, zr: { label: 'Fire' },
  },
  renderer: 'webgpu', wideView: true, mouseLook: true, graphics: { resolution: true }, music: true,
  noticeRow: 62,
  background: '#ecd3b8',

  init(k) {
    if (k.three) {
      view = createView(k);
      k.quality.define(LEVELS, { start: 1 });
    }
    s = null;
    s = fresh();
    toTitle(k);
  },
  inMenu: () => s.state === 'title' || s.state === 'over',

  save() {
    if (s.state === 'play' && !s.S.over) return { S: pack(s.S), cam: { ...s.cam } };
    return s.kept && { S: pack(s.kept.S), cam: s.kept.cam };       // (the crowd test, the title: the battle you were in)
  },
  load(d, k, how = {}) {
    s.kept = { S: unpack(d.S), cam: { ...s.cam, ...d.cam } };
    if (how.opening && !k.launch?.continue) toTitle(k); else goOn(k);
  },
  continue: () => { const S = s.state === 'play' ? s.S : s.kept?.S; return S && !S.over ? { title: `${count(nests(S).length, 'nest')} to go`, line: `${mine(S).length} in your army` } : null; },
  saveVersion: 1,

  update(dt, k) {
    s.hit = Math.max(0, s.hit - dt); s.hurt = Math.max(0, s.hurt - dt);
    const to = s.in != null ? 1 : 0;
    s.blend = to > s.blend ? Math.min(1, s.blend + dt / 0.6) : Math.max(0, s.blend - dt / 0.6);
    if (s.state === 'title') { s.cam.yaw += dt * 0.05; return; }
    if (s.state === 'over') return;
    if (s.state === 'crowd') crowd(k, dt); else if (s.in != null) inside(k, dt); else above(k, dt);
    if (s.state === 'title' || s.state === 'over') return;
    step(s.S, dt);
    hear(k);
    if (s.in != null) {
      const u = unitOf(s.S, s.in);
      if (!u) { if (s.state === 'crowd') s.in = null; else { k.notice('You went down'); jumpOut(k, true); } }
    }
    for (const id of s.sel) if (!unitOf(s.S, id)) s.sel.delete(id);
    if (s.S.over) ended(k);
  },

  draw(ctx, k) {
    const dt = Math.min(0.05, Math.max(0, k.time - s.drawn)); s.drawn = k.time;
    if (s.crowd && s.state === 'crowd') { const now = performance.now(); if (s.crowd.last && s.crowd.t > 1.5 && now - s.crowd.last < 500) s.crowd.frames.push(now - s.crowd.last); s.crowd.last = now; }
    if (view) {
      k.quality.setMode(PRESET[k.graphics.mode] ?? 'auto');
      k.quality.hold(s.state === 'title' || s.state === 'over');
      view.setLevel(k.quality.current);
      if (k.desktop && k.graphics.resolution !== 'auto') k.renderScale = k.graphics.resolution; else k.renderScale = k.quality.current.scale;
      if (s.last && s.blend > 0) s.eye = view.eye(s.last, s.yaw, s.pitch);
      view.draw({ S: s.S, cam: s.cam, blend: s.blend, eye: s.blend > 0 ? s.eye : null, yaw: s.yaw, pitch: s.pitch, me: s.blend > 0 ? s.last : null, sel: s.sel, dt });
    }
    if (s.state === 'play' || s.state === 'crowd') hud(ctx, k);
  },
};

export const _debug = { get state() { return s; } };
