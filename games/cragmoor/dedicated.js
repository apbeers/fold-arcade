// Cragmoor: the always-on host of an online server (docs/online.md). The world worker on the server
// (server/world/cragmoor.mjs) runs a headless copy of the game and calls these. The host has no
// player anyone sees (T.dedicated, together.js): it stands at the world's spawn, never hurt or hungry,
// while creatures, crops, weather and time run as usual around the guests.
//
//   const w = startDedicated(k, { worldId, name, seed, mode, gen, recipe, save })   // save: game.save()'s JSON, or none;
//                                                    gen: a new world's land (worldgen.js; 1 land 1, 2 the defaults);
//                                                    recipe: a new world's recipe (recipe.js; its land wins over gen)
//   game.update(1 / 60, k)                                             // step it
//   T.accept(link)                                                     // a player arrived
//   saveDedicated(k)  -> the JSON to keep (chunks are written to k.db as they change) · stopDedicated()

import { S, world, T, setKk } from './state.js';
import { stopWorld, startWorld, findSpawn, landField } from './worlds.js';
import { setMode } from './title.js';
import { game, _debug } from './game.js';
import { F } from './formats.js';
import { recipeField, recipeGen, recipeStory } from './recipe.js';
import { freshStory } from './story.js';

export function startDedicated(k, { worldId, name = 'Server', seed, mode = 'survival', gen = 2, recipe = null, save = null, max = 32 } = {}) {
  setKk(k);
  if (save) {
    // a world this server has run before: its saved JSON, brought up to this version's format
    let d = save;
    for (let v = (Number.isInteger(save.sv) ? save.sv : 1) + 1; v <= F.save; v++) if (F.saveSteps[v]) d = F.saveSteps[v](d);
    game.init(k);
    game.load(d, k);
  } else {
    const r = recipeField(recipe);           // a world made from a recipe: its land, story and rules
    _debug.reset(k, Number.isFinite(seed) ? seed : Math.floor(Math.random() * 2 ** 31), r ? recipeGen(r) : landField(gen));
    stopWorld();
    if (r) { S.recipe = r; S.story = freshStory(recipeStory(r)); S.goalHints = !!r.rules.goalHints; }
    S.worldId = worldId || S.worldId;
    S.name = name;
    S.spawn = findSpawn(S.seed);
    setMode(mode);
    S.guestCreative = mode === 'creative' || !!r?.rules.guestCreative;     // a Creative server: its players may play Creative (each picks their own mode)
    S.phase = 'play';
    startWorld(k);
  }
  S.name = name || S.name;
  S.phase = 'play';
  S.opts = { ...S.opts, view: 0, shadows: false, shaders: false };
  const P = S.player;
  [P.x, P.y, P.z] = S.spawn;
  Object.assign(P, { frozen: true, dead: true, vx: 0, vy: 0, vz: 0 });
  T.hostDedicated({ name: S.name, max });
  world.meshExtra = true;             // light around the guests (for where creatures may spawn)
  return world;
}

// The host's one step of its own (game.js calls it instead of moving a player): stay at spawn, whole.
export function tickDedicated() {
  const P = S.player;
  if (!S.spawn) return;
  [P.x, P.z] = [S.spawn[0], S.spawn[2]];
  P.vx = P.vz = 0;
  P.hp = 20; P.food = 20; P.air = 10; P.dead = true; P.hurtT = 0;
  if (world) world.radius = 1;        // just the spawn area; the guests' areas load around them
}

export function saveDedicated(k) {
  const was = k.saveReason;
  k.saveReason = 'now';
  try { return game.save(k); } finally { k.saveReason = was; }
}

// Stop the world (the server closed it): its chunks are flushed to k.db first.
export function stopDedicated() {
  try { T?.s?.close(); } catch { /* gone */ }
  stopWorld();
}

export { S, T, world };
