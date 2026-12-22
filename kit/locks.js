// One writer per game: the same game open in two tabs or windows (a computer, an iPad) would write over
// its own save and world. The first one to open holds a Web Lock ("fold-arcade:<id>"); a second one opens
// read only (health.js setReadOnly: the vault skips every write for the game) with a notice and
// "Play here instead". That asks the writer (BroadcastChannel) to save and let go, then reloads to take
// over, so it opens the newest save; the other one stops writing and says so. A writer that doesn't answer
// in 4 s has its lock taken anyway (steal).
// Without Web Locks (iOS before 15.4): a lease ('<id>/device/writer', vault.js), renewed every 2 s, taken over
// once it's 6 s old; the old writer sees it gone at its next renewal and stops.
//
//   const w = await claimWriter(id)    w.writer (true / false), w.beforeHandoff = async () => {...} (save first)

import { setReadOnly, makeNote, noteButton } from './health.js';
import { vault } from './vault.js';
import { opening } from './opening.js';
import { leaving } from './leaving.js';

const TAKE = 'take-over';          // this tab asked to take the game over, then reloaded (vault.tab: per tab)

export async function claimWriter(id) {
  const w = { writer: true, beforeHandoff: null };
  if (typeof document === 'undefined') return w;
  let taking = false;
  taking = vault.tab.get(TAKE) === id; vault.tab.set(TAKE, null);
  const chan = typeof BroadcastChannel === 'function' ? new BroadcastChannel('fold-arcade-writer') : null;
  const name = `fold-arcade:${id}`;

  const readOnly = (how) => {
    w.writer = false;
    setReadOnly(id, true);
    showNote(id, how);
  };
  const lost = () => { if (w.writer) readOnly('lost'); };
  async function handOff() {
    try { await Promise.race([w.beforeHandoff?.(), new Promise((r) => setTimeout(r, 3000))]); } catch { /* save what we can */ }
    lost();
  }

  if (navigator.locks?.request) {
    let release = null;
    const held = (lock) => {
      if (!lock) return null;
      w.writer = true;
      return new Promise((r) => { release = r; });
    };
    let got = await new Promise((resolve) => {
      const hold = (opts) => navigator.locks.request(name, opts, (lock) => { resolve(!!lock); return held(lock); })
        .catch((e) => { if (e?.name === 'AbortError') { resolve(false); lost(); } });
      if (!taking) { hold({ ifAvailable: true }); setTimeout(resolve, 3000, true); return; }      // (no answer at all: nobody else can hold it)
      // take over: ask the writer to save and let go, wait for the lock, steal it if it doesn't come
      chan?.postMessage({ take: id });
      const ac = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = setTimeout(() => { ac?.abort(); hold({ steal: true }); }, 4000);
      navigator.locks.request(name, ac ? { signal: ac.signal } : {}, (lock) => { clearTimeout(timer); resolve(true); return held(lock); })
        .catch((e) => { if (e?.name === 'AbortError' && w.writer && release) lost(); });
    });
    // just reloaded: this page before may not have let go yet
    for (let i = 0; !got && i < 6 && !taking && opening.again; i++) {
      await new Promise((r) => setTimeout(r, 250));
      got = await new Promise((resolve) => { navigator.locks.request(name, { ifAvailable: true }, (lock) => { resolve(!!lock); return held(lock); }).catch(() => lost()); });
    }
    if (!got) readOnly('busy');
    addEventListener('pagehide', () => release?.());       // (a page kept frozen would hold on to it)
    chan?.addEventListener('message', async (e) => {
      if (e.data?.take !== id || !w.writer) return;
      await handOff();
      release?.();
    });
    return w;
  }

  // ---------------------------------------------------------------- no Web Locks: a lease
  const me = Math.random().toString(36).slice(2);
  const lease = () => vault.get(id, 'device', 'writer', null);
  const take = () => vault.set(id, 'device', 'writer', { tab: me, at: Date.now() });
  const l = lease();
  if (taking) { chan?.postMessage({ take: id }); await new Promise((r) => setTimeout(r, 2500)); take(); }
  else if (!l || l.tab === me || Date.now() - l.at > 6000) take();
  else { readOnly('busy'); return w; }
  const renew = setInterval(() => {
    const now = lease();
    if (now && now.tab !== me) { clearInterval(renew); lost(); return; }
    take();
  }, 2000);
  chan?.addEventListener('message', async (e) => { if (e.data?.take === id && w.writer) { clearInterval(renew); await handOff(); } });
  addEventListener('pagehide', () => { if (w.writer && lease()?.tab === me) vault.del(id, 'device', 'writer'); });
  return w;
}

function showNote(id, how) {
  const go = () => { vault.tab.set(TAKE, id); leaving.go(null, 'take-over'); };
  const put = () => {
    const el = document.getElementById('fa-writer-note') || makeNote('fa-writer-note');
    el.querySelector('.fa-note-text').textContent = how === 'lost'
      ? 'You’re playing this in another tab or window now, so this one has stopped saving.'
      : 'This game is open in another tab or window, so nothing you do here is saved.';
    const acts = el.querySelector('.fa-note-actions');
    acts.replaceChildren(noteButton('Play here instead', go));
    el.hidden = false;
  };
  if (document.body) put(); else addEventListener('DOMContentLoaded', put, { once: true });
}
