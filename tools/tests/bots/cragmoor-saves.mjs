// Cragmoor saves that survive updates (games/cragmoor/formats.js): old worlds and saves convert
// through a chain of conversions; a conversion that throws leaves the world exactly as it was
// (and it opens once the conversion is fixed); a damaged chunk is kept aside, never saved over.
// Runs with a stand-in for k.worlds (the kit's world stores) so the real save paths run.
//
//   node tools/tests/bots/cragmoor-saves.mjs

import '../lib/clock.mjs';
const { loadGame, check, done } = await import('../lib/kit-stub.mjs');
const { makeSave, openSaves } = await import('../../../kit/storage.js');
const { createVault } = await import('../../../kit/vault.js');
const KV = createVault({ local: null, idb: null, report: false });
const { B, CHUNK } = await import('../../../games/cragmoor/defs.js');
const { decodeChunk } = await import('../../../games/cragmoor/world.js');
const { SEED, flatSpot, fakeWorlds } = await import('../lib/cragmoor.mjs');

const db = fakeWorlds();          // k.worlds in memory, every world's pieces in one Map (db.m)
const tick = () => new Promise((r) => setTimeout(r, 0));
const g = await loadGame('cragmoor');
const d = g.debug, F = d.F;
const W = F.world, V = F.save;      // today's formats: the conversions below are the next ones
g.k.worlds = db;
async function play(secs) { for (let i = 0; i < secs * 60; i++) { g.game.update(1 / 60, g.k); if (i % 4 === 0) await tick(); } }
async function untilOpen(max = 10) {
  for (let i = 0; i < max * 60; i++) {
    g.game.update(1 / 60, g.k); await tick();
    if (d.S.phase === 'title' && d.S.notice) return false;
    if (d.S.phase !== 'title' && d.world?.ready && !d.S.player.frozen) return true;
  }
  return false;
}
// A new world (same ground, its own id), started and standing on flat ground; returns its id and a spot.
async function newWorld() {
  await d.stashWorld();
  d.reset(g.k, SEED);
  for (let i = 0; i < 20; i++) { g.game.update(1 / 60, g.k); await tick(); }
  d.S.startQueued = true;                   // (Create New World on the main menu)
  await untilOpen();
  const at = flatSpot(d);
  await play(0.3);
  return { id: d.S.worldId, at };
}
const keyOf = (x, z) => `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
const blockIn = (rec, x, y, z) => { const { blocks } = decodeChunk(rec); return blocks[(x - Math.floor(x / CHUNK) * CHUNK) + (z - Math.floor(z / CHUNK) * CHUNK) * CHUNK + y * CHUNK * CHUNK]; };
const snapshot = (id) => JSON.stringify([...db.m].filter(([k]) => k.startsWith(`${id}:`) || k.startsWith(`save:${id}`)).sort().map(([k, v]) => [k, v && v.b ? [Array.from(v.b), Array.from(v.m)] : v]));

d.reset(g.k, SEED);
for (let i = 0; i < 10; i++) { g.game.update(1 / 60, g.k); await tick(); }

// ---------------------------------------------------------------- 1. a chain of two conversions
{
  const { id, at } = await newWorld();
  check('a world opens with the k.worlds stand-in', !!at && d.world.ready, id);
  const [x, y, z] = at;
  d.world.track = true;                                   // a shared world's change list too
  d.world.set(x, y + 1, z, B.ashplanks);
  d.S.player.hp = 13;
  await d.stashWorld();
  await tick();
  const key = keyOf(x, z);
  check('its edited chunk and format are saved', !!db.m.get(`${id}:${key}`) && db.m.get(`${id}:format`)?.v === W);
  await newWorld();                                       // play somewhere else meanwhile

  // two updates later: planks became bricks, then bricks became stone bricks;
  // the save gained a field in each
  const order = [];
  F.world = W + 2;
  F.worldSteps[W + 1] = {
    chunk(blocks) { order.push(1); for (let i = 0; i < blocks.length; i++) if (blocks[i] === B.ashplanks) blocks[i] = B.brick; },
    changes(list) { for (let i = 3; i < list.length; i += 5) if (list[i] === B.ashplanks) list[i] = B.brick; },
  };
  F.worldSteps[W + 2] = {
    chunk(blocks) { order.push(2); for (let i = 0; i < blocks.length; i++) if (blocks[i] === B.brick) blocks[i] = B.stonebrick; },
    changes(list) { for (let i = 3; i < list.length; i += 5) if (list[i] === B.brick) list[i] = B.stonebrick; },
  };
  let converted = null, convertedMe = null;
  F.save = V + 2;                               // (a step gets a whole save, or only the world's or the player's part)
  F.saveSteps[V + 1] = (s) => ({ ...s, testA: 1 });
  F.saveSteps[V + 2] = (s) => { const out = { ...s, testB: s.testA + 1 }; if (s.seed != null) converted = out; else convertedMe = out; return out; };

  await d.switchWorld(id);
  const opened = await untilOpen();
  check('the old world opens after two world conversions, in order', opened && d.S.worldId === id && order.join('') === '12', `order ${order.join('')}`);
  check('its block went planks → bricks → stone bricks', d.world.get(x, y + 1, z) === B.stonebrick, `block ${d.world.get(x, y + 1, z)}`);
  check('its save went through both save conversions', converted?.testB === 2 && converted.sv === V + 2 && convertedMe?.testB === 2 && d.S.player.hp === 13);
  const ch = db.m.get(`${id}:changes`);
  check('the shared-world change list was converted too', Array.isArray(ch) && ch[3] === B.stonebrick, JSON.stringify(ch));
  const fmt = db.m.get(`${id}:format`);
  check('the world records its new format, not yet confirmed', fmt?.v === W + 2 && fmt.from === W && fmt.checked === false);
  check('the originals are kept while it is new', blockIn(db.m.get(`${id}:was${W}:${key}`), x, y + 1, z) === B.ashplanks && db.m.get(`${id}:was${W}:changes`)?.[3] === B.ashplanks && db.m.get(`save:${id}.v${V}`)?.seed === SEED);
  await play(32);
  await tick(); await tick();
  check('after playing a while the old copies go', db.m.get(`${id}:format`)?.checked === true && ![...db.m.keys()].some((k) => k.startsWith(`${id}:was`)));

  // the kit's save slot uses the same conversions (game.saveMigrations)
  const slotSave = g.game.save(g.k);
  delete slotSave.sv;
  makeSave('cragmoor', 1, {}, null, KV).write(slotSave);
  await KV.idle();
  const up = makeSave('cragmoor', F.save, g.game.saveMigrations, await openSaves('cragmoor', KV), KV).read();
  check('the kit converts the save slot with the same chain', up?.v === V + 2 && up.data.testB === 2);
}

// ---------------------------------------------------------------- 2. a conversion that throws
{
  const { id, at } = await newWorld();
  const [x, y, z] = at;
  d.world.set(x, y + 1, z, B.stonebrick);
  await d.stashWorld();
  await newWorld();
  const before = snapshot(id);
  F.world = W + 3;
  F.worldSteps[W + 3] = { chunk() { throw new Error('a bug in the conversion'); } };

  const copy = await d.copyOf(id);
  check('a copy that can’t be converted isn’t shared with a host', !!copy?.kept, copy?.kept);
  check('…and is left exactly as it was', snapshot(id) === before);

  await d.switchWorld(id);
  const opened = await untilOpen();
  await play(0.2);
  const entry = d.worldList().find((w) => w.id === id);
  check('a failed conversion doesn’t open the world', !opened && d.S.worldId !== id && d.S.phase === 'title');
  check('…the player is told it is kept safe', /kept safe/.test(d.S.notice?.text || '') && /needs an update/.test(entry?.kept || ''), d.S.notice?.text);
  check('…and nothing of it changed', snapshot(id) === before && db.m.get(`${id}:format`)?.v === W + 2);
  // starting a new world from the title doesn't lose it either
  d.S.startQueued = true; await untilOpen(); await play(1);   // (Create New World)
  check('…not even after playing another world', snapshot(id) === before && d.worldList().some((w) => w.id === id));

  // the next update fixes the conversion: the world opens
  F.worldSteps[W + 3] = { chunk(blocks) { for (let i = 0; i < blocks.length; i++) if (blocks[i] === B.stonebrick) blocks[i] = B.rubble; } };
  await d.switchWorld(id);
  check('with the conversion fixed, it opens', await untilOpen() && d.S.worldId === id && d.world.get(x, y + 1, z) === B.rubble, `block ${d.world?.get(x, y + 1, z)}`);
  check('…and isn’t marked as needing an update any more', !d.worldList().find((w) => w.id === id)?.kept);

  // a world saved by a newer Cragmoor: kept, with its own message
  await d.stashWorld();
  db.m.set(`${id}:format`, { v: 9 });
  await newWorld();
  await d.switchWorld(id);
  await untilOpen();
  check('a world from a newer version is kept, not opened', d.S.worldId !== id && /newer Cragmoor/.test(d.S.notice?.text || ''));
  db.m.set(`${id}:format`, { v: W + 3 });
}

// ---------------------------------------------------------------- 3. a save conversion that throws
{
  const { id } = await newWorld();
  await d.stashWorld();
  await newWorld();
  const here = d.S.worldId;
  F.save = V + 3;
  F.saveSteps[V + 3] = () => { throw new Error('bad save conversion'); };
  const raw = JSON.stringify(db.m.get(`save:${id}`));
  await d.switchWorld(id);
  check('a save whose conversion fails isn’t opened, and the game carries on', d.S.worldId === here && d.world && /kept safe/.test(d.worldList().find((w) => w.id === id)?.kept || ''));
  check('…its save is untouched', JSON.stringify(db.m.get(`save:${id}`)) === raw);
  F.saveSteps[V + 3] = (s) => s;
  await d.switchWorld(id);
  check('…and opens once fixed', await untilOpen() && d.S.worldId === id);
}

// ---------------------------------------------------------------- 4. a damaged chunk
{
  const { id, at } = await newWorld();
  const [x, y, z] = at;
  let far = null;
  for (let dx = 20; dx < 40 && !far; dx++) { const s = d.world.surface(x + dx, z); if (s > 0 && keyOf(x + dx, z) !== keyOf(x, z)) far = [x + dx, s, z]; }
  d.world.set(x, y + 1, z, B.glass);
  d.world.set(far[0], far[1] + 1, far[2], B.glass);
  await d.stashWorld();
  await newWorld();
  const key = keyOf(x, z), farKey = keyOf(far[0], far[2]);
  const broken = { b: Uint16Array.from([B.stone, 40]), m: Uint16Array.from([0, 7]) };
  db.m.set(`${id}:${key}`, broken);
  await d.switchWorld(id);
  check('a world with a damaged chunk still opens', await untilOpen() && d.S.worldId === id);
  await play(0.5);
  check('the damaged chunk is made fresh, not read as empty', d.world.get(x, y, z) > 0 && d.world.get(x, y + 1, z) !== B.glass);
  check('the rest of the world is as it was', d.world.get(far[0], far[1] + 1, far[2]) === B.glass);
  check('the damaged record is kept aside', JSON.stringify(Array.from(db.m.get(`${id}:bad:${key}`)?.b || [])) === JSON.stringify(Array.from(broken.b)) && d.S.badNoted);
  d.world.set(x, y + 1, z, B.torch);
  d.world.flush();
  await tick(); await tick();
  check('building there saves the new chunk and still keeps the damaged one', blockIn(db.m.get(`${id}:${key}`), x, y + 1, z) === B.torch && !!db.m.get(`${id}:bad:${key}`) && blockIn(db.m.get(`${id}:${farKey}`), far[0], far[1] + 1, far[2]) === B.glass);
  // deleting the world removes its kept pieces too
  await newWorld();
  await d.deleteWorld(id);
  await tick(); await tick(); await tick();
  check('deleting a world removes everything it kept', ![...db.m.keys()].some((k) => k.startsWith(`${id}:`) || k.startsWith(`save:${id}`)));
}

// ---------------------------------------------------------------- opening the app isn't playing
{
  const { id } = await newWorld();
  await d.stashWorld(); await tick();
  const slot = structuredClone(g.game.save(g.k));
  await d.worldSave.set(id, { ...slot, day: 9, savedAt: slot.savedAt + 60e3 });     // played since, on another device
  const again = await loadGame('cragmoor');
  again.k.worlds = db;
  again.game.init(again.k);
  again.k.store.set('worlds', []);
  again.game.load(structuredClone(slot), again.k, { opening: true });
  await tick(); await tick();
  check('opening the app shows the menu and never writes the last save over a newer one', again.debug.S.phase === 'title' && (await d.worldSave.get(id)).day === 9 && (await d.worldSave.get(id)).savedAt === slot.savedAt + 60e3);
  check('…and that world is on its list', again.debug.worldList().some((w) => w.id === id));
  await d.worldSave.set(id, { ...slot, day: 1, savedAt: slot.savedAt - 60e3 });
  again.game.load(structuredClone(slot), again.k, { opening: true });
  await tick(); await tick();
  check('…but one the app closed before writing is copied to its world, with its own time', (await d.worldSave.get(id)).savedAt === slot.savedAt);
}

done();
