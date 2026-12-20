// Land 5's deep realms (games/cragmoor/gen/realms.js): towns of the deep folk in huge caverns far under ground.
// Checks they come only in land 5 worlds, every kind is made, each is lit, lived in and safe to walk (homes with
// doors, ladders and torches on walls, nothing floating), their people and chests, the recipe's settings, the
// story places, finding one, and that land 5 stays about as quick to make as land 4. Then the bots whose places
// matter most (the story, places, exploring, playing, structures) play a land 5 world too.
//
//   node tools/tests/bots/cragmoor-realms.mjs

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadGame, check, done, cpuMs } from '../lib/kit-stub.mjs';
import { B, BLOCKS, CHUNK, SOLID, OPAQUE, DIRS } from '../../../games/cragmoor/defs.js';
import { generateChunk } from '../../../games/cragmoor/gen.js';
import { setGen, cleanGen, REALM_KINDS } from '../../../games/cragmoor/worldgen.js';
import { recipeGen, repairRecipe, DEFAULT_RECIPE, builtinRecipe, STORY_PLACE_KINDS } from '../../../games/cragmoor/recipe.js';
import { realmAt, realmsTouching, CELL } from '../../../games/cragmoor/gen/realms.js';
import { siteChestKind, sitesNear } from '../../../games/cragmoor/sites.js';
import { nearestPlace } from '../../../games/cragmoor/libraries.js';
import { World } from '../../../games/cragmoor/world.js';
import { TRADES } from '../../../games/cragmoor/eras/trades.js';
import { OFFERS } from '../../../games/cragmoor/villagers.js';
import { keptRealm } from '../../../games/cragmoor/mobs.js';

const G5 = (realms = {}) => recipeGen(repairRecipe({ realms }).recipe);
const D7 = recipeGen(DEFAULT_RECIPE), D6 = cleanGen({ ...D7, v: 6 }), D5 = cleanGen({ ...D7, v: 5 });   // (new worlds are land 7: land 6 with dungeons; land 6, land 5 with the sweep's fixes: the same realms)
const realmsIn = (seed, G, R = 4) => {
  setGen(seed, G);
  const out = [];
  for (let gz = -R; gz <= R; gz++) for (let gx = -R; gx <= R; gx++) { const s = realmAt(seed, gx, gz, G); if (s) out.push(s); }
  return out;
};

// ---------------------------------------------------------------- only in land 5, and every kind
{
  const five = realmsIn(12345, D5);
  check('a land 5 world has deep realms', D5.v === 5 && five.length >= 4, `${five.length} in 81 cells of ${CELL} blocks`);
  const six = realmsIn(12345, D6);
  check('…and a land 6 world the same ones', D6.v === 6 && JSON.stringify(six.map((r) => [r.key, r.variant, r.x, r.z])) === JSON.stringify(five.map((r) => [r.key, r.variant, r.x, r.z])));
  const seven = realmsIn(12345, D7);
  check('…and a new world (land 7) the same ones', D7.v === 7 && JSON.stringify(seven.map((r) => [r.key, r.variant, r.x, r.z])) === JSON.stringify(five.map((r) => [r.key, r.variant, r.x, r.z])));
  const four = { ...D5, v: 4 };
  check('a land 4 world has none (its ground stays as it was: cragmoor-biomes.mjs)', realmsIn(12345, cleanGen(four)).length === 0 && !('realms' in cleanGen(four)));
  const kinds = new Set();
  for (const seed of [12345, 99, 2024]) for (const s of realmsIn(seed, D5)) kinds.add(s.variant);
  check('every kind of realm is made: miners, mushroom, crystal, forge, ruined', REALM_KINDS.every((k) => kinds.has(k)), [...kinds].join(' '));
  check('every realm has a heart, side caverns, homes in the walls and a name', five.every((s) => s.caverns.length >= 2 && s.houses.length + (s.variant === 'ruined' ? 10 : 0) >= 10 && /^[A-Z][a-z]+$/.test(s.name) && s.spots.some((p) => p.kind === 'realmheart')),
    five.map((s) => `${s.name} ${s.variant} ${s.caverns.length}c ${s.houses.length}h`).join(', '));
  check('…on more than one level, with stairs, ladders and bridges', five.some((s) => s.caverns[0].levels >= 3) && five.every((s) => s.caverns[0].levels >= 2), five.map((s) => s.caverns[0].levels).join(' '));
  check('…its people are the deep folk\'s trades, each with goods to trade', ['miner', 'mushroomer', 'deeptrader'].every((k) => TRADES[k] && OFFERS[k]?.length >= 4) && five.every((s) => s.houses.every((h) => OFFERS[h.prof]?.length)),
    five.flatMap((s) => s.houses.map((h) => h.prof)).filter((p) => !OFFERS[p]).join(' '));
}

// ---------------------------------------------------------------- one of each kind, block by block
const SEEDS = [12345, 99, 2024, 777, 4242];
const pick = {};
for (const seed of SEEDS) for (const s of realmsIn(seed, D5)) if (!pick[s.variant] || (s.caverns[0].levels > pick[s.variant].s.caverns[0].levels)) pick[s.variant] = { seed, s };
for (const kind of REALM_KINDS) {
  const p = pick[kind];
  if (!p) { check(`a ${kind} realm to look at`, false); continue; }
  const { seed, s } = p;
  setGen(seed, D5);
  // the realm's chunks, and the same ground in land 4 (what the realm changed: natural caves round it have their
  // own stalagmites and hanging rock, checked by the land's own bots)
  const chunks = new Map(), chunks4 = new Map(), G4 = cleanGen({ ...D5, v: 4 });
  const chunk = (cx, cz) => { const k = `${cx},${cz}`; let c = chunks.get(k); if (!c) chunks.set(k, (c = generateChunk(seed, cx, cz, D5))); return c; };
  const chunk4 = (cx, cz) => { const k = `${cx},${cz}`; let c = chunks4.get(k); if (!c) { setGen(seed, G4); chunks4.set(k, (c = generateChunk(seed, cx, cz, G4))); setGen(seed, D5); } return c; };
  const i = (x, y, z) => (x & 15) + (z & 15) * CHUNK + y * CHUNK * CHUNK;
  const get = (x, y, z) => (y < 0 || y > 127 ? 0 : chunk(Math.floor(x / 16), Math.floor(z / 16)).blocks[i(x, y, z)]);
  const get4 = (x, y, z) => (y < 0 || y > 127 ? 0 : chunk4(Math.floor(x / 16), Math.floor(z / 16)).blocks[i(x, y, z)]);
  const changed = (x, y, z) => get(x, y, z) !== get4(x, y, z);
  const SIX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const getMeta = (x, y, z) => chunk(Math.floor(x / 16), Math.floor(z / 16)).meta[i(x, y, z)];
  const W = { get, getMeta };
  const support = (x, y, z, id) => World.prototype.hasSupport.call(W, x, y, z, id, getMeta(x, y, z));
  const c0 = s.caverns[0], y0 = s.floor - 2, y1 = s.floor + c0.h + 2;
  let lights = 0, heartLights = 0, doors = 0, ladders = 0, unsupported = [], floating = [], water = 0, lava = 0, crops = 0, rails = 0, chests = [];
  const solidish = (id) => id > 0 && SOLID[id];
  for (let x = Math.floor(s.x0); x <= s.x1; x++) for (let z = Math.floor(s.z0); z <= s.z1; z++) {
    // only the caverns' own columns (and a little round them): the land between is the ordinary deep rock
    if (!s.caverns.some((c) => Math.hypot(x + 0.5 - c.x, z + 0.5 - c.z) < c.r * 1.25 + 2)) continue;
    for (let y = y0; y <= y1; y++) {
      const id = get(x, y, z);
      if (id <= 0) continue;
      const b = BLOCKS[id];
      if (b.light) { lights++; if (Math.hypot(x - c0.x, z - c0.z) < 14 && y < s.floor + 12) heartLights++; }
      if (id === B.doorlo) doors++;
      if (id === B.ladder) ladders++;
      if (id === B.water) water++;
      if (id === B.lava) lava++;
      if (b.crop) crops++;
      if (id === B.rail) rails++;
      if (id === B.chest && changed(x, y, z)) chests.push([x, y, z]);
      const mine = changed(x, y, z);
      if (b.needsSupport && !support(x, y, z, id) && (mine || changed(x, y - 1, z) || ((id === B.torch || id === B.ladder) && SIX.some(([a, c, e]) => changed(x + a, y + c, z + e))))) unsupported.push(`${b.key}@${x},${y},${z}`);
      // floating: a solid block the realm put there with nothing solid on any side, above or below
      if (mine && solidish(id) && !b.light && id !== B.cobweb && !SIX.some(([a, c, e]) => solidish(get(x + a, y + c, z + e)))) floating.push(`${b.key}@${x},${y},${z}`);
    }
  }
  const tag = `${kind} (${s.name}, seed ${seed})`;
  check(`${tag}: lit, round the heart and along the walls`, (kind === 'ruined' ? heartLights >= 1 : heartLights >= 8) && lights >= (kind === 'ruined' ? 10 : 60), `${lights} lights, ${heartLights} at the heart`);
  if (kind !== 'ruined') check(`${tag}: a door for every home`, doors >= s.houses.length && s.houses.length >= 10, `${doors} doors, ${s.houses.length} homes`);
  check(`${tag}: every torch, ladder, lantern, crop and rail is held up`, !unsupported.length && ladders >= 6, `${ladders} ladders; ${unsupported.length} not: ${unsupported.slice(0, 8).join(' ')}`);
  check(`${tag}: nothing floating`, !floating.length, floating.slice(0, 10).join(' '));
  if (kind === 'miners') check(`${tag}: an underground lake at its heart, with boats`, water > 100 && s.boats.length >= 1, `${water} water, ${s.boats.length} boats`);
  if (kind === 'forge') check(`${tag}: a lava forge at its heart`, lava > 10, `${lava} lava`);
  if (kind === 'crystal') check(`${tag}: heart crystals`, [...chunks.values()].some((c) => c.blocks.includes(B.heartcrystal)));
  if (kind === 'mushroom') check(`${tag}: giant toadstools, spore loam and glowroot farms`, [...chunks.values()].some((c) => c.blocks.includes(B.mushcap)) && [...chunks.values()].some((c) => c.blocks.includes(B.sporeloam)) && crops > 20, `${crops} crops`);
  if (kind === 'miners' || kind === 'forge') check(`${tag}: rails in the mine${s.hidden ? '' : ', and up to the surface'}`, rails > 20 && (s.hidden || !!s.railTop), `${rails} rails, top ${s.railTop}`);
  const kinds = new Set(chests.map(([x, y, z]) => siteChestKind(seed, x, y, z)));
  check(`${tag}: its chests hold the realm's things`, chests.length >= 3 && [...kinds].every((k) => ['realm', 'realm_ruined', 'mine'].includes(k)) && (kind === 'ruined' ? kinds.has('realm_ruined') : kinds.has('realm')), `${chests.length} chests: ${[...kinds].join(' ')}`);
  if (!s.hidden) {
    const [gx, gy, gz] = s.gate;
    let open = 0;
    for (let y = gy; y < gy + 3; y++) if (get(gx, y, gz) === 0 || !SOLID[get(gx, y, gz)]) open++;
    check(`${tag}: a way in from the surface (${s.beside ? 'a shaft beside a village' : s.way || 'a way down'})`, open >= 2 && gy > s.floor + 12, `${s.gate} ${open} open`);
  }
}

// ---------------------------------------------------------------- the recipe's settings
{
  const count = (G) => [12345, 99].reduce((n, seed) => n + realmsIn(seed, G).length, 0);
  const none = count(G5({ count: 0 })), one = count(G5({ count: 1 })), lots = count(G5({ count: 3 }));
  check('realms.count: 0 none, 3 many more than 1', none === 0 && lots > one * 1.6, `${none} / ${one} / ${lots}`);
  const avg = (list, f) => list.reduce((a, s) => a + f(s), 0) / Math.max(1, list.length);
  const small = realmsIn(12345, G5({ count: 3, size: 0.5 })), big = realmsIn(12345, G5({ count: 3, size: 2 }));
  check('realms.size: bigger caverns, more homes', avg(big, (s) => s.r) > avg(small, (s) => s.r) * 1.3 && avg(big, (s) => s.houses.length) > avg(small, (s) => s.houses.length), `${avg(small, (s) => s.r).toFixed(1)} → ${avg(big, (s) => s.r).toFixed(1)}`);
  const high = realmsIn(12345, G5({ count: 3, depth: 0.5 })), low = realmsIn(12345, G5({ count: 3, depth: 2 }));
  check('realms.depth: deeper down', avg(low, (s) => s.floor) < avg(high, (s) => s.floor) - 4, `${avg(high, (s) => s.floor).toFixed(1)} → ${avg(low, (s) => s.floor).toFixed(1)}`);
  const hid = realmsIn(12345, G5({ count: 3, hidden: 1 })), open = realmsIn(12345, G5({ count: 3, hidden: 0 }));
  check('realms.hidden: 1 all hidden, with no way in; 0 none', hid.length > 3 && hid.every((s) => s.hidden && !s.gate && !s.railTop) && open.every((s) => !s.hidden), `${hid.filter((s) => s.hidden).length}/${hid.length}`);
  const forge = realmsIn(12345, G5({ count: 3, kinds: { forge: 1, miners: 0, mushroom: 0, crystal: 0, ruined: 0 } }));
  check('realms.kinds: only the kinds asked for', forge.length > 3 && forge.every((s) => s.variant === 'forge'), forge.map((s) => s.variant).join(' '));
  const norse = realmsIn(12345, G5({ count: 3, folk: 'norse' }));
  check('realms.folk: an era\'s folk build them in its look, with its names', norse.length > 3 && norse.every((s) => s.era === 'norse' && s.look.wall[0] !== B.cavebrick), norse.map((s) => s.era).join(' '));
  const deep = builtinRecipe('deep');
  check('The Underhalls: a built-in world full of them', deep?.realms.count >= 2 && count(recipeGen(deep)) > one, JSON.stringify(deep?.realms));
}

// ---------------------------------------------------------------- stories, places, finding one
{
  const seed = 12345;
  setGen(seed, D5);
  const kinds = ['realm', 'realmheart', 'realmgate', ...REALM_KINDS.map((k) => `realm:${k}`)];
  check('stories can send you to a realm, its heart, the way down or a kind of realm', kinds.every((k) => STORY_PLACE_KINDS.includes(k)));
  const heart = nearestPlace(seed, 0, 0, ['realmheart'], 2400), forge = nearestPlace(seed, 0, 0, ['realm:forge'], 2400);
  check('…and the nearest is found', heart?.kind === 'realmheart' && heart.deep && heart.y < 40 && forge?.kind === 'realm' && forge.variant === 'forge', `${heart?.name} ${forge?.name}`);
  const s = realmsIn(seed, D5)[0];
  check('a realm is listed among the places near it', sitesNear(seed, Math.floor(s.x / 16), Math.floor(s.z / 16), 2).some((p) => p.key === s.key) && realmsTouching(seed, Math.floor(s.x / 16), Math.floor(s.z / 16), D5).includes(s));
}

// ---------------------------------------------------------------- walking in: found, achievements, people
{
  const g = await loadGame('cragmoor');
  const d = g.debug, got = [];
  const ach = g.k.achieve; g.k.achieve = (id) => { got.push(id); return ach?.(id); };
  d.reset(g.k, 12345, D5);
  for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
  g.tap('a'); g.tap('a');
  for (let i = 0; i < 30; i++) g.game.update(1 / 60, g.k);
  const s = d.goToRealm('any', 'heart');
  check('a land 5 world plays, and a realm is near enough to visit', d.S.phase === 'play' && d.S.gen.v === 5 && !!s, s?.name);
  d.S.mode = 'creative';
  for (let i = 0; i < 6 * 60; i++) { if (i % 30 === 0) d.goToRealm(s.variant, 'heart'); g.game.update(1 / 60, g.k); }
  check('walking into its heart finds it, and the banner names it', !!d.S.found?.[s.key] && d.S.found[s.key].v === s.variant, JSON.stringify(d.S.found?.[s.key]));
  check('…the achievement for it', got.includes('deep_realm') && (s.variant !== 'ruined' || got.includes('realm_ruin')), got.join(' '));
  // a lived-in one (not a ruin): its people come out round the heart and on the ledges
  const kind = ['crystal', 'forge', 'mushroom', 'miners'].map((k) => d.realmNear(k)).filter(Boolean).sort((p, q) => Math.hypot(p.x - d.S.player.x, p.z - d.S.player.z) - Math.hypot(q.x - d.S.player.x, q.z - d.S.player.z))[0];
  for (let i = 0; i < 8 * 60; i++) { if (i % 30 === 0) d.goToRealm(kind.variant, 'heart'); g.game.update(1 / 60, g.k); }
  const folk = d.S.mobs.filter((m) => m.village === kind.key);
  check(`its people come out (${kind.name}, a ${kind.kindName}): the deep folk's trades (and a furniture seller), at their homes, with their names`, folk.length >= 4 && folk.every((m) => (kind.houses[m.house]?.prof === m.prof || (m.house === 6 && m.prof === 'decorator')) && m.name) && d.S.found?.[kind.key],
    `${folk.length}: ${folk.map((m) => `${m.name} ${m.prof}`).join(', ')}`);
  // night monsters keep out of a lived-in realm's halls (not a ruin's, nor the caves outside one)
  const ruin = realmsIn(12345, D5, 6).find((r) => r.variant === 'ruined');
  const hc = kind.caverns[0], outside = [kind.x0 - 40, hc.floor + 1, kind.z0 - 40];
  check('night monsters don\'t come into a lived-in realm\'s halls; they do into a ruined one, and outside', keptRealm(d.S, kind.x, hc.floor + 1, kind.z) && keptRealm(d.S, Math.floor(kind.caverns[1].x), hc.floor + 1, Math.floor(kind.caverns[1].z)) && !keptRealm(d.S, ...outside) && !!ruin && !keptRealm(d.S, ruin.x, ruin.floor + 1, ruin.z), ruin?.name);
  check('…and a second kind found', new Set(Object.values(d.S.found || {}).filter((f) => f.k === 'realm').map((f) => f.v)).size >= 2);
}

// ---------------------------------------------------------------- as quick to make as land 4
// Every chunk of a stretch of land round a realm, land 4 and land 5 the same ground, each with its plans made
// (a region's or a cell's plan is made once and kept, as the eras' are: cragmoor-eras.mjs times the building
// alone too); the quicker of two goes each. Then the realms' plans themselves: once a cell of 576 chunks.
{
  const seed = 31337, G4 = cleanGen({ ...D5, v: 4 }), s = realmsIn(seed, D5, 2)[0];
  const cx0 = Math.floor(s.x / 16), cz0 = Math.floor(s.z / 16), R = 9;
  const pass = (G) => { const t0 = cpuMs(); for (let cz = cz0 - R; cz <= cz0 + R; cz++) for (let cx = cx0 - R; cx <= cx0 + R; cx++) generateChunk(seed, cx, cz, G); return (cpuMs() - t0) / (2 * R + 1) ** 2; };
  const time = (G) => { setGen(seed, G); pass(G); return Math.min(pass(G), pass(G)); };
  const t4 = time(G4), t5 = time(D5);
  check(`land 5 chunks take at most 1.3 times land 4's (${(2 * R + 1) ** 2} chunks round ${s.name})`, t5 <= t4 * 1.3, `land 4 ${t4.toFixed(2)} ms, land 5 ${t5.toFixed(2)} ms per chunk`);
  setGen(seed, G4); setGen(seed, D5);            // (the plans afresh)
  let ms = 0, n = 0;
  for (let gz = -2; gz <= 2; gz++) for (let gx = -2; gx <= 2; gx++) { const t0 = cpuMs(); if (realmAt(seed, gx, gz, D5)) n++; ms += cpuMs() - t0; }
  check('…and a realm\'s plan, once for its cell, adds little to each chunk', ms / 25 / 576 < t4 * 0.2 && ms / Math.max(1, n) < 250, `${(ms / Math.max(1, n)).toFixed(0)} ms a realm, ${(ms / 25 / 576).toFixed(3)} ms a chunk`);
}

// ---------------------------------------------------------------- the place bots on land 5
// (REALMS_QUICK=1 leaves them out, while working on the realms themselves)
if (!process.env.REALMS_QUICK) {
  const BOTS = ['cragmoor-story.mjs', 'cragmoor-places.mjs', 'cragmoor-places2.mjs', 'cragmoor-explore.mjs', 'cragmoor-play.mjs', 'cragmoor-structures.mjs'];
  const runBot = (name) => new Promise((resolve) => {
    const file = fileURLToPath(new URL(name, import.meta.url));
    const p = spawn(process.execPath, [file], { env: { ...process.env, CRAG_LAND: '5' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (b) => { out += b; }); p.stderr.on('data', (b) => { out += b; });
    p.on('close', (code) => resolve({ code, out }));
  });
  const results = await Promise.all(BOTS.map(runBot));
  BOTS.forEach((name, i) => {
    const { code, out } = results[i];
    const fails = out.split('\n').filter((l) => /FAIL|Error/.test(l)).slice(0, 8).join('\n  ');
    check(`land 5: ${name} passes`, code === 0, code === 0 ? out.trim().split('\n').pop() : `exit ${code}\n  ${fails}`);
  });
}
done();
