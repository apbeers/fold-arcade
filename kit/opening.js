// Opening a page: every page and game opens along one path of named steps, and never ends in a black or silent
// screen. Two halves:
//
//   the watch    a small script inside each page itself (<script id="opening">, the same in play.html, index.html
//                and settings.html: kit/tests/opening.mjs checks), because it must run when nothing else arrives
//                (a dead service worker hangs every file). It draws "Opening..." from the first moment (a game's
//                page), counts the time since the last sign of life (a file arrived, the storage answered), and:
//                  no sign of life for 6 s      opens the page again by itself, once: never twice in a row
//                  that didn't help, or 10 s    says what it's waiting for, with Try again and Home; the work goes on
//                                               underneath. Storage that doesn't answer: close the app all the way
//                                               and open it again, the one thing known to help (iPhone, Dec 2026)
//                Seconds the page is hidden, asleep or busy working don't count.
//   this file    what the kit tells it: which step it's on, that the storage answered, that it's open.
//
//   opening.step(name)      'files' | 'data' | 'save' | 'start'      opening.title('Cragmoor')
//   opening.started()       the game runs: gone after its first picture; the steps and their times go in the debug log
//   opening.done()          open (a page that isn't a game)
//   opening.reopen(why)     an open page that broke (lost picture): open it again, or say so if that was just done
//   opening.again           this page was opened again (by itself or by the player) rather than anew
//   opening.playUnsaved(id) / unsaved(id)     the save can't be read: a new game that writes nothing, this once
//   watchFrames()           a page that isn't a game: opened again if it's black after the background

import { vault } from './vault.js';
import { cloud } from './vault-cloud.js';
import { leaving } from './leaving.js';
import { enter } from './motion.js';

const UNSAVED = 'unsaved';
const none = { step() {}, title() {}, alive() {}, done: () => null, reopen: () => false, again: false };
const o = (typeof window !== 'undefined' && window.faOpening) || none;

vault.onHeard(() => o.alive());

// How this page came to be, for the debug log: how the one before was left, and whether the browser had kept this one.
const came = () => ({ left: leaving.last && Object.entries(leaving.last).map(([k, v]) => `${k} ${v}`).join(', '), way: performance.getEntriesByType?.('navigation')[0]?.type });
// The message is up: which step, and what the storage still answers
async function stuck(what) {
  cloud.log?.add('page.stuck', { step: what, steps: o.steps?.map(([name, ms]) => `${name} ${ms}`).join(', '), before: o.before, ...came() }, { level: 'warning' });
  const storage = await vault.look().catch((e) => e?.name);
  let held = null;
  try { held = await Promise.race([navigator.locks.query().then((q) => q.held.map((l) => l.name).join(', ')), new Promise((r) => setTimeout(r, 1000, 'no answer'))]); } catch { /* not supported */ }
  cloud.log?.add('page.storage', { storage, locks: held }, { level: 'warning' });
  cloud.log?.flush();
}
if (o !== none) { o.told = stuck; if (o.shown) stuck(o.shown); }

function done(more = {}) {
  const r = o.done();
  enter();
  if (!r) return;
  if (leaving.last?.lost) import('./notice.js').then((n) => n.notice('The last moments before you left couldn’t be saved.', { tone: 'warn', ms: 8000 }));
  const late = r.shown || r.before || more.failed;
  cloud.log?.add('page.opened', { ms: r.ms, steps: r.steps.map(([name, ms]) => `${name} ${ms}`).join(', '), shown: r.shown, before: r.before, ...came(), ...more }, late ? { level: 'warning' } : {});
}
export const opening = {
  get again() { return o.again; },
  step: (name) => o.step(name),
  title: (t) => o.title(t),
  started: () => requestAnimationFrame(() => requestAnimationFrame(() => done())),
  done,
  reopen(why) { cloud.log?.add('page.reopened', { why }, { level: 'warning' }); return o.reopen(why); },
  playUnsaved(id) { vault.tab.set(UNSAVED, id); leaving.go(null, 'unsaved'); },
  unsaved(id) { const yes = vault.tab.get(UNSAVED) === id; if (yes) vault.tab.set(UNSAVED, null); return yes; },
};

export function watchFrames() {
  const check = () => {
    let drawn = false;
    requestAnimationFrame(() => { drawn = true; });
    setTimeout(() => { if (!drawn && !document.hidden) opening.reopen('frames'); }, 2000);
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
}
