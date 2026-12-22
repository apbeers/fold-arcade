// Going somewhere that takes a moment: into a friend's game, a world being opened. One wait at a time, for every
// game, so there is one place that knows what's being waited for: it says so (a page of k.menu, after a blink), it
// always has Cancel (B), and it always ends. A new one takes the place of the one before, and what a stopped one
// still finds out is dropped.
//
//   const ok = await k.going.to({
//     title: 'Opening Misty Heath', words: 'Reading it…',
//     run: async (g) => { ...; if (!g.on) return; ... },   the work. After each await: still wanted? (g.on)
//     stopped: () => {},            cancelled, or taken over by another: let go of what run holds
//     failed: (e) => 'the words',   what to say when it threw or took too long (e.code 'late')
//     secs: 12, most: 60 })         this long with no sign of life ends it, and this long in all (Infinity: as long as it moves)
//   resolves what run returned, or null if it was stopped or failed. Failed, it first asks Try again or Back, and
//   resolves with how that went. failed returning nothing: said elsewhere, no page.
//   g.say(words)   the step it's on; also a sign of life, as g.alive() is, and anything the phone's storage answers
//   k.going.on     something is under way;   k.going.stop()
//
// Seconds count while the page is shown, so a phone that slept in between isn't out of time.

import { vault } from './vault.js';

const BLINK_MS = 350, TICK_MS = 250, MOST_SECS = 60;

export function createGoing({ menu, log = () => null }) {
  let now = null, asking = null;      // under way; or failed, and Try again or Back is on screen
  vault.onHeard(() => { if (now) now.quiet = 0; });

  function to(o) {
    end('replaced');
    const g = { o, on: true, words: o.words || 'One moment…', quiet: 0, all: 0, timer: 0, at: Date.now(), done: null,
      say(words) { g.words = words; g.quiet = 0; if (g === now) menu.refresh?.(); },
      alive() { g.quiet = 0; } };
    now = g;
    const answer = new Promise((res) => { g.done = res; });
    g.timer = setInterval(() => tick(g), TICK_MS);
    if (o.atOnce) show(g);
    Promise.resolve().then(() => o.run(g)).then((v) => { if (g.on) { close(g); g.done(v); } }, (e) => fail(g, e));
    return answer;
  }
  function tick(g) {
    if (typeof document !== 'undefined' && document.hidden) return;
    g.quiet += TICK_MS; g.all += TICK_MS;
    if (g.quiet >= (g.o.secs || 12) * 1000 || g.all >= (g.o.most || MOST_SECS) * 1000) { fail(g, Object.assign(new Error('took too long'), { code: 'late' })); return; }
    if (g.all >= BLINK_MS && menu.page()?.going !== g) show(g);
  }
  const show = (g) => put(g, () => ({ title: g.o.title, items: [{ label: g.words, kind: 'note' }, { label: 'Cancel', pick: () => end('cancelled') }], back: () => end('cancelled'), going: g }));
  // (over the game's own menu, or in place of what an earlier one left there)
  function put(g, page) { if (menu.page()?.going) menu.replace(page); else if (menu.open) menu.push(page); else menu.show(page); }
  function close(g) {
    g.on = false; clearInterval(g.timer);
    if (now === g) now = null;
    if (menu.page()?.going) menu.pop();
  }
  function end(why) {
    if (asking) back();
    if (!now) return;
    const g = now;
    close(g);
    log()?.add('going.stopped', { what: g.o.what || g.o.title.split(' ')[0], why, step: g.words, ms: Date.now() - g.at });
    try { g.o.stopped?.(why); } catch (e) { console.warn(e); }
    g.done(null);
  }
  function fail(g, e) {
    if (!g.on) return;
    close(g);
    log()?.add('going.failed', { what: g.o.what || g.o.title.split(' ')[0], step: g.words, error: e?.code || e?.name, ms: Date.now() - g.at }, { level: 'warning' });
    console.warn(`${g.o.title}: didn’t work`, e);
    try { g.o.stopped?.('failed'); } catch (x) { console.warn(x); }
    const text = g.o.failed ? g.o.failed(e) : 'That didn’t work. Try again in a moment.';
    if (!text) { g.done(null); return; }
    asking = g;
    put(g, { title: g.o.title, warn: text, going: g, back,
      items: [{ label: 'Try again', main: true, pick: () => { asking = null; menu.pop(); to(g.o).then(g.done); } }, { label: 'Back', pick: back }] });
  }
  function back() {
    const g = asking;
    asking = null;
    if (menu.page()?.going) menu.pop();
    g?.done(null);
  }
  return { to, stop: () => end('cancelled'), get on() { return !!now; } };
}
