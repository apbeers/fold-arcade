// Cragmoor's land 7 (games/cragmoor/docs/lands.md), the land of new worlds: land 6 with the eras' dungeons
// (bots/cragmoor-dungeons.mjs) and what land 6's sweep still found, each fix checked where land 6 shows the bug
// and land 7 doesn't: a room's furniture leaves a way to every spot and every piece, the same from both
// chunks a room crosses; a lot no longer perched over a drop or dug deep into a hill; a door's front cut to
// its floor through a road laid higher (Coatepec's weaver); nothing built in a door's yard. And the world
// worker is handed the dungeons' and realms' plans the game already has, making the very same chunk.
//
//   node tools/tests/bots/cragmoor-land7.mjs

import { check, done, cpuMs } from '../lib/kit-stub.mjs';
import { B, SOLID, DIRS } from '../../../games/cragmoor/defs.js';
const CARPETS = new Set(Object.keys(B).filter((k) => /^carpet_/.test(k)).map((k) => B[k]));     // (a rug is walked over)
import { Area, worldGen, placesOf, sweepPlace, sweepWorld } from '../sweep/lib.mjs';
import { generateChunk } from '../../../games/cragmoor/gen.js';
import { setGen, landDefaults, cleanGen, genOf, GEN_VERSION, LAND_MAX, DEFAULT_GEN } from '../../../games/cragmoor/worldgen.js';
import { stageList } from '../../../games/cragmoor/gen/index.js';
import { furnish } from '../../../games/cragmoor/eras/common.js';
import { dungeonAt, putDungeonPlan, reindex } from '../../../games/cragmoor/gen/dungeons.js';
import { putRealmPlan } from '../../../games/cragmoor/gen/realms.js';
import { World } from '../../../games/cragmoor/world.js';
import { createHash } from 'node:crypto';

check('land 7 is the newest land, every new world\'s', GEN_VERSION === 7 && LAND_MAX === 7 && DEFAULT_GEN.v === 7);
{
  const names = stageList().map((s) => s.name);
  check('land 7 builds its dungeons after the realms, before the tidy', names.indexOf('dungeons') > names.indexOf('realms') && names.at(-1) === 'tidy');
}

// ---- furniture: a small home furnished with land 7's rule keeps a way from its door to every free spot and
// every piece (land 6 could fill a row across it); and a room across a chunk's side is furnished the same from
// both chunks (each filled its own half before)
{
  const room = (fix7, inside = () => true) => {
    const m = new Map(), w = { fix7, inside: (x, z) => inside(x, z), get: (x, y, z) => (inside(x, z) ? m.get(`${x},${y},${z}`) || 0 : -1), set: (x, y, z, id) => { if (inside(x, z)) m.set(`${x},${y},${z}`, id); } };
    // walls round a 3 x 4 room (x 0..2, z 0..3), floor at y 0, its door on the south side (z 4) at x 1
    for (let x = -1; x <= 3; x++) for (let z = -1; z <= 4; z++) if (x < 0 || x > 2 || z < 0 || z > 3) for (let y = 1; y <= 3; y++) if (!(x === 1 && z === 4 && y <= 2)) w.set(x, y, z, B.pineplanks);
    return [w, m];
  };
  const reach = (m) => {
    const used = (x, z) => { const id = m.get(`${x},1,${z}`) || 0; return id > 0 && !!SOLID[id] && !CARPETS.has(id); };
    const seen = new Set(['1,3']), q = [[1, 3]];
    while (q.length) { const [x, z] = q.pop(); for (const [dx, dz] of DIRS) { const X = x + dx, Z = z + dz, k = `${X},${Z}`; if (X < 0 || X > 2 || Z < 0 || Z > 3 || seen.has(k) || used(X, Z)) continue; seen.add(k); q.push([X, Z]); } }
    let lost = 0;
    for (let x = 0; x <= 2; x++) for (let z = 0; z <= 3; z++) {
      if (!used(x, z)) { if (!seen.has(`${x},${z}`)) lost++; continue; }
      if (!DIRS.some(([dx, dz]) => seen.has(`${x + dx},${z + dz}`))) lost++;
    }
    return lost;
  };
  let lost6 = 0, lost7 = 0, split = 0, split6 = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const rnd = (s) => () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (const fix7 of [false, true]) {
      const [w, m] = room(fix7);
      furnish(w, { x0: 0, z0: 0, x1: 2, z1: 3, y: 0 }, 'home', rnd(seed), { fix: true, fix6: true, door: 2, doorAt: [1, 3], family: true, trade: { inside: ['barrel'] } });
      if (fix7) lost7 += reach(m); else lost6 += reach(m);
      // the same room made as two chunks would: the west half (x 0..1) and the east (x 2), then put together
      const [wa, ma] = room(fix7, (x) => x <= 1), [wb, mb] = room(fix7, (x) => x >= 2);
      for (const ww of [wa, wb]) furnish(ww, { x0: 0, z0: 0, x1: 2, z1: 3, y: 0 }, 'home', rnd(seed), { fix: true, fix6: true, door: 2, doorAt: [1, 3], family: true, trade: { inside: ['barrel'] } });
      const whole = [...m].filter(([k]) => k.endsWith(',1,0') || /,1,[0-3]$/.test(k)).sort().join(';');
      const parts = [...ma, ...mb].filter(([k]) => /,1,[0-3]$/.test(k)).sort().join(';');
      if (whole !== parts) { if (fix7) split++; else split6++; }
    }
  }
  check(`land 7's homes keep a way to every spot and every piece (spots or pieces cut off in 60 small homes: land 6 ${lost6}, land 7 ${lost7})`, lost6 > 0 && lost7 === 0);
  check(`a room across a chunk's side is furnished the same from both chunks (rooms that differ, of 60: land 6 ${split6}, land 7 ${split})`, split6 > 0 && split === 0);
}

// ---- the sweep's settlement checks, land 6 against land 7, where land 6 shows each
const areas = new Map();
const area = (key, v, seed) => {
  const k = `${key}:${v}:${seed}`;
  if (!areas.has(k)) areas.set(k, new Area(seed, worldGen(key.startsWith('era:') ? { era: key.slice(4), land: v } : { recipe: key, land: v })));
  const a = areas.get(k); setGen(seed, a.G); return a;
};
const issuesAt = (key, v, seed, name) => {
  const a = area(key, v, seed), P = placesOf(a, { settlements: 9, big: 0, small: 0, wonders: 0, giants: 0, realms: 0, dungeons: 0, radius: 8 });
  const s = P.settlements.find((q) => q.name === name);
  const out = []; if (s) sweepPlace(a, s, 'settlement', out);
  return { s, out };
};
{
  const [a, b] = [6, 7].map((v) => issuesAt('era:aztec', v, 9001, 'Coatepec'));
  const no6 = a.out.filter((i) => i.kind === 'no-entrance').length, no7 = b.out.filter((i) => i.kind === 'no-entrance').length;
  check(`Coatepec's weaver has a way in on land 7 (buildings with no way in: land 6 ${no6}, land 7 ${no7})`, no6 > 0 && no7 === 0, b.out.map((i) => i.what || i.msg).join('; '));
}
// steep lots: the worlds where land 6's quick sweep found them
{
  let s6 = 0, s7 = 0;
  const t0 = cpuMs();
  for (const key of ['samurai', 'aztec', 'medieval']) for (const v of [6, 7]) {
    const r = sweepWorld({ era: key, land: v, seed: 9001 });
    const n = r.issues.filter((i) => i.kind === 'steep' && !/burned/i.test(i.place || '')).length;
    if (v === 6) s6 += n; else s7 += n;
  }
  check(`no building perched over a drop or dug into a hill on land 7 (lots too steep in three eras' worlds: land 6 ${s6}, land 7 ${s7}; ${((cpuMs() - t0) / 1000).toFixed(0)} s)`, s6 > 0 && s7 === 0);
}

// ---- plans handed to the world worker (world.plansFor): the chunk it makes is the very one it would make alone
{
  const seed = 5150, G = cleanGen({ ...landDefaults(7), v: 7 });
  setGen(seed, G);
  let at = null;
  for (let rx = -3; rx < 3 && !at; rx++) for (let rz = -3; rz < 3 && !at; rz++) { const s = dungeonAt(seed, rx, rz, genOf(seed)); if (s) at = [s.rooms[0].x >> 4, s.rooms[0].z >> 4]; }
  const h = (c) => createHash('sha1').update(c.blocks).update(c.meta).digest('hex');
  const ref = h(generateChunk(seed, at[0], at[1], G));
  const plans = structuredClone(World.prototype.plansFor.call({ seed }, at[0], at[1]));
  setGen(seed, cleanGen({ ...landDefaults(6), v: 6 })); setGen(seed, G);       // (this thread's plans forgotten)
  for (const [gx, gz, s] of plans.r) putRealmPlan(seed, gx, gz, s);
  for (const [rx, rz, s, ops] of plans.d) { if (s) Object.defineProperty(s, 'ops', { value: ops || [], enumerable: false, configurable: true }); putDungeonPlan(seed, rx, rz, s ? reindex(s) : null); }
  check(`a chunk made with the plans handed over is the same chunk (${plans.d.length} dungeon regions, ${plans.r.length} realm cells handed over)`, h(generateChunk(seed, at[0], at[1], G)) === ref && plans.d.some((p) => p[2]));
}
// ---- a chunk's cost: land 7 costs about what land 6 does once its plans are made
{
  const ms = (v) => {
    setGen(777, cleanGen({ ...landDefaults(v), v }));
    for (let cx = 0; cx < 10; cx++) for (let cz = 0; cz < 10; cz++) generateChunk(777, cx, cz);
    const t = cpuMs();
    for (let cx = 0; cx < 10; cx++) for (let cz = 0; cz < 10; cz++) generateChunk(777, cx, cz);
    return (cpuMs() - t) / 100;
  };
  const a = ms(6), b = ms(7);
  check(`a land 7 chunk costs about a land 6 one (land 6 ${a.toFixed(2)} ms, land 7 ${b.toFixed(2)} ms)`, b < a * 1.3 + 0.3);
}
done();
