// Cragmoor checks, in plain Node: whose world is whose. Your own worlds, shared or not, are under Singleplayer; someone else's
// under Multiplayer, with their name, who is playing and Join. Every world is in exactly one of the two, whatever isn't known
// yet and with no internet; what can't be told is under Singleplayer. Continue says whose world it opens.
//
//   node games/cragmoor/tests/lists.mjs

import { loadGame, check, done } from '../../../tools/tests/lib/kit-stub.mjs';
import { fakeWorlds } from './lib/cragmoor.mjs';

const net = { on: true };
Object.defineProperty(globalThis, 'navigator', { value: { get onLine() { return net.on; } }, configurable: true });
const wait = async (ok) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 5)); return ok(); };
const texts = [];
const ctx = new Proxy({}, { get: (o, p) => p in o ? o[p] : p === 'measureText' ? (s) => ({ width: String(s).length * 3.4 }) : p === 'createLinearGradient' ? () => ({ addColorStop() {} }) : (...a) => { if (p === 'fillText') texts.push(String(a[0])); }, set: (o, p, v) => { o[p] = v; return true; } });

const now = Date.now(), sam = { id: 'sam', name: 'Sam' };
const SAVED = [
  { id: 'w-sam', name: 'Misty Heath', mode: 'survival', day: 4, at: now - 1e3, shared: true },          // Sam's, played here last
  { id: 'w-own', name: 'Amber Fen', mode: 'survival', day: 9, at: now - 2e3 },
  { id: 'w-shared', name: 'Quiet Moor', mode: 'peaceful', day: 2, at: now - 3e3, shared: true },
  { id: 'w-odd', name: 'Odd Barrow', mode: 'survival', day: 1, at: now - 4e3, shared: true },           // nobody knows whose
  { id: 'w-kept', name: 'Kept Tor', mode: 'survival', day: 1, at: now - 5e3, kept: 'It needs an update.' },
];
let KNOWN = [
  { id: 'w-sam', uuid: 'u1', name: 'Misty Heath', role: 'member', owner: sam, shared: true, local: true, here: [] },
  { id: 'w-own', uuid: 'u2', name: 'Amber Fen', role: 'owner', owner: null, shared: false, local: true, here: [] },
  { id: 'w-shared', uuid: 'u3', name: 'Quiet Moor', role: 'owner', owner: null, members: 2, shared: true, local: true, here: [sam] },
  { id: 'u4', uuid: 'u4', name: 'Never Been', role: 'member', owner: { id: 'pat', name: 'Pat' }, shared: true, here: [{ player: 'pat', name: 'Pat' }] },
  { id: 'w-tablet', uuid: 'u5', name: 'From My Tablet', role: 'owner', owner: null, local: true, here: [] },
];
async function menu({ known = KNOWN, fails = false } = {}) {
  const g = await loadGame('cragmoor');
  g.k.worlds = Object.assign(fakeWorlds(), { list: async () => { if (fails) throw new Error('no answer'); return known.map((w) => ({ ...w })); }, losing: async () => ({ verb: 'Leave', title: 'Leave Misty Heath?', text: ['It leaves your worlds.'] }) });
  g.k.online = { available: true };
  g.k.store.set('worlds', SAVED.map((w) => ({ ...w })));
  g.game.init(g.k);
  const d = g.debug, page = (p, o) => { d.homePage(p, o); return d.titlePage(); };
  const names = (p, o) => (page(p, o).list?.rows || []).map((w) => w.name);
  const seen = () => { texts.length = 0; g.game.draw(ctx, g.k); return [...new Set(texts)]; };
  const step = () => g.game.update(1 / 60, g.k);
  return { g, d, page, names, seen, step };
}

// before the kit has said whose they are, and when it never does: all under Singleplayer
const late = await menu({ fails: true });
check('nothing known: every world is under Singleplayer, none lost', late.names('single').join() === SAVED.map((w) => w.name).join() && !late.names('multi').length, late.names('single').join(', '));

const m = await menu();
m.names('single');
await wait(() => m.names('multi').length === 2);
const single = m.names('single'), multi = m.names('multi');
check('Singleplayer: your own, shared or not, also the one from another device, the one whose owner nobody knows and the one kept safe', single.join() === 'Amber Fen,Quiet Moor,Odd Barrow,Kept Tor,From My Tablet', single.join(', '));
check('Multiplayer: friends\' worlds, the one being played first', multi.join() === 'Never Been,Misty Heath', multi.join(', '));
check('every world is in exactly one list', [...single, ...multi].sort().join() === [...new Set([...SAVED, ...KNOWN].map((w) => w.name))].sort().join());
let s = m.seen();
check('a friend\'s world says whose it is, who is playing, and Join', s.some((t) => /Pat’s world · Pat is playing/.test(t)) && s.some((t) => /Sam’s world/.test(t)) && s.includes('Join'), s.join(' | '));
const labels = (p, o) => m.page(p, o).items.map((o2) => o2.label);
check('…with Host a game, Join a friend and Leave; no Edit or Delete', ['Host a game', 'Join a friend', 'Leave', 'Back'].every((l) => labels('multi').includes(l)) && !labels('multi').some((l) => /Edit|Delete/.test(l)));
check('your own: Edit and Delete, no Leave', ['Edit', 'Delete'].every((l) => labels('single').includes(l)) && !labels('single').includes('Leave'));
m.names('single'); s = m.seen();
check('a world of yours that you share still says Shared', s.some((t) => /Peaceful · Day 2 · 👥 Shared/.test(t)), s.join(' | '));
check('Host a game offers your own worlds only', m.names('single', { host: true }).join() === 'Amber Fen,Quiet Moor,Odd Barrow,Kept Tor');
check('Continue is still the last world played, and says it is Sam\'s', labels('main').includes('▶ Continue: Misty Heath (Sam’s)'), labels('main').join(' | '));

// Leave starts and ends on the Multiplayer list
m.page('multi'); m.d.home.sel = 1; m.step();
m.d.titlePage().items.find((o) => o.label === 'Leave').go();
await wait(() => m.d.home.confirm?.go);
check('Leave asks', m.d.home.page === 'confirm' && m.d.home.confirm.verb === 'Leave');
m.d.titlePage().keys.b();
check('…and Cancel goes back to Multiplayer, on the same world', m.d.home.page === 'multi' && m.d.home.sel === 1);

// tapping Join on a row joins it at once; the rest of a row only picks it
let joined = [];
m.d.T.enterOnline = async (id) => { joined.push(id); return true; };
const tap = (x, y) => { m.g.ctl.ptr = { x, y, down: false, pressed: true, released: true }; m.step(); m.g.ctl.ptr = null; m.step(); };
m.page('multi'); tap(100, 58 + 22 + 8);
check('a tap on a row picks it', m.d.home.sel === 1 && !joined.length);
tap(284, 58 + 10);
check('a tap on its Join joins at once, whichever is picked', joined.join() === 'u4', joined.join());

// no internet: both lists as they were, saying what can't be opened
net.on = false; joined = [];
check('no internet: both lists still whole', m.names('single').join() === single.join() && m.names('multi').join() === multi.join());
m.names('multi'); s = m.seen();
check('…the one that was never on this phone says it needs the internet; the other can be played alone', s.some((t) => /Pat’s world · Needs the internet to open/.test(t)) && s.includes('Play') && s.includes('Offline') && s.some((t) => /^No internet/.test(t)), s.join(' | '));
m.g.k.notices.length = 0; tap(284, 58 + 10);
check('…and a tap on it says so too', !joined.length && m.g.k.notices.some((n) => /Needs the internet/.test(n[0])));
net.on = true;

// back from a friend's world: the list that has it
const back = await menu();
back.d.homePage('single'); await wait(() => back.names('multi').length === 2);
back.d.S.worldId = 'w-sam'; back.d.toTitle();
check('leaving a friend\'s world goes back to the Multiplayer list', back.d.home.page === 'multi', back.d.home.page);
back.d.S.worldId = 'w-own'; back.d.toTitle();
check('…your own, to Singleplayer', back.d.home.page === 'single', back.d.home.page);
const fresh = await menu();
fresh.d.S.worldId = 'w-sam'; fresh.d.toTitle();
check('…also when whose it is turns out a moment later', await wait(() => fresh.d.home.page === 'multi'), fresh.d.home.page);

// a new phone with no friends' worlds: what to do, and A goes on
KNOWN = [];
const none = await menu({ known: [] });
none.page('multi'); s = none.seen();
check('no friends\' worlds yet: it says how they come', s.includes('No friends’ worlds yet.') && none.d.home.focus === 0, s.join(' | '));
done();
