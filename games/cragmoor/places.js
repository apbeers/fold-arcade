// Discovering places: when you come near a place sites.js made (a village, a mine, a lighthouse...), its
// name shows across the screen and it goes on your map (S.found, saved). Buried treasure isn't found by
// walking past: it's found by digging up its chest, usually with a treasure map (held: a scrap of map
// round the X, with how far and which way; the big map marks it too).

import { S, kk } from './state.js';
import { sitesNear, smallSite, nearestTreasure, packSpot, unpackSpot, KIND_NAMES } from './sites.js';
import { CHUNK, I } from './defs.js';
import { text } from './screens.js';
import { snd } from './sounds.js';
import { saved } from './saved.js';
import { REALM_KINDS } from './worldgen.js';

// Saved with the world (saved.js): places found, with where they are
saved('found', { fresh: () => ({}), clean: (v) => Object.fromEntries(Object.entries(v && typeof v === 'object' && !Array.isArray(v) ? v : {}).filter(([, f]) => f && typeof f.n === 'string' && Number.isFinite(f.x) && Number.isFinite(f.z))) });

// The player's own (saved.js, scope player): the kinds of land (land2.js KINDS) they've walked into.
saved('biomesSeen', { scope: 'player', fresh: () => [], clean: (v) => Array.isArray(v) ? [...new Set(v.filter((n) => Number.isInteger(n) && n >= 0 && n < 256))] : [] });

let scanT = 0;
let biomeHere = -1, biomeT = 0;
export const KIND_COLOR = {
  village: '#ffd23a', mine: '#c89a62', camp: '#e07a28', stones: '#b8c0d0', tower: '#a8acb2', dock: '#7ac8ff',
  lighthouse: '#ff6a5a', wreck: '#4ab0c8', geode: '#c08aff', grove: '#e05a8a', treasure: '#ffe28a',
  castle: '#e8e0ff', monastery: '#9ae0ff', watchpost: '#d0b48a', hillfort: '#a8702a', icecave: '#8ad8ff', shrine: '#ffffff', museum: '#f0d8a8',
  temple: '#6ad87a', witch: '#b07ad8', spring: '#ff9ab0', hermit: '#5ae0c8', skyisle: '#c8f0ff', falls: '#4a8aff', wizard: '#9a6aff',
  city: '#7affff', caverns: '#3ad8b0', realm: '#ffb45a', emberhold: '#ff6a3a', warcamp: '#6a9aff', keep: '#ff6a3a',
  dungeon: '#d08aff',
};

// How near counts as being there.
export function reached(s, P) {
  const d = Math.hypot(s.x - P.x, s.z - P.z);
  if (s.kind === 'treasure') return false;
  if (s.kind === 'geode') return d < 7 && Math.abs(P.y - s.y) < 6;
  if (s.kind === 'icecave') return d < 9 && Math.abs(P.y - s.y) < 6;
  // a deep realm (land 5, gen/realms.js): inside its great cavern, not on the hill above it
  if (s.kind === 'realm') return d < s.r + 4 && P.y > s.floor - 2 && P.y < s.floor + (s.caverns?.[0]?.h ?? 20);
  // an era's dungeon (land 7, gen/dungeons.js): at its gate, or anywhere in it
  if (s.kind === 'dungeon') return (d < 7 && Math.abs(P.y - s.y) < 6) || (P.x >= s.x0 && P.x <= s.x1 && P.z >= s.z0 && P.z <= s.z1 && P.y < s.y - 3 && P.y > s.floor - 2);
  if (s.kind === 'city' || s.kind === 'caverns') return d < s.r + 2 && Math.abs(P.y - s.y) < 8;
  if (s.kind === 'skyisle') return d < 9 && P.y > s.y - 2 && P.y < s.y + 8;
  if (s.kind === 'falls') return d < 5 && Math.abs(P.y - s.y) < 3;
  if (s.kind === 'mine') return d < 10 || (d < 50 && Math.abs(P.y - s.floor - 1) < 3 && d < 45);
  return d < (s.r || 8) + 8 && Math.abs(P.y - s.y) < 24;
}

export function found(s) {
  S.found ||= {};
  if (S.found[s.key]) return false;
  S.found[s.key] = { n: s.name, k: s.kind, x: Math.round(s.x), z: Math.round(s.z), ...(s.kind === 'realm' ? { v: s.variant } : {}) };
  S.banner = { title: s.kind === 'treasure' ? 'Treasure found!' : 'Discovered', name: s.kind === 'treasure' ? 'Buried treasure' : s.name, kind: s.kindName || KIND_NAMES[s.kind] || '', t: 4 };
  if (kk) snd.discover(kk);
  placeShown();
  const n = Object.keys(S.found).length;
  kk?.achieve?.('explorer');
  if (n >= 10) kk?.achieve?.('wanderer');
  if (s.kind === 'village') kk?.achieve?.('villages');
  if (s.kind === 'castle') kk?.achieve?.('castle');
  if (s.kind === 'shrine') kk?.achieve?.('summit');
  if (s.kind === 'city') kk?.achieve?.('deep_city');
  if (s.kind === 'skyisle') kk?.achieve?.('sky_high');
  if (s.kind === 'dungeon') kk?.achieve?.('dungeon_found');
  // the deep realms: the first, a ruined one, and one of every kind
  if (s.kind === 'realm') {
    kk?.achieve?.('deep_realm');
    if (s.variant === 'ruined') kk?.achieve?.('realm_ruin');
    if (new Set(Object.values(S.found).filter((f) => f.k === 'realm' && f.v).map((f) => f.v)).size >= REALM_KINDS.length) kk?.achieve?.('realm_all');
  }
  return true;
}

export function tickPlaces(dt) {
  if (S.banner && (S.banner.t -= dt) <= 0) S.banner = null;
  if ((scanT -= dt) > 0) return;
  scanT = 1;
  const P = S.player, cx = Math.floor(P.x / CHUNK), cz = Math.floor(P.z / CHUNK);
  for (const s of sitesNear(S.seed, cx, cz, 2)) if (!S.found?.[s.key] && reached(s, P)) { found(s); break; }
}

// A buried treasure's chest was opened.
export function treasureOpened(x, y, z) {
  const s = smallSite(S.seed, Math.floor(x / CHUNK), Math.floor(z / CHUNK));
  if (s?.kind !== 'treasure' || y !== s.y) return;
  if (found(s)) kk?.achieve?.('treasure');
  S.stats.treasure = (S.stats.treasure || 0) + 1;
}

// A treasure map's spot: the nearest buried treasure to (x, z) you haven't dug up.
export function treasureSpot(x, z) {
  for (let r = 24; r <= 48; r += 24) {
    const t = nearestTreasure(S.seed, x, z, r);
    if (t && !S.found?.[t.key]) return packSpot(t.cx, t.cz);
  }
  return null;
}
// Where a treasure map points: { x, z, key } (the middle of its chunk), or null for a blank map.
export function mapTarget(slot) {
  if (!slot || slot.id !== I.tmap || !slot.dmg) return null;
  const [cx, cz] = unpackSpot(slot.dmg);
  const s = smallSite(S.seed, cx, cz);
  return s?.kind === 'treasure' ? { x: s.x, z: s.z, key: s.key, dug: !!S.found?.[s.key] } : null;
}

// Kinds of land (land 2 on): a kind counts once you've been in it a couple of seconds (a river's edge
// doesn't), and goes into S.biomesSeen. Its name shows in the banner the first time; after that only
// when you come into it after a long while in another land (LAND_AWAY seconds and LAND_FAR blocks in the
// land you left). Never more than one land banner per LAND_GAP seconds (counting places found):
// one that has to wait shows once the gap is over, if you're still there. Going back and forth over a
// border shows nothing: the land you settled in only changes after LAND_SETTLE seconds in another.
export const LAND_SETTLE = 2, LAND_GAP = 30, LAND_AWAY = 90, LAND_FAR = 150;
let landClock = 0, lastBannerAt = -Infinity, settled = -1, awayT = 0, awayD = 0, lastXZ = null, pending = null;
export function noteBiome(kind, name, dt) {
  landClock += dt;
  const P = S.player;
  if (lastXZ) { const d = Math.hypot(P.x - lastXZ[0], P.z - lastXZ[1]); if (d < 20) { awayT += dt; awayD += d; } }   // (not a teleport)
  lastXZ = [P.x, P.z];
  if (kind !== biomeHere) { biomeHere = kind; biomeT = 0; }
  else biomeT += dt;
  if (biomeT >= LAND_SETTLE && kind !== settled) {
    settled = kind;
    S.biomesSeen ||= [];
    const fresh = !S.biomesSeen.includes(kind);
    if (fresh) S.biomesSeen.push(kind);
    pending = fresh || (awayT >= LAND_AWAY && awayD >= LAND_FAR) ? { kind, name } : null;
    awayT = 0; awayD = 0;                                       // (from here on: time in this land)
  }
  if (pending && pending.kind !== settled) pending = null;      // left before it could show
  if (!pending || S.banner || landClock - lastBannerAt < LAND_GAP) return;
  S.banner = { title: 'You enter', name: pending.name, kind: '', t: 4 };
  lastBannerAt = landClock; pending = null;
}
// (a place found counts for the gap too; a new world starts afresh)
function placeShown() { lastBannerAt = landClock; }
export function resetLands() { landClock = 0; lastBannerAt = -Infinity; settled = -1; awayT = 0; awayD = 0; lastXZ = null; pending = null; biomeHere = -1; biomeT = 0; }

// The banner across the screen when you find somewhere.
export function drawBanner(ctx) {
  const b = S.banner;
  if (!b) return;
  const a = Math.min(1, b.t / 0.6, (4 - b.t) / 0.4);
  ctx.globalAlpha = Math.max(0, a);
  ctx.fillStyle = '#0b0e14b0'; ctx.fillRect(40, 62, 240, 38);
  ctx.fillStyle = '#ffd23a'; ctx.fillRect(40, 62, 240, 1); ctx.fillRect(40, 99, 240, 1);
  text(ctx, b.title, 160, 72, { size: 7, align: 'center', color: '#c8d0dc' });
  text(ctx, b.name, 160, 85, { size: 11, align: 'center', color: '#ffe28a' });
  if (b.kind && !b.name.toLowerCase().includes(b.kind.toLowerCase())) text(ctx, b.kind, 160, 95, { size: 6.5, align: 'center', color: '#9aa3b5' });
  ctx.globalAlpha = 1;
}

// The places you've found, nearest first, for the map's list.
export function foundList() {
  const P = S.player;
  return Object.entries(S.found || {}).map(([key, f]) => ({ key, ...f, d: Math.hypot(f.x - P.x, f.z - P.z), a: Math.atan2(f.x - P.x, -(f.z - P.z)) })).sort((a, b) => a.d - b.d);
}
