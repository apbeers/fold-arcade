// Villagers: the people of the villages sites.js builds. Each house has one, with a trade (farmer, smith,
// fisher, shepherd, cartographer, cook): they come out by day, wander the village, open doors, and go home
// at dusk or when someone rings the bell. Use a villager to trade: they buy what they need for Moorcoins and
// sell what they make; each offer can be taken a few times a day (stock refills every morning).
// The host spawns villagers (and a village's pen animals, once) near players; trading is each player's own,
// with stock kept in S.trades (saved).

import { S, world, kk, T, toast } from './state.js';
import { sitesNear } from './sites.js';
import { spawnMob } from './mobs.js';
import { B, I, CHUNK, WOOL0, BED0, toolId, ITEMS } from './defs.js';
import { addItem, removeItem, countItem } from './inventory.js';
import { openScreen } from './screens.js';
import { snd } from './sounds.js';
import { dropLoose } from './farm.js';
import { treasureSpot } from './places.js';

// [what you give, how many, what you get, how many]; I.coin is a Moorcoin
const C = I.coin;
export const PROF_NAMES = { farmer: 'Farmer', smith: 'Smith', fisher: 'Fisher', shepherd: 'Shepherd', cartographer: 'Cartographer', cook: 'Cook', decorator: 'Decorator' };
export const PROF_COLOR = { farmer: 6, smith: 2, fisher: 9, shepherd: 0, cartographer: 10, cook: 4, decorator: 11 };   // defs COLORS
export const OFFERS = {
  farmer: [[I.grain, 12, C, 1], [I.sweetroot, 12, C, 1], [C, 1, I.bread, 3], [C, 2, I.pie, 2], [C, 1, I.seeds, 8], [C, 3, I.hoe, 1], [C, 2, B.hay, 1]],
  smith: [[I.coal, 10, C, 1], [I.iron, 3, C, 1], [C, 5, toolId('pick', 3), 1], [C, 6, toolId('sword', 3), 1], [C, 4, I.shield, 1], [C, 9, ITEMS.findIndex((it) => it?.key === 'iron_coat'), 1], [C, 1, B.lantern, 2]],
  fisher: [[I.silverfin, 6, C, 1], [I.moortrout, 4, C, 1], [C, 2, I.rod, 1], [C, 2, I.grilledfish, 4], [C, 4, I.boat, 1], [C, 1, B.barrel, 1]],
  shepherd: [[WOOL0, 8, C, 1], [C, 2, I.shears, 1], [C, 1, I.dye_red, 3], [C, 1, I.dye_blue, 3], [C, 1, I.dye_yellow, 3], [C, 3, BED0 + 4, 1]],
  cartographer: [[I.feather, 8, C, 1], [I.shard, 2, C, 1], [C, 3, I.compass, 1], [C, 4, I.map, 1], [C, 7, I.tmap, 1], [C, 1, B.rail, 8], [C, 4, I.minecart, 1]],
  cook: [[I.honey, 2, C, 1], [I.egg, 8, C, 1], [I.berries, 12, C, 1], [C, 2, I.honeycake, 2], [C, 2, I.fishstew, 2], [C, 1, I.stew, 1]],
};
// The decorator (a village's seventh house) sells furniture: a few pieces a day, different each morning
// (the cook keeps one piece for sale too, for villages too small for a decorator). [item, price in coins]
export const FURNITURE_STOCK = [['chair', 2], ['table', 3], ['shelf', 2], ['bookshelf', 4], ['sofa', 5], ['stool', 1], ['cupboard', 4],
  ['gardenbench', 3], ['flowerbox', 2], ['vase', 2], ['potfern', 1], ['potbloom', 1], ['potcactus', 1], ['lamp', 3], ['paperlantern', 2],
  ['rug', 2], ['curtains', 2], ['clock', 4], ['painting', 3], ['itemframe', 2], ['stand', 3], ['pedestal', 4]];
OFFERS.decorator = [[WOOL0, 6, C, 1], [I.dye_red, 4, C, 1]];      // what the decorator buys; the furniture follows
const DECORATOR_HOUSE = 6;
function dayPick(m, n) {
  let h = (today() + 1) * 2654435761;
  for (const ch of String(m.village)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const left = FURNITURE_STOCK.slice(), out = [];
  for (let i = 0; i < n && left.length; i++) { h = Math.imul(h ^ (h >>> 13), 1274126177) ^ i; out.push(left.splice(Math.abs(h) % left.length, 1)[0]); }
  return out;
}
// Everything a villager offers today, in order (stock is counted by position, and resets each morning).
export function offersOf(m) {
  const base = OFFERS[m.prof] || [];
  const sale = m.prof === 'decorator' ? dayPick(m, 5) : m.prof === 'cook' ? dayPick(m, 1) : [];
  return [...base, ...sale.map(([key, price]) => [C, price, I[key], 1])];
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
      if (site.kind !== 'village' || seen.has(site.key) || Math.hypot(site.x - p.x, site.z - p.z) > LOOK * CHUNK + 30) continue;
      seen.add(site.key);
      populate(site);
    }
  }
}

function loaded(x, y, z) { return world.get(x, y, z) >= 0; }

function populate(site) {
  const here = S.mobs.filter((m) => m.village === site.key);
  site.houses.forEach((h, i) => {
    if (here.some((m) => m.house === i)) return;
    const [hx, hz] = [(h.x0 + h.x1) >> 1, (h.z0 + h.z1) >> 1];
    if (!loaded(hx, h.y + 1, hz) || world.get(hx, h.y + 1, hz) !== 0 && world.get(hx, h.y + 1, hz) !== B.torch) return;
    const gone = S.villageGone?.[`${site.key}#${i}`];
    if (gone != null && gone >= S.day) return;       // back the next morning
    const m = spawnMob('villager', hx + 0.5, h.y + 1, hz + 0.5);
    m.village = site.key; m.house = i; m.prof = i === DECORATOR_HOUSE ? 'decorator' : h.prof; m.color = PROF_COLOR[m.prof];
    m.home = [hx, h.y + 1, hz]; m.square = [site.x + 0.5, site.z + 0.5];
    m.name = villagerName(site, i);
    S.mobs.push(m);
  });
  // the pens' animals, once per village
  S.penned ||= {};
  if (!S.penned[site.key]) {
    const pens = site.parts.filter((p) => p.type === 'pen');
    if (pens.every((p) => loaded((p.x0 + p.x1) >> 1, p.y + 1, (p.z0 + p.z1) >> 1))) {
      S.penned[site.key] = 1;
      for (const p of pens) for (let n = 0; n < 2 + (p.x0 & 1); n++) {
        const a = spawnMob(p.animal, p.x0 + 2.5 + n, p.y + 1, p.z0 + 3.5, { kept: true });
        S.mobs.push(a);
      }
    }
  }
}

const FIRST = ['Ada', 'Bram', 'Corin', 'Dell', 'Edda', 'Fen', 'Gil', 'Hesk', 'Ivo', 'Jory', 'Kell', 'Lune', 'Merit', 'Nell', 'Orrin', 'Pip', 'Quill', 'Rue', 'Sorrel', 'Tam', 'Una', 'Vale', 'Wyn', 'Yara'];
function villagerName(site, i) {
  let h = 7;
  for (const ch of site.key) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return FIRST[Math.abs(h + i * 13) % FIRST.length];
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
  m.trading = 20;
  m.yaw = Math.atan2(S.player.x - m.x, S.player.z - m.z);
  openScreen(S, 'trade', { only: true, trader: m });
  snd.villager?.(k);
  return true;
}
// The rows of the trade screen (screens.js draws them with their icons).
export function tradeRows() {
  const m = S.ui?.trader;
  if (!m) return [];
  const st = stockOf(m);
  return offersOf(m).map(([gid, gn, wid, wn], i) => {
    const left = PER_DAY - (st.used[i] || 0), have = countItem(S.player.inv, gid) >= gn;
    return {
      give: [gid, gn], get: [wid, wn],
      label: '', value: left <= 0 ? 'Sold out' : have ? `Trade (${left})` : `Need ${gn}`,
      dim: left <= 0 || !have,
      change: () => trade(m, i),
      action: true,
    };
  });
}
function trade(m, i) {
  const o = offersOf(m)[i];
  if (!o) return;
  const [gid, gn, wid, wn] = o;
  const st = stockOf(m), P = S.player;
  if ((st.used[i] || 0) >= PER_DAY) { toast('Sold out until tomorrow'); return; }
  if (countItem(P.inv, gid) < gn) { toast(`You need ${gn} ${ITEMS[gid]?.name || 'of those'}`); return; }
  removeItem(P.inv, gid, gn);
  // a treasure map leads to the nearest buried chest not yet dug up
  const dmg = wid === I.tmap ? treasureSpot(m.x, m.z) ?? 0 : 0;
  const left = addItem(P.inv, wid, wn, dmg);
  if (left) dropLoose(wid, P.x, P.y + 0.5, P.z, left, { dmg });
  st.used[i] = (st.used[i] || 0) + 1;
  S.stats.trades = (S.stats.trades || 0) + 1;
  kk?.achieve?.('trader');
  if (kk) { kk.sound.play('coin'); snd.villager?.(kk); }
  m.trading = 20;
}
export function tradeTitle() {
  const m = S.ui?.trader;
  return m ? `${m.name || 'Villager'}, ${PROF_NAMES[m.prof] || 'villager'}` : '';
}
