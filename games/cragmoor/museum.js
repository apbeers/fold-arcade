// Cragmoor: museums (sites.js builds them: a stone hall with a glass case for every entry of the collection
// book) and their curators. Use an empty case holding something it's for, or anything the museum hasn't got
// yet (it goes into its own case), to give it: it goes on show for good, and into your book as given. The
// curator (a villager who lives in the museum) identifies unknown fossils, takes everything new you carry in
// one go, and sells bug nets. Cartographers identify fossils too, and know the way to the nearest museum.
//
// What's in a case is kept like a display's (S.chests["x,y,z"] = [slot], shared with the world): a guest
// asks the host with decor.js's 'display' message, so donating works the same for everyone. What each player
// gave is their own (S.book.donated, book.js).

import { S, world, T, kk, toast, give, heldSlot } from './state.js';
import { CHUNK, ITEMS, I, slotName } from './defs.js';
import { smallSite, sitesNear, museumCases } from './sites.js';
import { SETS, SPECIMEN, UNKNOWN_FOSSIL, FOSSIL0, FOSSILS, entryKey, bookEntry } from './collect.js';
import { setDisplay, shownAt } from './decor.js';
import { spawnMob } from './mobs.js';
import { countItem, removeItem, takeOne } from './inventory.js';
import { noteFound } from './book.js';
import { snd } from './sounds.js';

// The museum whose case is at (x, z), or null.
export function museumAt(x, z) {
  const s = smallSite(S.seed, Math.floor(x / CHUNK), Math.floor(z / CHUNK));
  return s?.kind === 'museum' ? s : null;
}
const keyOf = (c) => `${c.x},${c.y},${c.z}`;
const entryOf = (c) => SETS[c.set].entries[c.entry];
// Every case of a museum, with its key and what it shows.
export const casesOf = (site) => museumCases(site).map((c) => ({ ...c, key: keyOf(c), shown: shownAt(keyOf(c)) }));
export const shownCount = (site) => casesOf(site).filter((c) => c.shown).length;

// Using a case: give what you hold (or show what's in it).
export function useCase(x, y, z, k) {
  const site = museumAt(x, z);
  const cases = site ? casesOf(site) : [];
  const here = cases.find((c) => c.x === x && c.y === y && c.z === z);
  if (!here) { toast('An empty glass case'); return true; }
  const e = entryOf(here), name = slotName({ id: e.id, dmg: e.dmg });
  const slot = heldSlot(), P = S.player;
  const own = slot && bookEntry(slot);
  if (own) {
    // whichever case you use, it goes into its own
    const c = cases.find((cc) => SETS[cc.set] === own.set && cc.entry === own.i);
    if (c && !c.shown) { donate(c, P.hand, k); return true; }
    if (c !== here || here.shown) { toast(`The museum already has a ${slotName(slot)}`); return true; }
  }
  if (here.shown) { toast(`${name} · on show`, '#ffe6b0'); return true; }
  toast(S.book?.got?.[entryKey(e.id, e.dmg)] ? `Waiting for a ${name}` : `An empty case for a ${SETS[here.set].name.toLowerCase().replace(/s$/, '')} you haven’t found`);
  return true;
}

// Give the stack in bag slot i to case c (it must be what the case is for).
export function donate(c, i, k) {
  const P = S.player, one = takeOne(P.inv, i);
  if (!one) return false;
  noteFound(one);
  if (T?.guest) {
    S.chests[c.key] = [one];                        // on show straight away; the host's answer settles it
    T.s.send('display', { k: c.key, put: one }, 0);
  } else setDisplay(c.key, one);
  const b = (S.book ||= { got: {}, donated: {}, rewards: {} });
  b.donated[entryKey(one.id, one.dmg)] = 1;
  S.stats.donated = (S.stats.donated || 0) + 1;
  toast(`Thank you! The ${slotName(one)} is on show`, '#ffe28a');
  if (Object.keys(b.donated).length >= 10) kk?.achieve?.('patron');
  if (k) { snd.place(k); k.sound.play('coin'); }
  return true;
}

// Everything in your bag the museum doesn't have yet, into its cases. Returns how many.
export function donateAll(site, k) {
  let n = 0;
  const cases = casesOf(site);
  const P = S.player;
  for (let i = 0; i < P.inv.length; i++) {
    const s = P.inv[i], own = s && bookEntry(s);
    if (!own) continue;
    const c = cases.find((cc) => SETS[cc.set] === own.set && cc.entry === own.i);
    if (!c || c.shown || shownAt(c.key)) continue;
    if (donate(c, i, null)) { n++; c.shown = true; }
  }
  if (n && k) k.sound.play('coin');
  return n;
}

// ---------------------------------------------------------------- fossils
// An unknown fossil, identified: one you haven't got yet more often than not.
export function identify(rand = Math.random) {
  const got = S.book?.got || {};
  const unseen = FOSSILS.map((_, i) => i).filter((i) => !got[entryKey(SPECIMEN, FOSSIL0 + i)]);
  const pool = unseen.length && rand() < 0.7 ? unseen : FOSSILS.map((_, i) => i);
  return FOSSIL0 + pool[Math.floor(rand() * pool.length)];
}
function identifyRow() {
  const P = S.player, slot = P.inv.findIndex((s) => s && s.id === SPECIMEN && s.dmg === UNKNOWN_FOSSIL);
  const coins = countItem(P.inv, I.coin);
  return {
    text: 'Identify an unknown fossil (1 coin)', icon: [SPECIMEN, UNKNOWN_FOSSIL], action: true,
    value: slot < 0 ? 'None' : coins < 1 ? 'Need 1' : 'Ask', dim: slot < 0 || coins < 1,
    change: () => {
      const i = S.player.inv.findIndex((s) => s && s.id === SPECIMEN && s.dmg === UNKNOWN_FOSSIL);
      if (i < 0) { toast('Dig up cracked earth for a fossil first'); return; }
      if (!removeItem(S.player.inv, I.coin, 1)) { toast('That’s a Moorcoin, please'); return; }
      takeOne(S.player.inv, i);
      const dmg = identify();
      give(SPECIMEN, 1, dmg);
      S.stats.identified = (S.stats.identified || 0) + 1;
      S.banner = { title: 'Fossil identified', name: ITEMS[SPECIMEN].kinds[dmg].name, kind: 'A museum would love to have it', t: 4 };
      kk?.sound.play('coin');
    },
  };
}

// ---------------------------------------------------------------- the curator, the cartographer
// Rows for the trade screen, after the villager's offers (villagers.js).
export function museumRows(m) {
  const rows = [];
  if (m.prof === 'curator' || m.prof === 'cartographer') rows.push(identifyRow());
  if (m.prof === 'curator') {
    const site = museumAt(m.home?.[0] ?? m.x, m.home?.[2] ?? m.z);
    if (site) {
      const n = shownCount(site);
      rows.push({ text: 'Give everything new you carry', icon: [SPECIMEN, 0], action: true, value: 'Give', change: () => {
        const got = donateAll(site, kk);
        S.banner = got ? { title: 'Thank you!', name: `${got} new thing${got > 1 ? 's' : ''} on show`, kind: `${shownCount(site)} of 40 cases filled`, t: 4 } : { title: m.name || 'Curator', name: 'Nothing new today', kind: 'Bring me bugs, shells, fossils, fish and flowers', t: 4 };
      } });
      rows.push({ text: `${n} of 40 cases filled`, value: '', dim: true });
    }
  }
  if (m.prof === 'cartographer') rows.push({ text: 'Ask the way to a museum', action: true, value: 'Ask', change: () => { S.banner = museumWay(m.x, m.z, m.name); } });
  return rows;
}
// The nearest museum: which way and how far, as a banner.
export function museumWay(x, z, who) {
  const cx0 = Math.floor(x / CHUNK), cz0 = Math.floor(z / CHUNK);
  let best = null;
  for (let r = 0; r <= 40 && !best; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    const s = smallSite(S.seed, cx0 + dx, cz0 + dz);
    if (s?.kind === 'museum' && (!best || Math.hypot(s.x - x, s.z - z) < Math.hypot(best.x - x, best.z - z))) best = s;
  }
  if (!best) return { title: who || 'Cartographer', name: 'No museum I know of', kind: 'Keep exploring the grasslands', t: 4 };
  const d = Math.hypot(best.x - x, best.z - z), ang = Math.atan2(best.x - x, -(best.z - z));
  const dirs = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  const way = dirs[((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8];
  return { title: `${who || 'Cartographer'}: the ${best.name}`, name: `${Math.round(d / 10) * 10} blocks ${way}`, kind: 'Follow your compass', t: 5 };
}

// The host: a curator in each museum near a player (not saved: they come back whenever someone's near).
let scanT = 0;
export function tickMuseums(dt) {
  if (T?.guest || (scanT -= dt) > 0) return;
  scanT = 3;
  const seen = new Set();
  for (const p of [S.player, ...(S.others || [])]) {
    for (const s of sitesNear(S.seed, Math.floor(p.x / CHUNK), Math.floor(p.z / CHUNK), 2)) {
      if (s.kind !== 'museum' || seen.has(s.key)) continue;
      seen.add(s.key);
      if (S.mobs.some((m) => m.village === s.key)) continue;
      const at = [s.x, s.y + 1, s.z + 3];
      if (world.get(...at) !== 0 || world.get(s.x, s.y, s.z + 3) < 0) continue;
      const m = spawnMob('villager', at[0] + 0.5, at[1], at[2] + 0.5);
      Object.assign(m, { village: s.key, house: 0, prof: 'curator', color: 8, home: at, square: [s.x + 0.5, s.z + 1.5], name: curatorName(s) });
      S.mobs.push(m);
    }
  }
}
const CURATORS = ['Professor Hawthorn', 'Dr. Finch', 'Madam Quill', 'Old Tobin', 'Miss Wren', 'Master Fennick'];
function curatorName(s) { let h = 0; for (const ch of s.key) h = (h * 31 + ch.charCodeAt(0)) | 0; return CURATORS[Math.abs(h) % CURATORS.length]; }

