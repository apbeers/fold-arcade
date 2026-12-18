// Cragmoor checks, in plain Node: structures from world generation (ruined hamlets, cave dungeons, sunken
// vaults), what their chests hold, and the Cragmaw: it wakes in its vault, keeps the chests sealed, slams
// the ground, and when it falls the vault opens and it drops its heart for the Heartblade.
//
//   node tools/tests/bots/cragmoor-structures.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { B, I, CHUNK, RECIPES, ITEMS } from '../../../games/cragmoor/defs.js';
import { generateChunk } from '../../../games/cragmoor/gen.js';
import { vaultAt, dungeonAt, chestKind, chestLoot, nearestStructure } from '../../../games/cragmoor/structures.js';
import { MOBS, damageMob } from '../../../games/cragmoor/mobs.js';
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
const v0 = nearestStructure(SEED, 0, 0, 'vault', 30)[0];
const vc = generateChunk(SEED, v0.cx, v0.cz);
check('sunken vaults exist', !!v0 && count(vc.blocks, B.chest) === 2 && count(vc.blocks, B.lantern) >= 4);
check('a ladder shaft leads down to the vault', count(vc.blocks, B.ladder) > 20);

// ---------------------------------------------------------------- loot
const lootOf = (kind) => chestLoot(SEED, 3, 40, 3, kind).filter(Boolean).map((s) => s.id);
check('hamlet chests hold farm things', lootOf('hamlet').some((id) => [I.bread, I.seeds, I.grain, I.apple, I.sweetroot, I.egg, I.hoe, I.rod, I.saddle, I.shears, I.copper, B.torch].includes(id)));
check('vault chests hold the best things', lootOf('vault').length >= 6);
check('a chest knows which structure it is in', chestKind(SEED, v0.x + 6, 7, v0.z + 13, 60) === 'vault' && chestKind(SEED, dun.d.cx * CHUNK + 8, dun.d.y + 1, dun.d.cz * CHUNK + 11, 70) === 'dungeon');

// ---------------------------------------------------------------- the Cragmaw
const g = await startGame();
const d = g.debug, S = d.S, P = S.player;
d.setTime(0.3); S.timeLock = true;
const v = d.nearestStructure('vault')[0];
Object.assign(P, { x: v.x + 3.5, y: 70, z: v.z + 3.5, vx: 0, vy: 0, vz: 0, flying: true });
run(g, 4);                                              // let its chunks load
Object.assign(P, { x: v.x + 8.5, y: 7, z: v.z + 5.5, vx: 0, vy: 0, vz: 0, flying: false, fallPeak: null, hp: 20 });
run(g, 1.5);
const boss = S.mobs.find((m) => m.type === 'cragmaw');
check('the Cragmaw wakes when you enter its vault', !!boss && boss.vault === v.key);
check('it shows a health bar', S.boss && S.boss.name === 'Cragmaw' && S.boss.max === MOBS.cragmaw.hp);
check('only one wakes', S.mobs.filter((m) => m.type === 'cragmaw').length === 1);
const cx = v.x + 6, cy = 7, cz = v.z + 13;
S.chests = {};
d.interact({ id: B.chest, x: cx, y: cy, z: cz }, g.k);
check('its chests are sealed while it lives', !S.chests[`${cx},${cy},${cz}`] && S.ui == null);
// it slams the ground when you're close
let slammed = false;
boss.slamT = 0;
for (let i = 0; i < 60 * 6 && !slammed; i++) { P.hp = 20; Object.assign(P, { x: boss.x + 2, z: boss.z + 0.5, y: boss.y }); g.game.update(1 / 60, g.k); slammed = P.hp < 20; }
check('its slam hurts you when you are close', slammed);
check('it does not leave in daylight', (run(g, 3), S.mobs.includes(boss)));
// beat it
P.inv.fill(null);
const hooks = d.mobHooks();
P.x = boss.x + 1; P.z = boss.z;
boss.hp = 1;
damageMob(S, boss, 5, P, hooks);
run(g, 2);                 // what it drops pops out, and comes to you
check('when it falls the vault opens', S.vaults[v.key] === true && !S.mobs.includes(boss));
check('it drops its heart', P.inv.some((s) => s && s.id === I.mawheart));
d.interact({ id: B.chest, x: cx, y: cy, z: cz }, g.k);
check('and the chests open', Array.isArray(S.chests[`${cx},${cy},${cz}`]) && S.chests[`${cx},${cy},${cz}`].some(Boolean));
run(g, 2);
check('it does not wake again', !S.mobs.some((m) => m.type === 'cragmaw'));
check('the heart makes the Heartblade at a forge', RECIPES.some((r) => r.out === I.heartblade && r.at === 'forge' && r.ins.some(([id]) => id === I.mawheart)) && ITEMS[I.heartblade].tool.dmg > 9);
const saved = JSON.parse(JSON.stringify(g.game.save(g.k)));
g.game.load(saved, g.k);
check('beaten vaults are saved with the world', d.S.vaults[v.key] === true);
delete saved.vaults; g.game.load(saved, g.k);
check('older saves still load', d.S.vaults && !d.S.vaults[v.key]);
// peaceful: no Cragmaw, and the chests aren't sealed
d.S.peaceful = true; d.S.vaults = {};
d.S.mobs = []; run(g, 2);
check('in Peaceful the Cragmaw sleeps', !d.S.mobs.some((m) => m.type === 'cragmaw'));
void vaultAt; void dungeonAt;
done();
