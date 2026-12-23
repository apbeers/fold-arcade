// A clock that doesn't wait, for a bot whose code does (a retry, a "Cancel" after a moment, messages gathered up):
//
//   import '../lib/clock.mjs';        (first of the imports; the test itself is written as ever)
//
// Timers go off in their order and at their times, and Date and performance.now() say so, but as soon as nothing
// else is left to do the clock jumps to the next one: 30 seconds take a few milliseconds, and it goes the same on a
// busy machine as on an idle one. Only for what is all in this process: never with a real server
// (lib/platform-server.mjs), a worker or a file being waited for, which take real time.

const { setImmediate } = globalThis, RealDate = Date, start = Date.now();
const waiting = new Map();          // id -> { at, n (order), every, fn, args }
let now = start, last = 0, going = false;

class Timer {
  constructor(id) { this.id = id; }
  ref() { return this; } unref() { return this; } hasRef() { return true; }
  [Symbol.toPrimitive]() { return this.id; }
}
function add(fn, ms, args, every) {
  const wait = Math.max(1, Number(ms) || 0), id = ++last;
  waiting.set(id, { at: now + wait, n: id, every: every ? wait : 0, fn, args });
  if (!going) { going = true; setImmediate(next); }
  return new Timer(id);
}
// (each on its own turn of the loop, after every promise that could go on has)
function next() {
  let id = 0, t = null;
  for (const [i, w] of waiting) if (!t || w.at < t.at || (w.at === t.at && w.n < t.n)) { id = i; t = w; }
  if (!t) { going = false; return; }
  setImmediate(next);
  now = Math.max(now, t.at);
  if (t.every) { t.at = now + t.every; t.n = ++last; } else waiting.delete(id);
  t.fn(...t.args);
}
const drop = (t) => { if (t != null) waiting.delete(typeof t === 'object' ? t.id : Number(t)); };
globalThis.setTimeout = (fn, ms, ...args) => add(fn, ms, args, false);
globalThis.setInterval = (fn, ms, ...args) => add(fn, ms, args, true);
globalThis.clearTimeout = globalThis.clearInterval = drop;
globalThis.Date = class Date extends RealDate {
  constructor(...a) { if (a.length) super(...a); else super(now); }
  static now() { return now; }
};
performance.now = () => now - start;
