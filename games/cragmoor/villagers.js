// Villagers: the people of the villages sites.js builds (and a museum's curator, museum.js, and the travelling
// seller some days, daily.js; a villager you talk to on their birthday, or a friend, has a gift: daily.js). Each house has one, with a trade (farmer, smith,
// fisher, shepherd, cartographer, cook): they come out by day, wander the village, open doors, and go home
// at dusk or when someone rings the bell. Use a villager to trade: they buy what they need for Moorcoins and
// sell what they make; each offer can be taken a few times a day (stock refills every morning).
// The host spawns villagers (and a village's pen animals, once) near players; trading is each player's own,
// with stock kept in S.trades (saved).
// Ruined villages are empty. A burned village has one survivor by the well, who asks for planks and stone
// to rebuild: each delivery rebuilds a house (S.rebuilt[village] = how many, saved) and its villager comes
// home. Fishing villages have boats tied up at their piers (spawned once, kept like pen animals).

import { limits } from './sched.js';
import { S, world, kk, T, toast } from './state.js';
import { sitesNear, col } from './sites.js';
import { rebuildLot } from './gen/build.js';
import { genOf } from './worldgen.js';
import { spawnMob } from './mobs.js';
import { B, I, CHUNK, SEA, WOOL0, BED0, toolId, ITEMS, CHARRED, DIRS, SOLID } from './defs.js';
import { addItem, removeItem, countItem } from './inventory.js';
import { openScreen } from './screens.js';
import { snd } from './sounds.js';
import { dropLoose } from './farm.js';
import { treasureSpot } from './places.js';
import { greatLibrarianSpot } from './libraries.js';
import { NET } from './collect.js';
import { saved } from './saved.js';
import { TRADES } from './eras/trades.js';
import { eraOf } from './eras/index.js';

// Saved with the world (saved.js): stock traded today, pen animals, rebuilt and gone villages
for (const key of ['trades', 'penned', 'rebuilt', 'villageGone', 'crewed']) saved(key, { fresh: () => ({}), clean: (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) });

// The parts of talking to a villager that live elsewhere (museum.js, daily.js), set by game.js so this file
// doesn't import them: a greeting first (a birthday or a gift), the travelling seller's offers, more rows on
// the trade screen, and a note for its title.
// enchant: the Enchanting Table's rows (enchant.js), which uses this screen too.
// story: talking to a story's character (story.js talkStory). chat: a conversation (talk/convo.js), before trading.
// home(site, i): does someone live in house i (-1: anyone in the village)? adjust(m, offers): today's prices
// (towns/trade.js: shortages, what you've sold, your standing). traded(m, offer): a trade was made.
export const talk = { chat: () => false, greet: () => false, offers: () => [], rows: () => [], note: () => '', enchant: () => [], story: () => false, rebuilt: () => {}, warBell: () => false,
  home: (site, i) => site.variant !== 'ruined', adjust: (m, list) => list, traded: () => {} };

// [what you give, how many, what you get, how many]; I.coin is a Moorcoin
const C = I.coin;
export const PROF_NAMES = { farmer: 'Farmer', smith: 'Smith', fisher: 'Fisher', shepherd: 'Shepherd', cartographer: 'Cartographer', cook: 'Cook', decorator: 'Decorator', survivor: 'Survivor', curator: 'Curator', traveller: 'Travelling seller', hermit: 'Island hermit', librarian: 'Librarian',
  festival: 'Festival trader', monk: 'Visiting monk', crystal: 'Crystal trader', quartermaster: 'Quartermaster', steward: 'Steward' };
export const PROF_COLOR = { farmer: 6, smith: 2, fisher: 9, shepherd: 0, cartographer: 10, cook: 4, decorator: 11, survivor: 3, curator: 8, traveller: 5, hermit: 7, librarian: 8, festival: 4, monk: 7, crystal: 10, quartermaster: 9, steward: 11 };   // defs COLORS
export const OFFERS = {
  farmer: [[I.grain, 12, C, 1], [I.sweetroot, 12, C, 1], [C, 1, I.bread, 3], [C, 2, I.pie, 2], [C, 1, I.seeds, 8], [C, 3, I.hoe, 1], [C, 2, B.hay, 1]],
  smith: [[I.coal, 10, C, 1], [I.iron, 3, C, 1], [C, 5, toolId('pick', 3), 1], [C, 6, toolId('sword', 3), 1], [C, 4, I.shield, 1], [C, 9, ITEMS.findIndex((it) => it?.key === 'iron_coat'), 1], [C, 1, B.lantern, 2]],
  fisher: [[I.silverfin, 6, C, 1], [I.moortrout, 4, C, 1], [C, 2, I.rod, 1], [C, 2, I.grilledfish, 4], [C, 4, I.boat, 1], [C, 1, B.barrel, 1], [I.reefdarter, 5, C, 1]],
  shepherd: [[WOOL0, 8, C, 1], [C, 2, I.shears, 1], [C, 1, I.dye_red, 3], [C, 1, I.dye_blue, 3], [C, 1, I.dye_yellow, 3], [C, 3, BED0 + 4, 1]],
  cartographer: [[I.feather, 8, C, 1], [I.shard, 2, C, 1], [C, 3, I.compass, 1], [C, 4, I.map, 1], [C, 7, I.tmap, 1], [C, 1, B.rail, 8], [C, 4, I.minecart, 1]],
  // the island hermit: rare curios, treasure maps, enchanted tools ([..., kind, enchantment])
  hermit: [[I.moortrout, 3, C, 2], [I.silverfin, 4, C, 1], [C, 7, I.tmap, 1], [C, 9, I.curio, 1, 12], [C, 12, I.curio, 1, 14], [C, 14, toolId('pick', 4), 1, 0, 'keen'], [C, 14, toolId('sword', 4), 1, 0, 'sharp'], [C, 4, I.brew, 1, 0], [I.shard, 3, C, 2]],
  // a library's librarian: the land's books (numbers from stories/library.js) and paper things; inking
  // places on a Chronicle Map is a row of its own (story.js storyRows)
  librarian: [[I.feather, 6, C, 1], [C, 2, I.book, 1, 1], [C, 2, I.book, 1, 8], [C, 2, I.book, 1, 13], [C, 3, I.book, 1, 11], [C, 3, I.compass, 1], [C, 4, I.map, 1]],
  cook: [[I.honey, 2, C, 1], [I.egg, 8, C, 1], [I.berries, 12, C, 1], [C, 2, I.honeycake, 2], [C, 2, I.fishstew, 2], [C, 1, I.stew, 1]],
  // after the Moor Chronicle's endings (aftermath.js): the harvest festival's trader and the visiting monk,
  // Deephollow's crystal trader, and Emberhold's quartermaster and steward once the Crown is mended
  festival: [[I.grain, 10, C, 1], [I.apple, 6, C, 1], [C, 1, I.pie, 2], [C, 1, I.honeycake, 2], [C, 2, B.lantern, 3], [C, 1, I.dye_yellow, 3]],
  monk: [[I.honey, 2, C, 1], [C, 3, I.brew, 1, 0], [C, 3, I.brew, 1, 1], [C, 2, I.book, 1, 1007]],
  crystal: [[I.iron, 3, C, 1], [C, 2, I.shard, 1], [C, 3, B.glowcap, 4], [C, 9, I.sunstone, 1], [C, 12, toolId('pick', 4), 1, 0, 'keen'], [I.skyiron, 1, C, 5]],
  quartermaster: [[I.coal, 8, C, 1], [C, 1, I.arrow, 8], [C, 3, I.bow, 1], [C, 4, I.shield, 1], [C, 9, ITEMS.findIndex((it) => it?.key === 'iron_coat'), 1]],
  steward: [[I.bread, 4, C, 1], [C, 1, B.lantern, 2], [C, 2, WOOL0 + 9, 4], [C, 3, BED0 + 9, 1], [C, 2, I.book, 1, 1017]],
};
// The eras' trades (eras/trades.js): their offers by key ('coin', 'bread', 'helm:hide', 'sword:3'), resolved to
// ids here; an offer naming something the game doesn't have is left out. The classic trades keep their own.
function thing(key) {
  if (key === 'coin') return C;
  const [k, t] = String(key).split(':');
  if (t && /^\d$/.test(t)) return toolId(k, +t);
  if (t) return ITEMS.findIndex((it) => it?.key === `${t}_${k}`);
  return I[k] ?? B[k] ?? -1;
}
for (const [key, T] of Object.entries(TRADES)) {
  if (T.classic || OFFERS[key]) continue;
  PROF_NAMES[key] = T.name; PROF_COLOR[key] = T.color;
  OFFERS[key] = T.offers.map(([g, n, w, m, kind]) => { const a = thing(g), b = thing(w); return a > 0 && b > 0 ? (kind != null ? [a, n, b, m, kind] : [a, n, b, m]) : null; }).filter(Boolean);
}
// The decorator (a village's seventh house) sells furniture: a few pieces a day, different each morning
// (the cook keeps one piece for sale too, for villages too small for a decorator). [item, price in coins]
export const FURNITURE_STOCK = [['chair', 2], ['table', 3], ['shelf', 2], ['bookshelf', 4], ['sofa', 5], ['stool', 1], ['cupboard', 4],
  ['gardenbench', 3], ['flowerbox', 2], ['vase', 2], ['potfern', 1], ['potbloom', 1], ['potcactus', 1], ['lamp', 3], ['paperlantern', 2],
  ['rug', 2], ['curtains', 2], ['clock', 4], ['painting', 3], ['itemframe', 2], ['stand', 3], ['pedestal', 4]];
OFFERS.decorator = [[WOOL0, 6, C, 1], [I.dye_red, 4, C, 1]];      // what the decorator buys; the furniture follows
const DECORATOR_HOUSE = 6;
const VILLAGE_CAP = 24;           // people at once in an era's town or city (only the houses near players; fewer on a slow phone: sched.js limits)
const REALM_CAP = 18;             // and in a deep realm
function dayPick(m, n) {
  let h = (today() + 1) * 2654435761;
  for (const ch of String(m.village)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const left = FURNITURE_STOCK.slice(), out = [];
  for (let i = 0; i < n && left.length; i++) { h = Math.imul(h ^ (h >>> 13), 1274126177) ^ i; out.push(left.splice(Math.abs(h) % left.length, 1)[0]); }
  return out;
}
// Everything a villager offers today, in order (stock is counted by position, and resets each morning).
// An offer is [what you give, how many, what you get, how many, its kind (dmg) if it has one].
export function offersOf(m) {
  if (m.prof === 'traveller') return talk.offers(m);                       // daily.js: rare curios, furniture
  if (m.prof === 'curator') return [[C, 3, NET, 1]];                       // and museum.js's rows below
  const base = OFFERS[m.prof] || [];
  const sale = m.prof === 'decorator' ? dayPick(m, 5) : m.prof === 'cook' ? dayPick(m, 1) : [];
  return talk.adjust(m, [...base, ...sale.map(([key, price]) => [C, price, I[key], 1])]);
}

const PER_DAY = 4;             // times each offer can be taken a day
const LOOK = 3;                // chunks round each player
let scanT = 0;

// The host: villagers (and pen animals) near players; villagers opening and shutting doors.
export function tickVillagers(dt) {
  for (const key in S.bellT || {}) if ((S.bellT[key] -= dt) <= 0) delete S.bellT[key];
  for (const m of S.mobs) if (m.type === 'villager') { if (m.trading > 0) m.trading -= dt; doors(m); }
  if (T?.guest || (scanT -= dt) > 0) return;
  scanT = 3;
  const seen = new Set();
  for (const p of [S.player, ...(S.others || [])]) {
    const cx = Math.floor(p.x / CHUNK), cz = Math.floor(p.z / CHUNK);
    for (const site of sitesNear(S.seed, cx, cz, 0)) {
      if ((site.kind !== 'village' && site.kind !== 'realm') || seen.has(site.key) || Math.hypot(site.x - p.x, site.z - p.z) > LOOK * CHUNK + (site.kind === 'realm' ? 90 : 30)) continue;
      if (site.kind === 'realm' && Math.abs(p.y - site.y) > 40) continue;     // (a deep realm's people only when someone's down there)
      seen.add(site.key);
      populate(site);
    }
    // an island hermit at home, a witch's cat by the cauldron (sitesNear with rad 1: the chunks round)
    for (const site of sitesNear(S.seed, cx, cz, 1)) {
      if ((site.kind !== 'hermit' && site.kind !== 'witch' && site.kind !== 'greatlib') || seen.has(site.key)) continue;
      seen.add(site.key);
      populateLoner(site);
    }
  }
}
function populateLoner(site) {
  S.penned ||= {};
  if (site.kind === 'witch') {
    if (S.penned[site.key]) return;
    const [dx, dz] = DIRS[site.dir], at = [site.x + dx * 5, SEA + 3, site.z + dz * 5];
    if (!loaded(...at)) return;
    S.penned[site.key] = 1;
    S.mobs.push(spawnMob('cat', at[0] + 0.5, at[1], at[2] + 0.5, { kept: true }));
    return;
  }
  if (S.mobs.some((m) => m.village === site.key)) return;
  if (site.kind === 'greatlib') {
    // the Great Library's librarian, among the shelves (libraries.js)
    const at = greatLibrarianSpot(site);
    if (!loaded(...at) || world.get(...at) !== 0) return;
    const m = spawnMob('villager', at[0] + 0.5, at[1], at[2] + 0.5);
    Object.assign(m, { village: site.key, house: 0, prof: 'librarian', color: PROF_COLOR.librarian, home: at, square: [at[0] + 0.5, at[2] + 0.5], roam: 8, name: villagerName(site, 5) });
    S.mobs.push(m);
    return;
  }
  const at = [site.x, SEA + 3, site.z];
  if (!loaded(...at) || world.get(...at) !== 0) return;
  const m = spawnMob('villager', at[0] + 0.5, at[1], at[2] + 0.5);
  Object.assign(m, { village: site.key, house: 0, prof: 'hermit', color: PROF_COLOR.hermit, home: at, square: [site.x + 0.5, site.z + 0.5], name: villagerName(site, 7) });
  S.mobs.push(m);
}

function loaded(x, y, z) { return world.get(x, y, z) >= 0; }

// A port's crew (eras/pirates: ships at anchor and forts, site.crew): sailors to trade with, or, in a world
// whose recipe makes crews hostile (settlements.crews), corsairs who guard them. Each post gets its crew
// when someone comes near, once a day (the ones you beat are back the next morning).
const CREW_NEAR = 40;
function crewAt(site) {
  const hostile = genOf(S.seed)?.crews === 'hostile';
  const players = [S.player, ...(S.others || [])];
  S.crewed ||= {};
  site.crew.forEach(([x, y, z], i) => {
    const key = `${site.key}#${i}`;
    if (S.crewed[key] === S.day || !players.some((p) => !p.dead && Math.hypot(p.x - x, p.z - z) < CREW_NEAR)) return;
    if (!loaded(Math.floor(x), y, Math.floor(z))) return;
    // a spot to stand on near the post
    let at = null;
    for (let r = 0; r <= 3 && !at; r++) for (let a = -r; a <= r && !at; a++) for (let b = -r; b <= r && !at; b++) for (let yy = y + 2; yy >= y - 2 && !at; yy--) {
      const X = Math.floor(x) + a, Z = Math.floor(z) + b;
      if (world.get(X, yy, Z) === 0 && world.get(X, yy + 1, Z) === 0 && world.isSolid(X, yy - 1, Z)) at = [X, yy, Z];
    }
    if (!at) return;
    S.crewed[key] = S.day;
    if (hostile) for (let n = 0; n < 2; n++) { const m = spawnMob('corsair', at[0] + 0.5 + n * 0.6, at[1], at[2] + 0.5); m.crew = key; S.mobs.push(m); }
    else if (!S.mobs.some((m) => m.crew === key)) {
      const m = spawnMob('villager', at[0] + 0.5, at[1], at[2] + 0.5);
      Object.assign(m, { village: site.key, house: -30 - i, prof: 'sailor', color: PROF_COLOR.sailor ?? 9, home: at, square: [at[0] + 0.5, at[2] + 0.5], roam: 4, name: villagerName(site, 40 + i), crew: key, era: site.era });
      S.mobs.push(m);
    }
  });
}

function populate(site) {
  if (site.variant === 'ruined' && !talk.home(site, -1)) return;      // nobody lives here any more (until settlers come back: towns/)
  const here = S.mobs.filter((m) => m.village === site.key);
  const burned = site.variant === 'burned';
  if (burned && !here.some((m) => m.prof === 'survivor')) {
    const at = [site.x + 2, site.y + 1, site.z];
    if (loaded(...at) && world.get(...at) === 0) {
      const m = spawnMob('villager', at[0] + 0.5, at[1], at[2] + 0.5);
      Object.assign(m, { village: site.key, house: -1, prof: 'survivor', color: PROF_COLOR.survivor, home: at, square: [site.x + 0.5, site.z + 0.5], name: villagerName(site, 99) });
      S.mobs.push(m);
    }
  }
  // an era's town or city, or a deep realm: only the houses near someone, and not too many people at once
  const realm = site.kind === 'realm';
  const near = site.era || realm ? [S.player, ...(S.others || [])] : null;
  let count = here.length;
  site.houses.forEach((h, i) => {
    if (here.some((m) => m.house === i) || !talk.home(site, i)) return;     // (a house its family left: towns/grow.js)
    if (near && (count >= (realm ? REALM_CAP : Math.min(VILLAGE_CAP, limits().villagers)) || !near.some((p) => Math.hypot(p.x - (h.x0 + h.x1) / 2, p.z - (h.z0 + h.z1) / 2) < 44 && (!realm || Math.abs(p.y - h.y) < 24)))) return;
    if (burned && i >= (S.rebuilt?.[site.key] || 0)) return;       // not rebuilt yet
    let [hx, hz] = [(h.x0 + h.x1) >> 1, (h.z0 + h.z1) >> 1];
    if (!loaded(hx, h.y + 1, hz)) return;
    let fy = h.y + 1;
    const free = (x, z) => [0, B.torch].includes(world.get(x, fy, z)) && world.get(x, fy + 1, z) === 0;
    if (!free(hx, hz)) {
      if (!site.era && !realm) return;
      // an era's house may have furniture in the middle: the nearest free floor inside
      let spot = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1], [2, 0], [-2, 0], [0, 2], [0, -2]].find(([a, b]) => free(hx + a, hz + b));
      // (a temple or hall full in the middle, its altar and benches: any free floor inside)
      for (let x = h.x0 + 1; x < h.x1 && !spot; x++) for (let z = h.z0 + 1; z < h.z1 && !spot; z++) if (free(x, z)) spot = [x - hx, z - hz];
      // (a temple on a pyramid's top: the free floor up there)
      for (let y = h.y + 2; y < h.y + 24 && !spot && !realm && loaded(hx, y, hz); y++) {
        if (!SOLID[world.get(hx, y - 1, hz)]) continue;
        fy = y;
        spot = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].find(([a, b]) => free(hx + a, hz + b));
        if (!spot) fy = h.y + 1;
      }
      if (!spot) return;
      hx += spot[0]; hz += spot[1];
    }
    const gone = S.villageGone?.[`${site.key}#${i}`];
    if (gone != null && gone >= S.day) return;       // back the next morning
    const m = spawnMob('villager', hx + 0.5, fy, hz + 0.5);
    m.village = site.key; m.house = i; m.prof = i === DECORATOR_HOUSE ? 'decorator' : h.library ? 'librarian' : h.prof; m.color = PROF_COLOR[m.prof];
    m.home = [hx, fy, hz]; m.square = h.sq ? [h.sq[0] + 0.5, h.sq[1] + 0.5] : [site.x + 0.5, site.z + 0.5];
    if (h.roam) m.roam = h.roam;
    m.name = villagerName(site, i);
    if (site.era) { m.color = h.color ?? m.color; m.era = site.era; }
    S.mobs.push(m); count++;
  });
  // the pens' animals (or a fishing village's boats), once per village
  S.penned ||= {};
  if (burned) return;
  if (site.crew) crewAt(site);
  if (site.boats && !S.penned[site.key]) {
    if (site.boats.every(([x, y, z]) => loaded(Math.floor(x), y, Math.floor(z)))) {
      S.penned[site.key] = 1;
      for (const [x, y, z, type] of site.boats) S.mobs.push(spawnMob(type || 'boat', x, y, z, { kept: true }));
    }
    return;
  }
  if (!S.penned[site.key]) {
    const pens = site.parts.filter((p) => p.type === 'pen');
    if (pens.every((p) => loaded((p.x0 + p.x1) >> 1, p.y + 1, (p.z0 + p.z1) >> 1))) {
      S.penned[site.key] = 1;
      for (const p of pens) for (let n = 0; n < 2 + (p.x0 & 1); n++) {
        // (inside the fence even in a small pen: a town's pens can be narrower than a village's)
        const a = spawnMob(p.animal, Math.min(p.x0 + 2.5 + n, p.x1 - 1.5), p.y + 1, Math.min(p.z0 + 3.5, p.z1 - 1.5), { kept: true });
        S.mobs.push(a);
      }
    }
  }
}

const FIRST = ['Ada', 'Bram', 'Corin', 'Dell', 'Edda', 'Fen', 'Gil', 'Hesk', 'Ivo', 'Jory', 'Kell', 'Lune', 'Merit', 'Nell', 'Orrin', 'Pip', 'Quill', 'Rue', 'Sorrel', 'Tam', 'Una', 'Vale', 'Wyn', 'Yara'];
export function villagerName(site, i) {
  let h = 7;
  for (const ch of site.key) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const names = site.people || (site.era && eraOf(site.era).names?.people) || FIRST;
  return names[Math.abs(h + i * 13) % names.length];
}

// Villagers open a door they're walking into, and shut it behind them.
function doors(m) {
  const fx = Math.floor(m.x + Math.sign(m.vx) * 0.6), fz = Math.floor(m.z + Math.sign(m.vz) * 0.6), y = Math.floor(m.y + 0.1);
  if (Math.hypot(m.vx, m.vz) > 0.3) for (const [x, z] of [[fx, Math.floor(m.z)], [Math.floor(m.x), fz]]) {
    if (world.get(x, y, z) !== B.doorlo) continue;
    const meta = world.getMeta(x, y, z);
    if (meta & 4) continue;
    setDoor(x, y, z, meta | 4);
    (m.opened ||= []).push([x, y, z]);
  }
  if (m.opened?.length) m.opened = m.opened.filter(([x, y, z]) => {
    if (Math.hypot(x + 0.5 - m.x, z + 0.5 - m.z) < 2.2) return true;
    if (world.get(x, y, z) === B.doorlo && (world.getMeta(x, y, z) & 4)) {
      const busy = [S.player, ...(S.others || []), ...S.mobs].some((o) => Math.floor(o.x) === x && Math.floor(o.z) === z && Math.abs(o.y - y) < 2);
      if (busy) return true;
      setDoor(x, y, z, world.getMeta(x, y, z) & ~4);
    }
    return false;
  });
}
function setDoor(x, y, z, meta) {
  world.set(x, y, z, B.doorlo, meta);
  world.set(x, y + 1, z, B.doorhi, meta);
  if (kk) snd.door(kk, !!(meta & 4));
}

// Ringing a village's bell (use it): everyone goes home for a minute.
export function ringBell(x, y, z, k) {
  if (talk.warBell(x, y, z, k)) return true;          // a story's war bell (siege.js)
  const near = sitesNear(S.seed, Math.floor(x / CHUNK), Math.floor(z / CHUNK), 0).find((s) => s.kind === 'village' && Math.hypot(s.x - x, s.z - z) < 12);
  k.sound.play('coin');
  snd.bell?.(k);
  if (near) { (S.bellT ||= {})[near.key] = 60; if (T?.guest) T.s?.send('bell', { k: near.key }); toast('The bell rings: everyone hurries home'); }
  else toast('Ding!');
  return true;
}

// ---------------------------------------------------------------- trading
const today = () => S.day || 0;
function stockOf(m) {
  S.trades ||= {};
  const key = `${m.village}#${m.house}`;
  let st = S.trades[key];
  if (!st || st.day !== today()) st = S.trades[key] = { day: today(), used: [] };
  return st;
}
export function tradeWith(m, k) {
  if (m.prof === 'survivor') return talkSurvivor(m, k);
  if (m.prof === 'story') return talk.story(m, k);
  m.trading = 20;
  m.yaw = Math.atan2(S.player.x - m.x, S.player.z - m.z);
  if (talk.greet(m, k)) return true;                     // a birthday or a gift first (daily.js); talk again to trade
  openScreen(S, 'trade', { only: true, trader: m });
  snd.villager?.(k);
  return true;
}
// The rows of the trade screen (screens.js draws them with their icons).
export function tradeRows() {
  const m = S.ui?.trader;
  if (!m) return [];
  if (m.table) return talk.enchant();
  const st = stockOf(m);
  return [...offersOf(m).map(([gid, gn, wid, wn, wd, we], i) => {
    const left = PER_DAY - (st.used[i] || 0), have = countItem(S.player.inv, gid) >= gn;
    return {
      give: [gid, gn], get: [wid, wn, wd || 0, we || null],
      label: '', value: left <= 0 ? 'Sold out' : have ? `Trade (${left})` : `Need ${gn}`,
      dim: left <= 0 || !have,
      change: () => trade(m, i),
      action: true,
    };
  }), ...talk.rows(m)];
}
function trade(m, i) {
  const o = offersOf(m)[i];
  if (!o) return;
  const [gid, gn, wid, wn, wd, we] = o;
  const st = stockOf(m), P = S.player;
  if ((st.used[i] || 0) >= PER_DAY) { toast('Sold out until tomorrow'); return; }
  if (countItem(P.inv, gid) < gn) { toast(`You need ${gn} ${ITEMS[gid]?.name || 'of those'}`); return; }
  removeItem(P.inv, gid, gn);
  // a treasure map leads to the nearest buried chest not yet dug up
  const dmg = wid === I.tmap ? treasureSpot(m.x, m.z) ?? 0 : wd || 0;
  const left = addItem(P.inv, wid, wn, dmg, we || null);
  if (left) dropLoose(wid, P.x, P.y + 0.5, P.z, left, { dmg, ench: we || undefined });
  st.used[i] = (st.used[i] || 0) + 1;
  talk.traded(m, o);
  S.stats.trades = (S.stats.trades || 0) + 1;
  kk?.achieve?.('trader');
  if (kk) { kk.sound.play('coin'); snd.villager?.(kk); }
  m.trading = 20;
}
export function tradeTitle() {
  const m = S.ui?.trader;
  if (m?.table) return 'Enchanting Table';
  const bd = m && talk.note(m);
  return m ? `${m.name || 'Villager'}, ${PROF_NAMES[m.prof] || 'villager'}${bd ? ` · ${bd}` : ''}` : '';
}

// ---------------------------------------------------------------- rebuilding a burned village
// What the survivor asks for each house: planks (any wood) and stone (rubble, stone or stone brick).
export const REBUILD = { planks: 20, stone: 10 };
const PLANKS = [B.ashplanks, B.pineplanks], STONES = [B.rubble, B.stone, B.stonebrick];
const countAny = (inv, ids) => ids.reduce((n, id) => n + countItem(inv, id), 0);
function takeAny(inv, ids, n) { for (const id of ids) { const k = Math.min(n, countItem(inv, id)); if (k) removeItem(inv, id, k); n -= k; } }

// Using the survivor: they ask for help, or take what you brought and rebuild a house. What they say shows
// across the screen like a discovery banner.
export function talkSurvivor(m, k) {
  const site = sitesNear(S.seed, Math.floor(m.x / CHUNK), Math.floor(m.z / CHUNK), 1).find((s) => s.key === m.village);
  m.yaw = Math.atan2(S.player.x - m.x, S.player.z - m.z);
  m.trading = 6;
  snd.villager?.(k);
  if (!site) return true;
  const done = S.rebuilt?.[site.key] || 0, total = site.houses.length;
  const say = (name, kind) => { S.banner = { title: `${m.name || 'Villager'}, survivor`, name, kind, t: 4.5 }; };
  if (done >= total) { say('Our village is whole again!', 'Thank you, friend'); return true; }
  const inv = S.player.inv;
  if (countAny(inv, PLANKS) < REBUILD.planks || countAny(inv, STONES) < REBUILD.stone) {
    say('Help us rebuild!', `Bring ${REBUILD.planks} planks and ${REBUILD.stone} stone · ${done} of ${total} houses rebuilt`);
    return true;
  }
  if (T?.guest) { say('Thank you!', 'The host has to bring them to me'); return true; }
  takeAny(inv, PLANKS, REBUILD.planks); takeAny(inv, STONES, REBUILD.stone);
  rebuildHouse(site, done);
  kk?.achieve?.('rebuilder');
  if (k) k.sound.play('coin');
  say('Thank you!', done + 1 >= total ? 'Every house stands again' : `A house is rebuilt and its family comes home · ${done + 1} of ${total}`);
  return true;
}

// The host rebuilds house i of a burned village: charred walls and ash give way to fresh wood, gaps are
// filled, a door and a roof go on, and the villager who lives there comes back (populate).
export function rebuildHouse(site, i) {
  (S.rebuilt ||= {})[site.key] = Math.max(S.rebuilt[site.key] || 0, i + 1);
  talk.rebuilt(site);
  const p = site.houses[i], st = site.style;
  if (!p || world.get(p.x0, p.y, p.z0) < 0) return;            // not loaded: just the villager comes back
  // an era's settlement (land 4): the building is put up again as it was built, fresh (gen/build.js)
  if (site.era) { rebuildLot(world, site, p.n, (x, z) => col(S.seed, x, z), S.seed, genOf(S.seed)); return; }
  const [ddx, ddz] = DIRS[p.door];
  const mx = (p.x0 + p.x1) >> 1, mz = (p.z0 + p.z1) >> 1;
  const doorX = ddx ? (ddx > 0 ? p.x1 : p.x0) : mx, doorZ = ddz ? (ddz > 0 ? p.z1 : p.z0) : mz;
  for (let x = p.x0 - 1; x <= p.x1 + 1; x++) for (let z = p.z0 - 1; z <= p.z1 + 1; z++) for (let y = p.y; y <= p.y + 9; y++) {
    const id = world.get(x, y, z), meta = world.getMeta(x, y, z);
    const inside = x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1;
    const edge = x === p.x0 || x === p.x1 || z === p.z0 || z === p.z1;
    // burned rubble inside the room is cleared; walls and floor get fresh wood
    if (id === B.charred) world.set(x, y, z, y === p.y ? st.floor : y > p.y + 3 || (inside && !edge) ? 0 : (meta & 3) === CHARRED.log ? st.post : st.wall, 0);
    if (!inside) continue;
    if (edge && y > p.y && y <= p.y + 3 && !(x === doorX && z === doorZ && y <= p.y + 2) && world.get(x, y, z) === 0) world.set(x, y, z, y === p.y + 2 && !((x === p.x0 || x === p.x1) && (z === p.z0 || z === p.z1)) ? B.glass : st.wall);
    if (y === p.y + 4 && world.get(x, y, z) === 0) world.set(x, y, z, B.plankslab);
  }
  if (world.get(doorX, p.y + 1, doorZ) === 0) { world.set(doorX, p.y + 1, doorZ, B.doorlo, p.door); world.set(doorX, p.y + 2, doorZ, B.doorhi, p.door); }
  const [bx, bz] = [mx - ddx * 2 + (ddz ? -2 : 0), mz - ddz * 2 + (ddx ? -2 : 0)];
  if (world.get(bx, p.y + 1, bz) === 0) world.set(bx, p.y + 1, bz, BED0 + (p.color % 12));
}
