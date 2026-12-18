// The world worker's side of the protocol with Django (docs/online.md → "World worker"), without the
// socket: main.mjs feeds it what Django sends and gives it a way to answer; the tests do the same
// with an in-memory relay. One world per room, stepped on a timer.
//
//   const host = createWorldHost({ send: (op) => ws.send(JSON.stringify(op)) })
//   host.handle(op)          // every op from Django
//   host.disconnected()      // the socket dropped: rooms wait (their storage is unreachable)
//   await host.saveAll() · await host.stopAll()

import * as cragmoor from './cragmoor.mjs';

export const GAMES = { cragmoor };

export function createWorldHost({ send, games = GAMES, hz = +process.env.TICK_HZ || 30, saveSecs = +process.env.SAVE_SECS || 60, dbTimeout = 30000, root, log = (...a) => console.log('[world]', ...a) } = {}) {
  const rooms = new Map();          // room -> { world, opening, game, timer, ... }
  const waiting = new Map();        // rid -> { resolve, reject, timer }
  let rid = 0;

  // The room's k.db: requests to Django, answered by 'dbr'. Values with typed arrays go as base64.
  function roomDb(room, encode, decode) {
    const pending = new Set();
    const ask = (act, fields) => {
      const id = ++rid;
      const p = new Promise((resolve, reject) => {
        const timer = setTimeout(() => { waiting.delete(id); reject(new Error(`db ${act} timed out`)); }, dbTimeout);
        waiting.set(id, { resolve, reject, timer });
        try { send({ op: 'db', rid: id, room, act, ...fields }); } catch (e) { clearTimeout(timer); waiting.delete(id); reject(e); }
      });
      pending.add(p);
      p.catch(() => {}).finally(() => pending.delete(p));
      return p;
    };
    return {
      get: async (key) => { const v = await ask('get', { key }); return v == null ? null : decode(v); },
      set: async (key, value) => { await ask('set', { key, value: encode(value) }); },
      del: async (key) => { await ask('del', { key }); },
      keys: async (prefix = '') => { const v = await ask('keys', { prefix }); return Array.isArray(v) ? v : []; },
      settle: () => Promise.allSettled([...pending]),
    };
  }

  async function open(op) {
    const id = String(op.room);
    const had = rooms.get(id);
    if (had?.closing) await had.closing.catch(() => {});
    if (rooms.get(id)?.world || rooms.get(id)?.opening) {
      // already running (the relay asked again, e.g. after a reconnect): it's ready
      const r = rooms.get(id);
      await r.opening?.catch(() => {});
      if (r.world) send({ op: 'ready', room: id });
      return;
    }
    const mod = games[op.game || 'cragmoor'];
    if (!mod) { send({ op: 'failed', room: id, reason: `no world host for ${op.game}` }); return; }
    const { encode, decode } = await import('./kit-node.mjs');
    const db = roomDb(id, encode, decode);
    const r = { id, game: op.game, db, world: null, queue: [], opening: null, timer: 0, saveT: 0 };
    rooms.set(id, r);
    r.opening = mod.openWorld({ room: id, name: op.name, settings: op.settings || {}, db, root, log }).then((world) => {
      world.send = (player, m) => send({ op: 'msg', room: id, player, m });
      world.kick = (player, reason) => send({ op: 'kick', room: id, player, reason });
      r.world = world;
      start(r);
      send({ op: 'ready', room: id });
      for (const q of r.queue.splice(0)) apply(r, q);
    }).catch((e) => {
      log(`${id}: couldn’t open:`, e?.stack || e);
      rooms.delete(id);
      send({ op: 'failed', room: id, reason: String(e?.message || e).slice(0, 200) });
    });
    await r.opening;
  }

  // Step the world on a timer: catch up in 1/60 s steps (at most 6 a tick), save now and then.
  function start(r) {
    let last = performance.now(), acc = 0;
    r.timer = setInterval(() => {
      const now = performance.now();
      acc = Math.min(acc + (now - last) / 1000, 0.1);
      last = now;
      try {
        while (acc >= 1 / 60) { r.world.step(1 / 60); acc -= 1 / 60; }
      } catch (e) { log(`${r.id}: step failed:`, e?.stack || e); }
      r.saveT += 1 / hz;
      if (r.saveT >= saveSecs && !r.saving) {
        r.saveT = 0; r.saving = true;
        r.world.save().catch((e) => log(`${r.id}: save failed:`, e?.message || e)).finally(() => { r.saving = false; });
      }
    }, 1000 / hz);
    r.timer.unref?.();
  }

  function apply(r, op) {
    const w = r.world;
    if (op.op === 'join') w.join(op.player, { device: op.device, name: op.name });
    else if (op.op === 'leave') w.leave(op.player);
    else if (op.op === 'msg') w.msg(op.player, op.m);
  }

  async function close(id, { save = true } = {}) {
    const r = rooms.get(id);
    if (!r) return;
    if (r.closing) return r.closing;
    r.closing = (async () => {
      await r.opening?.catch(() => {});
      clearInterval(r.timer);
      if (r.world) {
        try { if (save) await r.world.close(); } catch (e) { log(`${id}: close failed:`, e?.message || e); }
        await r.db.settle();
      }
      if (rooms.get(id) === r) rooms.delete(id);
      log(`${id}: closed`);
    })();
    return r.closing;
  }

  function handle(op) {
    if (!op || typeof op !== 'object') return;
    if (op.op === 'dbr') {
      const w = waiting.get(op.rid);
      if (!w) return;
      waiting.delete(op.rid); clearTimeout(w.timer);
      if (op.error) w.reject(new Error(op.error)); else w.resolve(op.value ?? null);
      return;
    }
    const id = String(op.room);
    if (op.op === 'open') { open(op).catch((e) => log('open:', e)); return; }
    if (op.op === 'close') { close(id).catch((e) => log('close:', e)); return; }
    if (op.op === 'join' || op.op === 'leave' || op.op === 'msg') {
      const r = rooms.get(id);
      if (!r || r.closing) { if (op.op === 'join') send({ op: 'kick', room: id, player: op.player, reason: 'The world isn’t open: try again' }); return; }
      if (!r.world) r.queue.push(op); else apply(r, op);
    }
  }

  return {
    handle,
    rooms,
    // The connection dropped: pending storage requests fail; worlds keep running until it's back.
    disconnected() { for (const [id, w] of waiting) { clearTimeout(w.timer); w.reject(new Error('disconnected')); waiting.delete(id); } },
    // Back again: Django has forgotten the rooms (its relay state lived in the old connection), so save and stop them.
    async reconnected() { await Promise.all([...rooms.keys()].map((id) => close(id))); },
    async saveAll() { await Promise.all([...rooms.values()].map((r) => r.world?.save().catch(() => {}))); },
    async stopAll() { await Promise.all([...rooms.keys()].map((id) => close(id))); },
  };
}
