// The vault's online half: the player and this device on the platform server, and keeping every synced
// store (kit/vault.js) the same on all the player's devices (docs/online.md → Players, Cloud saves). The only
// file that talks to the server's player, save and sync endpoints. Nothing here is ever waited on by play: it
// works in the background, from what the vault already holds, and offline it simply waits.
//
// Sync, per cloud store (a game's or the platform's: 'g:<space>'; a world's: 'w:<space>/world.<id>'): pull
// what changed since the last pull (a piece not changed here is taken as it is; one changed here too goes to
// the merge), then upload the changed pieces with `base` = the revision they came from; a conflict is merged
// and uploaded again. Merge: a store's own merger (vault-cloud mergers: scores keep both lists), else the
// newest write wins. Worlds are registered on the server the first time they upload (their id as a UUID).
// When: at launch, when the app comes back to the front, on the server's `changed` nudge (the socket), a few
// seconds after a save, and every 30 s while anything is waiting; offline or failing, with a growing wait.
//
//   import { cloud } from './vault-cloud.js'
//   cloud.start()                     every page (updates.js startApp does it); cloud.syncNow()
//   cloud.player()                    { id, name, color, icon } or null; cloud.onPlayer(fn)
//   cloud.setName(name)               kept and sent when online
//   await cloud.playerCode()          the PRIVATE 6-word code (Settings only, never shared); newPlayerCode() replaces it
//   await cloud.friendCode()          the safe 5-word friend code (My code); newFriendCode(); peekFriend(code); addFriend(code)
//   await cloud.signIn(code)          this device becomes that player's (their saves come down, ours merge up)
//   cloud.addMe()                     { code, link, done: Promise<player>, cancel() }: a new device asks
//   await cloud.approve(code)         a signed-in device lets it in
//   await cloud.devices()             the player's devices; signOutDevice(id), renameDevice(id, label)
//   cloud.dropWorld(space, id)        a world deleted here: deleted (or left) on the server too
//   cloud.worldName(space, id, name)  the name a world is registered under
//   cloud.live                        the socket for online play (kit/online.js): open(), send, on(fn), welcome
//   await cloud.request(method, path, body)   a world, invite or hosting call (docs/online.md); worldRole(uuid, role)
//   await cloud.request(method, path, body)   any other call of docs/online.md (signed in first)
// People and sharing (kit/people.js builds the screens' flows on these):
//   await cloud.setLook({ color, icon })   the player's colour and picture
//   cloud.prefs() { auto_friends, show_presence } (kept here), await setPrefs({...}); await friends();
//   removeFriend(id); joinFriend(worldId); ask(worldId); asks(); answerAsk(id, yes)
//   await peekPlayer(code) / peekInvite(code) / joinInvite(code); await worldInfo(space, id) (registers a world
//   made here; { uuid, role, ... } or null offline); invite(space, id, { once }); newInvite(space, id);
//   members(space, id); removeMember(space, id, player); setOpen(space, id, on); localWorld(uuid)
//   cloud.setActivity(game, detail)   what this app is doing, for friends (the socket's status frame)
//   cloud.onSocket(fn)                every frame the server pushes ({ t: 'friends' | 'ask' | 'asked' | ... })
//   cloud.log                         the debug log of joining and online play (clientlog.js)
// Status (green/red dots): vault.status().cloud = { state: 'off' | 'offline' | 'syncing' | 'ok' | 'error',
// syncedAt, pending, error, player }.

import { vault as defaultVault, PLATFORM, splitName, nameOf, encode, decode, isStoreName } from './vault.js';
import { createClientLog } from './clientlog.js';

export const LIVE_SERVER = 'https://fold-arcade-01fd476582a6.herokuapp.com';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOCAL_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
// calls that are part of joining and playing together: they carry the join attempt's id, and failures are logged
const JOIN_RE = /^\/api\/(join|invites|worlds|asks|friends|me\/friends)\b(?![^?]*\/saves)/;

// A world id the server takes: UUIDs as they are; anything else (Cragmoor's older ids) as a UUID made from it,
// the same on every device.
export function worldUUID(space, id) {
  if (UUID_RE.test(id)) return id.toLowerCase();
  const h = (seed) => {
    let a = 0x811c9dc5 ^ seed;
    for (const ch of `${space}/${id}`) { a ^= ch.charCodeAt(0); a = Math.imul(a, 0x01000193) >>> 0; }
    a ^= a >>> 13; a = Math.imul(a, 0x5bd1e995) >>> 0; a ^= a >>> 15;
    return (a >>> 0).toString(16).padStart(8, '0');
  };
  const x = h(1) + h(2) + h(3) + h(4);
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-5${x.slice(13, 16)}-${'89ab'[parseInt(x[16], 16) & 3]}${x.slice(17, 20)}-${x.slice(20, 32)}`;
}
// A piece key the server takes (visible ASCII, no spaces, ≤ 200), and back.
export const pieceKey = (k) => (/^[\x21-\x7e]{1,200}$/.test(k) && !k.startsWith('~') ? k : `~${encodeURIComponent(k)}`);
export const fromPieceKey = (k) => (k.startsWith('~') ? decodeURIComponent(k.slice(1)) : k);

// Merging a piece changed on two devices: by store, else the newest write wins. (local, server) values.
export const mergers = {
  scores: (a, b) => {
    if (!Array.isArray(a) || !Array.isArray(b)) return Array.isArray(a) ? a : b;
    const seen = new Set(), out = [];
    for (const e of [...a, ...b]) { const id = `${e?.score}|${e?.at}`; if (!seen.has(id)) { seen.add(id); out.push(e); } }
    return out.sort((x, y) => y.score - x.score || x.at - y.at).slice(0, Math.max(a.length, b.length, 10));
  },
};

function guessLabel() {
  try {
    if (matchMedia('(pointer: fine)').matches && !navigator.maxTouchPoints) return 'Computer';
    return Math.min(screen.width, screen.height) >= 700 ? 'Tablet' : 'Phone';
  } catch { return 'Device'; }
}

// Where the server is: ?server=<http://localhost:port> (tests; kept on this device; ?server=off clears it),
// else the live server on the arcade's own site, else none (a local copy of the arcade: no cloud).
function defaultServer(v) {
  try {
    const q = new URLSearchParams(location.search).get('server');
    if (q === 'off') v.del(PLATFORM, 'device', 'server');
    else if (q && (LOCAL_RE.test(q) || q === LIVE_SERVER)) v.set(PLATFORM, 'device', 'server', q);
    const saved = v.get(PLATFORM, 'device', 'server', null);
    if (saved) return saved;
    return location.hostname === 'andrewbeers.me' ? LIVE_SERVER : null;
  } catch { return null; }
}

export function createCloud(v = defaultVault, opts = {}) {
  const fetchFn = opts.fetch || ((...a) => fetch(...a));
  let url = opts.url !== undefined ? opts.url : defaultServer(v);
  const label = opts.label || guessLabel();
  const timeoutMs = opts.timeout || 20000;
  const PUSH_AFTER = opts.pushAfter ?? 4000, EVERY = opts.every ?? 30000;
  const ident = () => v.get(PLATFORM, 'device', 'cloud', null);       // { token, player, device }
  const playerFns = new Set();
  let started = false, running = null, again = false, timer = 0, failWait = 0, sock = null, sockWait = 1000;
  const pullWanted = new Set();      // cloud stores the server said changed
  const roles = new Map();           // world uuid -> 'host' | 'guest' while playing it online (kit/online.js)

  const setStatus = (patch) => v.setCloudStatus(patch);
  setStatus({ state: url ? 'offline' : 'off', player: ident()?.player || null, syncedAt: v.get(PLATFORM, 'device', 'cloud.synced', 0) });

  // ---------------------------------------------------------------- the debug log
  async function postLog(body) {
    const token = ident()?.token;
    const res = await fetchFn(`${url}/api/debug/log`, { method: 'POST', keepalive: true, body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) } });
    return res.ok;
  }
  const log = createClientLog(v, { post: postLog, enabled: () => !!url });
  function failed(method, path, status, error) {
    if (!JOIN_RE.test(path) || (method === 'GET' && !log.joinId())) return;
    log.add('api.fail', { method, path: path.split('?')[0].replace(/([0-9a-f]{8})-[0-9a-f-]{27}/g, '$1'), status, error }, { level: 'warning' });
  }

  // ---------------------------------------------------------------- HTTP
  class HttpError extends Error { constructor(status, body) { super(body?.message || `HTTP ${status}`); this.status = status; this.code = body?.error; this.body = body; } }
  async function call(method, path, body, { auth = true } = {}) {
    if (!url) throw new HttpError(0, { error: 'off', message: 'no server' });
    const headers = { 'content-type': 'application/json' };
    if (auth) {
      const id = ident();
      if (!id?.token) throw new HttpError(401, { error: 'unauthorized', message: 'not signed in' });
      headers.authorization = `Bearer ${id.token}`;
    }
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    const t = setTimeout(() => ac?.abort(), timeoutMs);
    const j = JOIN_RE.test(path) ? log.joinId() : '';
    let res;
    try {
      res = await fetchFn(url + path + (j ? `${path.includes('?') ? '&' : '?'}j=${j}` : ''), { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ac?.signal });
    } catch (e) { failed(method, path, 0, 'offline'); throw Object.assign(new HttpError(0, { error: 'offline', message: String(e?.message || e) }), { offline: true }); }
    finally { clearTimeout(t); }
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok) {
      failed(method, path, res.status, data?.error);
      if (res.status === 401 && auth) signedOut();
      throw new HttpError(res.status, data);
    }
    return data;
  }

  // ---------------------------------------------------------------- the player
  function keep(answer) {
    const id = { token: answer.token, player: answer.player, device: answer.device };
    v.set(PLATFORM, 'device', 'cloud', id);
    setStatus({ player: id.player });
    for (const fn of playerFns) { try { fn(id.player); } catch { /* theirs */ } }
  }
  function signedOut() {
    if (!ident()) return;
    v.del(PLATFORM, 'device', 'cloud');
    setStatus({ player: null });
    for (const fn of playerFns) { try { fn(null); } catch { /* theirs */ } }
    // a new player on the next sync: everything here uploads to it
    v.sync.resetRevisions().catch(() => {});
  }
  // One new player at a time (the sync and online play may both ask at once).
  let making = null;
  function ensurePlayer() {
    if (ident()?.token) return Promise.resolve(ident());
    return (making ||= newPlayer().finally(() => { making = null; }));
  }
  async function newPlayer() {
    const name = v.get(PLATFORM, 'device', 'cloud.name', null);
    keep(await call('POST', '/api/players', { label, ...(name ? { name } : {}) }, { auth: false }));
    v.del(PLATFORM, 'device', 'cloud.name');
    await v.sync.resetRevisions();     // a brand-new player: everything on this phone uploads
    return ident();
  }
  async function switchTo(answer) {
    keep(answer);
    await v.sync.resetRevisions();
    kick(0);
    return answer.player;
  }

  // ---------------------------------------------------------------- one store
  const cursorOf = async (cid) => (await v.sync.meta.get(cid)) || {};
  const setCursor = (cid, c) => v.sync.meta.put(cid, c);
  function where(cid, c) {
    if (cid.startsWith('g:')) return { path: `/api/me/saves/${cid.slice(2)}`, space: cid.slice(2), world: null };
    const [space, store] = cid.slice(2).split('/');
    const id = store.slice('world.'.length);
    return { path: `/api/worlds/${c.uuid || worldUUID(space, id)}/saves`, space, store, world: c.uuid || worldUUID(space, id) };
  }
  const localName = (cid, w, pk) => {
    const k = fromPieceKey(pk);
    if (w.world) return nameOf(w.space, w.store, k);
    const i = k.indexOf('/');
    return i > 0 ? nameOf(w.space, k.slice(0, i), k.slice(i + 1)) : null;
  };
  // the version and commit stamps ride along with a record (unknown fields are ignored by older readers)
  const stampOf = (o) => ({ ...(o?.sv != null ? { sv: o.sv } : {}), ...(o?.cm != null ? { cm: o.cm } : {}) });
  const wrapped = (d) => d && typeof d === 'object' && 'v' in d && typeof d.at === 'number';

  // A piece changed on both sides: what stays. Returns { rec, dirty }.
  function merge(store, local, srv, hosting = false) {
    // the host of a world being played online: its copy is the one everyone plays, so it wins
    if (hosting) return { rec: { ...(local.x ? { x: 1 } : { v: local.v }), ...stampOf(local), at: local.at, r: srv.rev }, dirty: true };
    const sv = srv.deleted ? undefined : wrapped(srv.data) ? decode(srv.data.v) : srv.data;
    const sat = srv.deleted ? Date.parse(srv.updated || 0) || 0 : wrapped(srv.data) ? srv.data.at : Date.parse(srv.updated || 0) || 0;
    const m = mergers[store];
    if (m && !local.x && !srv.deleted) {
      const v2 = m(local.v, sv);
      const same = JSON.stringify(encode(v2)) === JSON.stringify(encode(sv));
      return { rec: { v: v2, ...stampOf(same ? srv.data : local), at: same ? sat : Math.max(local.at, sat), r: srv.rev }, dirty: !same };
    }
    if (local.at >= sat) return { rec: { ...(local.x ? { x: 1 } : { v: local.v }), ...stampOf(local), at: local.at, r: srv.rev }, dirty: true };
    return { rec: srv.deleted ? null : { v: sv, ...stampOf(wrapped(srv.data) ? srv.data : null), at: sat, r: srv.rev }, dirty: false };
  }
  async function takeServer(cid, w, p) {
    const name = localName(cid, w, p.key);
    if (!name) return;
    const { store } = splitName(name);
    if (!isStoreName(store) || store === 'device' || store === 'keep') return;
    let local;
    try { local = await v.sync.recOf(name); } catch { return; }
    if (local?.d) {
      const { rec, dirty } = merge(store, local, p, !!w.world && roles.get(w.world) === 'host');
      await v.sync.applyCloud(name, rec, dirty);
      return;
    }
    if (p.deleted) { if (local) await v.sync.applyCloud(name, null); return; }
    const val = wrapped(p.data) ? decode(p.data.v) : p.data;
    await v.sync.applyCloud(name, { v: val, ...stampOf(wrapped(p.data) ? p.data : null), at: wrapped(p.data) ? p.data.at : Date.now(), r: p.rev });
  }
  async function pull(cid) {
    let c = await cursorOf(cid);
    const w = where(cid, c);
    if (c.blocked || c.deleted) return;
    for (let i = 0; i < 200; i++) {
      let a;
      try { a = await call('GET', `${w.path}?since=${c.since || 0}`); } catch (e) {
        if (w.world && (e.status === 404 || e.status === 403)) return;     // not on the server (yet), or not ours
        throw e;
      }
      for (const p of a.pieces || []) await takeServer(cid, w, p);
      c = { ...(await cursorOf(cid)), since: a.until };
      await setCursor(cid, c);
      if (!a.more) return;
    }
  }
  async function register(cid, c, w) {
    if (c.registered) return true;
    try {
      await call('POST', '/api/worlds', { game: w.space, name: (c.name || 'World').slice(0, 40), id: w.world });
    } catch (e) {
      if (e.code === 'id_taken') {
        // registered at the same moment by this player (online play, an invite): ours after all
        const mine = await call('GET', `/api/worlds/${w.world}`).catch(() => null);
        if (!mine?.world) { await setCursor(cid, { ...c, blocked: 'id_taken' }); return false; }     // someone else's copy: kept here only
      } else throw e;
    }
    await setCursor(cid, { ...(await cursorOf(cid)), registered: true, uuid: w.world });
    return true;
  }
  async function push(cid) {
    let c = await cursorOf(cid);
    if (c.blocked) return;
    const w = where(cid, c);
    if (w.world && roles.get(w.world) === 'guest') return;      // a guest's copy follows the host: the host uploads
    if (w.world && !(await register(cid, c, w))) return;
    for (let round = 0; round < 4; round++) {
      const dirty = await v.sync.dirtyOf(cid);
      if (!dirty.length) return;
      let n = 0;
      while (n < dirty.length) {
        const batch = [];
        let bytes = 0;
        for (; n < dirty.length && batch.length < 200; n++) {
          const d = dirty[n];
          const key = pieceKey(w.world ? d.key : `${d.store}/${d.key}`);
          if (key.length > 200) continue;
          const piece = d.rec.x ? { key, deleted: true, base: d.rec.r || 0 } : { key, data: { v: encode(d.rec.v), at: d.rec.at, ...stampOf(d.rec) }, base: d.rec.r || 0 };
          const size = d.rec.x ? 0 : JSON.stringify(piece.data).length;
          if (size > 1000000) { tooBig(d.name); continue; }
          if (batch.length && bytes + size > 3500000) break;
          batch.push([d, piece]); bytes += size;
        }
        if (!batch.length) continue;
        let a;
        try { a = await call('POST', w.path, { pieces: batch.map(([, p]) => p) }); } catch (e) {
          if (e.code === 'too_big' && e.body?.key) { tooBig(batch.find(([, p]) => p.key === e.body.key)?.[0].name); continue; }
          if (w.world && (e.status === 404 || e.status === 403)) { await setCursor(cid, { ...(await cursorOf(cid)), registered: false }); }
          throw e;
        }
        const byKey = new Map(batch.map(([d, p]) => [p.key, d]));
        for (const s of a.saved || []) { const d = byKey.get(s.key); if (d) await v.sync.markPushed(d.name, d.rec.at, s.rev); }
        for (const p of a.conflicts || []) await takeServer(cid, w, p);
      }
      await v.idle();
    }
  }
  const big = new Set();
  function tooBig(name) { if (name && !big.has(name)) { big.add(name); console.warn('cloud: too big to upload', name); } }

  // ---------------------------------------------------------------- the whole sync
  async function syncAll() {
    if (!url) { setStatus({ state: 'off' }); return; }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { setStatus({ state: 'offline' }); throw Object.assign(new Error('offline'), { offline: true }); }
    await v.held?.();             // startup migrations (migrate.js) finish first: nothing half-imported is uploaded
    setStatus({ state: 'syncing', error: null });
    await ensurePlayer();
    await sendName();
    await dropWorlds();
    // what the server has that's newer than ours
    const wanted = new Set(pullWanted);
    pullWanted.clear();
    const metas = new Map(await v.sync.meta.all());
    const { stores = [] } = await call('GET', '/api/me/stores');
    for (const s of stores) { const cid = `g:${s.game}`; if ((metas.get(cid)?.since || 0) !== s.seq) wanted.add(cid); }
    const { worlds = [] } = await call('GET', '/api/worlds');
    for (const wd of worlds) {
      if (!wd.persistent) continue;
      let cid = [...metas].find(([, m]) => m.uuid === wd.id)?.[0];
      if (!cid) { cid = `w:${wd.game}/world.${wd.id}`; await setCursor(cid, { uuid: wd.id, registered: true, name: wd.name }); metas.set(cid, { uuid: wd.id }); }
      const m = metas.get(cid) || {};
      if (m.role !== wd.role || m.owner?.id !== wd.owner?.id || m.name !== wd.name) await setCursor(cid, { ...(await cursorOf(cid)), role: wd.role, owner: wd.owner, name: wd.name, open: wd.open_without_owner });
      if ((metas.get(cid)?.since || 0) !== wd.seq) wanted.add(cid);
    }
    for (const cid of wanted) await pull(cid);
    await v.idle();
    for (const cid of await v.sync.dirtyStores()) await push(cid);
    const left = (await v.sync.dirtyStores()).length;
    const at = Date.now();
    v.set(PLATFORM, 'device', 'cloud.synced', at);
    setStatus({ state: 'ok', syncedAt: at, pending: left, error: null });
  }
  // One sync at a time; asked again while running: once more after.
  function syncNow() {
    if (running) { again = true; return running; }
    clearTimeout(timer); timer = 0;
    running = (async () => {
      try {
        do { again = false; await syncAll(); } while (again);
        failWait = 0;
        if (started && v.status().cloud.pending) kick(EVERY);
      } catch (e) {
        if (!url) return;
        const offline = e?.offline || e?.status === 0;
        setStatus({ state: offline ? 'offline' : 'error', error: offline ? null : String(e?.message || e) });
        failWait = Math.min(300e3, failWait ? failWait * 2 : 15e3);
        if (e?.status === 429 && e.body?.retry_after) failWait = Math.max(failWait, e.body.retry_after * 1000);
        if (started) kick(failWait);
      } finally { running = null; }
    })();
    return running;
  }
  let due = 0;
  function kick(ms) {
    if (!url) return;
    const at = Date.now() + Math.max(0, ms);
    if (timer && due <= at) return;          // already due sooner
    clearTimeout(timer);
    due = at;
    timer = setTimeout(() => { timer = 0; syncNow(); }, Math.max(0, ms));
  }

  // ---------------------------------------------------------------- the socket (the server's nudges; online play)
  // One socket per app: the cloud's nudges, and online play's presence, relay and chat (kit/online.js
  // through `live`). Open while the cloud runs (start) or while online play wants it (live.open).
  const liveFns = new Set();
  let liveWanted = false, welcome = null, waiters = [];
  const tell = (m) => { for (const fn of liveFns) { try { fn(m); } catch (e) { console.warn('online: a listener failed', e); } } };
  const Socket = opts.socket ?? globalThis.WebSocket;      // (tests: false for none, or their own)
  function connect() {
    if (!(started || liveWanted) || sock || !url || typeof Socket !== 'function' || !ident()?.token) return;
    let ws;
    try { ws = new Socket(url.replace(/^http/, 'ws') + '/ws'); } catch { return; }
    sock = ws;
    ws.onopen = () => { sockWait = 1000; ws.send(JSON.stringify({ t: 'hello', token: ident()?.token })); };
    ws.onmessage = async (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'welcome' && liveWanted) log.add('socket.up');
      if (m.t === 'welcome') { welcome = m; const w = waiters; waiters = []; for (const x of w) x.res(m); }
      if (m.t === 'welcome' && activity) sendFrame({ t: 'status', ...activity });
      tell(m);
      if (m.t === 'changed' && m.by !== ident()?.device?.id) {
        if (m.game) pullWanted.add(`g:${m.game}`);
        if (m.world) { const c = (await v.sync.meta.all()).find(([, x]) => x.uuid === m.world)?.[0]; if (c) pullWanted.add(c); }
        if (started) kick(500);
      } else if (m.t === 'me' && m.player) {
        const id = ident(); if (id) keep({ ...id, player: m.player });
      } else if (m.t === 'worlds') { if (started) kick(1000); }
      else if (m.t === 'signed_out') signedOut();
    };
    ws.onclose = (e) => {
      if (sock !== ws) return;                 // (given up on already: restart)
      sock = null;
      const was = welcome;
      welcome = null;
      if (liveWanted || log.joinId()) log.add('socket.down', { close: e.code, was: !!was }, { level: 'warning' });
      if (was) tell({ t: '_down' });
      if (e.code === 4401) { signedOut(); const w = waiters; waiters = []; for (const x of w) x.rej(Object.assign(new Error('signed out'), { code: 'unauthorized' })); return; }
      if (started || liveWanted) { setTimeout(connect, sockWait); sockWait = Math.min(opts.sockMaxWait ?? (liveWanted ? 4000 : 30e3), sockWait * 2); }
    };
    ws.onerror = () => { /* onclose follows */ };
  }
  const live = {
    // Signed in (a player is made if needed) and the socket open: resolves to the server's welcome.
    async open() {
      liveWanted = true;
      await ensurePlayer();
      if (welcome && sock) return welcome;
      const p = new Promise((res, rej) => waiters.push({ res, rej }));
      sockWait = 1000;
      connect();
      return p;
    },
    // Done with online play (the cloud may still keep the socket for its nudges).
    close() { liveWanted = false; if (!started) { try { sock?.close(); } catch { /* gone */ } sock = null; welcome = null; } },
    send(m) { if (!sock || !welcome || sock.readyState !== 1) return false; try { sock.send(JSON.stringify(m)); return true; } catch { return false; } },
    on(fn) { liveFns.add(fn); return () => liveFns.delete(fn); },
    get welcome() { return welcome; },
    get up() { return !!(sock && welcome); },
    // The socket looks open but nothing comes from it (a phone that changed networks): a new one, now.
    restart() {
      const ws = sock;
      sockWait = 200;
      if (!ws) { connect(); return; }
      ws.onmessage = null;
      try { ws.close(); } catch { /* gone */ }
      ws.onclose?.({ code: 4000 });            // (a dead one can take a minute to say so itself)
    },
    // tests: the socket drops, as when a phone loses its connection
    _drop() { try { sock?.close(); } catch { /* gone */ } },
  };

  let activity = null;      // { game, detail }: what this app is doing (friends see it)
  function sendFrame(m) { try { if (sock?.readyState === 1) sock.send(JSON.stringify(m)); } catch { /* reconnects */ } }

  // ---------------------------------------------------------------- names, worlds
  async function sendName() {
    const want = v.get(PLATFORM, 'device', 'cloud.name', null);
    if (!want || !ident()) return;
    const a = await call('PATCH', '/api/me', { name: want });
    v.del(PLATFORM, 'device', 'cloud.name');
    const id = ident(); if (id) keep({ ...id, player: a.player });
  }
  async function dropWorlds() {
    for (const [cid, c] of await v.sync.meta.all()) {
      if (!c.deleted) continue;
      if (c.registered) {
        try { await call('DELETE', `/api/worlds/${c.uuid}`); } catch (e) {
          if (e.code === 'owner_only') { try { await call('DELETE', `/api/worlds/${c.uuid}/members/${ident()?.player?.id}`); } catch (e2) { if (e2.status !== 404) throw e2; } }
          else if (e.status !== 404) throw e;
        }
      }
      await setCursor(cid, null);
    }
  }

  const api = {
    get url() { return url; },
    configure(o) { if ('url' in o) { url = o.url; setStatus({ state: url ? 'offline' : 'off' }); } },
    start() {
      if (started) return api;
      started = true;
      if (!url) { setStatus({ state: 'off' }); return api; }
      v.onDirty(() => kick(PUSH_AFTER));
      if (typeof addEventListener === 'function') {
        addEventListener('online', () => kick(0));
        addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kick(0); else if (v.status().cloud.pending || running) syncNow(); });
      }
      if (typeof addEventListener === 'function') {
        const short = (f) => String(f || '').split('/').pop().slice(0, 40);
        addEventListener('error', (e) => { if (e.message) log.add('js.error', { message: e.message, at: `${short(e.filename)}:${e.lineno}` }, { level: 'error' }); });
        addEventListener('unhandledrejection', (e) => log.add('js.rejection', { message: String(e.reason?.message || e.reason), name: e.reason?.name }, { level: 'error' }));
        addEventListener('online', () => { if (log.joinId()) log.add('phone.online'); log.flush(); });
        addEventListener('offline', () => { if (log.joinId() || liveWanted) log.add('phone.offline', {}, { level: 'warning' }); });
        addEventListener('pagehide', () => log.flush());
      }
      log.later(2500);
      kick(opts.firstDelay ?? 300);
      setTimeout(connect, 2000);
      return api;
    },
    stop() { started = false; liveWanted = false; log.stop(); clearTimeout(timer); timer = 0; try { sock?.close(); } catch { /* gone */ } sock = null; },
    syncNow,
    player: () => ident()?.player || null,
    device: () => ident()?.device || null,
    onPlayer: (fn) => { playerFns.add(fn); return () => playerFns.delete(fn); },
    setName(name) {
      name = String(name || '').trim().slice(0, 24);
      if (!name) return;
      v.set(PLATFORM, 'device', 'cloud.name', name);
      const id = ident(); if (id) keep({ ...id, player: { ...id.player, name } });
      kick(0);
    },
    // The friend code is safe to share (it only lets people add you); the player code below is PRIVATE.
    async friendCode() { await ensurePlayer(); return (await call('GET', '/api/me/friend-code')).code; },
    async newFriendCode() { await ensurePlayer(); return (await call('POST', '/api/me/friend-code')).code; },
    async peekFriend(code) { return api.request('POST', '/api/friends/peek', { code }); },
    async addFriend(code) { const a = await api.request('POST', '/api/friends/add', { code }); kick(0); return a; },
    async playerCode() { await ensurePlayer(); return (await call('GET', '/api/me/code')).code; },
    async newPlayerCode() { await ensurePlayer(); return (await call('POST', '/api/me/code')).code; },
    async signIn(code) { return switchTo(await call('POST', '/api/signin', { code, label }, { auth: false })); },
    addMe() {
      let stop = false;
      const start = call('POST', '/api/link', { label }, { auth: false });
      const out = {
        code: null, link: null,
        cancel: () => { stop = true; },
        ready: start.then((a) => { out.code = a.code; out.link = `#a=${a.code}`; return a; }),
      };
      out.done = start.then(async (a) => {
        for (;;) {
          if (stop) throw Object.assign(new Error('cancelled'), { name: 'AbortError' });
          await sleep(opts.pollMs ?? 2000);
          const r = await call('POST', '/api/link/poll', { secret: a.secret }, { auth: false });
          if (r.status === 'approved') return switchTo(r);
        }
      });
      return out;
    },
    async approve(code) { await ensurePlayer(); return call('POST', '/api/me/link/approve', { code }); },
    async devices() { return (await call('GET', '/api/me/devices')).devices; },
    async renameDevice(id, lbl) { return (await call('PATCH', `/api/me/devices/${id}`, { label: lbl })).device; },
    async signOutDevice(id) { return call('DELETE', `/api/me/devices/${id}`); },
    async worldName(space, id, name) {
      const cid = `w:${space}/world.${id}`, c = await cursorOf(cid);
      if (c.name === name) return;
      await setCursor(cid, { ...c, name: String(name || 'World').slice(0, 40) });
      if (c.registered && ident()) call('PATCH', `/api/worlds/${c.uuid}`, { name }).catch(() => {});
    },
    async dropWorld(space, id) {
      const cid = `w:${space}/world.${id}`, c = await cursorOf(cid);
      await setCursor(cid, { ...c, uuid: c.uuid || worldUUID(space, id), deleted: true });
      kick(PUSH_AFTER);
    },
    // Online play (kit/online.js): the socket, and the server's world, invite and hosting calls.
    live,
    log,
    async request(method, path, body) { await ensurePlayer(); return call(method, path, body); },
    // Playing a world online: 'host' (its changes win any conflict), 'guest' (its copy isn't uploaded: the
    // host's is), or null (back to normal: newest wins).
    worldRole(uuid, role) { if (role) roles.set(uuid, role); else roles.delete(uuid); if (!role || role === 'host') kick(PUSH_AFTER); },
    // ------------------------------------------------ people and sharing
    onSocket: (fn) => live.on(fn),
    setActivity(game = null, detail = null) {
      activity = { game: game || null, detail: detail ? String(detail).slice(0, 40) : null };
      sendFrame({ t: 'status', ...activity });
    },
    async setLook({ color, icon }) {
      const a = await api.request('PATCH', '/api/me', { ...(color ? { color } : {}), ...(icon ? { icon } : {}) });
      const id = ident(); if (id && a?.player) keep({ ...id, player: a.player });
      return a?.player;
    },
    prefs: () => ({ auto_friends: true, show_presence: true, ...v.get(PLATFORM, 'device', 'cloud.prefs', {}) }),
    async setPrefs(p) {
      v.set(PLATFORM, 'device', 'cloud.prefs', { ...api.prefs(), ...p });
      const a = await api.request('PATCH', '/api/me', p);
      if (a?.settings) v.set(PLATFORM, 'device', 'cloud.prefs', a.settings);
      return api.prefs();
    },
    async friends() {
      const a = await api.request('GET', '/api/me/friends');
      if (a?.settings) v.set(PLATFORM, 'device', 'cloud.prefs', a.settings);
      return a.friends || [];
    },
    removeFriend: (id) => api.request('DELETE', `/api/me/friends/${id}`),
    async joinFriend(world) { const a = await api.request('POST', '/api/me/friends/join', { world }); kick(0); return a.world; },
    async ask(world) { return (await api.request('POST', '/api/asks', { world })).ask; },
    asks: () => api.request('GET', '/api/asks'),
    async answerAsk(id, yes) { return (await api.request('POST', `/api/asks/${id}`, { answer: yes ? 'yes' : 'no' })).ask; },
    async peekPlayer(code) { return (await call('POST', '/api/signin/peek', { code }, { auth: false })).player; },
    async peekInvite(code) { return api.request('POST', '/api/invites/peek', { code }); },
    async joinInvite(code) { const a = await api.request('POST', '/api/join', { code }); kick(0); return a.world; },
    // A world of this game made here or joined: its id online, and whether we own it. Registers one made here.
    async worldInfo(space, id) {
      const cid = `w:${space}/world.${id}`;
      let c = await cursorOf(cid);
      if (c.blocked) return { uuid: c.uuid || worldUUID(space, id), role: 'member', blocked: true };
      const w = where(cid, c);
      if (!c.registered) { if (!(await ensurePlayer()) || !(await register(cid, c, w))) return null; c = await cursorOf(cid); }
      try {
        const a = await call('GET', `/api/worlds/${w.world}`);
        await setCursor(cid, { ...(await cursorOf(cid)), role: a.world.role, owner: a.world.owner, open: a.world.open_without_owner });
        return { uuid: w.world, ...a.world };
      } catch (e) {
        if (e.status === 404) { await setCursor(cid, { ...(await cursorOf(cid)), registered: false }); return null; }
        throw e;
      }
    },
    // What's known about a world without asking the server (the pause menu, the worlds list): role, owner, name
    async worldMeta(space, id) { const c = await cursorOf(`w:${space}/world.${id}`); return { uuid: c.uuid || worldUUID(space, id), role: c.role || (c.registered || !c.blocked ? 'owner' : 'member'), owner: c.owner || null, open: c.open ?? true, registered: !!c.registered }; },
    // The local world id of a world known by its id online (a link, a friend's world), or null
    async localWorld(uuid) {
      for (const [cid, c] of await v.sync.meta.all()) if (c?.uuid === uuid && cid.startsWith('w:')) return cid.slice(cid.indexOf('/world.') + 7);
      return null;
    },
    async invite(space, id, { once = false } = {}) {
      const info = await api.worldInfo(space, id);
      if (!info) throw Object.assign(new Error('offline'), { offline: true });
      const a = once ? await call('POST', `/api/worlds/${info.uuid}/invites`, { mode: 'once' }) : await call('GET', `/api/worlds/${info.uuid}/invite`);
      return { ...a.invite, world: info };
    },
    async newInvite(space, id) { const info = await api.worldInfo(space, id); return (await call('POST', `/api/worlds/${info.uuid}/invites/reset`)).invite; },
    async members(space, id) { const { uuid } = await api.worldMeta(space, id); return (await call('GET', `/api/worlds/${uuid}/members`)).members; },
    async removeMember(space, id, player) { const { uuid } = await api.worldMeta(space, id); return call('DELETE', `/api/worlds/${uuid}/members/${player}`); },
    async setOpen(space, id, on) { const { uuid } = await api.worldMeta(space, id); return (await call('PATCH', `/api/worlds/${uuid}`, { open_without_owner: !!on })).world; },
    // tests
    _call: call,
  };
  return api;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const cloud = createCloud();
