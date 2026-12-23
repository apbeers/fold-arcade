// Cragmoor checks, in plain Node: structures from world generation (ruined hamlets, cave dungeons), what
// their chests hold, and the sunken halls of worlds from before save version 3: plain ruins now, with nothing in
// them but their chests, still there in those worlds and in no new one.
//
//   node tools/tests/bots/cragmoor-structures.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { B, I, CHUNK } from '../../../games/cragmoor/defs.js';
import { generateChunk } from '../../../games/cragmoor/gen.js';
import { chestKind, chestLoot, nearestStructure } from '../../../games/cragmoor/structures.js';
import { startGame, run, SEED } from '../lib/cragmoor.mjs';

const count = (blocks, id) => blocks.reduce((n, b) => n + (b === id), 0);
const IDX = (x, y, z) => x + z * CHUNK + y * CHUNK * CHUNK;

// ---------------------------------------------------------------- generation
const hamlets = nearestStructure(SEED, 0, 0, 'hamlet', 10).map((h) => ({ h, c: generateChunk(SEED, h.cx, h.cz) })).filter(({ c }) => count(c.blocks, B.thatch) > 0);
check('ruined hamlets appear near the start', hamlets.length >= 3, `${hamlets.length}`);
const ham = hamlets[0];
check('a hamlet has cottages, a chest, a well and a field', count(ham.c.blocks, B.chest) >= 1 && count(ham.c.blocks, B.workbench) === 1 && count(ham.c.blocks, B.fence) >= 4 && count(ham.c.blocks, B.farmland) + count(ham.c.blocks, B.water) > 0);
const dun = nearestStructure(SEED, 0, 0, 'dungeon', 6).map((d) => ({ d, c: generateChunk(SEED, d.cx, d.cz) })).find(({ c }) => count(c.blocks, B.chest) > 0);
check('cave dungeons are built deep in the stone', !!dun && dun.c.blocks[IDX(8, dun.d.y + 1, 11)] === B.chest && dun.c.blocks[IDX(8, dun.d.y + 2, 8)] === 0);
const v0 = nearestStructure(SEED, 0, 0, 'hall', 30)[0];
const vc = generateChunk(SEED, v0.cx, v0.cz, true), none = generateChunk(SEED, v0.cx, v0.cz);
check('an old world has sunken halls', !!v0 && count(vc.blocks, B.chest) === 2 && count(vc.blocks, B.lantern) >= 4);
check('a ladder shaft leads down to one', count(vc.blocks, B.ladder) > 20);
check('a new world has none', count(none.blocks, B.ladder) === 0 && count(none.blocks, B.lantern) === 0);

// ---------------------------------------------------------------- loot
const lootOf = (kind) => chestLoot(SEED, 3, 40, 3, kind).filter(Boolean).map((s) => s.id);
check('hamlet chests hold farm things', lootOf('hamlet').some((id) => [I.bread, I.seeds, I.grain, I.apple, I.sweetroot, I.egg, I.hoe, I.rod, I.saddle, I.shears, I.copper, B.torch].includes(id)));
check('dungeon chests hold something', lootOf('dungeon').length >= 3);
check('a chest knows which structure it is in', chestKind(SEED, v0.x + 6, 7, v0.z + 13, 60) === 'dungeon' && chestKind(SEED, dun.d.cx * CHUNK + 8, dun.d.y + 1, dun.d.cz * CHUNK + 11, 70) === 'dungeon');

// ---------------------------------------------------------------- an old world's hall
const g = await startGame({ land: 'real' });
const d = g.debug, v = d.nearestStructure('hall')[0];
const old = JSON.parse(JSON.stringify(g.game.save(g.k)));
check('a new world is saved without halls', old.halls === false);
Object.assign(old, { halls: true });
Object.assign(old.player, { x: v.x + 3.5, y: 70, z: v.z + 3.5 });
g.game.load(old, g.k);
const S = d.S, P = S.player;
d.setTime(0.3); S.timeLock = true; P.flying = true;
run(g, 4);                                              // let its chunks load
Object.assign(P, { x: v.x + 8.5, y: 7, z: v.z + 5.5, vx: 0, vy: 0, vz: 0, flying: false, fallPeak: null, hp: 20 });
run(g, 2);
check('an old world still has its hall, and nothing in it wakes', d.world.get(v.x + 6, 7, v.z + 13) === B.chest && !S.mobs.some((m) => m.hp > 60));
const at = `${v.x + 6},7,${v.z + 13}`;
d.interact({ id: B.chest, x: v.x + 6, y: 7, z: v.z + 13 }, g.k);
check('its chests open, with things in them', S.ui?.screen === 'chest' && Array.isArray(S.chests[at]) && S.chests[at].some(Boolean));
check('it is still an old world when saved again', g.game.save(g.k).halls === true);
done();
