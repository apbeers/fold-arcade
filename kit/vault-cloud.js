// The vault's online half: the player and this device on the platform server, and keeping every synced
// store (kit/vault.js) the same on all the player's devices (server/API.md → Players, Cloud saves). The only
// file that talks to the server's player, save and sync endpoints. Nothing here is ever waited on by play: it
// works in the background, from what the vault already holds, and offline it simply waits.
//
// Sync, per cloud store (a game's or the platform's: 'g:<space>'; a world's: 'w:<space>/world.<id>'): pull
// what changed since the last pull (a piece not changed here is taken as it is; one changed here too goes to
// the merge), then upload the changed pieces with `base` = the revision they came from; a conflict is merged
// and uploaded again. Merge: a store's own merger (vault-cloud mergers: scores keep both lists), else the
// newest write wins, by the server's clock (never a phone's: `skew`), and a copy of the one that lost goes to
// this device's `keep` store ('sync.<store>/<key>.<time>'). What was on this device before it signed in as a
// player who already has saves never beats that player's. Worlds are registered on the server the first time
// they upload (their id as a UUID). While someone hosts a world only the host uploads it; every player uploads
// their own record in it ('player.<id>', kit/storage.js k.worlds.mine). A world deleted or left, here or (says
// the server) elsewhere, is archived: its data stays, its sync state says `archived`, and nothing opens or uploads it
// until it's restored (kit/archive.js, dropWorld, restoreWorld). One store that fails never stops the others.
// When: at launch, when the app comes back to the front, on the server's `changed` nudge (the socket), a few
// seconds after a save, and every 30 s while anything is waiting; offline or failing, with a growing wait.
//
//   import { cloud } from './vault-cloud.js'
//   cloud.start()                     every page (updates.js startApp does it); cloud.syncNow()
//   cloud.player()                    { id, name, color, icon } or null; cloud.onPlayer(fn)
//   cloud.setName(name)               kept and sent when online
//   await cloud.playerCode()          the PRIVATE 6-word code (Settings only, never shared); newPlayerCode() replaces it
//   await cloud.friendCode() / newFriendCode() { code, link }   My code: it only adds a friend.
//                                     peekFriend(code) { player, already }, addFriend(code) { friend, already }
//   await cloud.signIn(code, say)     this device becomes that player's (their saves win; ours that lose are kept aside);
//                                     say(words): the step it's on. Always ends within 15 s; closed half way, it goes on at the next start
//   cloud.signedOut()                 the player this device was signed out of (its token stopped working), or null:
//                                     it never becomes a new player by itself; signIn, or startNew() if they want one
//   await cloud.fresh([ids], ms)      pull a game's store ('g:<id>') or worlds ('w:<id>/world.<wid>') now, for at
//                                     most `ms`: before a save is loaded. Never throws; offline it answers at once
//   await cloud.devices()             the player's devices; signOutDevice(id), renameDevice(id, label)
//   cloud.dropWorld(space, id, { alone })   a world deleted here: archived, and deleted (or left) on the server too;
//                                     alone: only if nobody else is in it by then
//   await cloud.sharing(space, id)    who else a world is shared with: { role, shared, unsure, names } (unsure: the server
//                                     can't be asked now, so it counts as shared); sharedNow(space): every world of a game
//   await cloud.worldDays(space, id)  the days an owner can take a world back to: [{ id, at, why }], newest first
//   await cloud.goBack(space, id, day)  the whole world as it was then, for everyone in it (each player's own record stays).
//                                     A device that hasn't read that yet puts its unsent changes aside when it does
//                                     (pullStore), but not under a game: cloud.onRewound(fn(space, id)) says so (kit.js)
//   await cloud.restoreWorld(space, id, uuid)   an archived world of the player's is back, for everyone in it
//   cloud.worldName(space, id, name)  the name a world is registered under
//   cloud.live                        the socket for online play (kit/online.js): open(), send, on(fn), welcome
//   await cloud.request(method, path, body)   any other call of server/API.md (signed in first); worldRole(uuid, role)
// People and sharing (kit/people.js builds the screens' flows on these):
//   await cloud.setLook({ color, icon })   the player's colour and picture
//   cloud.prefs() { auto_friends, show_presence } (kept here), await setPrefs({...}); await friends();
//   removeFriend(id); joinFriend(worldId); ask(worldId); asks(); answerAsk(id, yes)
//   await peekPlayer(code) / peekInvite(code) / joinInvite(code) { ...world, added: a new friend's name, or null }
//   A world or room by its id online (uuid): createWorld({ game, name, ... }), world(uuid), invite(uuid) { code,
//   link }, newInvite(uuid), members(uuid), removeMember(uuid, player), setOpen(uuid, on)
//   A game's own world: await worldInfo(space, id) (registers one made here; { uuid, role, ... } or null offline);
//   worldMeta(space, id) (what's known without asking); localWorld(uuid)
//   cloud.setActivity(game, detail)   what this app is doing, for friends (the socket's status frame)
//   cloud.onSocket(fn)                every frame the server pushes ({ t: 'friends' | 'ask' | 'asked' | ... })
//   cloud.log                         the debug log of joining and online play (clientlog.js)
// Status (green/red dots): vault.status().cloud = { state: 'off' | 'offline' | 'syncing' | 'ok' | 'error' |
// 'signed_out', syncedAt, pending (stores with changes still to upload), pendingAt (since when), error, player }.

import { isDayStore, vault as defaultVault, PLATFORM, splitName, nameOf, encode, decode, isStoreName, worldUUID } from './vault.js';
import { createClientLog } from './clientlog.js';
import { codeLink } from './codes.js';
import { archiveGame } from './archive.js';

export const LIVE_SERVER = 'https://fold-arcade-01fd476582a6.herokuapp.com';
const withLink = (inv) => ({ ...inv, link: codeLink('invite', inv.code) });
const LOCAL_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
// calls that are part of joining and playing together: they carry the join attempt's id, and failures are logged
const JOIN_RE = /^\/api\/(join|invites|worlds|asks|friends|me\/friends)\b(?![^?]*\/saves)/;

export { worldUUID };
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
  const clock = opts.now || (() => Date.now());
  const CODE_MS = Math.min(timeoutMs, 8000);         // someone is looking at the screen: say so soon if it doesn't answer
  const PUSH_AFTER = opts.pushAfter ?? 4000, EVERY = opts.every ?? 30000;
  const ident = () => v.get(PLATFORM, 'device', 'cloud', null);       // { token, player, device }
  const playerFns = new Set();
  let started = false, running = null, again = false, timer = 0, failWait = 0, sock = null, sockWait = 1000;
  const pullWanted = new Set();      // cloud stores the server said changed
  const roles = new Map();           // world uuid -> 'host' | 'guest' while playing it online (kit/online.js)
  const epochs = new Map();          // world uuid -> the hosting's number, while hosting
  let hostedElsewhere = new Set();   // world uuids another device is hosting now (the server's last word)
  let goneIds = new Set();           // world uuids this player isn't in any more (deleted, left, removed)
  const rewoundFns = new Set();
  let basis = 0;                     // …and the going back it was opened after (its cursor's `rewound`)
  let playing = null;                // the world open in the game now ('w:<space>/world.<id>'), or null
  let session = 0;                   // goes up when this device becomes another player: a sync under way stops
  let skew = 0;                      // the server's clock minus this device's (0 when they agree within 5 s)
  const outOf = () => v.get(PLATFORM, 'device', 'cloud.out', null);   // { player, at }: signed out by the server
  const serverTime = (at) => Math.min(at, clock()) + skew;

  const setStatus = (patch) => v.setCloudStatus(patch);
  setStatus({ state: !url ? 'off' : outOf() ? 'signed_out' : 'offline', player: ident()?.player || null, syncedAt: v.get(PLATFORM, 'device', 'cloud.synced', 0) });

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
  async function call(method, path, body, { auth = true, ms = timeoutMs } = {}) {
    if (!url) throw new HttpError(0, { error: 'off', message: 'no server' });
    const headers = { 'content-type': 'application/json' };
    const id = ident();
    if (auth) {
      if (!id?.token) throw new HttpError(401, { error: 'unauthorized', message: 'not signed in' });
      headers.authorization = `Bearer ${id.token}`;
    }
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    const t = setTimeout(() => ac?.abort(), ms);        // (until the whole answer is here)
    const j = JOIN_RE.test(path) ? log.joinId() : '';
    let res;
    try {
      res = await fetchFn(url + path + (j ? `${path.includes('?') ? '&' : '?'}j=${j}` : ''), { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ac?.signal });
    } catch (e) { clearTimeout(t); failed(method, path, 0, 'offline'); throw Object.assign(new HttpError(0, { error: 'offline', message: String(e?.message || e) }), { offline: true }); }
    let data = null;
    try { data = await res.json(); } catch (e) {
      if (ac?.signal.aborted) { failed(method, path, 0, 'offline'); throw Object.assign(new HttpError(0, { error: 'offline', message: String(e?.message || e) }), { offline: true }); }
    } finally { clearTimeout(t); }
    if (!res.ok) {
      failed(method, path, res.status, data?.error);
      if (res.status === 401 && auth && ident()?.token === id.token) signedOut();
      throw new HttpError(res.status, data);
    }
    const t1 = Date.parse(data?.now || '');
    if (t1) { const d = t1 - clock(); skew = Math.abs(d) > 5000 ? d : 0; }
    return data;
  }
  // The sync's own calls: they stop when this device becomes another player half way.
  async function scall(...a) {
    const mine = session;
    const r = await call(...a);
    if (mine !== session) throw Object.assign(new HttpError(0, { error: 'switched', message: 'another player now' }), { switched: true });
    return r;
  }

  // ---------------------------------------------------------------- the player
  function keep(answer) {
    const id = { token: answer.token, player: answer.player, device: answer.device };
    v.set(PLATFORM, 'device', 'cloud', id);
    v.set(PLATFORM, 'device', 'cloud.last', id.player.id);     // whose saves these are, signed in or not
    if (outOf()) v.del(PLATFORM, 'device', 'cloud.out');
    setStatus({ player: id.player });
    for (const fn of playerFns) { try { fn(id.player); } catch { /* theirs */ } }
  }
  // The server doesn't know this device any more (signed out from another device, ...). Nothing here is lost or
  // changed, and no new player is made: the player signs in again or says they want a new one.
  function signedOut() {
    const id = ident();
    if (!id) return;
    v.set(PLATFORM, 'device', 'cloud.out', { player: id.player, at: Date.now() });
    v.del(PLATFORM, 'device', 'cloud');
    session++;
    setStatus({ player: null, state: 'signed_out', error: null });
    for (const fn of playerFns) { try { fn(null); } catch { /* theirs */ } }
  }
  // One new player at a time (the sync and online play may both ask at once).
  let making = null;
  function ensurePlayer() {
    if (ident()?.token) return Promise.resolve(ident());
    if (outOf()) return Promise.reject(new HttpError(401, { error: 'signed_out', message: 'This device was signed out: sign in again in Settings' }));
    return (making ||= newPlayer().finally(() => { making = null; }));
  }
  async function newPlayer() {
    const name = v.get(PLATFORM, 'device', 'cloud.name', null), mine = session;
    const made = await call('POST', '/api/players', { label, ...(name ? { name } : {}) }, { auth: false });
    if (mine !== session && ident()) return ident();     // (signed in as someone meanwhile: that is who they are)
    keep(made);
    named(name);
    await v.sync.resetRevisions();     // a brand-new player: everything on this phone uploads
    return ident();
  }
  async function switchTo(answer, say = () => {}) {
    const was = ident()?.player || outOf()?.player || null, other = was?.id !== answer.player.id;
    // the player leaving: what they haven't uploaded yet goes up first, if it can quickly
    if (ident() && other) { say('Saving what’s here first…'); await Promise.race([syncNow(), sleep(3000)]); }
    // signed in again as the same player: everything here is still theirs, as it was
    if (other) v.set(PLATFORM, 'device', 'cloud.moving', { from: was?.id || null, to: answer.player.id, before: true });
    session++;
    keep(answer);
    if (other && sock) live.restart();       // (it said hello as the last player: online play would be theirs)
    // (a phone full of saves, or one whose storage is slow: the rest goes on behind, or when the app next opens)
    if (other) { say('Getting this device ready…'); await Promise.race([moveIn().catch((e) => log.add('signin.later', { error: e?.name }, { level: 'warning' })), sleep(4000)]); }
    kick(0);
    return answer.player;
  }
  // The saves here become the new player's to sort out: written down before it starts and only crossed off once done,
  // so closing the app half way loses nothing. Nothing syncs until then.
  let movingIn = null;
  function moveIn() {
    const m = v.get(PLATFORM, 'device', 'cloud.moving', null);
    if (!m) return Promise.resolve();
    return (movingIn ||= (async () => {
      if (m.to === ident()?.player?.id) { await v.sync.resetRevisions({ before: !!m.before }); await moveOwn(m.from); }
      if (v.get(PLATFORM, 'device', 'cloud.moving', null)?.to === m.to) v.del(PLATFORM, 'device', 'cloud.moving');
    })().finally(() => { movingIn = null; }));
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

  const same = (x, y) => JSON.stringify(encode(x)) === JSON.stringify(encode(y));
  // When the server's copy was written: never later than it arrived, whatever the phone's clock said.
  const writtenAt = (p) => { const got = Date.parse(p.updated || 0) || 0; return wrapped(p.data) && !p.deleted ? Math.min(p.data.at, got + 5000) : got; };
  // A piece changed on both sides: what stays. Returns { rec, dirty, lost: the value that didn't stay }.
  function merge(store, local, srv, hosting = false) {
    const mine = { ...(local.x ? { x: 1 } : { v: local.v }), ...stampOf(local), at: local.at, r: srv.rev };
    // the host of a world being played online: its copy is the one everyone plays, so it wins
    if (hosting) return { rec: mine, dirty: true };
    const sv = srv.deleted ? undefined : wrapped(srv.data) ? decode(srv.data.v) : srv.data, sat = writtenAt(srv);
    const theirs = srv.deleted ? null : { v: sv, ...stampOf(wrapped(srv.data) ? srv.data : null), at: sat, r: srv.rev };
    if (local.x ? srv.deleted : !srv.deleted && same(local.v, sv)) return { rec: theirs, dirty: false };
    const m = mergers[store];
    if (m && !local.x && !srv.deleted) {
      const v2 = m(local.v, sv);
      const as = same(v2, sv);
      return { rec: as ? theirs : { v: v2, ...stampOf(local), at: Math.max(local.at, sat), r: srv.rev }, dirty: !as };
    }
    // (o: from before this device signed in as this player: theirs wins)
    if (local.o ? srv.deleted : serverTime(local.at) >= sat) return { rec: mine, dirty: true, lost: srv.deleted ? undefined : sv };
    return { rec: theirs, dirty: false, lost: local.x ? undefined : local.v };
  }
  // The version that lost, kept on this device (vault.js keepCopy).
  const KEEP_LOST = /^(save|store|db|world\..*)$/;
  async function keepLost(name, value) {
    const { space, store, key } = splitName(name);
    if (value === undefined || !KEEP_LOST.test(store) || key === 'kit.picture') return;
    await v.keepCopy(space, store, key, value);
  }
  async function takeServer(cid, w, p, force = false) {
    const name = localName(cid, w, p.key);
    if (!name) return;
    const { store } = splitName(name);
    if (!isStoreName(store) || store === 'device' || store === 'keep') return;
    let local;
    try { local = await v.sync.recOf(name); } catch { return; }
    if (!force && p.rev && local?.r === p.rev) return;     // the one ours came from (our own upload, coming back)
    if (local?.d) {
      const { rec, dirty, lost } = merge(store, local, p, !!w.world && roles.get(w.world) === 'host');
      if (lost !== undefined) await keepLost(name, lost);
      const now = await v.sync.recOf(name);
      if (now?.d && now.at !== local.at) return;        // written again meanwhile: looked at again on the next round
      const changed = rec && !rec.x ? !!local.x || !same(rec.v, local.v) : !local.x;
      await v.sync.applyCloud(name, rec, dirty, !changed);
      return;
    }
    if (p.deleted) { if (local) await v.sync.applyCloud(name, null); return; }
    const val = wrapped(p.data) ? decode(p.data.v) : p.data;
    await v.sync.applyCloud(name, { v: val, ...stampOf(wrapped(p.data) ? p.data : null), at: writtenAt(p) || Date.now(), r: p.rev }, false, !!local && !local.x && same(local.v, val));
  }
  // One pull of a store at a time (the sync, and a game about to load, may both want it).
  const pulls = new Map();
  function pull(cid) {
    if (!pulls.has(cid)) pulls.set(cid, pullStore(cid).finally(() => pulls.delete(cid)));
    return pulls.get(cid);
  }
  async function pullStore(cid) {
    let c = await cursorOf(cid);
    const w = where(cid, c);
    if (c.blocked || c.archived || c.deleted || c.gone) return;
    for (let i = 0; i < 200; i++) {
      let a;
      try { a = await scall('GET', `${w.path}?since=${c.since || 0}`); } catch (e) {
        if (w.world && (e.status === 404 || e.status === 403)) return;     // not on the server (yet), or not ours
        throw e;
      }
      // The world went back to an earlier day (server/saves/points.py) since this device last read it: whatever it
      // changed and hasn't sent was made in the world as it was, so it goes aside. (Not one's own record: that stays.)
      if (w.world && !a.reset && (a.rewound || 0) > (c.since || 0)) {
        if (cid === playing) { for (const fn of rewoundFns) fn(w.space, w.store.slice(6)); return; }
        for (const d of await v.sync.dirtyOf(cid)) {
          if (d.key.startsWith('player.')) continue;
          if (!d.rec.x) await keepLost(d.name, d.rec.v);
          await v.sync.applyCloud(d.name, null);
        }
      }
      const arch = (p) => p.key.startsWith('archive.'), pieces = a.pieces || [];      // (archives first: what's archived is here before it goes from where it was)
      if (!w.world) {
        for (const p of pieces.filter(arch)) await takeServer(cid, w, p, a.reset);
        await clearedElsewhere(w.space, pieces);
      }
      for (const p of pieces) if (w.world || !arch(p)) await takeServer(cid, w, p, a.reset);
      c = { ...(await cursorOf(cid)), since: a.until, ...(a.rewound ? { rewound: a.rewound } : {}) };
      await setCursor(cid, c);
      if (!a.more) return;
    }
  }
  // Clear on another device whose app is from before archiving: only its deletes come (nothing but Clear deletes a play
  // record). This device's copy of the game is archived before they are carried out, under one name on every device.
  async function clearedElsewhere(space, pieces) {
    let gone = null;
    for (const p of pieces) {
      if (!p.deleted || !p.key.startsWith('stats/')) continue;
      const mine = await v.sync.recOf(`${space}/${p.key}`);
      if (mine && !mine.x && mine.r !== p.rev && (!mine.d || !merge('stats', mine, p).rec?.v)) { gone = p; break; }      // (not an old one coming back)
    }
    if (!gone) return;
    const id = `c${gone.rev.toString(36)}`, was = JSON.stringify([v.get(space, 'stats', gone.key.slice(6), null), await v.read(space, 'save', 'slot')]);
    // (a newer app sent its archive first: it's here already)
    for (const s of (await v.storesOf(space)).filter((x) => x.startsWith('archive.') && !isDayStore(x))) if (s === `archive.${id}` || JSON.stringify([await v.read(space, s, gone.key), await v.read(space, s, 'save/slot')]) === was) return;
    await archiveGame(space, { id, copy: true }, v);
  }
  // Is this world on the server? One that no sync has listed here yet (a new phone) is asked for: taken for one that was
  // never played, it would start anew over what was. Throws when nobody can say.
  async function online(cid) {
    const c = await cursorOf(cid);
    if (c.registered) return true;
    if (c.blocked || c.gone || c.archived || c.deleted) return false;
    let wd;
    try { wd = (await scall('GET', `/api/worlds/${where(cid, c).world}`)).world; } catch (e) { if (e.status === 404) return false; throw e; }
    if (wd.persistent) await setCursor(cid, { ...(await cursorOf(cid)), uuid: wd.id, registered: true, name: wd.name, role: wd.role, owner: wd.owner, open: wd.open_without_owner });
    return !!wd.persistent;
  }
  // A friend's world just joined: known here at once (k.worlds.fresh can fetch it), before the next sync lists it.
  async function noteWorld(wd) {
    if (!wd?.persistent || wd.role === 'owner') return;
    const had = (await v.sync.meta.all()).find(([, m]) => m?.uuid === wd.id);
    if (had && !had[1].gone && !had[1].archived) return;
    await setCursor(had?.[0] || `w:${wd.game}/world.${wd.id}`, { uuid: wd.id, registered: true, name: wd.name, role: wd.role, owner: wd.owner, open: wd.open_without_owner });
  }
  async function register(cid, c, w) {
    if (c.registered) return true;
    try {
      await scall('POST', '/api/worlds', { game: w.space, name: (c.name || 'World').slice(0, 40), id: w.world });
    } catch (e) {
      if (e.code === 'id_taken') {
        // registered at the same moment by this player (online play, an invite): ours after all
        const mine = await call('GET', `/api/worlds/${w.world}`).catch((e2) => { if (e2.status !== 404) throw e2; return null; });
        if (!mine?.world) { await setCursor(cid, { ...c, blocked: 'id_taken' }); return false; }     // someone else's copy: kept here only
      } else throw e;
    }
    await setCursor(cid, { ...(await cursorOf(cid)), registered: true, uuid: w.world });
    return true;
  }
  // Not this device's to upload now: a world someone else hosts (a guest's copy follows the host's).
  const hostsElsewhere = (uuid) => roles.get(uuid) === 'guest' || (roles.get(uuid) !== 'host' && hostedElsewhere.has(uuid));
  // What a store has to upload. In a world, a player's own record goes up only from that player's devices.
  async function toSend(cid) {
    const own = `player.${ident()?.player?.id}`;
    return (await v.sync.dirtyOf(cid)).filter((d) => !cid.startsWith('w:') || !d.key.startsWith('player.') || d.key === own);
  }
  // A record made before there was a player ('player.me', k.worlds.mine) becomes theirs, unless they have one.
  async function claimOwn(w) {
    const base = `${w.space}/${w.store}/player.`, me = await v.sync.recOf(`${base}me`);
    if (!me || me.x) return;
    const own = await v.sync.recOf(`${base}${ident().player.id}`);
    if (own && !own.x) await v.keepCopy(w.space, w.store, 'player.me', me.v);
    else await v.write(w.space, w.store, `player.${ident().player.id}`, me.v);
    await v.sync.applyCloud(`${base}me`, null, false, true);
  }
  // This device is another player now, usually the same person's: what they are in the worlds on it comes along.
  async function moveOwn(from) {
    const to = ident()?.player?.id;
    if (!from || !to || from === to) return;
    for (const cid of await v.sync.dirtyStores()) {
      if (!cid.startsWith('w:')) continue;
      const w = where(cid, {}), was = await v.sync.recOf(`${w.space}/${w.store}/player.${from}`);
      if (was && !was.x) await v.sync.applyCloud(`${w.space}/${w.store}/player.me`, { v: was.v, at: was.at }, true, true);
    }
  }
  const notOurs = (c) => !!c.blocked || !!c.archived || !!c.gone || goneIds.has(c.uuid);
  async function push(cid, last = false) {      // last: a world about to be deleted, so that the server's copy is whole
    let c = await cursorOf(cid);
    if (notOurs(c) && !last) return;
    const w = where(cid, c);
    if (w.world && !hostsElsewhere(w.world) && !(await register(cid, c, w))) return;
    if (w.world) await claimOwn(w);
    const refused = [];
    for (let round = 0; round < 4; round++) {
      let dirty = (await toSend(cid)).filter((d) => tooBig.get(d.name) !== d.rec.at);
      // while someone else hosts, only this player's own record in the world goes up
      const own = `player.${ident()?.player?.id}`, waits = !!w.world && hostsElsewhere(w.world);
      if (waits) dirty = dirty.filter((d) => d.key === own);
      if (!dirty.length) break;
      if (!w.world) dirty.sort((a, b) => b.store.startsWith('archive.') - a.store.startsWith('archive.'));      // (what's archived is safe online before it's gone from where it was)
      let n = 0;
      while (n < dirty.length) {
        const batch = [];
        let bytes = 0;
        for (; n < dirty.length && batch.length < 200; n++) {
          const d = dirty[n];
          const key = pieceKey(w.world ? d.key : `${d.store}/${d.key}`);
          if (key.length > 200) { tooBig.set(d.name, d.rec.at); continue; }
          const piece = d.rec.x ? { key, deleted: true, base: d.rec.r || 0 } : { key, data: { v: encode(d.rec.v), at: serverTime(d.rec.at), ...stampOf(d.rec) }, base: d.rec.r || 0 };
          const size = d.rec.x ? 0 : JSON.stringify(piece.data).length;
          if (size > 1000000) { noteBig(d); continue; }
          if (batch.length && bytes + size > 3500000) break;
          batch.push([d, piece]); bytes += size;
        }
        if (batch.length) refused.push(...await sendBatch(cid, w, batch));
      }
      await v.idle();
    }
    if (refused.length) throw refused[0];
  }
  // Send pieces; one the server won't take doesn't hold up the others (the batch is split until it's alone).
  // Returns the errors of the pieces that were refused.
  async function sendBatch(cid, w, batch) {
    let a;
    const c = w.world ? await cursorOf(cid) : {};
    const epoch = w.world && roles.get(w.world) === 'host' ? epochs.get(w.world) : undefined;
    try { a = await scall('POST', w.path, { pieces: batch.map(([, p]) => p), ...(epoch != null ? { epoch } : {}), ...(w.world ? { since: c.since || 0, ...(c.converted ? { point: 'update' } : {}) } : {}) }); } catch (e) {
      if (w.world && (e.status === 404 || e.status === 403)) await setCursor(cid, { ...(await cursorOf(cid)), registered: false });
      if ((e.status !== 400 && e.status !== 413) || e.code === 'quota_full') throw e;
      if (batch.length === 1) { if (e.code === 'too_big') { noteBig(batch[0][0]); return []; } return [e]; }
      const half = batch.length >> 1;
      return [...await sendBatch(cid, w, batch.slice(0, half)), ...await sendBatch(cid, w, batch.slice(half))];
    }
    if (c.converted) { const { converted, ...rest } = await cursorOf(cid); await setCursor(cid, rest); }
    const byKey = new Map(batch.map(([d, p]) => [p.key, d]));
    for (const s of a.saved || []) { const d = byKey.get(s.key); if (d) await v.sync.markPushed(d.name, d.rec.at, s.rev); }
    for (const p of a.kept || []) await takeServer(cid, w, p, true);       // not ours to change: the server's copy again
    if (a.hosted) hostedElsewhere.add(w.world);                      // someone hosts it now: ours waits, unmerged
    else for (const p of a.conflicts || []) await takeServer(cid, w, p);
    return [];
  }
  const tooBig = new Map();         // name -> the write (its time) the server can't take: not tried again until it changes
  function noteBig(d) { tooBig.set(d.name, d.rec.at); console.warn('cloud: too big to upload', d.name); }

  // ---------------------------------------------------------------- the whole sync
  async function syncAll() {
    if (!url) { setStatus({ state: 'off' }); return; }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { setStatus({ state: 'offline' }); throw Object.assign(new Error('offline'), { offline: true }); }
    await v.held?.();             // startup migrations (migrate.js) finish first: nothing half-imported is uploaded
    if (outOf()) { setStatus({ state: 'signed_out' }); return []; }
    await moveIn();               // signed in as another player, closed before that was done: finished first
    setStatus({ state: 'syncing', error: null });
    await ensurePlayer();
    // one store (or world) that fails doesn't stop the others; no connection, or another player now, does
    const problems = [];
    const attempt = async (fn) => {
      try { await fn(); } catch (e) {
        if (e?.offline || e?.switched || e?.status === 401 || e?.status === 429 || e?.status === 0) throw e;
        console.warn('cloud: not synced', e); problems.push(e);
      }
    };
    await attempt(sendName);
    await sendRestores(attempt);
    await dropWorlds(attempt);
    // what the server has that's newer than ours
    const wanted = new Set(pullWanted);
    pullWanted.clear();
    const metas = new Map(await v.sync.meta.all());
    const { stores = [] } = await scall('GET', '/api/me/stores');
    for (const s of stores) { const cid = `g:${s.game}`; if ((metas.get(cid)?.since || 0) !== s.seq) wanted.add(cid); }
    const { worlds = [], gone = [] } = await scall('GET', '/api/worlds');
    const me = ident()?.device?.id;
    hostedElsewhere = new Set(worlds.filter((wd) => wd.host && wd.host.device !== me).map((wd) => wd.id));
    goneIds = new Set(gone);
    for (const wd of worlds) {
      if (!wd.persistent) continue;
      let cid = [...metas].find(([, m]) => m.uuid === wd.id)?.[0];
      const had = metas.get(cid);      // (there again: restored by its owner, or this player is back in it)
      if (!had || had.gone || (had.archived && !had.deleted)) { cid ||= `w:${wd.game}/world.${wd.id}`; const c = { uuid: wd.id, registered: true, name: wd.name, ...(had && !had.away ? { since: had.since, rewound: had.rewound } : {}) }; await setCursor(cid, c); metas.set(cid, c); }
      const m = metas.get(cid) || {};
      if (m.role !== wd.role || m.owner?.id !== wd.owner?.id || m.name !== wd.name || m.members !== wd.members || m.restores !== wd.restores) await setCursor(cid, { ...(await cursorOf(cid)), role: wd.role, owner: wd.owner, name: wd.name, open: wd.open_without_owner, members: wd.members, restores: wd.restores });
      if ((metas.get(cid)?.since || 0) !== wd.seq) wanted.add(cid);
    }
    // worlds deleted or left (on another device, or by their owner): archived here too, unless one is open now
    for (const [cid, m] of metas) {
      if (!goneIds.has(m.uuid) || m.gone || m.restore || cid === playing || !cid.startsWith('w:')) continue;
      await attempt(async () => { const now = await cursorOf(cid); await setCursor(cid, archivedAs(now, { gone: true })); });
    }
    for (const cid of wanted) await attempt(() => pull(cid));
    await v.idle();
    for (const cid of await v.sync.dirtyStores()) await attempt(() => push(cid).catch(async (e) => {
      if (e?.code !== 'rewound') throw e;
      await pull(cid);                    // (it went back a moment ago: that first)
      if (cid !== playing) await push(cid);
    }));
    const left = await pendingStores();
    const at = Date.now();
    if (!left) { v.set(PLATFORM, 'device', 'cloud.synced', at); setStatus({ syncedAt: at }); }
    setPending(left);
    setStatus(problems.length ? { state: 'error', error: String(problems[0]?.message || problems[0]) } : { state: 'ok', error: null });
    return problems;
  }
  // How many stores still have something to upload. (A world that isn't ours to upload is not waiting: the
  // host's phone saves it, or it's kept on this phone only.)
  async function pendingStores() {
    let n = 0;
    for (const cid of await v.sync.dirtyStores()) {
      const c = await cursorOf(cid);
      if (!notOurs(c) && !(cid.startsWith('w:') && roles.get(where(cid, c).world) === 'guest') && (await toSend(cid)).length) n++;
    }
    return n;
  }
  function setPending(n) { const was = v.status().cloud; setStatus({ pending: n, pendingAt: n ? (was.pending && was.pendingAt) || Date.now() : 0 }); }
  // One sync at a time; asked again while running: once more after.
  function syncNow() {
    if (running) { again = true; return running; }
    clearTimeout(timer); timer = 0;
    running = (async () => {
      try {
        let problems;
        do { again = false; problems = await syncAll(); } while (again);
        failWait = problems?.length ? Math.min(300e3, failWait ? failWait * 2 : EVERY) : 0;
        if (started && v.status().cloud.pending) kick(failWait || EVERY);
      } catch (e) {
        if (!url) return;
        if (outOf()) { setStatus({ state: 'signed_out', error: null }); return; }
        if (e?.switched) { if (started) kick(0); return; }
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
  // The server has this name. (Changed again while it was on its way: the newer one stays, and goes up next.)
  function named(name) {
    const want = v.get(PLATFORM, 'device', 'cloud.name', null), id = ident();
    if (want === name) v.del(PLATFORM, 'device', 'cloud.name');
    else if (want && id) { keep({ ...id, player: { ...id.player, name: want } }); kick(PUSH_AFTER); }
  }
  async function sendName() {
    const want = v.get(PLATFORM, 'device', 'cloud.name', null);
    if (!want || !ident()) return;
    const a = await call('PATCH', '/api/me', { name: want });
    const id = ident(); if (id) keep({ ...id, player: a.player });
    named(want);
  }
  // What's remembered of a world that's archived. gone: the server knows; left: this player left it, not its owner's delete.
  const archivedAs = (c, more) => ({ uuid: c.uuid, name: c.name, role: c.role, owner: c.owner, left: c.left, since: c.since, rewound: c.rewound, archived: c.archived || Date.now(), ...more });
  async function dropWorlds(attempt) {
    for (const [cid, c] of await v.sync.meta.all()) if (c.deleted) await attempt(async () => {
      let kept = false;
      if (c.registered) {
        if (c.role !== 'member') try { await push(cid, true); } catch (e) { if (e?.offline || e?.switched || e?.status === 401) throw e; }
        try { kept = !!(await scall('DELETE', `/api/worlds/${c.uuid}?restores=${c.restores || 0}${c.deleted === 'alone' ? '&alone=1' : ''}`))?.kept; } catch (e) {
          if (e.code === 'owner_only') { try { await scall('DELETE', `/api/worlds/${c.uuid}/members/${ident()?.player?.id}`); } catch (e2) { if (e2.status !== 404) throw e2; } }
          else if (e.status !== 404) throw e;
        }
      }
      const now = await cursorOf(cid);
      if (!now.deleted) { if (c.registered && !kept) await setCursor(cid, { ...now, restore: true }); return; }      // (restored here while the server was told)
      await setCursor(cid, archivedAs(now, c.registered ? { gone: true } : {}));      // (kept: it's in the server's list, next, and comes back)
    });
  }
  // Worlds restored here: the server brings them back for everyone in them.
  async function sendRestores(attempt) {
    for (const [cid, c] of await v.sync.meta.all()) if (c.restore) await attempt(async () => {
      let a = null;
      try { a = await scall('POST', `/api/worlds/${c.uuid}/restore`); } catch (e) { if (e.status !== 404) throw e; }      // (404: not this player's there. It's theirs here)
      const { restore, ...now } = await cursorOf(cid);
      if (!now.archived) await setCursor(cid, { ...now, registered: !!a, ...(a ? { restores: a.world.restores } : {}) });
    });
  }
  // The phone is full: the oldest archived world that the server holds whole leaves this phone (it comes back down if
  // it's restored). Never one that is only here, has something the server hasn't seen, or can't be checked now.
  let roomAt = 0;
  async function makeRoom() {
    if (!url || !ident() || Date.now() - roomAt < (opts.roomEvery ?? 10e3)) return false;
    roomAt = Date.now();
    const there = new Set((await call('GET', '/api/worlds/archived')).worlds.filter((w) => w.seq > 0).map((w) => w.id));
    const old = (await v.sync.meta.all()).filter(([cid, m]) => cid.startsWith('w:') && m?.archived && m.gone && !m.away && there.has(m.uuid)).sort(([, a], [, b]) => a.archived - b.archived);
    for (const [cid, m] of old) {
      const w = where(cid, m);
      if ((await v.sync.dirtyOf(cid)).length || !(await v.list(w.space, w.store)).length) continue;
      await v.dropStore(w.space, w.store);
      await setCursor(cid, { ...m, away: true });
      return true;
    }
    return false;
  }

  const api = {
    get url() { return url; },
    configure(o) { if ('url' in o) { url = o.url; setStatus({ state: url ? 'offline' : 'off' }); } },
    start() {
      if (started) return api;
      started = true;
      if (!url) { setStatus({ state: 'off' }); return api; }
      v.onFull?.(() => { makeRoom().catch(() => {}); });
      v.onDirty(() => { if (!v.status().cloud.pending) setPending(1); kick(PUSH_AFTER); });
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
    // The player code is PRIVATE: it signs a device in.
    async playerCode() { await ensurePlayer(); return (await call('GET', '/api/me/code')).code; },
    async newPlayerCode() { await ensurePlayer(); return (await call('POST', '/api/me/code')).code; },
    // My code: five words that only add a friend ({ code, link }); one per player until New code.
    async friendCode() { const a = await api.request('GET', '/api/me/friend-code', undefined, CODE_MS); return { code: a.code, link: codeLink('friend', a.code) }; },
    async newFriendCode() { const a = await api.request('POST', '/api/me/friend-code', undefined, CODE_MS); return { code: a.code, link: codeLink('friend', a.code) }; },
    async peekFriend(code) { return api.request('POST', '/api/friends/peek', { code }, CODE_MS); },
    async addFriend(code) { return api.request('POST', '/api/friends/add', { code }, CODE_MS); },
    signedOut: () => outOf()?.player || null,
    // The player says so: this device starts as someone new, with everything that's on it.
    async startNew() {
      const was = outOf();
      v.del(PLATFORM, 'device', 'cloud.out');
      try { await ensurePlayer(); } catch (e) { if (was) v.set(PLATFORM, 'device', 'cloud.out', was); throw e; }
      session++;
      v.set(PLATFORM, 'device', 'cloud.moving', { from: was?.player?.id || null, to: ident().player.id });
      await moveIn();
      setStatus({ state: 'offline' }); kick(0);
      return api.player();
    },
    // The last version of a world's piece this player wrote (k.worlds.mine(id).wrote): its value, null if they
    // never did, undefined if it can't be told now.
    async wroteLast(space, id, key) {
      const cid = `w:${space}/world.${id}`, c = await cursorOf(cid), here = await v.sync.recOf(`${space}/world.${id}/${key}`);
      if (here?.d && !here.x) return here.v;
      if (!url || !ident()) return undefined;
      if (!c.registered) return null;
      const got = await Promise.race([call('GET', `/api/worlds/${c.uuid}/saves?mine=${encodeURIComponent(key)}`).catch(() => undefined), sleep(3000)]);
      return got ? (got.piece ? (wrapped(got.piece.data) ? decode(got.piece.data.v) : got.piece.data) : null) : undefined;
    },
    async fresh(cids, ms = 1500) {
      if (!url || !ident() || (typeof navigator !== 'undefined' && navigator.onLine === false)) return false;
      let t;
      const all = (async () => { await v.held?.(); await moveIn(); await Promise.all(cids.map(async (cid) => { if (cid.startsWith('g:') || await online(cid)) await pull(cid); })); await v.idle(); return true; })().catch(() => false);
      return Promise.race([all, new Promise((r) => { t = setTimeout(() => r(false), ms); })]).finally(() => clearTimeout(t));
    },
    // The world open in the game now (k.worlds.playing), or null: one deleted elsewhere isn't taken from under it.
    playing(space, id) {
      const cid = playing = id ? `w:${space}/world.${id}` : null;
      basis = 0;
      if (cid) cursorOf(cid).then((c) => { if (playing === cid) basis = c.rewound || 0; }, () => {});
    },
    onRewound(fn) { rewoundFns.add(fn); return () => rewoundFns.delete(fn); },
    basis: () => basis,
    async rewoundOf(space, id) { return (await cursorOf(`w:${space}/world.${id}`)).rewound || 0; },
    // The world's saves are about to be rewritten by a new version: the server keeps how it was before.
    async converting(space, id) { const cid = `w:${space}/world.${id}`, c = await cursorOf(cid); if (c.registered) await setCursor(cid, { ...c, converted: true }); },
    async worldDays(space, id) { return (await api.request('GET', `/api/worlds/${(await cursorOf(`w:${space}/world.${id}`)).uuid}/points`)).points; },
    async goBack(space, id, day) {
      const cid = `w:${space}/world.${id}`;
      await syncNow();                    // (what's here goes up first: it's part of how the world is now, which is kept)
      if ((await toSend(cid)).length) throw new Error('This device still has something of this world to upload. Try again in a moment');
      await api.request('POST', `/api/worlds/${(await cursorOf(cid)).uuid}/points/${day}/restore`);
      pullWanted.add(cid);
      await syncNow();
    },
    async signIn(code, say = () => {}) { say('Checking the code…'); return switchTo(await call('POST', '/api/signin', { code, label }, { auth: false, ms: CODE_MS }), say); },
    async devices() { return (await call('GET', '/api/me/devices')).devices; },
    async renameDevice(id, lbl) { return (await call('PATCH', `/api/me/devices/${id}`, { label: lbl })).device; },
    async signOutDevice(id) { return call('DELETE', `/api/me/devices/${id}`); },
    async worldName(space, id, name) {
      const cid = `w:${space}/world.${id}`, c = await cursorOf(cid);
      if (c.name === name) return;
      await setCursor(cid, { ...c, name: String(name || 'World').slice(0, 40) });
      if (c.registered && ident()) call('PATCH', `/api/worlds/${c.uuid}`, { name }).catch(() => {});
    },
    async dropWorld(space, id, { alone = false } = {}) {
      const cid = `w:${space}/world.${id}`, c = await cursorOf(cid);
      if (c.gone || c.archived) return;
      const { restore, ...now } = c;
      await setCursor(cid, { ...now, uuid: c.uuid || worldUUID(space, id), archived: Date.now(), ...(c.role === 'member' ? { left: true } : {}), deleted: alone ? 'alone' : true });
      kick(PUSH_AFTER);
    },
    // Who else each of a game's worlds is shared with, by its id online: a Map, or null when the server can't be asked now
    async sharedNow(space, ms = 4000) {
      if (!url || !ident() || (typeof navigator !== 'undefined' && navigator.onLine === false)) return null;
      try { return new Map((await call('GET', `/api/worlds?game=${encodeURIComponent(space)}`, undefined, { ms })).worlds.map((w) => [w.id, w])); } catch { return null; }
    },
    async sharing(space, id, { live, names = true } = {}) {
      const c = await cursorOf(`w:${space}/world.${id}`), owner = c.owner?.name || null;
      if (c.role === 'member') return { role: 'member', shared: true, unsure: false, names: owner ? [owner] : [] };
      if (c.registered === undefined || c.blocked) return { role: 'owner', shared: false, unsure: false, names: [] };      // (never been online: nobody else can be in it)
      if (live === undefined) live = await api.sharedNow(space);
      const w = live?.get(c.uuid);
      if (!w) return { role: 'owner', shared: true, unsure: true, names: [] };
      if (w.members < 2) return { role: 'owner', shared: false, unsure: false, names: [] };
      const who = names ? await call('GET', `/api/worlds/${c.uuid}/members`, undefined, { ms: 4000 }).then((a) => a.members, () => []) : [];
      return { role: 'owner', shared: true, unsure: false, names: who.filter((m) => m.role !== 'owner').map((m) => m.name) };
    },
    // Worlds this player deleted, as the server has them (on any of their devices), or null when it can't be asked now
    async archivedWorlds() {
      if (!url || !ident()) return null;
      try { return (await call('GET', '/api/worlds/archived', undefined, { ms: 6000 })).worlds; } catch { return null; }
    },
    // Back as it was. On this phone at once, offline too, if its data is here; else it comes down from the server.
    async restoreWorld(space, id, uuid = null) {
      const cid = `w:${space}/world.${id}`, c = await cursorOf(cid);
      if (c.role === 'member') throw new Error('Only its owner can bring this world back');
      if (c.archived && (await v.list(space, `world.${id}`)).length) {
        const { archived, deleted, gone, left, ...rest } = c;
        await setCursor(cid, { ...rest, ...(gone || (deleted && c.registered) ? { restore: true } : {}) });
      } else {
        const w = (await api.request('POST', `/api/worlds/${uuid || c.uuid}/restore`)).world;
        await setCursor(cid, { uuid: w.id, registered: true, name: w.name, role: 'owner', owner: w.owner, members: w.members, restores: w.restores });
      }
      kick(0);
    },
    makeRoom,
    // Online play (kit/online.js): the socket, and the server's world, invite and hosting calls.
    live,
    log,
    async request(method, path, body, ms) { await ensurePlayer(); return call(method, path, body, { ms }); },
    // Playing a world online: 'host' (its changes win any conflict), 'guest' (its copy isn't uploaded: the
    // host's is), or null (back to normal: newest wins).
    worldRole(uuid, role, epoch) {
      if (role) roles.set(uuid, role); else roles.delete(uuid);
      if (role === 'host') { epochs.set(uuid, epoch); hostedElsewhere.delete(uuid); } else epochs.delete(uuid);
      if (!role || role === 'host') kick(PUSH_AFTER);
    },
    // ------------------------------------------------ people and sharing
    onSocket: (fn) => live.on(fn),
    listen() { if (started && url && ident()) connect(); },     // the socket now, not a moment after the start: news is about to come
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
    async joinFriend(world) { const a = await api.request('POST', '/api/me/friends/join', { world }); await noteWorld(a.world); kick(0); return a.world; },
    async ask(world) { return (await api.request('POST', '/api/asks', { world })).ask; },
    asks: () => api.request('GET', '/api/asks'),
    async answerAsk(id, yes) { return (await api.request('POST', `/api/asks/${id}`, { answer: yes ? 'yes' : 'no' })).ask; },
    async peekPlayer(code) { return (await call('POST', '/api/signin/peek', { code }, { auth: false, ms: CODE_MS })).player; },
    async peekInvite(code) { return api.request('POST', '/api/invites/peek', { code }, CODE_MS); },
    async joinInvite(code) { const a = await api.request('POST', '/api/join', { code }, CODE_MS); await noteWorld(a.world); kick(0); return { ...a.world, added: a.added }; },
    // A world of this game made here or joined: its id online, and whether we own it. Registers one made here.
    async worldInfo(space, id) {
      const cid = `w:${space}/world.${id}`;
      let c = await cursorOf(cid);
      if (c.blocked) return { uuid: c.uuid || worldUUID(space, id), role: 'member', blocked: true };
      const w = where(cid, c);
      if (c.gone || c.archived) return null;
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
    async createWorld(body) { return (await api.request('POST', '/api/worlds', body)).world; },
    async world(uuid) { return (await api.request('GET', `/api/worlds/${uuid}`)).world; },
    async invite(uuid) { return withLink((await api.request('GET', `/api/worlds/${uuid}/invite`)).invite); },
    async newInvite(uuid) { return withLink((await api.request('POST', `/api/worlds/${uuid}/invites/reset`)).invite); },
    async members(uuid) { return (await api.request('GET', `/api/worlds/${uuid}/members`)).members; },
    removeMember: (uuid, player) => api.request('DELETE', `/api/worlds/${uuid}/members/${player}`),
    async setOpen(uuid, on) { return (await api.request('PATCH', `/api/worlds/${uuid}`, { open_without_owner: !!on })).world; },
    // tests
    _call: call,
  };
  return api;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const cloud = createCloud();
