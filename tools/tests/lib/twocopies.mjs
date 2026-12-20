// Two copies of Cragmoor playing together in one Node process, joined by a fake link (no network):
// what bots/together.mjs does, shared by the bots that need a guest (cragmoor-story.mjs, cragmoor-siege.mjs).
//
//   const host = await startCopy(4242), guest = await startCopy(777);
//   await joinCopies(host, guest);           // the guest is welcomed into the host's world
//   await until(host, guest, () => cond, 6); // run both until cond() or 6 game seconds
import { loadGame } from './kit-stub.mjs';
import { LAND } from './cragmoor.mjs';
import { Session, Smooth } from '../../../kit/session.js';

class FakeLink {
  constructor() { this.queue = []; this.open = true; this.closed = false; this.ready = Promise.resolve(this); }
  send(m) { if (!this.open) return false; this.peer.queue.push(JSON.parse(JSON.stringify(m))); return true; }
  receive() { const q = this.queue; this.queue = []; return q; }
  close() { if (this.closed) return; this.open = false; this.closed = true; this.peer.close(); }
  get buffered() { return 0; }
}
const waiting = { host: [], guest: [] };
export function fakeNet() {
  const net = { pairing: false, pair: (asHost) => new Promise((resolve) => {
    const other = waiting[asHost ? 'guest' : 'host'].shift();
    if (!other) { waiting[asHost ? 'host' : 'guest'].push(resolve); return; }
    const a = new FakeLink(), b = new FakeLink(); a.peer = b; b.peer = a; resolve(a); other(b);
  }) };
  net.session = (opts) => new Session(net, opts);
  net.Smooth = Smooth;
  return net;
}
export const sleep = () => new Promise((r) => setTimeout(r, 0));
export function fakeDb() { const m = new Map(); return { get: async (k) => structuredClone(m.get(k)), set: async (k, v) => { m.set(k, structuredClone(v)); }, del: async (k) => { m.delete(k); }, keys: async (p = '') => [...m.keys()].filter((k) => k.startsWith(p)) }; }
// A copy of the game in a new world from this seed, on the title screen's Create path, with a fake link.
export async function startCopy(seed, land = LAND) {   // land: its land settings (worldgen.js)
  const p = await loadGame('cragmoor');
  p.k.net = fakeNet(); p.k.db = fakeDb();
  p.debug.reset(p.k, seed, land);
  for (let i = 0; i < 10; i++) { p.game.update(1 / 60, p.k); await sleep(); }
  p.debug.homePage('create'); p.tap('a');                  // Create New World straight from this land (the base game: every system, no preset), then Create
  for (let i = 0; i < 40; i++) { p.game.update(1 / 60, p.k); if (i % 5 === 0) await sleep(); }
  return p;
}
export async function both(h, g, secs) { for (let i = 0; i < secs * 60; i++) { h.game.update(1 / 60, h.k); g.game.update(1 / 60, g.k); if (i % 6 === 0) await sleep(); } }
export async function until(h, g, cond, secs = 10) { for (let t = 0; t < secs && !cond(); t += 0.1) await both(h, g, 0.1); return cond(); }
// The host invites, the guest joins; true once the guest is welcomed and playing.
export async function joinCopies(host, guest) {
  const inviting = host.debug.T.invite(); await both(host, guest, 0.3);
  const joining = guest.debug.T.join(); await both(host, guest, 0.3);
  await Promise.all([inviting, joining]);
  return until(host, guest, () => guest.debug.T.welcomed && !guest.debug.S.player.frozen, 15);
}
