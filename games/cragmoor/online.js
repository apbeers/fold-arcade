// Cragmoor: Online servers (docs/online.md): creating a server, joining one (scan its QR code or type
// its id), and the screen of rows over the game (in play: the Worlds tab's Online servers, or while on
// a server: who's here, its code, leaving). On the main menu they're Multiplayer's (title.js: its list,
// Join, Direct Connect, Add Server). The kit does the talking and the screens that need a camera or a
// keyboard (k.online); joining is together.js's guest over the online link.

import { S, kk, T, toast } from './state.js';
import { openScreen, closeScreen } from './screens.js';

let list = [], listAt = 0, busy = false;

export function openOnline() {
  if (!kk?.online) { toast('Online play isn’t available here'); return; }
  openScreen(S, 'online', { only: true });
  refresh();
}

function refresh() {
  listAt = Date.now();
  kk.online.myServers().then((l) => { list = l; }).catch(() => {});
  if (!kk.online.account() && navigator.onLine !== false) kk.online.ensureAccount().catch(() => {});
}

// Run one of the kit's screens at a time.
async function once(fn) {
  if (busy) return;
  busy = true;
  try { await fn(); } finally { busy = false; }
}

// A game left over from before (its link gone, or on the main menu) is ended; a live one isn't.
function canGo() {
  if (T.clearStale()) return true;
  toast(T.online ? 'Leave this server first' : 'Stop playing together with phones first');
  return false;
}
// A server joined or made is shown in Multiplayer again (title.js hides ones you removed).
function unhide(id) {
  const h = kk.store.get('hiddenServers', []) || [];
  if (h.includes(id)) kk.store.set('hiddenServers', h.filter((x) => x !== id));
}

// settings: { seed, mode, recipe } for a server made from a world recipe (title.js Add Server; recipe.js),
// or none (a world as designed).
export const createServer = (settings = null, name = null) => once(async () => {
  if (!canGo()) return;
  const s = await kk.online.ui.create(name || `${kk.online.name || 'Our'}’s world`, settings || undefined);
  if (!s) return;
  unhide(s.id);
  refresh();
  if (S.ui?.screen === 'online') closeScreen(S);
  T.joinOnline(s);
});

export const joinServer = (id) => once(async () => {
  if (!canGo()) return;
  id ||= await kk.online.ui.join();
  if (!id) return;
  let info;
  try { info = await kk.online.serverInfo(id); } catch (e) { toast(e.message, '#ff9a8a'); return; }
  if (info.game && info.game !== 'cragmoor') { toast('That server is for another game', '#ff9a8a'); return; }
  unhide(id);
  if (S.ui?.screen === 'online') closeScreen(S);
  T.joinOnline(info);
});

// The game was opened from a server's link (its QR code scanned with the phone's camera app).
export function joinFromLink() {
  const id = kk?.online?.takeJoin?.();
  if (id) joinServer(id);
}

export function onlineRows() {
  if (!kk?.online) return [{ label: 'Online play isn’t available here' }];
  if (T.online && T.s) return T.onlineRows();
  if (Date.now() - listAt > 15000) refresh();
  const name = kk.online.name;
  const rows = [
    { label: name ? `You: ${name}` : navigator.onLine === false ? 'No connection right now' : 'Making your account…', value: '' },
    { label: 'Create a server', value: 'New', action: true, change: () => createServer() },
    { label: 'Join a server', value: 'Scan or type', action: true, change: () => joinServer() },
  ];
  for (const s of list.slice(0, 7)) {
    rows.push({ label: `${s.name || 'Server'}${s.owner_name ? ` · ${s.owner_name}` : ''}`, value: 'Join', action: true, change: () => joinServer(s.id) });
  }
  return rows;
}

export function onlineHelp() {
  if (T.online && T.s) return ['The world runs on the server, day and night.', 'Your phone keeps a copy: Leave to play on alone.'];
  return [
    list.length ? 'Servers you joined are listed: pick one to go back.' : 'Create one for your friends, or join theirs.',
    'No password: the server id is the key. Share it with friends.',
    'Your name: Settings → Account, on the arcade’s home screen.',
  ];
}
