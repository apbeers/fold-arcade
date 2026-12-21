// Kart Rally two-phone races in Node: two copies of the game ("phones") joined by a laggy
// fake link, run through the real menus (Two phones → Host / Join), race each other in
// lockstep (kit/lockstep.js) with both players driven by the computer drivers' steering.
// Checks: the host picks the track, both phones run the identical race step for step, both
// players finish, both phones agree on the places, achievements go to each phone's own
// player, and a dropped link sends both back to the title with a message. Also: solo
// saves still resume, and taps work on the menus.
//
//   node tools/tests/bots/karts-twophones.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { Lockstep } from '../../../kit/lockstep.js';

// ---------------------------------------------------------------- a laggy fake link
let T = 0, seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
function makeLinks() {
  const mk = (isHost) => ({
    isHost, queue: [], open: true, closed: false, wire: null,
    send(m) { if (this.closed) return false; this.wire.push({ at: T + 1 + Math.floor(rand() * 5), m: JSON.parse(JSON.stringify(m)) }); return true; },
    receive() { const q = this.queue; this.queue = []; return q; },
    close() { this.closed = true; this.open = false; },
  });
  const A = mk(true), B = mk(false);
  A.wire = []; B.wire = [];
  // in order, as a WebRTC data channel delivers: nothing overtakes an earlier message
  const deliver = (from, to) => { while (from.wire.length && from.wire[0].at <= T) to.queue.push(from.wire.shift().m); };
  return { A, B, pump() { deliver(A, B); deliver(B, A); } };
}

// A canvas that accepts every call, so draw() can run for every screen.
const ctx = new Proxy({}, { get: (o, p) => (p in o ? o[p] : () => ({ addColorStop() {} })), set: (o, p, v) => { o[p] = v; return true; } });

async function phone(link) {
  const g = await loadGame('karts');
  g.achieved = [];
  g.k.achieve = (id) => g.achieved.push(id);
  g.k.ui = { ...g.k.ui, text() {}, hud() {}, panel() {}, blink: () => true };
  g.k.net = { Lockstep, host: () => Promise.resolve(link), join: () => Promise.resolve(link) };
  g.game.init(g.k);
  g.steps = new Map();
  g.debug.onStep = (f, h) => g.steps.set(f, h);
  return g;
}
const tick = (g) => { g.game.update(1 / 60, g.k); g.game.draw(ctx, g.k); };
const tap = (g, b) => { g.ctl.pressed = new Set([b]); tick(g); g.ctl.pressed = new Set(); };
const flush = () => new Promise((r) => setTimeout(r, 0));
// Each player drives like a computer kart (its own kart, lane 0, full speed).
function drive(g) {
  const s = g.debug.state, you = s.karts[s.me];
  const c = g.debug.aiControl({ ...you, lane: 0, top: 1, baseTop: 1 });
  g.ctl.held = new Set(c.gas ? ['a'] : c.brake ? ['b'] : []);
  g.ctl.x = c.steer;
}

// ---------------------------------------------------------------- pairing and the lobby
const net = makeLinks();
const A = await phone(net.A), B = await phone(net.B);
const both = (n, f) => { for (let i = 0; i < n; i++) { T++; net.pump(); f?.(); tick(A); tick(B); } };

tap(A, 'down'); tap(A, 'a');
check('Two phones is on the title menu', A.debug.state.state === 'net', A.debug.state.state);
tap(A, 'b');
check('B goes back from the two-phone screen', A.debug.state.state === 'title');
// by the menu's own buttons (a tap on one is its pick): the "Two phones" button, then ✕ (the page's back)
A.k.menu.choose('Two phones'); tick(A);
check('picking Two phones opens it', A.debug.state.state === 'net');
check('the page is on the kit menu frame, with a way back', A.k.menu.open && A.k.menu.page().title === 'Two phones' && A.k.menu.canBack());
A.k.menu.back(); tick(A);
check('✕ goes back', A.debug.state.state === 'title');

tap(A, 'down'); tap(A, 'a'); tap(A, 'a');            // Two phones → Host a race
tap(B, 'down'); tap(B, 'a'); tap(B, 'down'); tap(B, 'a');   // Two phones → Join a race
await flush();
both(20);
check('both phones reach the lobby', A.debug.state.state === 'lobby' && B.debug.state.state === 'lobby', `${A.debug.state.state}, ${B.debug.state.state}`);
check('the host sees the other phone waiting', A.debug.state.net.otherIn === true);
tick(A); tap(A, 'up'); tap(A, 'right');                        // (the highlight starts on Start race: up to the track)
both(20);
check('the host picks the track, and the other phone follows', A.debug.state.trackIndex === 1 && B.debug.state.trackIndex === 1, `${A.debug.track.name} / ${B.debug.track.name}`);
tap(B, 'right');
check('only the host can change the track', B.debug.state.trackIndex === 1);

// ---------------------------------------------------------------- a whole race
tap(A, 'down'); tap(A, 'a');                          // Start race
both(8);
check('the race starts on both phones', A.debug.state.state === 'countdown' && B.debug.state.state === 'countdown', `${A.debug.state.state}, ${B.debug.state.state}`);
check('each phone drives its own kart', A.debug.state.me === 0 && B.debug.state.me === 1);
let n = 0;
while (n < 60 * 240 && !(A.debug.state.state === 'results' && B.debug.state.state === 'results')) {
  both(1, () => { drive(A); drive(B); }); n++;
}
const sa = A.debug.state, sb = B.debug.state;
let same = 0, diff = 0;
for (const [f, h] of A.steps) if (B.steps.has(f)) { if (B.steps.get(f) === h) same++; else diff++; }
check('both phones run the identical race, step by step', same > 60 * 60 && diff === 0, `${same} steps equal, ${diff} differ`);
check('both phones reach the results', sa.state === 'results' && sb.state === 'results', `${sa.state}, ${sb.state} after ${(n / 60).toFixed(0)} s`);
check('both players finish three laps', sa.karts[0].done && sa.karts[1].done && sb.karts[0].done && sb.karts[1].done,
  sa.karts.map((kt) => `${kt.name} ${kt.done ? kt.time.toFixed(1) + 's' : kt.laps.length + ' laps'}`).join(', '));
check('both phones agree on the places', JSON.stringify(sa.final) === JSON.stringify(sb.final), `${sa.final.map((i) => sa.karts[i].name)}`);
check('the same finish times on both phones', sa.karts.every((kt, i) => kt.time === sb.karts[i].time));
check('no "out of sync" on either phone', !sa.desync && !sb.desync);
check('each phone gets Over the Line for its own player', A.achieved.includes('finish') && B.achieved.includes('finish'));
const winner = sa.final[0];
check('only the winner\'s phone gets Podium Top', winner > 1 ? !A.achieved.includes('win') && !B.achieved.includes('win') : [A, B][winner].achieved.includes('win') && ![A, B][1 - winner].achieved.includes('win'),
  `winner ${sa.karts[winner].name}; host ${A.achieved}, guest ${B.achieved}`);
check('a two-phone race is never saved to resume', A.game.save(A.k) === null && B.game.save(B.k) === null);

// ---------------------------------------------------------------- race again, then the link drops
both(2); tap(B, 'b');                                  // (the results page's back: the lobby)
tap(A, 'a');                                          // Race again
both(20);
check('both back in the lobby for another race', sa === A.debug.state && A.debug.state.state === 'lobby' && B.debug.state.state === 'lobby' && A.debug.state.net.otherIn);
tap(A, 'a');                                          // Start race
both(60 * 6, () => { drive(A); drive(B); });
check('a second race is under way', A.debug.state.state === 'race' && B.debug.state.state === 'race');
net.A.close(); net.B.close();
both(2);
check('a dropped link sends both phones to the title with a message',
  A.debug.state.state === 'title' && B.debug.state.state === 'title' && !A.debug.state.net && A.k.notices.some((n) => /Lost the other phone/.test(n[0])), JSON.stringify(A.k.notices));
check('back on the title, it\'s your own kart again', A.debug.state.me === 0 && B.debug.state.me === 0 && !B.debug.state.karts[1].name.startsWith('P'));

// leaving the lobby tells the other phone
{
  const net2 = makeLinks();
  const C = await phone(net2.A), D = await phone(net2.B);
  tap(C, 'down'); tap(C, 'a'); tap(C, 'a');
  tap(D, 'down'); tap(D, 'a'); tap(D, 'down'); tap(D, 'a');
  await flush();
  for (let i = 0; i < 20; i++) { T++; net2.pump(); tick(C); tick(D); }
  tap(D, 'b');                                        // the guest leaves
  for (let i = 0; i < 20; i++) { T++; net2.pump(); tick(C); tick(D); }
  check('leaving the lobby sends the other phone to the title, with a message',
    D.debug.state.state === 'title' && C.debug.state.state === 'title' && C.k.notices.some((n) => /other player left/.test(n[0])), JSON.stringify(C.k.notices));
}

// ---------------------------------------------------------------- solo: unchanged, saves resume
{
  const g = await phone(null);
  tap(g, 'a');
  check('A on the title still starts a race against the computer', g.debug.state.state === 'countdown' && g.debug.state.karts[1].ai);
  for (let i = 0; i < 60 * 8; i++) { drive(g); tick(g); }
  const saved = JSON.parse(JSON.stringify(g.game.save(g.k)));
  check('a solo race saves', saved && saved.karts.length === 4);
  const h = await phone(null);
  h.game.load(saved, h.k);
  check('and resumes from the save', h.debug.state.state === 'countdown' && Math.abs(h.debug.state.karts[0].x - saved.karts[0].x) < 1e-9);
}

done();
