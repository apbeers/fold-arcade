// A stand-in for the platform server in plain Node, for game bots: the kit's real online play (kit/online.js,
// its Room and links, kit/duo.js, kit/together.js) on top of rooms kept in memory, with no network and no uv. Messages arrive in
// order, as JSON copies, right after they're sent. The server itself is tested by the kit's online contract bots
// (kit/tests/online*.mjs, duo.mjs); a game bot uses this to play its two phones.
//
//   const hub = fakeHub();
//   a.k.online = hub.online('cragmoor', 'Ann');   b.k.online = hub.online('cragmoor', 'Bob');
//   a.k.worlds = hub.worldsOf('cragmoor', a.k.online);   what is kept of them (k.worlds): one store, as if all were synced at once
//
// hub.code is the newest invite; hub.world(code) the world to give k.together.join (as the scanner does).

import { createOnline } from '../../../kit/online.js';
import { createVault } from '../../../kit/vault.js';
import { makeWorlds } from '../../../kit/storage.js';

export function fakeHub() {
  const worlds = new Map();          // id -> { id, game, name, code, owner, here: Map(device -> phone), host, epoch }
  let devices = 0, codes = 0;
  const hub = { code: null, worlds, frames: 0, world: (code = hub.code) => { const w = [...worlds.values()].find((x) => x.code === code); return w && { id: w.id, name: w.name, game: w.game }; } };
  const deliver = (phone, m) => { const copy = JSON.stringify(m); queueMicrotask(() => { for (const fn of [...phone.fns]) fn(JSON.parse(copy)); }); };
  const fail = (code, body = {}) => Object.assign(new Error(code), { code, body });
  const presence = (w) => [...w.here.values()].map((p) => ({ device: p.device, player: p.device, name: p.name }));
  const tell = (w, m, except = null) => { for (const p of w.here.values()) if (p !== except) deliver(p, { world: w.id, ...m }); };
  const hostIs = (w, phone) => {
    w.epoch++;
    w.host = phone ? { device: phone.device, player: phone.device, name: phone.name, epoch: w.epoch } : null;
    tell(w, { t: 'host', host: w.host, epoch: w.epoch });
  };
  function out(w, phone, gone = [phone.device]) {
    if (!w.here.delete(phone.device)) return;
    tell(w, { t: 'presence', here: presence(w), gone });
    if (w.host?.device === phone.device) hostIs(w, null);
  }

  const vault = createVault({ local: null, idb: null, report: false });
  hub.worldsOf = (game, online) => {
    const all = makeWorlds(game, vault, { player: online.player, fresh: async () => true, worldName: async () => {}, request: async () => ({ worlds: [] }) });
    const key = `player.${online.player().id}`;
    return { ...all, playing: (id, o) => all.playing(id, o), mine: (id) => ({ get: () => all.store(id).get(key), set: (v) => all.store(id).set(key, v) }) };
  };
  hub.online = (game, name = 'Player') => {
    const phone = { device: `device-${++devices}`, name, fns: new Set(), at: null };
    const view = (w) => ({ id: w.id, game: w.game, name: w.name, role: w.owner === phone ? 'owner' : 'member', open_without_owner: w.open });
    const world = (id) => { const w = worlds.get(id); if (!w) throw fail('not_found'); return w; };
    const cloud = {
      url: 'fake:',
      player: () => ({ id: phone.device, name }),
      live: {
        on(fn) { phone.fns.add(fn); return () => phone.fns.delete(fn); },
        async open() { return { t: 'welcome', device: phone.device, lease_secs: 30 }; },
        send(m) {
          hub.frames++;
          if (phone.offline) return false;
          if (phone.deaf) return true;
          if (m.t === 'ping') deliver(phone, { t: 'pong' });
          else if (m.t === 'enter') {
            const w = world(m.world);
            if (phone.at && phone.at !== w) out(phone.at, phone);
            phone.at = w; w.here.set(phone.device, phone);
            deliver(phone, { t: 'entered', world: w.id, here: presence(w), host: w.host, epoch: w.epoch });
            tell(w, { t: 'presence', here: presence(w) }, phone);
          } else if (m.t === 'leave') { if (phone.at) out(phone.at, phone); phone.at = null; }
          else if (m.t === 'relay' && phone.at) {
            const w = phone.at, to = m.to == null ? [...w.here.values()].filter((p) => p !== phone) : [w.here.get(m.to)].filter(Boolean);
            for (const p of to) deliver(p, { t: 'relay', world: w.id, from: phone.device, data: m.data });
          }
          return true;
        },
      },
      createWorld: async (body) => (await cloud.request('POST', '/api/worlds', body)).world,
      joinInvite: async (code) => (await cloud.request('POST', '/api/join', { code })).world,
      world: async (id) => (await cloud.request('GET', `/api/worlds/${id}`)).world,
      invite: async (id) => { const { invite: v } = await cloud.request('GET', `/api/worlds/${id}/invite`); hub.code = v.code; return { ...v, link: `#w=${v.code}` }; },
      setOpen: async (id, on) => (await cloud.request('PATCH', `/api/worlds/${id}`, { open_without_owner: on })).world,
      async request(method, path, body = {}) {
        if (phone.offline) throw fail('offline');
        const [, id, rest = ''] = path.match(/^\/api\/worlds\/([^/?]+)(.*)$/) || [];
        if (method === 'POST' && path === '/api/worlds') {
          const made = body.id || `world-${worlds.size + 1}`;
          if (!worlds.has(made)) worlds.set(made, { id: made, game: body.game, name: body.name, code: `fake-code-here-${String.fromCharCode(97 + (codes++ % 26))}`, owner: phone, here: new Map(), host: null, epoch: 0, open: true });
          return { world: view(worlds.get(made)) };
        }
        if (method === 'POST' && path === '/api/join') {
          const w = [...worlds.values()].find((x) => x.code === body.code);
          if (!w) throw fail('code_invalid');
          return { world: view(w) };
        }
        if (method === 'GET' && path.startsWith('/api/worlds?')) return { worlds: [...worlds.values()].map(view) };
        const w = world(id);
        if (rest === '/host/claim') {
          if (w.host && w.host.device !== phone.device && w.here.has(w.host.device)) throw fail('host_taken', { host: w.host, epoch: w.epoch, retry_after: 1 });
          hostIs(w, phone);
          return { host: w.host, epoch: w.epoch };
        }
        if (rest === '/host/renew') { if (w.host?.device !== phone.device) throw fail('not_host', { host: w.host, epoch: w.epoch }); return { host: w.host, epoch: w.epoch }; }
        if (rest === '/host/release') {
          const to = body.to ? w.here.get(body.to) : null;
          if (body.to && !to) throw fail('not_present');
          hostIs(w, to);
          return { host: w.host, epoch: w.epoch };
        }
        if (rest.startsWith('/invite')) return { invite: { code: w.code, mode: 'always' } };
        if (method === 'PATCH') w.open = body.open_without_owner;
        return { world: view(w) };
      },
    };
    const online = createOnline({ cloud, game });
    online.phone = phone;
    online.deaf = (on = true) => { phone.deaf = on; };          // the server stops answering this phone
    // its connection is down for a while (the others see it missing), and back again (false)
    online.offline = (on) => {
      phone.offline = on;
      if (on) { if (phone.at) out(phone.at, phone, []); phone.at = null; }
      deliver(phone, on ? { t: '_down' } : { t: 'welcome', device: phone.device, lease_secs: 30 });
    };
    // the phone drops off the network (or its app is killed): the others see it go
    online.drop = () => { if (phone.at) out(phone.at, phone); phone.at = null; phone.fns.clear(); };
    return online;
  };
  return hub;
}
