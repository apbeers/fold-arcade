// Cragmoor: things that come round each day. Shaking fruit trees, villagers who get to know you (a gift now and
// then, and a bonus on their birthday), a travelling seller who turns up some days with rare furniture, and once
// a week a rating of your home, with a reward for a cozy one.
//
// Saved with the player: S.daily (today's counts: { day, shells, bottle, digs, shaken: { tree: 1 }, gifts: {...} },
// cleared each morning), S.friends (days you've talked to each villager), S.bdays (whose birthday you've been to
// this year), S.rating (the last home rating: { day, stars, score }). Old saves start without them.

import { S, world, T, R, kk, toast, give, heldSlot } from './state.js';
import { B, I, ITEMS, BLOCKS, DIRS, CARPET0, BED0 } from './defs.js';
import { spawnMob } from './mobs.js';
import { dropOrGive } from './actions.js';
import { decorKind, isDecor, CASE_BLOCK } from './furniture.js';
import { CURIO, CURIO_KINDS, RARE_CURIOS, SPECIMEN, UNKNOWN_FOSSIL } from './collect.js';
import { FURNITURE_STOCK } from './villagers.js';
import { treasureSpot } from './places.js';
import { snd } from './sounds.js';
import { saved } from './saved.js';

// Saved with the world (saved.js). Today's things only count today.
saved('daily', { fresh: () => null, clean: (v, d) => (v && typeof v === 'object' && v.day === d.day ? { shaken: {}, gifts: {}, talked: {}, ...v } : null) });
for (const key of ['friends', 'bdays']) saved(key, { fresh: () => ({}), clean: (v) => (v && typeof v === 'object' ? { ...v } : {}) });
saved('rating', { fresh: () => null, clean: (v) => (v && typeof v === 'object' && Number.isFinite(v.stars) ? { ...v } : null) });

export const YEAR = 28;                 // days in a Cragmoor year (birthdays)
export const WEEK = 7;

// Today's counts, fresh each morning.
export function daily() {
  if (!S.daily || S.daily.day !== S.day) S.daily = { day: S.day, shells: 0, bottle: 0, digs: 0, shaken: {}, gifts: {}, talked: {} };
  return S.daily;
}

// ---------------------------------------------------------------- fruit trees
// Use a tree's trunk with an empty hand: it shakes, and sometimes something falls. Once a tree a day.
export function shakeTree(x, y, z, id, k) {
  if (heldSlot()) return false;
  let by = y;
  while (world.get(x, by - 1, z) === id) by--;
  let top = y;
  while (world.get(x, top + 1, z) === id) top++;
  const leaf = id === B.ashlog ? B.ashleaves : B.pineleaves;
  let leafy = 0;
  for (let dy = 0; dy <= 2; dy++) for (const [dx, dz] of [[0, 0], ...DIRS]) if (world.get(x + dx, top + dy, z + dz) === leaf) leafy++;
  if (leafy < 2) return false;                         // a post or a wall of logs, not a tree
  const d = daily(), key = `${x},${by},${z}`;
  R?.burst(x + 0.5, top + 1.2, z + 0.5, BLOCKS[leaf].side, 10, 2);
  if (k) k.sound.noise({ dur: 0.35, vol: 0.05 });
  if (d.shaken[key]) { toast('Only leaves: try it again tomorrow'); return true; }
  d.shaken[key] = 1;
  S.stats.shaken = (S.stats.shaken || 0) + 1;
  const r = Math.random(), ash = id === B.ashlog;
  const drops = ash
    ? (r < 0.55 ? [[I.apple, 1 + Math.floor(Math.random() * 3)]] : r < 0.7 ? [[I.coin, 1 + Math.floor(Math.random() * 2)]] : r < 0.8 ? [[B.ashsapling, 1]] : r < 0.88 ? [[SPECIMEN, 1, 5]] : [])
    : (r < 0.35 ? [[I.stick, 2 + Math.floor(Math.random() * 3)]] : r < 0.5 ? [[I.comb, 1]] : r < 0.65 ? [[B.pinesapling, 1]] : r < 0.75 ? [[I.coin, 1]] : []);
  if (!drops.length) { toast('The branches rustle, but nothing falls'); return true; }
  const [fx, fz] = [x + 0.5 + (Math.random() - 0.5), z + 0.5 + (Math.random() - 0.5)];
  dropOrGive(drops, fx, by + 1.2, fz);
  toast(drops[0][0] === I.apple ? 'Crabapples fall from the branches!' : drops[0][0] === SPECIMEN ? 'A beetle drops out!' : 'Something falls out!', '#c8f0a0');
  return true;
}

// ---------------------------------------------------------------- villagers you know
const vkey = (m) => `${m.village}#${m.house}`;
// Each villager's birthday: a day of the year, from who they are.
export function birthday(m) {
  let h = 17;
  for (const ch of vkey(m) + (m.name || '')) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h) % YEAR;
}
const GIFTS = { farmer: [I.bread, 2], smith: [B.lantern, 1], fisher: [I.grilledfish, 2], shepherd: [I.dye_pink, 2], cartographer: [I.tmap, 1], cook: [I.honeycake, 1], curator: [SPECIMEN, 1, UNKNOWN_FOSSIL] };

// Talking to a villager first: a birthday, or a gift from a friend. true if they had something to say (shown
// as a banner instead of the trade screen; talk again to trade).
export function greet(m, k) {
  if (!m.village || m.prof === 'survivor' || m.prof === 'traveller') return false;
  const d = daily(), key = vkey(m), name = m.name || 'Villager';
  S.friends ||= {};
  if (!d.talked[key]) { d.talked[key] = 1; S.friends[key] = (S.friends[key] || 0) + 1; }
  const year = Math.floor(S.day / YEAR);
  S.bdays ||= {};
  if (S.day % YEAR === birthday(m) && S.bdays[key] !== year) {
    S.bdays[key] = year;
    give(I.honeycake, 1); give(I.coin, 5);
    S.banner = { title: `It’s ${name}’s birthday!`, name: '“You remembered! Have some cake.”', kind: 'A Honey Cake and 5 Moorcoins', t: 5 };
    if (k) [523, 659, 784, 1047, 784].forEach((f, i) => k.sound.tone({ freq: f, dur: 0.16, type: 'triangle', vol: 0.05, delay: i * 0.12 }));
    return true;
  }
  if (S.friends[key] >= 3 && !d.gifts[key] && Math.random() < 0.3) {
    d.gifts[key] = 1;
    let gift = m.prof === 'decorator' ? [I[FURNITURE_STOCK[Math.floor(Math.random() * FURNITURE_STOCK.length)][0]], 1] : GIFTS[m.prof] || [I.coin, 2];
    if (gift[0] === I.tmap) { const spot = treasureSpot(m.x, m.z); gift = spot != null ? [I.tmap, 1, spot] : [I.compass, 1]; }
    give(gift[0], gift[1], gift[2] || 0);
    S.banner = { title: `${name} has a gift for you`, name: '“For my good friend!”', kind: `A present: ${giftName(gift)}`, t: 4.5 };
    if (k) snd.villager?.(k);
    return true;
  }
  return false;
}
const giftName = ([id, n, dmg]) => `${n > 1 ? n + ' × ' : ''}${ITEMS[id]?.kinds?.[dmg || 0]?.name || ITEMS[id]?.name || ''}`;
// What the trade screen's title says about a villager.
export const birthdayText = (m) => (m?.village && m.prof !== 'survivor' && m.prof !== 'traveller' ? `born day ${birthday(m) + 1}` : '');

// ---------------------------------------------------------------- the travelling seller
// Some days (by the seed and the day) a seller turns up near you by day, and goes at dusk.
export const sellerDay = (day) => ((Math.imul(S.seed ^ (day * 2654435761), 1597334677) >>> 0) % 3) === 0;
const PEDLARS = ['Pell the Pedlar', 'Tansy the Trader', 'Old Marrow', 'Odo Farwalker', 'Juniper Pack'];
let travT = 0;
export function tickTraveller(dt) {
  if (T?.guest || (travT -= dt) > 0) return;
  travT = 4;
  const day = S.daylight > 0.5;
  // gone at dusk, and gone the next day
  S.mobs = S.mobs.filter((m) => m.prof !== 'traveller' || (day && m.day === S.day));
  const d = daily();
  if (!day || d.seller || !sellerDay(S.day)) return;
  const p = T?.dedicated ? S.others?.[0] : S.player;
  if (!p) return;
  for (let n = 0; n < 20; n++) {
    const a = Math.random() * Math.PI * 2, r = 6 + Math.random() * 5;
    const x = Math.floor(p.x + Math.cos(a) * r), z = Math.floor(p.z + Math.sin(a) * r), y = world.surface(x, z);
    if (y <= 0 || world.get(x, y, z) === B.water || world.get(x, y + 1, z) !== 0 || world.get(x, y + 2, z) !== 0) continue;
    const m = spawnMob('villager', x + 0.5, y + 1, z + 0.5);
    Object.assign(m, { village: `traveller:${S.day}`, house: 0, prof: 'traveller', color: 5, home: [x, y + 1, z], square: [x + 0.5, z + 0.5], name: PEDLARS[S.day % PEDLARS.length], day: S.day });
    S.mobs.push(m);
    d.seller = 1;
    toast(`${m.name}, a travelling seller, is nearby`, '#ffd08a');
    return;
  }
}
// The seller's offers today: two rare curios and three pieces of furniture, dearer than in a village.
export function sellerOffers(day) {
  const r1 = RARE_CURIOS[day % RARE_CURIOS.length], r2 = RARE_CURIOS[(day + 1 + (day >> 2)) % RARE_CURIOS.length];
  const out = [[I.coin, 12, CURIO, 1, r1]];
  if (r2 !== r1) out.push([I.coin, 14, CURIO, 1, r2]);
  for (let i = 0; i < 3; i++) { const [key, price] = FURNITURE_STOCK[(day * 7 + i * 5) % FURNITURE_STOCK.length]; out.push([I.coin, price + 2, I[key], 1]); }
  out.push([I.coin, 3, I.net, 1]);
  return out;
}

// ---------------------------------------------------------------- rating your home
// Looks round your bed (or where you began) and counts what makes it a home: furniture and how many kinds,
// paintings, things on show, curios, lights, rugs and carpets, a bed. null if that's not loaded.
export function rateHome() {
  const c = S.bed || S.spawn;
  if (!c) return null;
  const cx = Math.floor(c[0]), cy = Math.floor(c[1]), cz = Math.floor(c[2]);
  if (world.get(cx, cy, cz) < 0) return null;
  const R8 = 8, kinds = new Set();
  let pieces = 0, paintings = 0, shown = 0, curios = 0, lights = 0, carpets = 0, beds = 0;
  for (let x = cx - R8; x <= cx + R8; x++) for (let z = cz - R8; z <= cz + R8; z++) for (let y = cy - 3; y <= cy + 6; y++) {
    const id = world.get(x, y, z);
    if (id <= 0) continue;
    if (isDecor(id) || id === CASE_BLOCK) {
      const meta = world.getMeta(x, y, z), k = decorKind(id, meta);
      if (!k) continue;
      pieces++;
      kinds.add(k.key);
      if (k.curio != null) curios++;
      if (id === B.painting) paintings++;
      if (id === B.decorlit) lights++;
      if ((id === B.display || id === CASE_BLOCK) && S.chests[`${x},${y},${z}`]?.[0]) shown++;
    } else if (id === B.torch || id === B.lantern || id === B.glowgel || id === B.campfire) lights++;
    else if (id >= CARPET0 && id < CARPET0 + 12) carpets++;
    else if ((id >= BED0 && id < BED0 + 12) || id === B.bedroll) beds++;
  }
  const score = Math.min(pieces, 30) + kinds.size * 2 + Math.min(paintings, 6) * 1.5 + Math.min(shown, 8) * 2 + curios * 4 + Math.min(lights, 6) + Math.min(carpets, 16) * 0.25 + (beds ? 2 : 0);
  const stars = score >= 60 ? 5 : score >= 38 ? 4 : score >= 20 ? 3 : score >= 8 ? 2 : 1;
  return { stars, score: Math.round(score), pieces, kinds: kinds.size, paintings, shown, curios, lights };
}
const STAR_COINS = [0, 0, 1, 3, 6, 10];
const rewardDue = () => (S.rating?.day == null ? true : S.day - S.rating.day >= WEEK);
// Rate the home now and say so. reward: this week's reward, if it hasn't been given. Returns the rating.
export function announceRating(by, reward = true) {
  const r = rateHome();
  if (!r) return null;
  const due = reward && rewardDue();
  S.rating = { day: due ? S.day : S.rating?.day ?? null, stars: r.stars, score: r.score };
  const stars = '★'.repeat(r.stars) + '☆'.repeat(5 - r.stars);
  let prize = '';
  if (due) {
    if (STAR_COINS[r.stars]) { give(I.coin, STAR_COINS[r.stars]); prize = ` · ${STAR_COINS[r.stars]} coins`; }
    if (r.stars >= 5) { const c = RARE_CURIOS[S.day % RARE_CURIOS.length]; give(CURIO, 1, c); prize += ` and a ${CURIO_KINDS[c].name}`; }
  }
  if (r.stars >= 5) kk?.achieve?.('five_star');
  const tip = r.stars >= 5 ? 'A dream home!' : r.kinds < 5 ? 'Try more kinds of furniture' : r.paintings < 2 ? 'Try hanging paintings' : r.shown < 2 ? 'Try putting things on show' : r.lights < 3 ? 'Try more lamps' : 'Try a curio or two';
  S.banner = { title: by || 'Home rating', name: stars, kind: `${r.pieces} pieces, ${r.kinds} kinds${prize}${due ? '' : ' · reward next week'} · ${tip}`, t: 6 };
  if (kk) [660, 880, 990].slice(0, Math.max(1, r.stars - 2)).forEach((f, i) => kk.sound.tone({ freq: f, dur: 0.15, type: 'sine', vol: 0.06, delay: i * 0.12 }));
  return r;
}
// Once a week, in the morning: the home's rating, if you're near enough to have it loaded.
let rateT = 0;
export function tickRating(dt) {
  if ((rateT -= dt) > 0 || S.creative || T?.dedicated) return;
  rateT = 5;
  if (S.time > 0.2 || S.day < WEEK || !rewardDue()) return;
  const c = S.bed || S.spawn, P = S.player;
  if (!c || Math.hypot(c[0] - P.x, c[2] - P.z) > 60) return;
  announceRating('Your weekly home rating', true);
}
// The decorator's row: rate my home now.
export function decoratorRows(m) {
  if (m.prof !== 'decorator') return [];
  return [{ text: 'Rate my home', icon: [I.painting, 0], action: true, value: 'Ask', change: () => { if (!announceRating(`${m.name || 'Decorator'} rates your home`, true)) S.banner = { title: m.name || 'Decorator', name: 'I can’t see your home from here', kind: 'Ask me when you’re nearer your bed', t: 4 }; } }];
}

