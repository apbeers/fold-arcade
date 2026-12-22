// Opening a page: every page and game opens along one path of named steps, and never ends in a black or silent
// screen. Two halves:
//
//   the watch    a small script inside each page itself (<script id="opening">, the same in play.html, index.html
//                and settings.html: bots/kit-opening.mjs checks), because it must run when nothing else arrives
//                (a dead service worker hangs every file). It draws "Opening..." from the first moment (a game's
//                page), counts the time since the last sign of life (a file arrived, the storage answered), and:
//                  no sign of life for 6 s      opens the page again by itself, once: never twice in a row
//                  that didn't help, or 10 s    says what it's waiting for, with Try again and Home; the work goes
//                                               on underneath, and the page opens by itself if it finishes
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

const UNSAVED = 'unsaved';
const none = { step() {}, title() {}, alive() {}, done: () => null, reopen: () => false, again: false };
const o = (typeof window !== 'undefined' && window.faOpening) || none;

vault.onHeard(() => o.alive());

function done(more = {}) {
  const r = o.done();
  if (!r) return;
  const late = r.shown || r.before || more.failed;
  cloud.log?.add('page.opened', { ms: r.ms, steps: r.steps.map(([name, ms]) => `${name} ${ms}`).join(', '), shown: r.shown, before: r.before, ...more }, late ? { level: 'warning' } : {});
}
export const opening = {
  get again() { return o.again; },
  step: (name) => o.step(name),
  title: (t) => o.title(t),
  started: () => requestAnimationFrame(() => requestAnimationFrame(() => done())),
  done,
  reopen(why) { cloud.log?.add('page.reopened', { why }, { level: 'warning' }); return o.reopen(why); },
  playUnsaved(id) { vault.tab.set(UNSAVED, id); location.reload(); },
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
