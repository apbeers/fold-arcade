// Cragmoor: What the player does to blocks: break, place, use (doors, chests, beds, crops...), eat, till.
// Split out of game.js; see games/cragmoor/AGENTS.md for the map.

import { PLACED, PERK, EAT } from './pastimes/hooks.js';
import { WX } from './weather/hooks.js';
import { blockHitsEntity } from './physics.js';
import { BLOCKS, ITEMS, B, I, HEIGHT, DIRS, breakInfo, SOLID, dropsOf, kindOf, isLog, SAPLINGS } from './defs.js';
import { column } from './gen.js';
import { chestKind, chestLoot } from './structures.js';
import { vaultLocked } from './vault.js';
import { useSwitch, templeAt, templeSolved } from './switches.js';
import { useHive } from './bees.js';
import { ringBell } from './villagers.js';
import { treasureOpened } from './places.js';
import { MOBS } from './mobs.js';
import { removeItem, wear, takeOne } from './inventory.js';
import { openScreen } from './screens.js';
import { S, world, R, T, quietDrops, give, toast, heldSlot } from './state.js';
import { snd } from './sounds.js';
import { markChest } from './worlds.js';
import { nearStations } from './player.js';
import { plantGrower, logGone, dropLoose, soilWet, moisten, slowBy } from './farm.js';
import { isDecor, CASE_BLOCK } from './furniture.js';
import { useCase } from './museum.js';
import { drinkBrew } from './brews.js';
import { openEnchanting } from './enchant.js';
import { shakeTree } from './daily.js';
import { dugGround } from './beach.js';
import { decorPlacement, placedDecor, useDecor } from './decor.js';
import { isShelf, useShelf, useSign, signGone, writeSign } from './story.js';
import { tune } from './tune.js';
// The world's loot settings for a chest's things (recipe.js loot; structures.js chestLoot).
const lootTune = () => ({ richness: tune('loot', 'richness'), places: S.recipe?.loot?.places || {}, maps: tune('loot', 'maps'), rare: tune('loot', 'rare') });

export const EAT_TIME = 1.6;      // seconds of holding X to eat something

// A block that fell off (its support went): give it back if it's near.
// A block that fell off (its support went): what it drops lands where it was.
export function popDrop(x, y, z, id, meta = 0, held = null) {
  if (quietDrops) return;
  const P = S.player;
  if (Math.hypot(x - P.x, y - P.y, z - P.z) > 8) return;
  dropOrGive(dropsOf(id, Math.random, meta), x + 0.5, y + 0.3, z + 0.5);
  if (held) dropOrGive(held.filter(Boolean).map((s) => [s.id, s.n, s.dmg, s.ench]), x + 0.5, y + 0.3, z + 0.5);
  R?.burst(x + 0.5, y + 0.5, z + 0.5, BLOCKS[id].side, 6);
}
// What you mine or pick pops out as little 3D items to walk over and pick up (farm.js
// updateLoose). A guest gets it straight away: loose items belong to the host's world.
export function dropOrGive(list, x, y, z) {
  for (const [gid, n, dmg, ench] of list) {
    if (T.guest) give(gid, n, dmg || 0, ench);
    else dropLoose(gid, x, y, z, n, { dmg: dmg || 0, pop: true, ench });
  }
}
// ---------------------------------------------------------------- actions

export function breakBlock(t, k) {
  const P = S.player;
  const held = heldSlot();
  const { drops } = breakInfo(t.id, held?.id ?? null);
  const def = BLOCKS[t.id];
  const meta = world.getMeta(t.x, t.y, t.z);
  if (t.id === B.sign) signGone(t.x, t.y, t.z);
  if (S.creative) {
    if (t.id === B.chest || t.id === B.barrel || t.id === B.display || t.id === CASE_BLOCK) { delete S.chests[`${t.x},${t.y},${t.z}`]; markChest(`${t.x},${t.y},${t.z}`); }
    if (t.id === B.doorlo || t.id === B.doorhi) world.set(t.x, t.id === B.doorlo ? t.y + 1 : t.y - 1, t.z, 0, 0);
    world.set(t.x, t.y, t.z, 0, 0);
    if (isLog(t.id)) logGone(t.x, t.y, t.z);
    R?.burst(t.x + 0.5, t.y + 0.5, t.z + 0.5, def.side, 16);
    snd.break(k);
    return;
  }
  if (t.id === B.fire) { world.set(t.x, t.y, t.z, 0, 0); S.stats.doused = (S.stats.doused || 0) + 1; snd.fizz(k); R?.steam(t.x + 0.5, t.y + 0.5, t.z + 0.5, 3, [0.3, 0.29, 0.28], 1); return; }   // hit out (fire.js)
  if (drops) dropOrGive(dropsOf(t.id, Math.random, meta), t.x + 0.5, t.y + 0.25, t.z + 0.5);
  if (held && ITEMS[held.id].tool && def.hardness > 0) if (wear(P.inv, P.hand)) toast('Your tool broke', '#ff9a8a');
  if (t.id === B.chest || t.id === B.barrel || t.id === B.display) {
    const key = `${t.x},${t.y},${t.z}`;
    dropOrGive((S.chests[key] || []).filter(Boolean).map((s) => [s.id, s.n, s.dmg, s.ench]), t.x + 0.5, t.y + 0.25, t.z + 0.5);
    delete S.chests[key];
    markChest(key);
  }
  // a dig spot leaves a hole's worth of bare ground (beach.js), not a hole
  if (t.id === B.digspot) { world.set(t.x, t.y, t.z, dugGround(meta), 0); S.stats.dug = (S.stats.dug || 0) + 1; toast('You dig something up!', '#ffe6b0'); }
  else world.set(t.x, t.y, t.z, 0, 0);
  if (isLog(t.id)) logGone(t.x, t.y, t.z);
  P.exhaust += 0.005;
  S.stats.mined++;
  R?.burst(t.x + 0.5, t.y + 0.5, t.z + 0.5, def.side, 16);
  snd.break(k);
}

// Use what's under the crosshair (doors, chests, stations, bedrolls, bushes).
// Other features' first look at a use (towns/: marking a spot for a commission, reading a noticeboard; pastimes/:
// waystones, noticeboards, the kitchen, picking fruit): fn(t, k) -> true if taken
export const useHooks = [];
export function interact(t, k) {
  for (const h of useHooks) if (h(t, k)) return true;
  const P = S.player;
  const { id, x, y, z } = t;
  if (id === B.doorlo || id === B.doorhi) {
    const by = id === B.doorlo ? y : y - 1;
    if (templeAt(x, by, z, 'door')) { toast('It won’t budge. Perhaps the levers…', '#ffd08a'); snd.door?.(k); return true; }
    const m = world.getMeta(x, by, z) ^ 4;
    world.set(x, by, z, B.doorlo, m);
    world.set(x, by + 1, z, B.doorhi, m);
    snd.door(k, !!(m & 4));
    return true;
  }
  if (id === B.lever || id === B.button) return useSwitch(x, y, z, id, k);
  if (id === CASE_BLOCK) return useCase(x, y, z, k);
  if (isDecor(id) && useDecor(x, y, z, id, k)) return true;
  if (isDecor(id) && isShelf(id, world.getMeta(x, y, z)) && useShelf(x, y, z)) return true;   // a library's shelf: its book (story.js)
  if (id === B.sign || id === B.memorial) return useSign(x, y, z, id);
  if ((id === B.ashlog || id === B.pinelog) && shakeTree(x, y, z, id, k)) return true;
  if (id === B.hive) return useHive(x, y, z, k);
  if (id === B.bell) return ringBell(x, y, z, k);
  if (id === B.weathervane) return WX.readVane();                     // weather/forecast.js
  if (id === B.gate) {
    const m = world.getMeta(x, y, z) ^ 4;
    world.set(x, y, z, B.gate, m);
    snd.door(k, !!(m & 4));
    return true;
  }
  if (BLOCKS[id].crop && BLOCKS[id].crop.next == null) {
    // tap a ripe crop: pick it. You get the crop and 1-3 seeds; the soil is left bare to plant again.
    const got = dropsOf(id);
    const more = PERK.harvest();                            // the farming skill (pastimes/)
    if (more && got[0]) got[0] = [got[0][0], got[0][1] + more];
    for (const [gid, n] of got) { give(gid, n); toast(`+${n} ${ITEMS[gid].name}`, '#c8f0a0'); }
    world.set(x, y, z, 0, 0);
    plantGrower(x, y, z);
    R?.burst(x + 0.5, y + 0.4, z + 0.5, BLOCKS[id].side, 8);
    snd.pickup(k);
    S.stats.harvested = (S.stats.harvested || 0) + 1;
    return true;
  }
  if (id === B.chest || id === B.barrel) {
    const key = `${x},${y},${z}`;
    // Chests you build start empty (see place); the ones in ruins hold something.
    const kind = chestKind(S.seed, x, y, z, column(S.seed, x, z).h);
    if (!S.chests[key] && kind === 'vault' && vaultLocked(x, z)) { toast('Sealed shut. Something guards this vault.'); snd.door?.(k); return true; }
    if (!S.chests[key] && kind === 'temple_vault') {
      const t = templeAt(x, y, z, 'vault');
      if (t && !templeSolved(t)) { toast('Sealed by old magic. Solve the temple’s puzzle first.', '#ffd08a'); snd.door?.(k); return true; }
    }
    if (!S.chests[key]) { S.chests[key] = chestLoot(S.seed, x, y, z, kind, lootTune()); if (kind === 'treasure') treasureOpened(x, y, z); }
    const json = JSON.stringify(S.chests[key]);
    openScreen(S, 'chest', { chest: { slots: S.chests[key], title: id === B.barrel ? 'Barrel' : 'Chest', key, base: json, orig: json } });
    snd.chest(k);
    return true;
  }
  if (id === B.enchanter) { openEnchanting(); return true; }
  if (id === B.workbench || id === B.forge) {
    S.stations = nearStations(P);
    openScreen(S, 'craft');
    return true;
  }
  if (BLOCKS[id].bed) {
    S.bed = [x + 0.5, y + 1, z + 0.5];
    if (T.guest) { toast('Spawn point set. The host rests for everyone.'); return true; }
    if (S.daylight < 0.35) {
      const threat = S.mobs.some((m) => MOBS[m.type].hostile && Math.hypot(m.x - P.x, m.z - P.z) < 10);
      if (threat) toast('You can’t rest with creatures nearby', '#ff9a8a');
      else { S.sleepT = 0.01; toast('Resting until morning…'); }
    } else toast('Spawn point set. You can rest at night.');
    return true;
  }
  if (id === B.berrybush) {
    give(I.berries, 1 + (Math.random() < 0.5 ? 1 : 0));
    world.set(x, y, z, B.bush, 0);
    S.growers[`${x},${y},${z}`] = slowBy(60 + Math.random() * 120, tune('nature', 'berries'));
    snd.pickup(k);
    return true;
  }
  return false;
}

export function eat(slot, k) {
  const P = S.player;
  if (ITEMS[slot.id].brew) return drinkBrew(slot, k);
  const food = ITEMS[slot.id].food;
  if (P.food >= 20) { toast('You’re full'); return false; }
  P.food = Math.min(20, P.food + food);
  P.exhaust = Math.max(0, P.exhaust - food * 0.5);
  const id = slot.id;
  removeItem(P.inv, id, 1);
  toast(`${ITEMS[id].name} +${food}`, '#ffd08a');
  snd.gulp(k);
  S.stats.eaten = (S.stats.eaten || 0) + 1;
  for (const f of EAT) f(id);                             // (a dish's buff: pastimes/kitchen.js)
  return true;
}

// Put the held block against the face of the target.
export function place(t, k) {
  const P = S.player;
  const slot = heldSlot();
  if (!slot) return false;
  const it = ITEMS[slot.id];
  let x = t.x + t.face[0], y = t.y + t.face[1], z = t.z + t.face[2];
  // Replaceable blocks (tufts, water) are replaced in place.
  if (BLOCKS[t.id].replace && t.id !== B.water) { x = t.x; y = t.y; z = t.z; }
  const here = world.get(x, y, z);
  if (here < 0 || !(here === 0 || BLOCKS[here].replace)) return false;
  if (y <= 0 || y >= HEIGHT - 1) return false;
  const yawDir = ((Math.round(-P.yaw / (Math.PI / 2)) % 4) + 4) % 4;   // 0 = facing -z
  let id = it.block, meta = it.placeMeta ?? 0;           // (placeMeta: a kind of one block, like a fruit sapling)
  if (it.places === 'door') {
    id = B.doorlo;
    meta = (yawDir + 2) % 4;
    if (world.get(x, y + 1, z) !== 0 || !SOLID[world.get(x, y - 1, z)]) return false;
  } else if (it.places === 'decor') {
    const src = it.kinds ? kindOf(slot) : it;                            // a curio: its kind's piece
    const d = src?.decor && decorPlacement(src, t, P.yaw);
    if (!d) return false;
    ({ id, meta } = d);
  } else if (it.plants != null) {
    id = it.plants;
    if (t.id !== B.farmland || t.face[1] !== 1) return false;
  } else if (id == null) return false;
  if (id === B.gate) meta = yawDir % 2 ? 1 : 0;    // across the way you're facing
  if (id === B.sign) meta = (yawDir + 2) % 4;       // its board faces you
  const def = BLOCKS[id];
  if (id === B.torch || id === B.ladder || id === B.lever || id === B.button) {
    if (t.face[1] === -1) return false;
    if (t.face[1] === 0) {
      const wall = DIRS.findIndex(([dx, dz]) => dx === -t.face[0] && dz === -t.face[2]);
      meta = id === B.ladder ? wall : wall + 1;
    } else if (id === B.ladder) return false;
  }
  if (def.shape === 'slab') meta = t.face[1] === -1 || (t.face[1] === 0 && t.hitY > 0.5) ? 1 : 0;
  if (def.needsSupport && !world.hasSupport(x, y, z, id, meta)) return false;
  // Not inside yourself or a creature.
  if (blockHitsEntity(x, y, z, id, meta, P)) return false;
  for (const m of [...S.mobs, ...(S.others || [])]) if (blockHitsEntity(x, y, z, id, meta, m)) return false;
  world.set(x, y, z, id, meta);
  if (it.places === 'door') world.set(x, y + 1, z, B.doorhi, meta);
  if (id === B.chest || id === B.barrel) { S.chests[`${x},${y},${z}`] = new Array(27).fill(null); markChest(`${x},${y},${z}`); }
  if (SAPLINGS.has(id)) S.growers[`${x},${y},${z}`] = slowBy(120 + Math.random() * 240, tune('nature', 'trees'));   // (the world's nature: recipe.js)
  if (def.crop) {
    plantGrower(x, y, z);
    S.stats.planted = (S.stats.planted || 0) + 1;
    if (!soilWet(x, y - 1, z)) toast('This soil is dry: crops need water within 4 blocks', '#ffd08a');
  }
  if (it.places === 'decor') placedDecor();
  if (id === B.sign) { signGone(x, y, z); writeSign(x, y, z); }     // a new sign: what to write on it
  if (!S.creative && !PERK.keep()) takeOne(P.inv, P.hand);
  S.stats.placed++;
  for (const f of PLACED) f(x, y, z, id, meta, slot.id);
  (S.placedKinds ||= {})[id] = 1;
  snd.place(k);
  return true;
}

// Tilling: a hoe turns turf or dirt with nothing on it into soil for crops.
export function till(t, k) {
  const P = S.player;
  if (![B.turf, B.dirt, B.snowturf].includes(t.id) || t.face[1] === -1) return false;
  const above = world.get(t.x, t.y + 1, t.z);
  if (above !== 0 && !BLOCKS[above].replace) return false;
  if (above) world.set(t.x, t.y + 1, t.z, 0, 0);
  world.set(t.x, t.y, t.z, B.farmland, 0);
  moisten(t.x, t.y, t.z);
  if (!S.creative && wear(P.inv, P.hand)) toast('Your hoe broke', '#ff9a8a');
  k.sound.noise({ dur: 0.1, vol: 0.06 });
  R?.burst(t.x + 0.5, t.y + 1, t.z + 0.5, BLOCKS[B.dirt].side, 6);
  return true;
}
