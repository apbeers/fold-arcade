// Cragmoor: Online servers (docs/online.md). A screen of rows like Worlds: create a server, join one
// (scan its QR code or type its id), and the servers this phone joined, to rejoin. The kit does the
// talking and the screens over the game that need a camera or a keyboard (k.online); joining is
// together.js's guest over the online link. Opened from the title (Online, or Y), Worlds and Options.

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

function canGo() {
  if (T.online) { toast('Leave this server first'); return false; }
  if (T.active) { toast('Stop playing together with phones first'); return false; }
  return true;
}

export const createServer = () => once(async () => {
  if (!canGo()) return;
  const s = await kk.online.ui.create(`${kk.online.name || 'Our'}’s world`);
  if (!s) return;
  refresh();
  closeScreen(S);
  T.joinOnline(s);
});

export const joinServer = (id) => once(async () => {
  if (!canGo()) return;
  id ||= await kk.online.ui.join();
  if (!id) return;
  let info;
  try { info = await kk.online.serverInfo(id); } catch (e) { toast(e.message, '#ff9a8a'); return; }
  if (info.game && info.game !== 'cragmoor') { toast('That server is for another game', '#ff9a8a'); return; }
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
  if (T.online) return T.onlineRows();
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
  if (T.online) return ['The world runs on the server, day and night.', 'Your phone keeps a copy: Leave to play on alone.'];
  return [
    list.length ? 'Servers you joined are listed: pick one to go back.' : 'Create one for your friends, or join theirs.',
    'No password: the server id is the key. Share it with friends.',
    'Your name: Settings → Account, on the arcade’s home screen.',
  ];
}
