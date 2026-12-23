// Games played together that are kept: `keep: true` in a game's `together` (kit/together.js). Everyone leaves, and
// another day it goes on: what is shared, and each player's own (`me`), as they were. The game writes nothing else.
//
// Such a game is a world (storage.js k.worlds), so what the platform does for worlds it does for these: a copy on the
// server and on every phone in it, a copy of each day played (Settings → Earlier days), archived and never deleted,
// Invite and its picture, and Continue on the home screen. In its store:
//   meta          { name, savedAt, sv, shared, seats: [[id, place, name]] }     written by the phone that hosts
//   player.<id>   { sv, me, was }     each player's `me`, written only by them (was: how it was before a conversion)
//   before.v<N>   meta as it was before a new version of the game converted it
//
// When what `shared` or `me` holds changes: keepVersion: 2, and how to make the new from the last one. Keep them all.
//   keepMigrations: { 2: { shared: (d) => newD, me: (d) => newD } }      (either may be left out)
// A save that is newer than the game, or that doesn't convert, isn't opened and isn't touched.
//
//   const kept = createKept({ k, cfg })     what kit/together.js does with it:
//   kept.rows() · load(changed)             the player's kept games [{ id, uuid, name, sub, picture, role }], looked up by load
//                                           (again: only what the server says now, for a page that stays open)
//   await spare()                           one that was made and never played (used before making another), or null
//   await enter(uuid, name)                 this one: its newest copy is here, or it throws
//   await latest()                          as it was saved last, converted ({ shared, seats }), or null: never played
//   mine()                                  this player's `me` from last time, or null
//   save({ shared, seats }) · saveMine(me)  written if it changed;   begin() · leave()

const FRESH_MS = 8000;
const fail = (code) => Object.assign(new Error(code), { code });
const list = (names) => (names.length > 2 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(' and '));
function dayOf(at) {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86400000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function createKept({ k, cfg }) {
  if (!cfg?.keep) return null;
  const version = cfg.keepVersion || 1;
  let cur = null, own = null, was = '', wasMine = '', played = false, others = [], rows = [], loads = 0, enters = 0;
  const player = () => k.online?.player?.()?.id;

  function convert(part, data, from) {
    if (from > version) throw fail('newer_save');
    try {
      let d = data;
      for (let n = from + 1; n <= version; n++) {
        const step = cfg.keepMigrations?.[n];
        if (!step) throw new Error(`no conversion of the kept game to version ${n}`);
        if (step[part]) d = step[part](structuredClone(d));
        if (d == null) throw new Error(`conversion to version ${n} returned nothing`);
      }
      return d;
    } catch (e) { console.warn('a kept game didn’t convert, and is left as it is', e); throw fail('unread_save'); }
  }
  async function fresh(id) { if (!(await k.worlds.fresh(id, FRESH_MS))) throw fail('not_latest'); }

  const friends = (seats) => [...new Set((seats || []).filter(([id, , name]) => id.split('~')[0] !== player() && name).map((s) => s[2]))];
  async function look(online) {
    const out = [];
    for (const w of await k.worlds.list({ online })) {
      const meta = w.local ? await k.worlds.store(w.id).get('meta').catch(() => null) : null;
      const here = [...new Set((w.here || []).map((h) => h.name))];
      const met = friends(meta?.seats), who = met.length ? met : w.role === 'member' && w.owner?.name ? [w.owner.name] : [];
      const text = [who.length ? `With ${list(who)}` : '', meta?.savedAt ? dayOf(meta.savedAt) : ''].filter(Boolean).join(', ');
      out.push({ id: w.id, uuid: w.uuid || k.worlds.uuid(w.id), name: w.name || meta?.name || 'A game', role: w.role, picture: w.picture, at: meta?.savedAt || 0, here: here.length,
        played: !!meta, sub: here.length ? `${list(here)} ${here.length > 1 ? 'are' : 'is'} playing now` : text });
    }
    return out.sort((a, b) => b.here - a.here || b.at - a.at);
  }

  const kept = {
    version,
    get on() { return !!cur; },
    get id() { return cur?.id || null; },
    get name() { return cur?.name || null; },
    get played() { return played; },
    get line() { return others.length ? `With ${list(others)}` : ''; },      // (Continue on the home screen)
    rows: () => rows.filter((r) => r.played || r.here || r.role === 'member'),
    // what this phone knows, then what the server says
    async load(changed = () => {}, again = false) {
      const mine = ++loads;
      for (const online of again ? [true] : [false, true]) {
        const got = await look(online).catch((e) => { console.warn('kept games', e); return null; });
        if (mine !== loads) return;
        if (got) { rows = got; changed(); }
      }
    },
    // a name none of the others has: "Ann's game", "Ann's game 2"
    newName(name) { const taken = new Set(rows.map((r) => r.name)); let n = 1, out = name; while (taken.has(out)) out = `${name} ${++n}`; return out; },
    async spare() {
      for (const r of rows.filter((x) => !x.played && !x.here && x.role === 'owner')) {
        await fresh(r.id);
        if (!(await k.worlds.store(r.id).get('meta'))) return r;
      }
      return null;
    },
    async remove(id) { await k.worlds.remove(id, { everyone: true }); rows = rows.filter((r) => r.id !== id); },

    async enter(uuid, name) {
      const mine = ++enters;
      const id = (await k.online.cloud?.localWorld?.(uuid)) || uuid;
      await fresh(id);
      const [meta, rec] = await Promise.all([k.worlds.store(id).get('meta'), k.worlds.mine(id).get()]);
      if (mine !== enters) throw fail('left');           // (cancelled, or another one is being entered: that is the one to save)
      own = rec ? { sv: version, me: convert('me', rec.me, rec.sv), ...(rec.sv < version ? { was: { sv: rec.sv, me: rec.me } } : rec.was ? { was: rec.was } : {}) } : null;
      wasMine = rec && rec.sv === version ? JSON.stringify(own.me) : '';
      was = ''; played = !!meta; others = friends(meta?.seats);
      cur = { id, name: name || meta?.name || 'A game' };
    },
    async latest() {
      const { id } = cur, store = k.worlds.store(id);
      await fresh(id);
      const meta = await store.get('meta');
      if (!meta) return null;
      const from = meta.sv || 1, shared = convert('shared', meta.shared, from);
      if (from < version) {
        await k.worlds.converting(id);
        if (!(await store.get(`before.v${from}`))) await store.set(`before.v${from}`, meta);
      }
      const out = { shared, seats: meta.seats || [] };
      was = from === version ? JSON.stringify(out) : '';
      return out;
    },
    mine: () => (own ? structuredClone(own.me) : null),

    begin() { if (cur) k.worlds.playing(cur.id, { name: cur.name }); },
    // (nothing new in it: not written again, or its new time would beat what was really played elsewhere)
    save({ shared, seats }) {
      const js = JSON.stringify({ shared, seats });
      if (!cur || js === was) return;
      was = js; played = true; others = friends(seats);
      k.worlds.store(cur.id).set('meta', { name: cur.name, savedAt: Date.now(), sv: version, shared, seats }).catch(() => { was = ''; });
    },
    saveMine(me) {
      const js = JSON.stringify(me ?? null);
      if (!cur || me == null || js === wasMine) return;
      wasMine = js; own = { ...own, sv: version, me: JSON.parse(js) };
      k.worlds.mine(cur.id).set(own).catch(() => { wasMine = ''; });
    },
    leave() {
      enters++;
      if (!cur) return;
      cur = own = null; played = false;
      k.worlds.playing(null);
      k.online?.cloud?.syncNow?.();              // (up now, not in a while: a friend may go on with it in a moment)
    },
  };
  return kept;
}
