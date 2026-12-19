// Cragmoor's story (story.js, stories/moor.js, books.js, libraries.js, reader.js), in plain Node:
// Old Wren's cottage near where you begin for many seeds, the act 1 walkthrough step by step (reading,
// visiting, talking, bringing, the Shard choice), map inking, rumours, the journal, saving and loading,
// Story: None, books that never stack, libraries and their shelves, signs, and the story shared with a
// guest (two copies of the game joined by a fake link, as together.mjs does). One world is reused
// throughout so the test stays quick.
//
//   node tools/tests/bots/cragmoor-story.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { startGame, run } from '../lib/cragmoor.mjs';
import { Session, Smooth } from '../../../kit/session.js';
import { I, B, CHUNK } from '../../../games/cragmoor/defs.js';
import { generateChunk } from '../../../games/cragmoor/gen.js';
import { smallSite, roadSignAt } from '../../../games/cragmoor/sites.js';
import { homeChunk, spawnPoint, nearestPlace, shelfKind } from '../../../games/cragmoor/libraries.js';
import { KINDS } from '../../../games/cragmoor/furniture.js';
import { BOOKS } from '../../../games/cragmoor/books.js';
import { STORIES } from '../../../games/cragmoor/stories/index.js';

const SHELF = KINDS.find((k) => k.key === 'bookshelf');
const isShelf = (id, meta) => id === SHELF.blockId && meta >> 2 === SHELF.index;
const moor = STORIES.moor;

// ---------------------------------------------------------------- the land: cottages and libraries, from seeds
const SEEDS = [12345, 777, 4242, 99, 31337, 1, 2, 3];
let worst = 0, genMs = 0, genN = 0, allMemorial = true, allShelves = true;
for (const seed of SEEDS) {
  const h = homeChunk(seed), s = smallSite(seed, h.cx, h.cz), [sx, , sz] = spawnPoint(seed);
  worst = Math.max(worst, s?.kind === 'cottage' ? Math.hypot(s.x - sx, s.z - sz) : Infinity);
  const t0 = performance.now(), c = generateChunk(seed, h.cx, h.cz);
  genMs += performance.now() - t0; genN++;
  if (!c.blocks.includes(B.memorial)) allMemorial = false;
  let shelves = 0;
  for (let i = 0; i < c.blocks.length; i++) if (isShelf(c.blocks[i], c.meta?.[i] ?? 0)) shelves++;
  if (!shelves) allShelves = false;
}
check(`Old Wren’s cottage is near where you begin, for ${SEEDS.length} seeds`, worst < 300, `farthest ${Math.round(worst)} blocks`);
check('…built with its memorial stone and bookshelves', allMemorial && allShelves);

// every story place resolves for every seed, not too far
const STORY_PLACES = Object.keys(moor.places).filter((id) => !moor.places[id].home);
let farthest = 0, missing = [], t0 = performance.now();
for (const seed of SEEDS.slice(0, 4)) {
  const sp = spawnPoint(seed);
  for (const id of STORY_PLACES) {
    const def = moor.places[id];
    const s = nearestPlace(seed, sp[0], sp[2], def.kinds, def.max || 1200, smallSite) || (def.then && nearestPlace(seed, sp[0], sp[2], def.then, def.max || 1200, smallSite))
      || nearestPlace(seed, sp[0], sp[2], [...def.kinds, ...(def.then || [])], 2600, smallSite);
    if (!s) missing.push(`${seed}:${id}`); else farthest = Math.max(farthest, Math.hypot(s.x - sp[0], s.z - sp[2]));
  }
}
check('every act 1 place is found for every seed', !missing.length, missing.join(' '));
check('…within a long walk of where you begin', farthest < 2600, `farthest ${Math.round(farthest)}`);
check('…quickly enough for the host to look them up', (performance.now() - t0) / 4 < 1500, `${Math.round((performance.now() - t0) / 4)} ms a seed`);

// a Great Library and a village library, generated, with shelves that are libraries'
const seed = 12345, sp = spawnPoint(seed);
const gl = nearestPlace(seed, sp[0], sp[2], ['greatlib'], 2000, smallSite);
check('a Great Library stands somewhere in the land, far from where you begin', !!gl && Math.hypot(gl.x - sp[0], gl.z - sp[2]) > 240, gl ? `${gl.name}, ${Math.round(Math.hypot(gl.x - sp[0], gl.z - sp[2]))} blocks` : 'none');
function shelvesOf(site, kind, sd = seed) {
  const out = [];
  for (let cz = Math.floor((site.z0 ?? site.z - 16) / CHUNK); cz <= Math.floor((site.z1 ?? site.z + 16) / CHUNK); cz++)
    for (let cx = Math.floor((site.x0 ?? site.x - 16) / CHUNK); cx <= Math.floor((site.x1 ?? site.x + 16) / CHUNK); cx++) {
      const t = performance.now(), c = generateChunk(sd, cx, cz);
      genMs += performance.now() - t; genN++;
      for (let i = 0; i < c.blocks.length; i++) if (isShelf(c.blocks[i], c.meta?.[i] ?? 0)) {
        const lx = i & 15, lz = (i >> 4) & 15, y = i >> 8;
        const at = [cx * CHUNK + lx, y, cz * CHUNK + lz];
        if (shelfKind(sd, ...at, smallSite) === kind) out.push(at);
      }
    }
  return out;
}
const glShelves = gl ? shelvesOf(gl, 'great') : [];
check('…with rows of shelves', glShelves.length >= 20, `${glShelves.length} shelves`);
const vlib = nearestPlace(seed, sp[0], sp[2], ['library'], 1500, smallSite);
const vShelves = vlib ? shelvesOf(vlib, 'library') : [];
check('a village nearby has a library with shelves', vShelves.length >= 3, vlib ? `${vlib.name}: ${vShelves.length}` : 'none');
// signposts by the roads out of that village name where each road goes
let post = null;
for (let cz = Math.floor(vlib.z / CHUNK) - 4; cz <= Math.floor(vlib.z / CHUNK) + 4 && !post; cz++) for (let cx = Math.floor(vlib.x / CHUNK) - 4; cx <= Math.floor(vlib.x / CHUNK) + 4 && !post; cx++) {
  const c = generateChunk(seed, cx, cz);
  for (let i = 0; i < c.blocks.length && !post; i++) if (c.blocks[i] === B.sign && (c.meta[i] & 4)) post = [cx * CHUNK + (i & 15), cz * CHUNK + ((i >> 4) & 15)];
}
const road = post && roadSignAt(seed, ...post);
check('signposts stand by the roads between villages, naming where they go', !!road?.to?.name && !!road?.from?.name, road ? `${road.from.name} → ${road.to.name}` : 'none found');
check('generating the story’s places stays quick', genMs / genN < 25, `${(genMs / genN).toFixed(1)} ms a chunk`);

// ---------------------------------------------------------------- a new world with the story
const g = await startGame();
const d = g.debug, S = () => d.S, P = () => d.S.player, st = () => d.ST, story = d.story;
const has = (id, dmg) => P().inv.some((s) => s && s.id === id && (dmg == null || s.dmg === dmg));
const bookN = (id) => [...d.BOOKS.values()].find((b) => b.id === id && b.story === 'moor').n;
check('a new world tells the Moor Chronicle, and you start with Wren’s letter', st().id === 'moor' && has(I.book, bookN('wren_letter')));
run(g, 1.1);
const home = st().places.home;
check('the host finds Wren’s cottage', home?.kind === 'cottage');
check('the journal’s first page points the way, from the letter', /Old Wren/.test(story.journalNow().lines[0]) && /(north|south|east|west)/.test(story.journalNow().lines[0]));

// go there: Old Wren is home
const go = (x, z, y) => { Object.assign(P(), { x: x + 0.5, z: z + 0.5, y: y ?? 120, vx: 0, vy: 0, vz: 0, fallPeak: null }); };
const charOf = (cid) => S().mobs.find((m) => m.prof === 'story' && m.house === cid);
async function meet(cid, placeId) {
  const p = st().places[placeId] || story.placeOf(placeId);
  go(p.x + 3, p.z + 3, p.y + 3);
  for (let i = 0; i < 20 && !charOf(cid); i++) run(g, 0.5);
  return charOf(cid);
}
const wren = await meet('wren', 'home');
check('Old Wren is at her cottage', wren?.name === 'Old Wren' && Math.hypot(wren.x - home.x, wren.z - home.z) < 3, wren ? `${Math.round(Math.hypot(wren.x - home.x, wren.z - home.z))} away` : 'not there');
story.talkStory(wren, g.k);
check('talking to her opens what she says', S().reader?.mode === 'talk' && S().reader.lines.length >= 3 && S().reader.title === 'Old Wren');
check('…and she gives the journal, the Chronicle Map and the first volume', has(I.journal) && has(I.chronmap) && has(I.book, bookN('vol1')));
check('the story has begun: the next step is to read', st().on && st().step === 'c1.read');
check('the cottage and the lighthouse are inked on the map', !!st().inked.home && !!st().inked.light);
S().reader = null;

// the steps, one kind at a time
story.readBook(bookN('vol1'));
check('reading a book opens the reader on its pages', S().reader?.mode === 'book' && S().reader.pages.length >= 3);
check('reading the book does the step', st().step === 'c1.light');
S().reader = null;

// rumours: villagers speak of the next lead
const rum = moor.chapters[1].steps[1].rumours.map((r) => story.fill(r));
let heard = '';
for (let i = 0; i < 40 && !rum.some((r) => heard.includes(r)); i++) { story.rumourFrom({ x: i * 4, z: 7, house: 1, name: 'Ada' }); heard = S().reader?.lines?.[0] || ''; }
check('villagers pass on rumours of the next lead', rum.some((r) => heard.includes(r)), heard);
check('…a Chat row on their trade screen', story.storyRows({ x: 0, z: 0, prof: 'farmer', name: 'Ada' })[0]?.text === 'Chat');
S().reader = null;

const visit = (id) => { const p = st().places[id] || story.placeOf(id); go(p.x, p.z, p.y + 1); story.resetTimers(); story.tickStory(1); };
visit('light');
check('reaching the lighthouse does the visit step', st().step === 'c1.keeper', st().step);
check('…and what you find there is said', S().reader?.mode === 'talk');
S().reader = null;
const keeper = await meet('keeper', 'light');
check('the lighthouse keeper is there once the story reaches her', keeper?.name === 'Keeper Tamsin');
story.talkStory(keeper, g.k);
check('talking to her does the talk step', st().step === 'c1.coal');
S().reader = null;
story.talkStory(keeper, g.k);
check('without the coal she asks for it, and the step waits', st().step === 'c1.coal' && /coal/i.test(S().reader.lines.join(' ')));
d.give(I.coal, 9);
story.talkStory(keeper, g.k);
check('bringing the coal does the step and she lends the logbook', st().step === 'c1.log' && has(I.book, bookN('logbook')) && P().inv.reduce((n, s) => n + (s?.id === I.coal ? s.n : 0), 0) === 1);
story.readBook(bookN('logbook'));
check('the library is inked once the logbook is read', st().step === 'c1.lib' && (story.tickStory(1), !!st().inked.library));
visit('library');
check('reaching the library does the visit', st().step === 'c1.vol2');

// a shelf in the library has the volume the story wants
const lib = st().places.library;
const libShelves = shelvesOf({ x: lib.x, z: lib.z, x0: lib.x - 30, x1: lib.x + 30, z0: lib.z - 30, z1: lib.z + 30 }, lib.kind === 'wizard' ? 'wizard' : lib.kind === 'greatlib' ? 'great' : 'library');
check('the library has shelves', libShelves.length > 0, `${libShelves.length}`);
story.takeShelf(null, ...libShelves[0]);
check('the first shelf tried has the Chronicle’s second volume', has(I.book, bookN('vol2')));
S().reader = null;
const before = P().inv.filter((s) => s?.id === I.book).length;
story.takeShelf(null, ...libShelves[1] || libShelves[0]);
const after = P().inv.filter((s) => s?.id === I.book).length;
story.takeShelf(null, ...libShelves[1] || libShelves[0]);
check('another shelf gives a book of its own, once', after === before + 1 && P().inv.filter((s) => s?.id === I.book).length === after);
S().reader = null;
story.readBook(bookN('vol2'));
check('chapter 1 is done', st().step === 'c2.mon' && moor.chapters[1].steps.every((s) => st().learned.includes(s.id)));
S().reader = null;

visit('monastery');
const ide = await meet('ide', 'monastery');
story.talkStory(ide, g.k);
check('Sister Ide gives the third volume and inks the shrine', st().step === 'c2.vol3' && has(I.book, bookN('vol3')) && !!st().inked.shrine);
story.readBook(bookN('vol3'));
visit('shrine');
check('the frozen shrine: the ice is thinning', st().step === 'c2.tower' && /thin/.test(S().reader?.lines?.join(' ')));
visit('tower');
const orrel = await meet('orrel', 'tower');
story.talkStory(orrel, g.k);
check('Magister Orrel gives the notebook and inks the deep place', st().step === 'c2.note' && has(I.book, bookN('notebook')) && !!st().inked.deep);
story.readBook(bookN('notebook'));
visit('deep');
check('deep under the ground: the heart-shard, and the Regent’s letter', st().step === 'c3.orders' && has(I.heartshard) && has(I.book, bookN('orders')));
story.readBook(bookN('orders'));
check('now the choice', st().step === 'c3.choose');
S().reader = null;

// the Shard choice, at the tower
story.talkStory(orrel, g.k);
const opt = S().reader?.options?.[0];
check('Orrel offers to take the shard', S().reader?.mode === 'talk' && /wizards/.test(opt?.label) && !opt.off);
opt.go();
check('choosing asks first: this changes the story', S().reader?.mode === 'confirm' && /changes the story/.test(S().reader.lines[0]) && st().step === 'c3.choose');
S().reader.go();
check('the choice is made: the flag is set, the shard given, the reward got', st().flags.shard === 'wizards' && !has(I.heartshard) && has(I.book, bookN('relighting')) && st().step === 'c3.home');
check('the journal records who chose', st().choices[0]?.id === 'shard' && story.journalChoices()[0].text.startsWith('I gave the heart-shard to the wizards'));
story.talkStory(wren, g.k);
check('back at Wren’s: act 1 ends pointing north, to Emberhold', st().step === 'c4.todo' && /Emberhold/.test(story.journalNow().lines[0]));
check('the Known page has what I learned, in order', story.journalKnown().length >= 15 && /Deephollow/.test(story.journalKnown()[1]));
const lore = story.journalLore();
check('the Lore page lists the chronicle in order, with what I’ve read', lore.length >= 10 && lore[0].title.includes('Lamplit') && lore.filter((b) => b.read).length >= 6 && lore.some((b) => !b.read));
S().reader = null;

// the librarian inks a place for coins
const inked = Object.keys(st().inked).length;
d.give(I.coin, 3);
story.inkFor(null, P().x, P().z);
check('a librarian inks another place on the Chronicle Map', Object.keys(st().inked).length === inked + 1);

// books: one item, the book in its dmg, never stacking
d.give(I.book, 1, 1001); d.give(I.book, 1, 1002); d.give(I.book, 1, 1002);
check('books never stack, even two of the same title', P().inv.filter((s) => s?.id === I.book && (s.dmg === 1001 || s.dmg === 1002)).every((s) => s.n === 1));
check('a book’s name is its title', d.slotName({ id: I.book, n: 1, dmg: bookN('vol1') }) === BOOKS.get(bookN('vol1')).title);
check('the land has its own books too (15 or more), apart from the story’s', [...BOOKS.values()].filter((b) => !b.story).length >= 15);

// signs: a road signpost, a memorial, one you write
const stone = { x: home.x + 3, z: home.z + 4 };
story.useSign(home.x, home.y + 1, home.z, B.memorial);
check('a memorial stone says what the story has it say', S().reader?.mode === 'sign' && S().reader.stone);
S().reader = null;

story.setSign('1,2,3', 'Turnips for sale');
story.useSign(1, 2, 3, B.sign);
check('a sign someone wrote on says what they wrote', S().reader?.mode === 'sign' && S().reader.lines[0] === 'Turnips for sale');
S().reader = null;

// ---------------------------------------------------------------- saved and loaded
const saved = JSON.parse(JSON.stringify(g.game.save(g.k)));
const readN = S().reading.length;
g.game.load(saved, g.k);
check('the story survives saving and loading', st().step === 'c4.todo' && st().flags.shard === 'wizards' && st().choices.length === 1 && Object.keys(st().inked).length === inked + 1);
check('…and so does what you’ve read', S().reading.length === readN && readN >= 6, `${S().reading.length} of ${readN}`);
// an older save, from before the story: it starts fresh, waiting for Wren
const old = { ...saved }; delete old.story; delete old.reading; delete old.shelves; delete old.signs;
g.game.load(old, g.k);
check('a world from before the story waits for Wren', st().id === 'moor' && !st().on && story.currentStep().id === 'p.wren');
void stone;

// ---------------------------------------------------------------- Story: None
d.toTitle(); d.homePage('create');
d.home.story = 'none';
g.tap('a');
run(g, 0.6);
check('Story: None makes a world with no story', S().phase === 'play' && st().id === 'none' && !has(I.book));
run(g, 1.2);
check('…no Wren quest: no places, nothing to do', !Object.keys(st().places).length && !story.currentStep() && /Nothing/.test(story.journalNow().lines[0]));

// ---------------------------------------------------------------- playing together: the story is shared
class FakeLink {
  constructor() { this.queue = []; this.open = true; this.closed = false; this.ready = Promise.resolve(this); }
  send(m) { if (!this.open) return false; this.peer.queue.push(JSON.parse(JSON.stringify(m))); return true; }
  receive() { const q = this.queue; this.queue = []; return q; }
  close() { if (this.closed) return; this.open = false; this.closed = true; this.peer.close(); }
  get buffered() { return 0; }
}
const waiting = { host: [], guest: [] };
function fakeNet() {
  const net = { pairing: false, pair: (asHost) => new Promise((resolve) => {
    const other = waiting[asHost ? 'guest' : 'host'].shift();
    if (!other) { waiting[asHost ? 'host' : 'guest'].push(resolve); return; }
    const a = new FakeLink(), b = new FakeLink(); a.peer = b; b.peer = a; resolve(a); other(b);
  }) };
  net.session = (opts) => new Session(net, opts);
  net.Smooth = Smooth;
  return net;
}
const sleep = () => new Promise((r) => setTimeout(r, 0));
function fakeDb() { const m = new Map(); return { get: async (k) => structuredClone(m.get(k)), set: async (k, v) => { m.set(k, structuredClone(v)); }, del: async (k) => { m.delete(k); }, keys: async (p = '') => [...m.keys()].filter((k) => k.startsWith(p)) }; }
async function startTogether(s) {
  const p = await loadGame('cragmoor');
  p.k.net = fakeNet(); p.k.db = fakeDb();
  p.debug.reset(p.k, s);
  for (let i = 0; i < 10; i++) { p.game.update(1 / 60, p.k); await sleep(); }
  p.tap('a'); p.tap('a');
  for (let i = 0; i < 40; i++) { p.game.update(1 / 60, p.k); if (i % 5 === 0) await sleep(); }
  return p;
}
async function both(h, gg, secs) { for (let i = 0; i < secs * 60; i++) { h.game.update(1 / 60, h.k); gg.game.update(1 / 60, gg.k); if (i % 6 === 0) await sleep(); } }
async function until(h, gg, cond, secs = 10) { for (let t = 0; t < secs && !cond(); t += 0.1) await both(h, gg, 0.1); return cond(); }

const host = await startTogether(4242), guest = await startTogether(777);
const hd = host.debug, gd = guest.debug;
const inviting = hd.T.invite(); await both(host, guest, 0.3);
const joining = gd.T.join(); await both(host, guest, 0.3);
await Promise.all([inviting, joining]);
check('a guest joins the host’s world', await until(host, guest, () => gd.T.welcomed && !gd.S.player.frozen, 15));
// the host meets Wren; the guest's journal follows
const hHome = hd.story.placeOf('home');
const fakeWren = (dd) => ({ prof: 'story', house: 'wren', name: 'Old Wren', x: hHome.x, z: hHome.z, y: hHome.y + 1 });
hd.story.talkStory(fakeWren(hd), host.k);
check('the guest gets the story from the host', await until(host, guest, () => gd.ST.step === 'c1.read', 6), gd.ST.step);
// the guest reads the first volume: the host's story moves on
gd.give(I.book, 1, bookN('vol1'));
gd.story.readBook(bookN('vol1'));
check('a guest’s reading moves the shared story on, on the host', await until(host, guest, () => hd.ST.step === 'c1.light', 4), hd.ST.step);
check('…and the guest sees it too', await until(host, guest, () => gd.ST.step === 'c1.light', 6));
// a guest with no journal of their own gets one from Wren
gd.S.reader = null;
gd.story.talkStory(fakeWren(gd), guest.k);
check('Wren gives a guest a journal and map of their own', gd.S.player.inv.some((s) => s?.id === I.journal) && gd.S.player.inv.some((s) => s?.id === I.chronmap));
// the guest makes the Shard choice: recorded with their name, for everyone
Object.assign(hd.ST, { step: 'c3.choose' }); hd.story.setDirty();
await until(host, guest, () => gd.ST.step === 'c3.choose', 6);
gd.give(I.heartshard, 1);
gd.story.talkStory({ prof: 'story', house: 'ide', name: 'Sister Ide', x: 0, z: 0 }, guest.k);
gd.S.reader.options[0].go();
gd.S.reader.go();
check('a guest’s choice is the world’s: the host records it, with who chose', await until(host, guest, () => hd.ST.flags.shard === 'monks', 4) && hd.ST.choices[0]?.by === hd.T.nameOf(1), JSON.stringify(hd.ST.choices));
check('…the guest gets the monks’ gifts', await until(host, guest, () => gd.S.player.inv.some((s) => s?.id === I.book && s.dmg === bookN('song')), 4));
check('…and each journal says who chose: the host’s names the guest, the guest’s says I', hd.story.journalChoices()[0]?.text === `${hd.T.nameOf(1)} gave the heart-shard to the monks.` && await until(host, guest, () => gd.story.journalChoices()[0]?.text === 'I gave the heart-shard to the monks.', 6), `${hd.story.journalChoices()[0]?.text} / ${gd.story.journalChoices()[0]?.text}`);
// a shelf: the host decides who gets its book, once
const hLib = hd.story.placeOf('library');
const hShelf = shelvesOf({ x: hLib.x, z: hLib.z, x0: hLib.x - 30, x1: hLib.x + 30, z0: hLib.z - 30, z1: hLib.z + 30 }, hLib.kind === 'wizard' ? 'wizard' : hLib.kind === 'greatlib' ? 'great' : 'library', 4242)[0];
hd.S.shelves = {};
gd.story.useShelf(...hShelf);
const gotShelf = await until(host, guest, () => !!hd.S.shelves[hShelf.join(',')], 4);
check('a guest takes a book from a shelf through the host, once for everyone', gotShelf && await until(host, guest, () => !!gd.S.shelves?.[hShelf.join(',')], 6));
hd.T.end(); gd.T.end();

done();
