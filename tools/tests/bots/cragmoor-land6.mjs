// Cragmoor's land 6 (games/cragmoor/docs/lands.md): land 5 with what the generation sweep found fixed, each
// fix checked at a spot where land 5 shows the bug (so the spot still means something) and land 6 doesn't:
// a shop with its chest, a ship clear of the houses, belfries, towers, keeps and taverns with a way up,
// lights and ladders with something to hang on, toadstools and trees that don't float, a vault's markers
// out of a town's doorways, small loose bits tidied away (gen/tidy.js), and a chunk's cost.
//
//   node tools/tests/bots/cragmoor-land6.mjs

import { check, done, cpuMs } from '../lib/kit-stub.mjs';
import { B } from '../../../games/cragmoor/defs.js';
import { Area, Box, worldGen, floating, unsupported, placesOf } from '../sweep/lib.mjs';
import { generateChunk } from '../../../games/cragmoor/gen.js';
import { setGen, landDefaults, cleanGen, GEN_VERSION, LAND_MAX, DEFAULT_GEN } from '../../../games/cragmoor/worldgen.js';
import { stageList } from '../../../games/cragmoor/gen/index.js';
import { ERA_KEYS } from '../../../games/cragmoor/eras/index.js';

check('land 6 is a shipped land (new worlds: land 7, cragmoor-land7.mjs)', GEN_VERSION >= 6 && LAND_MAX >= 6 && DEFAULT_GEN.v >= 6);
check('land 6 tidies each chunk last (gen/tidy.js)', stageList().at(-1).name === 'tidy');

// A world (an era's, as the sweep makes them, or a built-in recipe's) on land v, and a box round (x, z)
const areas = new Map();
function area(key, v, seed) {
  const k = `${key}:${v}:${seed}`;
  if (!areas.has(k)) areas.set(k, new Area(seed, worldGen(ERA_KEYS.includes(key) ? { era: key, land: v } : { recipe: key, land: v })));
  const a = areas.get(k);
  setGen(seed, a.G);
  return a;
}
const box = (key, v, seed, x, z, r) => new Box(area(key, v, seed), x - r, z - r, x + r, z + r);
const both = (f) => [f(5), f(6)];
const lotOf = (key, v, seed, name, n) => {
  const P = placesOf(area(key, v, seed), { settlements: 9, big: 0, small: 0, wonders: 0, giants: 0, realms: 0, radius: 8, eraOnly: key });
  return P.settlements.find((s) => s.name === name)?.plan.lots.find((L) => L.n === n);
};
const count = (b, id, x0, y0, z0, x1, y1, z1) => { let n = 0; for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (b.get(x, y, z) === id) n++; return n; };

// ---- a shop furnished as the town's library still has its chest (Acayotl, a Sun Temple town)
{
  const [a, b] = both((v) => { const L = lotOf('aztec', v, 9001, 'Acayotl', 4); const bx = box('aztec', v, 9001, (L.x0 + L.x1) >> 1, (L.z0 + L.z1) >> 1, 8); return L && count(bx, B.chest, L.x0, L.y, L.z0, L.x1, L.y + 3, L.z1); });
  check(`Acayotl's shop #4 has its chest on land 6 (land 5: ${a}, land 6: ${b})`, a === 0 && b >= 1);
}
// ---- the merchant cog at Larkmere's pier lay across the shore, through the carpenter's door; land 6 moors it
// in open water or not at all
{
  const [a, b] = both((v) => count(box('medieval', v, 5150, 314, -431, 3), B.wool_white, 312, 44, -434, 316, 52, -429));
  check(`Larkmere's ship no longer lies through the carpenter's house (sail blocks inside: land 5 ${a}, land 6 ${b})`, a > 0 && b === 0);
}
// ---- the cathedral's bell stands on a post, and a ladder climbs into the tower (Hartcross)
{
  const [a, b] = both((v) => unsupported(box('medieval', v, 9001, -215, 308, 6)).filter((u) => u.id === 'bell').length);
  const lad = count(box('medieval', 6, 9001, -215, 308, 8), B.ladder, -223, 50, 300, -207, 80, 316);
  check(`Hartcross cathedral: its bell has something under it on land 6 (hanging bells: land 5 ${a}, land 6 ${b}), and a ladder up the tower (${lad} rungs)`, a > 0 && b === 0 && lad >= 8);
}
// ---- a town wall's tower stands level, its ladder against its own wall (Ambervale, a Frontier city: on land 5
// the ladder leaned on a block the next chunk cleared)
{
  const [a, b] = both((v) => unsupported(box('frontier', v, 5150, -241, -377, 6)).filter((u) => u.id === 'ladder').length);
  const lad = count(box('frontier', 6, 5150, -241, -377, 6), B.ladder, -247, 30, -383, -235, 90, -371);
  check(`Ambervale's wall tower: no ladder hanging on nothing (land 5 ${a}, land 6 ${b}; ${lad} rungs)`, a > 0 && b === 0 && lad > 0);
}
// ---- the museum's porch lights are set in its roof (they hung in the air under the slabs)
{
  const [a, b] = both((v) => unsupported(box('medieval', v, 5150, -425, 30, 4)).filter((u) => u.id === 'lantern').length);
  check(`a museum's porch: no lanterns hanging on nothing (land 5 ${a}, land 6 ${b})`, a > 0 && b === 0);
}
// ---- a samurai keep's upper storey opens onto the roof below; its first ladder has a pillar behind it
{
  const L = lotOf('samurai', 6, 9001, 'Natsushima', 22);
  const bx = box('samurai', 6, 9001, (L.x0 + L.x1) >> 1, (L.z0 + L.z1) >> 1, 10);
  const [a, b] = both((v) => unsupported(box('samurai', v, 9001, (L.x0 + L.x1) >> 1, (L.z0 + L.z1) >> 1, 10)).filter((u) => u.id === 'ladder').length);
  // the storey above the base's: on the door's side (east), a doorway onto the roof
  let open = false;
  for (let x = L.x0 + 2; x <= L.x1 - 2; x++) for (let z = L.z0; z <= L.z1; z++) for (let y = L.y + 9; y <= L.y + 11; y++) if (bx.get(x, y, z) === 0 && bx.get(x, y + 1, z) === 0 && bx.get(x - 1, y, z) === 0 && bx.get(x + 1, y, z) === 0 && x === L.x1 - 4) open = true;
  check(`Natsushima's keep: its ladders lean on something (hanging: land 5 ${a}, land 6 ${b}), and its upper storey has a way out onto the roof`, a > 0 && b === 0 && open);
}
// ---- a great ship's deck lanterns stand on posts (Sunkentor Ship, a giants world)
{
  const [a, b] = both((v) => unsupported(box('giants-1', v, 9001, 192, 171, 12)).filter((u) => u.id === 'lantern').length);
  check(`a great ship's deck lanterns stand on something (hanging: land 5 ${a}, land 6 ${b})`, a > 0 && b === 0);
}
// ---- a pagoda's top storey has no ladder up into its roof (Jinzhou, a Jade Dynasty city)
{
  const [a, b] = both((v) => { const bx = box('dynasty', v, 5150, -234, -319, 1); return [76, 77].filter((y) => bx.get(-234, y, -319) === B.ladder).length; });
  check(`Jinzhou's pagoda: no ladder climbing into its roof on land 6 (rungs there: land 5 ${a}, land 6 ${b})`, a > 0 && b === 0);
}
// ---- a tavern's ground floor keeps a way from the door to the ladder (Corvorum, a Roman town)
{
  const L = lotOf('roman', 6, 9001, 'Corvorum', 2);
  const bx = box('roman', 6, 9001, (L.x0 + L.x1) >> 1, (L.z0 + L.z1) >> 1, 8);
  // flood the ground floor from inside the door, stepping only through air (two high)
  const y = L.y + 1, [dx, dz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][L.door];
  const seen = new Set(), q = [[L.doorAt[0] - dx, L.doorAt[1] - dz]];
  let ladder = false;
  while (q.length) {
    const [x, z] = q.pop(), k = `${x},${z}`;
    if (seen.has(k) || x < L.x0 || x > L.x1 || z < L.z0 || z > L.z1) continue;
    seen.add(k);
    if (bx.get(x, y, z) === B.ladder) { ladder = true; continue; }
    if (bx.get(x, y, z) !== 0 || bx.get(x, y + 1, z) !== 0) continue;
    q.push([x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]);
  }
  check(`Corvorum's tavern: you can walk from its door to the ladder upstairs`, ladder);
}
// ---- a sunken vault under a town keeps its marker posts out of the streets (in front of Natsuhara's tea shop)
{
  const [a, b] = both((v) => box('samurai', v, 9001, -236, 676, 1).get(-236, 51, 676));
  check(`Natsuhara's tea shop door: no vault marker post in front of it on land 6 (land 5 ${a === B.mossrubble ? 'a post' : a}, land 6 ${b === 0 ? 'clear' : b})`, a === B.mossrubble && b !== B.mossrubble);
}
// ---- trees: a giant toadstool's stem reaches its cap; no tree over a cave's mouth (a realm's ground in The
// Underhalls); nothing in the air there
{
  const [a, b] = both((v) => floating(box('medieval', v, 5150, -410, 54, 6)).length);
  check(`the giant toadstool by Redford keeps its cap on its stem (pieces in the air: land 5 ${a}, land 6 ${b})`, a > 0 && b === 0);
  const [c, d] = both((v) => floating(box('deep', v, 9001, -608, -509, 6)).filter((f) => /log/.test(f.ids)).length);
  check(`no tree left standing on nothing over a cave (land 5 ${c}, land 6 ${d})`, c > 0 && d === 0);
}
// ---- the tidy stage: no small loose piece of blocks floats inside a land 6 chunk (pieces whole within it)
{
  let n5 = 0, n6 = 0;
  for (const [key, seed, x, z] of [['medieval', 9001, -290, -300], ['default', 5150, 0, 0], ['samurai', 5150, -230, -340]]) {
    const [a, b] = both((v) => floating(box(key, v, seed, x, z, 40)).filter((f) => f.n < 48 && f.bounds[0] % 16 && f.bounds[3] % 16 !== 15 && f.bounds[2] % 16 && f.bounds[5] % 16 !== 15 && f.bounds[0] >> 4 === f.bounds[3] >> 4 && f.bounds[2] >> 4 === f.bounds[5] >> 4).length);
    n5 += a; n6 += b;
  }
  check(`land 6 leaves no small piece in the air inside a chunk (land 5 ${n5}, land 6 ${n6})`, n5 > 0 && n6 === 0);
}
// ---- a chunk's cost: land 6 costs about what land 5 did (the tidy stage and the trees' checks are cheap)
{
  const ms = (v) => {
    setGen(777, cleanGen({ ...landDefaults(v), v }));
    for (let cx = 0; cx < 10; cx++) for (let cz = 0; cz < 10; cz++) generateChunk(777, cx, cz);    // its plans made
    const t = cpuMs();
    for (let cx = 0; cx < 10; cx++) for (let cz = 0; cz < 10; cz++) generateChunk(777, cx, cz);
    return (cpuMs() - t) / 100;
  };
  const a = ms(5), b = ms(6);
  check(`a land 6 chunk costs about a land 5 one (land 5 ${a.toFixed(2)} ms, land 6 ${b.toFixed(2)} ms)`, b < a * 1.3 + 0.3);
}
done();
