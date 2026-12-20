// Cragmoor's world on the server: a headless copy of the game (games/cragmoor, loaded with kit-node.mjs)
// hosting one online server's world, with no player of its own (games/cragmoor/dedicated.js). Players
// join as guests of it, exactly as they join a phone (together.js), each through a link of their own.
//
//   const w = await openWorld({ room, name, settings, db })   // db: the room's k.db
//   w.join(player, info) · w.leave(player) · w.msg(player, m) · w.step(dt) · await w.save() · await w.close()
//   w.send = (player, m) => …        // set by the caller: a message to one player
//   w.kick = (player, reason) => …   // close one player's connection
//
// Storage (the room's k.db): `server:meta` (world id, seed, mode, gen: the land; none = land 1, a server from before lands;
// recipe: the world recipe it was made from, games/cragmoor/recipe.js, if any), `server:save` (the game's save JSON),
// the world's chunks as the game keeps them (`<worldId>:<cx>,<cz>`, …), and `store:<key>`.

import { loadGame, gameRoot } from './kit-node.mjs';

export const GAME = 'cragmoor';

export async function openWorld({ room, name, settings = {}, db, root = gameRoot(), max = 32, log = () => {} }) {
  const { game, mod, k } = await loadGame(GAME, { db, root });
  const ded = mod.dedicated;             // games/cragmoor/dedicated.js, the same copy of the game's modules
  let meta = await db.get('server:meta');
  const save = await db.get('server:save');
  if (!meta || typeof meta !== 'object') {
    // a server made from a world recipe (the PWA's Add Server sends one): its land, story and rules
    // (a world is always made from a recipe: none sent, the land settings sent as one, else the default recipe)
    const recipe = settings.recipe && typeof settings.recipe === 'object' ? mod.recipes.repairRecipe(settings.recipe).recipe
      : settings.gen && typeof settings.gen === 'object' ? mod.recipes.recipeFromGen(settings.gen) : mod.recipes.defaultRecipe();
    const rseed = recipe ? mod.recipes.recipeSeed(recipe) : null;
    meta = {
      worldId: 's' + String(room).replace(/[^a-z0-9]/gi, '').slice(0, 16).toLowerCase(),
      seed: Number.isFinite(+settings.seed) ? Math.floor(+settings.seed) : rseed ?? Math.floor(Math.random() * 2 ** 31),
      mode: ['survival', 'peaceful', 'creative'].includes(settings.mode) ? settings.mode : recipe?.rules.mode || 'survival',
      gen: mod.recipes.recipeGen(recipe),     // the land (games/cragmoor/worldgen.js), from the recipe
      recipe,
      created: new Date().toISOString(),
    };
    await db.set('server:meta', meta);
  }
  const world = ded.startDedicated(k, { worldId: meta.worldId, name: name || meta.name || 'Server', seed: meta.seed, mode: meta.mode, gen: meta.gen ?? 1, recipe: meta.recipe || null, save: save && typeof save === 'object' && save.seed != null ? save : null, max });
  await world.opened?.catch?.(() => {});
  if (world.failed) throw new Error(`the world needs a newer game to open (${world.failed.message || world.failed})`);
  const T = ded.T;
  log(`${room}: ${save ? 'reopened' : 'new'} world ${meta.worldId} (seed ${meta.seed}, ${meta.mode})`);

  const links = new Map();        // player -> link
  const w = {
    k, game, T, meta,
    debug: mod._debug,              // the game's test helpers (tools/tests/bots/online.mjs)
    send: () => {}, kick: () => {},
    get S() { return ded.S; },
    get world() { return ded.world; },
    get players() { return links.size; },
    join(player, info = {}) {
      const link = {
        queue: [], open: true, closed: false, isHost: true, buffered: 0, player,
        send: (m) => { if (link.closed) return false; w.send(player, m); return true; },
        receive() { const q = link.queue; link.queue = []; return q; },
        close() { if (link.closed) return; link.closed = true; link.open = false; links.delete(player); w.kick(player, 'closed'); },
      };
      links.set(player, link);
      try { T.accept(link); } catch (e) { link.closed = true; links.delete(player); w.kick(player, e.message || 'full'); return false; }
      log(`${room}: player ${player} (${info.name || '?'}) joined`);
      return true;
    },
    leave(player) {
      const link = links.get(player);
      if (!link) return;
      link.closed = true; link.open = false;
      links.delete(player);
    },
    msg(player, m) { const link = links.get(player); if (link && !link.closed && m != null) link.queue.push(m); },
    step(dt = 1 / 60) { k.time += dt; game.update(dt, k); },
    // The game's save JSON to the room's storage (its changed chunks are written by the world itself).
    async save() {
      const d = ded.saveDedicated(k);
      if (d) await db.set('server:save', d);
      return !!d;
    },
    async close() {
      try { await w.save(); } finally {
        for (const l of links.values()) { l.closed = true; l.open = false; }
        links.clear();
        try { T.s?.close(); } catch { /* gone */ }
        ded.stopDedicated();
      }
    },
  };
  return w;
}

