// Online play: an account for this phone, cloud saves, and always-on game servers (docs/online.md).
// Everything here is an extra: the arcade works with no connection, and every call below fails
// gently (a rejected promise with a plain message, or nothing at all for background syncing).
//
// The account: a random id (a UUID) and a random character name, made by the server the first
// time it's needed. The id IS the account: no password. Settings shows it, renames it, and saves
// or loads a recovery file (fold-arcade-account.json) to take it to another phone or browser.
//
//   account()                    { id, name, cloud, synced } or null (no network needed)
//   await ensureAccount()        the account, made on the server first if there isn't one
//   await rename(name)           a new character name (1-24 characters)
//   recoveryFile()               { name, text } for the account; downloadRecovery() saves or shares it
//   await importRecovery(text)   adopt an account from its file: preferences and cloud saves come back
//   setCloud(on), cloudOn()      cloud saves on or off (on once there's an account)
//   await syncAll()              push this phone's saves now (Settings → Sync now)
//   await restoreSaves()         bring the account's cloud saves onto this phone
//
// Game servers (a game asks through k.online, made by createOnline() in kit.js):
//   await createServer(game, name, settings)  -> { id, game, name, ... }   (remembered on this phone; settings: the game's own, optional)
//   await serverInfo(id)            -> { id, game, name, owner_name, online: [names] }
//   await myServers(game)           -> servers this account joined (and ones remembered here)
//   onlineNet(serverId)             a net for Session: pair(false) -> a link over a websocket
//
// The server lives at ONLINE_URL; localStorage 'fold-arcade.online-url' or ?online=<url> override it.

import { jsQR, qrcode } from './vendor/qr.min.js';
import { Session } from './session.js';
import { settings, onSettingsChange } from './storage.js';
import { makeDB, putDB } from './db.js';
import { encode, decode } from './backup.js';
import { peekSave } from './saves.js';

// The Heroku app 'fold-arcade'. Empty would mean online play says it isn't set up yet and sends nothing.
export const ONLINE_URL = 'https://fold-arcade-01fd476582a6.herokuapp.com';
const ROOT = 'fold-arcade.';
const ACCOUNT = `${ROOT}account`;
const SERVERS = `${ROOT}online-servers`;       // servers joined on this phone: [{ id, game, name, last }]
const SYNCED = `${ROOT}cloud-state`;           // what was last sent: { 'game/slot': { h, at } }
const SAVE_EVERY = 60e3;                       // a game's save: at most once a minute
const WORLD_EVERY = 5 * 60e3;                  // a world's snapshot: at most every 5 minutes
const MAX_BYTES = 5 * 1024 * 1024;
const KEEPALIVE_MAX = 60000;                   // fetch keepalive's limit is 64 KB
export const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const read = (key, fallback = null) => { try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } };
const write = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch { return false; } };

export function onlineUrl() {
  let q = null;
  try { q = new URLSearchParams(location.search).get('online'); } catch { /* no location */ }
  let saved = null;
  try { saved = localStorage.getItem(`${ROOT}online-url`); } catch { /* blocked */ }
  return (q || saved || ONLINE_URL).replace(/\/+$/, '');
}
const wsUrl = () => onlineUrl().replace(/^http/, 'ws');

// ---------------------------------------------------------------- talking to the server
export const onlineReady = () => !!onlineUrl();
async function api(path, { method = 'GET', body, keepalive = false, timeout = 12000 } = {}) {
  if (!onlineReady()) throw new Error('Online play isn’t set up yet');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('No connection: online play needs the internet');
  let r;
  try {
    r = await fetch(onlineUrl() + path, {
      method, keepalive, headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout?.(timeout),
    });
  } catch { throw new Error('Couldn’t reach the Fold Arcade server'); }
  if (r.status === 404) { const e = new Error('Not found'); e.status = 404; throw e; }
  if (!r.ok) { const e = new Error(`The server said no (${r.status})`); e.status = r.status; throw e; }
  return r.status === 204 ? null : r.json().catch(() => null);
}

// ---------------------------------------------------------------- the account
export function account() {
  const a = read(ACCOUNT);
  return a && typeof a.id === 'string' && UUID.test(a.id) ? a : null;
}
function setAccount(a) { write(ACCOUNT, a); emit(); }
const listeners = new Set();
// Hear about account changes (name, syncing): Settings redraws with it.
export function onAccountChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { for (const fn of listeners) { try { fn(account()); } catch { /* theirs */ } } }

let making = null;
export function ensureAccount() {
  const a = account();
  if (a) return Promise.resolve(a);
  making ||= api('/api/devices', { method: 'POST', body: {} }).then((d) => {
    if (!d?.id) throw new Error('The server didn’t make an account');
    const acc = { id: d.id, name: d.name, created: d.created, cloud: true, synced: null };
    setAccount(acc);
    pushPrefs().catch(() => {});
    return acc;
  }).finally(() => { making = null; });
  return making;
}

export async function rename(name) {
  name = String(name || '').trim().slice(0, 24);
  if (!name) throw new Error('A name needs at least one letter');
  const a = await ensureAccount();
  const d = await api(`/api/devices/${a.id}`, { method: 'PATCH', body: { name } });
  setAccount({ ...account(), name: d?.name || name });
  return account().name;
}

// Fetch the account from the server (its name may have been changed by staff or another phone).
export async function refreshAccount() {
  const a = account();
  if (!a) return null;
  const d = await api(`/api/devices/${a.id}`);
  if (d?.name && d.name !== a.name) setAccount({ ...account(), name: d.name });
  return account();
}

export const cloudOn = () => { const a = account(); return !!a && a.cloud !== false; };
export function setCloud(on) { const a = account(); if (a) setAccount({ ...a, cloud: !!on }); }

// ---------------------------------------------------------------- preferences (the arcade's settings)
let prefsTimer = 0;
export async function pushPrefs() {
  const a = account();
  if (!a) return;
  await api(`/api/devices/${a.id}`, { method: 'PATCH', body: { prefs: settings.all() } });
}
// Keep the account's copy of the settings up to date (called once per page).
let watching = false;
export function watchPrefs() {
  if (watching) return;
  watching = true;
  onSettingsChange(() => {
    if (!account()) return;
    clearTimeout(prefsTimer);
    prefsTimer = setTimeout(() => pushPrefs().catch(() => {}), 2000);
  });
}

// ---------------------------------------------------------------- the recovery file
export function recoveryFile() {
  const a = account();
  if (!a) return null;
  return { name: 'fold-arcade-account.json', text: JSON.stringify({ id: a.id, name: a.name, exported: new Date().toISOString() }, null, 2) };
}
export async function downloadRecovery() {
  const f = recoveryFile();
  if (!f) throw new Error('No account yet');
  const file = new File([f.text], f.name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Fold Arcade account' }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  }
  const el = document.createElement('a');
  el.href = URL.createObjectURL(file); el.download = f.name; el.click();
  setTimeout(() => URL.revokeObjectURL(el.href), 5000);
  return 'saved';
}
// The id in a recovery file (or pasted text), or null.
export function readRecovery(text) {
  let id = null;
  try { const d = JSON.parse(text); id = typeof d?.id === 'string' ? d.id : typeof d === 'string' ? d : null; } catch { id = String(text || ''); }
  id = id?.trim();
  const m = id?.match(UUID);
  return m && m[0].length === id.length ? id.toLowerCase() : null;
}
// Adopt an account on this phone: its name, its preferences, its cloud saves.
export async function importRecovery(text) {
  const id = readRecovery(text);
  if (!id) throw new Error('That isn’t a Fold Arcade account file');
  let d;
  try { d = await api(`/api/devices/${id}`); } catch (e) { throw e.status === 404 ? new Error('The server doesn’t know that account') : e; }
  const prev = account();
  setAccount({ id: d.id || id, name: d.name, created: d.created, cloud: prev?.cloud ?? true, synced: null });
  write(SYNCED, {});
  if (d.prefs && typeof d.prefs === 'object' && Object.keys(d.prefs).length) settings.replace(d.prefs);
  let saves = 0;
  try { saves = await restoreSaves(); } catch (e) { console.warn('online: saves not restored', e); }
  return { name: d.name, saves };
}

// ---------------------------------------------------------------- cloud saves
const hash = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36) + ':' + s.length; };
const synced = () => read(SYNCED, {}) || {};
function noteSynced(key, h) {
  write(SYNCED, { ...synced(), [key]: { h, at: Date.now() } });
  const a = account();
  if (a) setAccount({ ...a, synced: Date.now() });
}
const slotKey = (game) => `${ROOT}${game}.save`;

function putSave(game, slot, data, version, { keepalive = false } = {}) {
  const a = account();
  return api(`/api/devices/${a.id}/saves/${encodeURIComponent(game)}/${encodeURIComponent(slot)}`, { method: 'PUT', body: { data, version }, keepalive, timeout: 30000 });
}

// The game's save slot (as the kit keeps it: saves.js), if it changed since it was last sent.
async function pushSlot(game, { keepalive = false } = {}) {
  if (!cloudOn()) return false;
  const raw = await peekSave(game);
  if (!raw) return false;
  let slot;
  try { slot = JSON.parse(raw); } catch { return false; }
  const h = hash(JSON.stringify(slot.data));
  const key = `${game}/save`;
  if (synced()[key]?.h === h) return false;
  if (keepalive && raw.length > KEEPALIVE_MAX) return false;
  await putSave(game, 'save', slot, slot.v || 1, { keepalive });
  noteSynced(key, h);
  return true;
}

// A world kept in k.db: every entry under its prefixes, typed arrays as base64.
async function worldSnapshot(game, prefixes) {
  const db = makeDB(game);
  if (!db) return null;
  const entries = [];
  for (const p of prefixes) for (const key of await db.keys(p)) entries.push([key, await db.get(key)]);
  return { entries: encode(entries), at: Date.now() };
}
async function pushWorld(game, w) {
  if (!cloudOn() || !w?.id) return false;
  const snap = await worldSnapshot(game, w.prefixes || [`${w.id}:`]);
  if (!snap) return false;
  if (w.meta) snap.meta = w.meta;
  const body = JSON.stringify(snap.entries);
  if (body.length > MAX_BYTES) { console.info(`online: ${game} world ${w.id} is ${Math.round(body.length / 1e6)} MB, over the 5 MB cloud limit: not sent`); return false; }
  const key = `${game}/world:${w.id}`, h = hash(body);
  if (synced()[key]?.h === h) return false;
  await putSave(game, `world:${w.id}`, snap, 1);
  noteSynced(key, h);
  return true;
}

// ---------------------------------------------------------------- worlds backed up in parts (opt-in)
// Settings → Back up worlds: a world kept in k.db (cloudWorld) goes up in parts instead of one snapshot, so it
// has no 5 MB limit and only what changed is sent: its chunks grouped by region (8 × 8 chunks, split at
// 1.5 MB) as slots "wb:<id>:r<x>,<z>.<n>", the rest as "wb:<id>:meta.<n>", then the index "wb:<id>"
// ({ groups, probe, at, meta }) once every part is up. A part whose contents match what was last sent is
// skipped; at most PARTS_PER_RUN go up a time (throttled like the world snapshot), and an interrupted run
// carries on from where it stopped (each part is noted as sent when it lands). The server keeps every
// earlier version (never deletes) and refuses more than the account's share ("cloud storage full").
const PART_MAX = 1.5e6, REGION = 8, PARTS_PER_RUN = 24;
export const worldBackupOn = () => cloudOn() && !!account()?.worldBackup;
export function setWorldBackup(on) { const a = account(); if (a) setAccount({ ...a, worldBackup: !!on }); }
export async function pushWorldParts(game, w) {
  if (!cloudOn() || !w?.id) return { sent: 0, pending: false };
  const db = makeDB(game);
  if (!db) return { sent: 0, pending: false };
  const groups = new Map();
  for (const p of w.prefixes || [`${w.id}:`]) {
    for (const key of await db.keys(p)) {
      const m = /:(-?\d+),(-?\d+)$/.exec(key);
      const g = m ? `r${Math.floor(+m[1] / REGION)},${Math.floor(+m[2] / REGION)}` : 'meta';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(key);
    }
  }
  if (!groups.size) return { sent: 0, pending: false };
  const names = [], hashes = [];
  let sent = 0, pending = false;
  const send = async (name, part) => {
    const body = JSON.stringify(part), slot = `wb:${w.id}:${name}`, sk = `${game}/${slot}`, h = hash(body);
    names.push(name); hashes.push(h);
    if (synced()[sk]?.h === h) return;
    if (sent >= PARTS_PER_RUN) { pending = true; return; }
    await putSave(game, slot, { entries: part }, 1);
    noteSynced(sk, h);
    sent++;
  };
  for (const [g, keys] of [...groups].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    keys.sort();
    let part = [], size = 0, i = 0;
    for (const key of keys) {
      const v = await db.get(key);
      if (v == null) continue;
      const e = encode([key, v]);
      const n = JSON.stringify(e).length;
      if (part.length && size + n > PART_MAX) { await send(`${g}.${i++}`, part); part = []; size = 0; }
      part.push(e); size += n;
    }
    if (part.length) await send(`${g}.${i++}`, part);
  }
  if (!pending) {
    const index = { groups: names, probe: groups.get('meta')?.[0] || null, meta: w.meta || null };
    const ih = hash(JSON.stringify([names, hashes, index.probe])), sk = `${game}/wb:${w.id}`;
    if (synced()[sk]?.h !== ih) { await putSave(game, `wb:${w.id}`, { ...index, at: Date.now() }, 1); noteSynced(sk, ih); }
  }
  return { sent, pending };
}
// A world backed up in parts, brought onto this phone if it isn't here (restoreSaves).
async function restoreWorldParts(game, id, index) {
  const db = makeDB(game);
  if (!db || !Array.isArray(index?.groups)) return false;
  if (index.probe && (await db.get(index.probe)) != null) return false;        // already on this phone
  for (const name of index.groups) {
    const got = await api(`/api/devices/${account().id}/saves/${encodeURIComponent(game)}/${encodeURIComponent(`wb:${id}:${name}`)}`, { timeout: 60000 });
    const entries = decode(got?.data?.entries || []).filter((e) => Array.isArray(e) && typeof e[0] === 'string');
    if (entries.length) await putDB(entries.map(([k, v]) => [`${game}:${k}`, v]));
  }
  return true;
}

// Push every game's save slot now (Settings → Sync now).
export async function syncAll(games = []) {
  await ensureAccount();
  let n = 0;
  for (const g of games) if (await pushSlot(g).catch(() => false)) n++;
  await pushPrefs().catch(() => {});
  const a = account();
  if (a) setAccount({ ...a, synced: Date.now() });
  return n;
}

// Bring the account's cloud saves onto this phone. A game's slot is replaced only when the
// cloud's is newer (or there's none here); a world only when this phone doesn't have it.
export async function restoreSaves() {
  const a = account();
  if (!a) return 0;
  const list = await api(`/api/devices/${a.id}/saves`);
  let n = 0;
  for (const s of Array.isArray(list) ? list : []) {
    if (/^wb:[^:]+:/.test(s.slot)) continue;            // a world's part: brought with its index
    try {
      const got = await api(`/api/devices/${a.id}/saves/${encodeURIComponent(s.game)}/${encodeURIComponent(s.slot)}`, { timeout: 60000 });
      const data = got?.data;
      if (!data) continue;
      if (s.slot === 'save') {
        let here = null;
        try { here = JSON.parse(await peekSave(s.game) || 'null'); } catch { /* none readable */ }
        if (!here || !(here.at >= data.at)) { write(slotKey(s.game), data); n++; }
        noteSynced(`${s.game}/save`, hash(JSON.stringify(data.data)));
      } else if (/^wb:[^:]+$/.test(s.slot)) {
        if (await restoreWorldParts(s.game, s.slot.slice(3), data)) n++;
      } else if (s.slot.startsWith('world:') && Array.isArray(data.entries)) {
        const entries = decode(data.entries).filter((e) => Array.isArray(e) && typeof e[0] === 'string');
        const db = makeDB(s.game);
        if (!db || !entries.length) continue;
        if ((await db.get(entries[0][0])) != null) continue;        // already on this phone
        await putDB(entries.map(([k, v]) => [`${s.game}:${k}`, v]));
        n++;
      }
    } catch (e) { console.warn('online: a save didn’t come back', s, e); }
  }
  return n;
}

// The kit tells us after each save (kit.js autosave). Throttled; on leaving, sent with keepalive.
const lastPush = new Map(), timers = new Map(), worldPush = new Map();
export function savedGame(game, reason, world) {
  if (!cloudOn()) return;
  const now = Date.now(), since = now - (lastPush.get(game) || 0);
  const go = () => { lastPush.set(game, Date.now()); timers.delete(game); pushSlot(game).catch(() => {}); };
  if (since >= SAVE_EVERY) go();
  else if (!timers.has(game)) timers.set(game, setTimeout(go, SAVE_EVERY - since));
  if (world?.id) {
    const wk = `${game}/${world.id}`, wsince = now - (worldPush.get(wk) || 0);
    if (wsince >= WORLD_EVERY || (reason === 'now' && wsince >= 30e3)) {
      worldPush.set(wk, now);
      (worldBackupOn() ? pushWorldParts(game, world) : pushWorld(game, world)).catch((e) => { if (e?.status === 413) console.info(`online: ${game} world ${world.id}: cloud storage full`); });
    }
  }
}
// The page is going away: the save slot, if small enough for a keepalive request.
export function leaving(game) {
  if (!cloudOn()) return;
  clearTimeout(timers.get(game)); timers.delete(game);
  pushSlot(game, { keepalive: true }).catch(() => {});
}

// ---------------------------------------------------------------- game servers
const localServers = () => (read(SERVERS, []) || []).filter((s) => s && UUID.test(s.id));
export function rememberServer(s) {
  if (!s?.id) return;
  const list = localServers().filter((x) => x.id !== s.id);
  list.unshift({ id: s.id, game: s.game, name: s.name || 'Server', owner_name: s.owner_name || '', last: Date.now() });
  write(SERVERS, list.slice(0, 50));
}
export function forgetServer(id) { write(SERVERS, localServers().filter((x) => x.id !== id)); }

// settings: optional, the game's own (Cragmoor: { seed, mode, recipe }); the server checks them.
export async function createServer(game, name, settings) {
  const a = await ensureAccount();
  const s = await api('/api/servers', { method: 'POST', body: { device: a.id, game, name: String(name || '').trim().slice(0, 40) || undefined, ...(settings && typeof settings === 'object' ? { settings } : {}) } });
  if (!s?.id) throw new Error('The server didn’t make one');
  rememberServer({ ...s, owner_name: a.name });
  return s;
}
export async function serverInfo(id) {
  try { return await api(`/api/servers/${id}`); } catch (e) { throw e.status === 404 ? new Error('No server with that id (or it was closed)') : e; }
}
// Servers this account joined (from the server, newest first), plus ones remembered here.
export async function myServers(game) {
  const here = localServers().filter((s) => !game || s.game === game);
  const a = account();
  let there = [];
  if (a) { try { there = await api(`/api/devices/${a.id}/servers`) || []; } catch { /* offline: what we remember */ } }
  const out = new Map();
  for (const s of there) if (!game || s.game === game) out.set(s.id, { ...s, last: Date.parse(s.last_joined) || 0 });
  for (const s of here) if (!out.has(s.id)) out.set(s.id, s);
  return [...out.values()].sort((x, y) => (y.last || 0) - (x.last || 0));
}

// A link to a server for Session (kit/session.js): pair(false) opens the websocket and resolves
// once the server's world speaks (after { sys: 'waiting' } while it opens). Frames are { m }.
export function onlineNet(serverId, { onStatus = () => {} } = {}) {
  const net = {
    pairing: false,
    pair(asHost) {
      if (asHost) return Promise.reject(new Error('an online server hosts itself'));
      return ensureAccount().then((a) => connectPlay(serverId, a.id, onStatus));
    },
  };
  net.session = (opts) => new Session(net, opts);
  return net;
}

export function connectPlay(serverId, device, onStatus = () => {}) {
  return new Promise((resolve, reject) => {
    if (!onlineReady()) { reject(new Error('Online play isn’t set up yet')); return; }
    let ws;
    try { ws = new WebSocket(`${wsUrl()}/ws/play/${serverId}/?device=${device}`); } catch (e) { reject(new Error('Couldn’t reach the Fold Arcade server')); return; }
    let settled = false;
    const link = {
      queue: [], outbox: [], open: false, closed: false, isHost: false, reason: null,
      ready: null,
      send(m) {
        if (this.closed) return false;
        if (!this.open) { this.outbox.push(m); return true; }
        try { ws.send(JSON.stringify({ m })); return true; } catch { this._close(); return false; }
      },
      receive() { const q = this.queue; this.queue = []; return q; },
      close() { this._close(); unwatch(); try { ws.close(); } catch { /* gone */ } },
      _close() { if (this.closed) return; this.open = false; this.closed = true; },
      get buffered() { return ws.bufferedAmount || 0; },
    };
    const timer = setTimeout(() => fail(new Error('The server didn’t answer')), 60000);
    const fail = (e) => { link.close(); if (!settled) { settled = true; clearTimeout(timer); reject(e); } };
    ws.onopen = () => onStatus('connected');
    ws.onmessage = (e) => {
      let f;
      try { f = JSON.parse(e.data); } catch { return; }
      if (f?.sys === 'waiting') { onStatus('waiting'); return; }
      if (f?.sys === 'closed') { link.reason = f.reason || 'closed'; fail(new Error(closedText(f.reason))); return; }
      if (f && 'm' in f) {
        link.queue.push(f.m);
        if (!settled) {
          settled = true; clearTimeout(timer);
          link.open = true;
          for (const m of link.outbox.splice(0)) link.send(m);
          resolve(link);
        }
      }
    };
    ws.onerror = () => fail(new Error('Couldn’t reach the Fold Arcade server'));
    ws.onclose = () => { unwatch(); link._close(); fail(new Error(link.reason ? closedText(link.reason) : 'The server closed the connection')); };
    // Back from the background (or the back-forward cache), iOS may have dropped the socket without
    // a close event: a socket that isn't open any more closes the link, so the session ends.
    const look = () => { if (typeof document !== 'undefined' && document.hidden) return; if (ws.readyState > 1) { unwatch(); link._close(); fail(new Error('The connection to the server was lost')); } };
    const unwatch = () => { if (typeof removeEventListener === 'function') { removeEventListener('pageshow', look); removeEventListener('focus', look); } if (typeof document !== 'undefined') document.removeEventListener?.('visibilitychange', look); };
    if (typeof addEventListener === 'function') { addEventListener('pageshow', look); addEventListener('focus', look); }
    if (typeof document !== 'undefined') document.addEventListener?.('visibilitychange', look);
  });
}
export function closedText(reason) {
  return { archived: 'That server was closed', full: 'That server is full', failed: 'The server’s world couldn’t open', unknown: 'No server with that id' }[reason]
    || (reason ? `The server closed: ${reason}` : 'The server closed');
}

// ---------------------------------------------------------------- screens over the game (kit only)
// For games: create a server (name it), show a server's QR code and id to copy, and ask for an id
// (camera scan or typing). Games never touch the DOM: they call these through k.online.ui.
function h(tag, attrs = {}, ...children) { const n = document.createElement(tag); Object.assign(n, attrs); n.append(...children); return n; }

export function qrCanvas(text, scale = 4) {
  const qr = qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  const n = qr.getModuleCount(), c = h('canvas', { className: 'fa-net-qr', width: (n + 8) * scale, height: (n + 8) * scale });
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) g.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale);
  return c;
}

// What a server's QR code holds: a link that opens the game and joins (any UUID in it works too).
export function serverLink(game, id) {
  let base = 'https://andrewbeers.me/fold-arcade/';
  try { base = new URL('../', import.meta.url).href; } catch { /* keep */ }
  return `${base}play.html?g=${encodeURIComponent(game)}&join=${id}`;
}

export function createOnlineUI({ parent, placeOver, onOpenChange = () => {} }) {
  const box = h('div', { id: 'fa-online', hidden: true });
  parent.append(box);
  // typing a name or an id isn't playing: keys stay out of the game's controls
  for (const t of ['keydown', 'keyup']) box.addEventListener(t, (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
  let current = null;            // { finish(value) }
  let padTimer = 0, padPrev = [];

  function open(build) {
    current?.finish(null);
    return new Promise((resolve) => {
      let done = false;
      const cleanups = [];
      const finish = (v) => {
        if (done) return;
        done = true;
        cleanups.forEach((f) => f());
        clearInterval(padTimer);
        box.hidden = true; box.replaceChildren();
        current = null; onOpenChange(false);
        resolve(v);
      };
      current = { finish };
      onOpenChange(true);
      placeOver(box);
      box.hidden = false;
      const closeBtn = h('button', { className: 'fa-net-close', textContent: '✕', onclick: () => finish(null) });
      const ui = { finish, onClose: (f) => cleanups.push(f), primary: null };
      box.replaceChildren(closeBtn, ...build(ui));
      // keyboard and controllers: Escape / B close, Enter / A press the main button
      const key = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); }
        else if (e.key === 'Enter' && ui.primary && !['BUTTON', 'TEXTAREA'].includes(document.activeElement?.tagName)) { e.preventDefault(); e.stopPropagation(); ui.primary.click(); }
      };
      addEventListener('keydown', key, true);
      cleanups.push(() => removeEventListener('keydown', key, true));
      padPrev = [];
      padTimer = setInterval(() => {
        const gp = [...(navigator.getGamepads?.() || [])].find(Boolean);
        if (!gp) return;
        const now = gp.buttons.map((b) => b.pressed);
        if (now[1] && !padPrev[1]) finish(null);
        else if (now[0] && !padPrev[0]) (['BUTTON', 'INPUT'].includes(document.activeElement?.tagName) && document.activeElement.type !== 'text' ? document.activeElement : ui.primary)?.click();
        else {
          // the d-pad moves between the buttons and tick boxes (askText's examples)
          const step = (now[13] && !padPrev[13]) || (now[15] && !padPrev[15]) ? 1 : (now[12] && !padPrev[12]) || (now[14] && !padPrev[14]) ? -1 : 0;
          if (step) {
            const all = [...box.querySelectorAll('button, input[type=checkbox]')].filter((el) => el.offsetParent !== null);
            const i = all.indexOf(document.activeElement);
            all[(i < 0 ? (step > 0 ? 0 : all.length - 1) : i + step + all.length) % all.length]?.focus();
          }
        }
        padPrev = now;
      }, 80);
    });
  }

  const btn = (label, fn, cls = '') => h('button', { textContent: label, className: cls, onclick: fn });

  // Ask for a server's name. Resolves to the name, or null if closed.
  // Games use it for any short name too (button, placeholder: optional; inputMode 'numeric' for a number).
  function askName({ title = 'New server', value = '', help = 'Give it a name everyone will know.', button = 'Create', placeholder = 'Server name', inputMode = 'text' } = {}) {
    return open((ui) => {
      const input = h('input', { className: 'fa-online-input', value, maxLength: 40, placeholder, autocomplete: 'off', inputMode });
      const go = btn(button, () => ui.finish(input.value.trim() || value || 'My server'));
      ui.primary = go;
      setTimeout(() => input.focus(), 50);
      return [h('div', { className: 'fa-net-title', textContent: title }), h('div', { className: 'fa-net-help', textContent: help }), input, h('div', { className: 'fa-net-row' }, go, btn('Cancel', () => ui.finish(null)))];
    });
  }

  // A bigger text box, several lines (a description: Cragmoor's "Describe a world"). examples: chips that fill
  // the box with a tap (useful with a controller); toggles: [{ id, label, on }] tick boxes. Resolves to
  // { text, toggles: { id: true|false } }, or null if closed. Enter makes a new line; the button sends.
  function askText({ title = 'Describe it', value = '', help = '', button = 'OK', placeholder = '', maxLength = 400, examples = [], toggles = [] } = {}) {
    return open((ui) => {
      const area = h('textarea', { className: 'fa-online-input fa-online-text', value, maxLength, placeholder, rows: 4, autocomplete: 'off', spellcheck: true });
      const ticks = toggles.map((t) => {
        const box = h('input', { type: 'checkbox', checked: !!t.on });
        return { id: t.id, box, el: h('label', { className: 'fa-net-tick' }, box, h('span', { textContent: t.label })) };
      });
      const go = btn(button, () => {
        const text = area.value.trim();
        if (!text) { area.focus(); return; }
        ui.finish({ text, toggles: Object.fromEntries(ticks.map((t) => [t.id, t.box.checked])) });
      });
      ui.primary = go;
      const chips = examples.length ? h('div', { className: 'fa-net-chips' }, ...examples.map((ex) => btn(ex, () => { area.value = ex; go.focus(); }, 'fa-net-chip'))) : '';
      setTimeout(() => area.focus(), 50);
      return [h('div', { className: 'fa-net-title', textContent: title }), help ? h('div', { className: 'fa-net-help', textContent: help }) : '', area, chips,
        ...(ticks.length ? [h('div', { className: 'fa-net-row' }, ...ticks.map((t) => t.el))] : []), h('div', { className: 'fa-net-row' }, go, btn('Cancel', () => ui.finish(null)))];
    });
  }

  // A server's QR code and its id as text, with Copy.
  function showServer(server, { title, help } = {}) {
    return open((ui) => {
      const idText = h('input', { className: 'fa-online-id', readOnly: true, value: server.id });
      idText.onclick = () => idText.select();
      const copy = btn('Copy id', () => {
        idText.select();
        navigator.clipboard?.writeText(server.id).then(() => { copy.textContent = 'Copied'; }).catch(() => { try { document.execCommand('copy'); copy.textContent = 'Copied'; } catch { /* select is enough */ } });
      });
      const close = btn('Done', () => ui.finish(true));
      ui.primary = close;
      return [
        h('div', { className: 'fa-net-title', textContent: title || server.name || 'Server' }),
        h('div', { className: 'fa-net-stage' }, qrCanvas(serverLink(server.game || 'cragmoor', server.id))),
        h('div', { className: 'fa-net-help', textContent: help || 'Others scan this in their game (Online servers → Join), or copy the id and send it to them.' }),
        idText,
        h('div', { className: 'fa-net-row' }, copy, close),
      ];
    });
  }

  // Scan a server's QR code, or type / paste its id. Resolves to the id, or null.
  function askServerId({ title = 'Join a server' } = {}) {
    return open((ui) => {
      let camera = null, timer = 0;
      const help = h('div', { className: 'fa-net-help', textContent: 'Point the camera at the server’s code, or type or paste its id.' });
      const video = h('video', { className: 'fa-net-video', playsInline: true, muted: true, autoplay: true });
      const input = h('input', { className: 'fa-online-input', placeholder: 'Server id', autocomplete: 'off', spellcheck: false });
      const take = (text) => { const m = String(text || '').match(UUID); if (m) { ui.finish(m[0].toLowerCase()); return true; } return false; };
      const go = btn('Join', () => { if (!take(input.value)) help.textContent = 'That isn’t a server id: it looks like 8-4-4-4-12 letters and digits.'; });
      ui.primary = go;
      const stop = () => { clearTimeout(timer); camera?.getTracks().forEach((t) => t.stop()); camera = null; };
      ui.onClose(stop);
      if (navigator.mediaDevices?.getUserMedia) {
        navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then((stream) => {
          if (current?.finish !== ui.finish) { stream.getTracks().forEach((t) => t.stop()); return; }
          camera = stream; video.srcObject = stream;
          const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
          const tick = () => {
            if (!camera) return;
            if (video.videoWidth) {
              const s = Math.min(1, 640 / video.videoWidth);
              cv.width = Math.round(video.videoWidth * s); cv.height = Math.round(video.videoHeight * s);
              g.drawImage(video, 0, 0, cv.width, cv.height);
              const hit = jsQR(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
              if (hit && take(hit.data)) { stop(); return; }
            }
            timer = setTimeout(tick, 120);
          };
          tick();
        }).catch(() => { help.textContent = 'Camera not allowed: type or paste the server id instead.'; video.hidden = true; });
      } else video.hidden = true;
      return [h('div', { className: 'fa-net-title', textContent: title }), h('div', { className: 'fa-net-stage' }, video), help, input, h('div', { className: 'fa-net-row' }, go, btn('Cancel', () => ui.finish(null)))];
    });
  }

  // Save a file the game made (a world recipe, say): the phone's share sheet where there is one, else a
  // download. Behind a button, as phones only share or download on a tap. Resolves 'shared', 'saved' or null.
  function saveFile({ title = 'Save a file', help = '', name = 'file.json', text = '', type = 'application/json', button = 'Save' } = {}) {
    return open((ui) => {
      const note = h('div', { className: 'fa-net-help', textContent: help || name });
      const go = btn(button, async () => {
        const file = new File([text], name, { type });
        if (navigator.canShare?.({ files: [file] })) {
          try { await navigator.share({ files: [file], title: name }); ui.finish('shared'); return; } catch (e) { if (e.name === 'AbortError') return; }
        }
        const el = document.createElement('a');
        el.href = URL.createObjectURL(file); el.download = name; el.click();
        setTimeout(() => URL.revokeObjectURL(el.href), 5000);
        ui.finish('saved');
      });
      ui.primary = go;
      return [h('div', { className: 'fa-net-title', textContent: title }), note, h('div', { className: 'fa-net-row' }, go, btn('Cancel', () => ui.finish(null)))];
    });
  }

  // Open a file into the game (a world recipe): the phone's file picker, behind a button. Resolves to
  // { name, text } or null (closed). accept: the picker's filter; maxBytes: bigger files are refused.
  function openFile({ title = 'Open a file', help = '', accept = '.json,application/json,text/plain', button = 'Choose file', maxBytes = 1024 * 1024 } = {}) {
    return open((ui) => {
      const note = h('div', { className: 'fa-net-help', textContent: help });
      const input = h('input', { type: 'file', accept, hidden: true });
      input.onchange = async () => {
        const f = input.files?.[0];
        if (!f) return;
        if (f.size > maxBytes) { note.textContent = `That file is too big (${Math.round(f.size / 1024)} KB).`; return; }
        try { ui.finish({ name: f.name, text: await f.text() }); } catch { note.textContent = 'That file couldn’t be read.'; }
      };
      const go = btn(button, () => input.click());
      ui.primary = go;
      return [h('div', { className: 'fa-net-title', textContent: title }), note, input, h('div', { className: 'fa-net-row' }, go, btn('Cancel', () => ui.finish(null)))];
    });
  }

  // A short code the game made (a world code, say): as text with Copy, and as a QR code another phone scans
  // with scanCode. qr: what the QR holds (default the code). Resolves true when closed.
  function showCode({ title = 'Code', help = '', code = '', qr = null } = {}) {
    return open((ui) => {
      const text = h('textarea', { className: 'fa-online-id', readOnly: true, value: code, rows: Math.min(3, Math.ceil(code.length / 34)) });
      text.onclick = () => text.select();
      const copy = btn('Copy', () => {
        text.select();
        navigator.clipboard?.writeText(code).then(() => { copy.textContent = 'Copied'; }).catch(() => { try { document.execCommand('copy'); copy.textContent = 'Copied'; } catch { /* select is enough */ } });
      });
      const close = btn('Done', () => ui.finish(true));
      ui.primary = close;
      let stage = [];
      try { stage = [h('div', { className: 'fa-net-stage' }, qrCanvas(qr || code, 3))]; } catch { /* too long for a QR code: the text alone */ }
      return [h('div', { className: 'fa-net-title', textContent: title }), ...stage, h('div', { className: 'fa-net-help', textContent: help }), text, h('div', { className: 'fa-net-row' }, copy, close)];
    });
  }

  // Scan a QR code or type / paste a code (showCode's). check(text) returns what to keep (or null for not
  // one); resolves to that, or null (closed).
  function scanCode({ title = 'Enter a code', help = 'Point the camera at the code, or type or paste it.', placeholder = 'Code', button = 'OK', check = (t) => t.trim() || null } = {}) {
    return open((ui) => {
      let camera = null, timer = 0;
      const note = h('div', { className: 'fa-net-help', textContent: help });
      const video = h('video', { className: 'fa-net-video', playsInline: true, muted: true, autoplay: true });
      const input = h('input', { className: 'fa-online-input', placeholder, autocomplete: 'off', spellcheck: false });
      const take = (t) => { const v = check(String(t || '')); if (v != null) { ui.finish(v); return true; } return false; };
      const go = btn(button, () => { if (!take(input.value)) note.textContent = 'That isn’t a code this game knows.'; });
      ui.primary = go;
      const stop = () => { clearTimeout(timer); camera?.getTracks().forEach((t) => t.stop()); camera = null; };
      ui.onClose(stop);
      if (navigator.mediaDevices?.getUserMedia) {
        navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then((stream) => {
          if (current?.finish !== ui.finish) { stream.getTracks().forEach((t) => t.stop()); return; }
          camera = stream; video.srcObject = stream;
          const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
          const tick = () => {
            if (!camera) return;
            if (video.videoWidth) {
              const s = Math.min(1, 640 / video.videoWidth);
              cv.width = Math.round(video.videoWidth * s); cv.height = Math.round(video.videoHeight * s);
              g.drawImage(video, 0, 0, cv.width, cv.height);
              const hit = jsQR(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
              if (hit && take(hit.data)) { stop(); return; }
            }
            timer = setTimeout(tick, 120);
          };
          tick();
        }).catch(() => { video.hidden = true; });
      } else video.hidden = true;
      return [h('div', { className: 'fa-net-title', textContent: title }), h('div', { className: 'fa-net-stage' }, video), note, input, h('div', { className: 'fa-net-row' }, go, btn('Cancel', () => ui.finish(null)))];
    });
  }

  // A short message with OK (errors from the server, mostly).
  function tell(title, text) {
    return open((ui) => { const ok = btn('OK', () => ui.finish(true)); ui.primary = ok; return [h('div', { className: 'fa-net-title', textContent: title }), h('div', { className: 'fa-net-help', textContent: text }), h('div', { className: 'fa-net-row' }, ok)]; });
  }

  return { askName, askText, showServer, askServerId, showCode, scanCode, tell, saveFile, openFile, get open() { return !!current; }, close: () => current?.finish(null) };
}

// k.online for a game (kit.js): the account, its servers, screens, and the game's cloud save.
export function createOnline({ game, parent, placeOver, onOpenChange }) {
  const ui = parent ? createOnlineUI({ parent, placeOver, onOpenChange }) : null;
  let pendingJoin = null;
  try { pendingJoin = new URLSearchParams(location.search).get('join')?.match(UUID)?.[0] || null; } catch { /* none */ }
  watchPrefs();
  const o = {
    get url() { return onlineUrl(); },
    account, ensureAccount, rename,
    get name() { return account()?.name || null; },
    createServer: (name, settings) => createServer(game, name, settings),
    serverInfo, myServers: () => myServers(game), remember: (s) => rememberServer({ game, ...s }), forget: forgetServer,
    // A Session (kit/session.js) on an online server: await s.join() as a guest.
    session: (serverId, opts) => new Session(onlineNet(serverId, { onStatus: (st) => { o.status = st; } }), opts),
    status: null,
    closedText,
    // A server id from the link the game was opened with (?join=<id>), once.
    takeJoin() { const id = pendingJoin; pendingJoin = null; return id; },
    ui: ui && {
      ...ui,
      // Name a new server, make it and show its code. Resolves to the server, or null.
      async create(defaultName, settings) {
        const name = await ui.askName({ value: defaultName || `${account()?.name || 'My'}’s world` });
        if (name == null) return null;
        try { const s = await createServer(game, name, settings); await ui.showServer(s, { title: `${s.name || name} is ready` }); return s; } catch (e) { await ui.tell('Couldn’t make a server', e.message); return null; }
      },
      show: (server) => ui.showServer({ game, ...server }),
      join: () => ui.askServerId(),
    },
  };
  return o;
}
