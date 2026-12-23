// What Cragmoor no longer has (vaults and their boss, bees and honey, the Cooking Pot and stews), in worlds from
// before save version 3 and world format 2: everything of it a player had, wherever it was, becomes something
// ordinary (games/cragmoor/formats.js), nothing else changes, and it still holds when a phone without the update
// writes to the world afterwards. A shared world with only one phone updated: neither can harm the other's.
//
//   node tools/tests/bots/cragmoor-retired.mjs

import '../lib/clock.mjs';
const { loadGame, check, done } = await import('../lib/kit-stub.mjs');
const { B, I, CHUNK, HEIGHT, ITEMS, BLOCKS, RECIPES, RETIRED_ITEMS } = await import('../../../games/cragmoor/defs.js');
const { rle, decodeChunk } = await import('../../../games/cragmoor/world.js');
const { generateChunk } = await import('../../../games/cragmoor/gen.js');
const { upgradeSave } = await import('../../../games/cragmoor/formats.js');
const { nearestStructure } = await import('../../../games/cragmoor/structures.js');
const { SEED, fakeWorlds } = await import('../lib/cragmoor.mjs');
const { fakeHub } = await import('../lib/fakecloud.mjs');

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const copy = (x) => JSON.parse(JSON.stringify(x));
const HIVE = 102, POT = 103;                     // their old numbers, and the items' below
const GONE = [HIVE, POT, 141, 212, 213, 216, 217, 218, 219, 220, 221, 222];
const gone = (id) => GONE.includes(id);
const slot = (id, n = 1, dmg = 0) => ({ id, n, dmg });

// ---------------------------------------------------------------- the things themselves
check('the numbers of what’s gone are kept free', RETIRED_ITEMS.length === 10 && RETIRED_ITEMS.every((id) => GONE.includes(id) && !ITEMS[id]));
check('nothing makes or drops them', !RECIPES.some((r) => gone(r.out) || r.ins.some(([id]) => gone(id))) && !BLOCKS.some((b) => b && gone(b.drop)));

// a bag with one of everything gone, and things that stay between them
const oldBag = () => [slot(213, 1, 1000), slot(212, 2), slot(HIVE, 3), slot(I.apple, 5), slot(POT, 1), slot(141, 1), slot(216, 4), slot(217, 6), slot(218, 7),
  slot(219, 2), slot(220, 1), slot(221, 1), slot(222, 3), slot(163, 1, 42), null, ...Array(21).fill(null)];
function checkBag(where, inv) {
  const n = (i) => (inv[i] ? [inv[i].id, inv[i].n, inv[i].dmg || 0].join() : '');
  const want = [[163, 1, 600], [I.sunstone, 10, 0], [B.ashplanks, 24, 0], [I.apple, 5, 0], [131, 3, 0], [185, 1, 0], [B.glass, 4, 0], [I.bread, 6, 0], [I.silk, 7, 0],
    [I.bread, 4, 0], [194, 2, 0], [185, 1, 0], [134, 6, 0], [163, 1, 42]].map((x) => x.join());
  const got = want.map((_, i) => n(i));
  check(`${where}: each thing became an ordinary one, in its place, and the rest is as it was`, got.join(' ') === want.join(' ') && !inv.some((s) => s && gone(s.id)), got.join(' '));
}
check('what they become are real things: a sword, food and materials', [163, 131, 185, 194, 134, 132, 138, 167].every((id) => ITEMS[id]) && [185, 167, 194, 134].every((id) => ITEMS[id].food) && ITEMS[163].tool.dur === 1500, JSON.stringify(ITEMS[163]?.tool));

// ---------------------------------------------------------------- the save, on its own
const oldSave = (seed) => ({
  sv: 2, seed, day: 6, time: 0.3, spawn: [8, 60, 8], worldId: 'w', name: 'Old Moor', shared: false,
  player: { x: 8.5, y: 60, z: 8.5, yaw: 0, pitch: 0, hp: 17, food: 12, exhaust: 0, air: 10, inv: oldBag(), armor: [null, null, null, null], hand: 0 },
  chests: { '1,2,3': oldBag().slice(0, 27), '4,5,6': [slot(I.coal, 9), ...Array(26).fill(null)] },
  growers: { '9,9,9': 40 }, loose: [[212, 1, 5, 60, 5, 0, 0, 1], [213, 1, 6, 60, 5, 0, 500, 1], [B.dirt, 3, 7, 60, 5, 1, 0]],
  animals: [['cow', 3, 60, 3], ['bee', 4, 62, 4], ['cragmaw', 8, 7, 8]], guests: { pal: { x: 1, y: 60, z: 1, hp: 9, inv: oldBag() } },
  vaults: { '1,1': true }, seenVaults: ['1,1', '2,2'], goals: { wood: 1, heart: 1 }, seen: { [I.apple]: 1, 213: 1, 217: 1 }, placedKinds: { [HIVE]: 1, [B.torch]: 1 },
});
{
  const s = upgradeSave(oldSave(SEED));
  checkBag('a bag', s.player.inv);
  checkBag('a chest', s.chests['1,2,3']);
  checkBag('a friend’s things the host keeps', s.guests.pal.inv);
  check('what lay on the ground', s.loose[0].slice(0, 2).join() === `${I.sunstone},5` && s.loose[0].slice(2, 5).join() === '5,60,5' && s.loose[0][7] === 1 && s.loose[1][0] === 163 && s.loose[1][6] === 300 && s.loose[2].join() === [B.dirt, 3, 7, 60, 5, 1, 0].join(), JSON.stringify(s.loose));
  check('goals and things seen lose only what is gone', JSON.stringify(s.goals) === '{"wood":1}' && s.seen[I.apple] === 1 && !s.seen[213] && !s.seen[217] && s.placedKinds[B.torch] === 1 && !s.placedKinds[HIVE] && !s.vaults && !s.seenVaults);
  const o = oldSave(SEED);
  check('all the rest is untouched', ['day', 'time', 'name', 'worldId'].every((k) => s[k] === o[k]) && JSON.stringify([s.growers, s.spawn, s.chests['4,5,6'], s.armor]) === JSON.stringify([o.growers, o.spawn, o.chests['4,5,6'], o.armor]) && s.player.hp === 17 && s.halls === true);
  check('converting it again changes nothing', JSON.stringify(upgradeSave({ ...copy(s), sv: 2 })) === JSON.stringify(s));
  const me = upgradeSave({ sv: 2, savedAt: 5, player: { inv: oldBag() } });
  checkBag('a player’s own record', me.player.inv);
  check('…which isn’t taken for a world', !('halls' in me) && !('chests' in me));
  const first = oldSave(SEED); delete first.sv;
  checkBag('a save from the first version, through every conversion', upgradeSave(first).player.inv);
  check('odd saves convert without a crash', [{ seed: 1 }, { sv: 2, player: null }, { sv: 2, loose: [null, [212]], chests: { a: null }, guests: { x: null }, seen: null }].every((x) => upgradeSave(x)));
}

// ---------------------------------------------------------------- a whole world on the phone
const v = nearestStructure(SEED, 0, 0, 'hall')[0];
const HX = v.cx * CHUNK, HZ = v.cz * CHUNK, IDX = (x, y, z) => x + z * CHUNK + y * CHUNK * CHUNK;
// an explored vault's chunk as the old game saved it, with a hive and a pot built in it
function oldChunk(cx, cz) {
  const { blocks, meta } = generateChunk(SEED, cx, cz, true);
  blocks[IDX(2, HEIGHT - 6, 2)] = HIVE; meta[IDX(2, HEIGHT - 6, 2)] = 3;
  blocks[IDX(3, HEIGHT - 6, 2)] = POT; meta[IDX(3, HEIGHT - 6, 2)] = 1;
  blocks[IDX(4, HEIGHT - 6, 2)] = B.glass;
  return { b: rle(blocks), m: rle(meta) };
}
const hub = fakeHub();
async function phone(seed, db = fakeWorlds()) {
  const g = await loadGame('cragmoor');
  g.k.worlds = db; g.db = db;
  g.k.online = hub.online('cragmoor', `Player ${seed}`);
  g.debug.reset(g.k, seed);
  for (let i = 0; i < 10; i++) { g.game.update(1 / 60, g.k); await tick(); }
  return g;
}
const steps = async (g, secs) => { for (let i = 0; i < secs * 60; i++) { g.game.update(1 / 60, g.k); if (i % 4 === 0) await tick(); } };
async function until(gs, cond, secs = 15) {
  for (let i = 0; i < secs * 60 && !cond(); i++) { for (const g of gs) g.game.update(1 / 60, g.k); await tick(i % 6 ? 0 : 20); }
  return cond();
}
async function putOldWorld(g, id) {
  const { player, goals, seen, placedKinds, ...world } = oldSave(SEED);
  const st = g.db.store(id), at = { x: HX + 3.5, y: HEIGHT - 5, z: HZ + 3.5, flying: false };
  await st.set('meta', { ...world, worldId: id, savedAt: 1000 });
  await st.set('player.me', { sv: 2, savedAt: 1000, player: { ...player, ...at }, goals, seen, placedKinds });
  await st.set('format', { v: 1 });
  await st.set(`${v.cx},${v.cz}`, oldChunk(v.cx, v.cz));
  await st.set('changes', [HX + 2, HEIGHT - 6, HZ + 2, HIVE, 3, HX + 3, HEIGHT - 6, HZ + 2, POT, 1, HX + 4, HEIGHT - 6, HZ + 2, B.glass, 0]);
  g.k.store.set('worlds', [{ id, name: 'Old Moor', seed: SEED, at: 1000, mode: 'survival', day: 7 }, ...(g.k.store.get('worlds', []) || [])]);
}
const at = (w, i, dy = 0) => w.get(HX + i, HEIGHT - 6 + dy, HZ + 2);
{
  const g = await phone(777), d = g.debug, id = 'old-1';
  await putOldWorld(g, id);
  await d.switchWorld(id);
  check('the old world opens', await until([g], () => d.S.worldId === id && d.S.phase === 'play' && !d.S.player.frozen && d.world?.get(HX + 2, HEIGHT - 6, HZ + 2) > 0), d.S.notice?.text);
  checkBag('opened: your bag', d.S.player.inv);
  check('the hive is a log and the pot a forge; what stood beside them is there', at(d.world, 2) === B.ashlog && at(d.world, 3) === B.forge && at(d.world, 4) === B.glass && d.world.getMeta(HX + 2, HEIGHT - 6, HZ + 2) === 0);
  const ch = await g.db.store(id).get('changes');
  check('…in the shared world’s list of changes too', ch[3] === B.ashlog && ch[4] === 0 && ch[8] === B.forge && ch[13] === B.glass, JSON.stringify(ch));
  check('the vault is a plain ruin: its chests are there and open', d.world.get(v.x + 6, 7, v.z + 13) === B.chest && d.S.halls === true && d.interact({ id: B.chest, x: v.x + 6, y: 7, z: v.z + 13 }, g.k) !== false && d.S.ui?.screen === 'chest');
  d.S.ui = null;
  check('its animals are kept, without the bee and the boss', d.S.mobs.some((m) => m.type === 'cow') && !d.S.mobs.some((m) => !['cow'].includes(m.type) && m.tame), d.S.mobs.map((m) => m.type).join());
  await steps(g, 1);
  await d.stashWorld(); await tick(20);
  const meta = await g.db.store(id).get('meta'), mine = await g.db.store(id).get('player.me');
  check('it is saved in the new shape', meta.sv === d.F.save && meta.halls === true && mine.sv === d.F.save && (await g.db.store(id).get('format')).v === d.F.world);

  // a phone without the update still had it open, and its writes arrive after the conversion
  d.reset(g.k, 778); await steps(g, 0.2);
  await g.db.store(id).set(`${v.cx},${v.cz}`, oldChunk(v.cx, v.cz));
  await g.db.store(id).set('meta', { ...oldSave(SEED), player: undefined, worldId: id, savedAt: Date.now() + 5000 });
  await g.db.store(id).set('player.me', { sv: 2, savedAt: Date.now() + 5000, player: { ...oldSave(SEED).player, x: HX + 3.5, y: HEIGHT - 5, z: HZ + 3.5 } });
  await d.switchWorld(id);
  check('a world an older phone wrote to after its conversion opens', await until([g], () => d.S.worldId === id && d.S.phase === 'play' && !d.S.player.frozen && d.world?.get(HX + 2, HEIGHT - 6, HZ + 2) > 0), d.S.notice?.text);
  checkBag('…its bag is converted again', d.S.player.inv);
  check('…a stray old hive and pot do no harm: they give a log and a forge, and the pot still cooks', at(d.world, 2) === HIVE && at(d.world, 3) === POT && BLOCKS[HIVE].drop === B.ashlog && BLOCKS[POT].drop === B.forge && d.interact({ id: POT, x: HX + 3, y: HEIGHT - 6, z: HZ + 2 }, g.k) !== false && d.S.ui?.screen === 'craft');
  d.S.ui = null;
  g.game.draw(new Proxy({}, { get: (o, p) => (p in o ? o[p] : p === 'measureText' ? (s) => ({ width: String(s).length * 4 }) : () => {}), set: (o, p, x) => { o[p] = x; return true; } }), g.k);
  await d.stashWorld(); await tick(20);
}

// ---------------------------------------------------------------- a shared world, one phone updated and one not
{
  // (an old phone is this game told that the world format is still 1: what it says and checks is the same)
  const F = (await loadGame('cragmoor')).debug.F;
  const host = await phone(901), guest = await phone(902);
  const inPlay = async (g) => { g.debug.S.startQueued = true; await until([g], () => g.debug.S.phase === 'play' && !g.debug.S.player.frozen); };
  await inPlay(host); await inPlay(guest);
  host.debug.T.goOnline();
  await until([host, guest], () => host.debug.T.host);
  const sent = [];
  const join = async (wf) => {
    const { code } = await host.k.online.invite(host.debug.T.online);
    const store = JSON.stringify([...guest.db.m].map(([k, x]) => [k, x?.savedAt ? 0 : x?.b ? x.b.length : typeof x]));
    const real = host.debug.T.s?.send;
    if (host.debug.T.s) host.debug.T.s.send = function (type, d, ...r) { if (type === 'welcome') { d = { ...d, wf }; sent.push(d); } return real.call(this, type, d, ...r); };
    guest.debug.T.joinCode(code);
    await until([host, guest], () => sent.length && !guest.debug.T.s, 12);
    if (host.debug.T.s) host.debug.T.s.send = real;
    return { store, msg: [guest.debug.S.notice?.text, ...guest.k.notices.map((n) => n[0])].join(' | ') };
  };
  const a = await join(1);
  check('an updated phone doesn’t enter an old host’s world, and says who needs the update', !guest.debug.T.welcomed && /host needs the Cragmoor update/.test(a.msg), a.msg);
  sent.length = 0; guest.k.notices.length = 0;
  const b = await join(F.world + 1);
  check('…nor a newer host’s: this phone needs it then', !guest.debug.T.welcomed && /update this phone/.test(b.msg), b.msg);
  check('…and its own world plays on', guest.debug.S.phase === 'play' || guest.debug.S.phase === 'title');
  check('the welcome carries whether the land has halls', sent.length > 0 && sent[0].halls === false, JSON.stringify(sent[0]?.halls));
}
done();
process.exit(process.exitCode);
