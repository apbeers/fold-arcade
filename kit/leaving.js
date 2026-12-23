// Leaving a page: one way out, so nothing of it stays behind. An installed app on iOS keeps the page before
// frozen for a while; if that one still has a write or a database connection open, the next page's storage waits
// behind it until the app is closed all the way ("This device's storage isn't answering"). So every way out ends
// the same: the game saves, the storage finishes, whatever didn't is put aside for the next page (vault.js),
// the connection is closed, and only then the page goes. It fades out meanwhile (motion.js).
//
//   leaving.go(url, how)     leave for another page (url null: this page opened again). how: a word for the log
//   leaving.on(fn)           something to do first (a game saves and stops); may return a promise
//   leaving.last             how the page before this one was left: { how, ms, waiting, kept, lost }, or null
//
// A link to another page of the arcade goes the same way. A swipe back or the system closing the page can't wait: there the same happens at once (pagehide), without
// the finishing. A page that comes back from the browser's cache is opened again: its storage was closed.

import { vault } from './vault.js';
import { leave, stay } from './motion.js';

const MOST = 3000, MORE = 7000;       // ms for saving; and more if what's left is too much to put aside
const first = new Set();
const within = (p, ms) => Promise.race([Promise.resolve(p).catch(() => {}), new Promise((r) => setTimeout(r, ms))]);
const page = typeof document === 'undefined' ? null : document;
let going = null;
const last = (() => { try { return JSON.parse(vault.tab.get('left')); } catch { return null; } })();
vault.tab.set('left', null);

function letGo(how, t0) {
  const r = vault.leave();
  if (r) vault.tab.set('left', JSON.stringify({ how, ms: Date.now() - t0, ...r }));
}
export const leaving = {
  last,
  on(fn) { first.add(fn); return () => first.delete(fn); },
  go(url = null, how = 'reload') {
    return going ||= (async () => {
      const t0 = Date.now(), gone = leave(url);
      const slow = setTimeout(() => { stay(); import('./notice.js').then((n) => n.notice('Saving…', { id: 'leaving', sticky: true })); }, 500);
      await within(Promise.all([...first].map(async (fn) => fn())), MOST);
      await within(vault.idle(), Math.max(0, MOST - (Date.now() - t0)));
      if (vault.tuck().lost) await within(vault.idle(), MORE);
      clearTimeout(slow);
      await gone;
      letGo(how, t0);
      if (url) location.href = url; else location.reload();
    })();
  },
};
if (page) {
  addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.hasAttribute('download')) return;
    if (a.origin !== location.origin || (a.pathname === location.pathname && a.search === location.search)) return;
    e.preventDefault();
    leaving.go(a.href, 'link');
  });
  addEventListener('pagehide', () => {
    letGo('closed', Date.now());
    // (told it's going, and it isn't: a page that's still running saves again)
    setTimeout(() => { if (!going) vault.stay(); }, 300);
  });
  addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
  // In the background nothing stays open either: iOS may stop the app there at any moment.
  addEventListener('visibilitychange', () => { if (page.hidden) setTimeout(() => { if (page.hidden) vault.rest(); }, 0); });
}
