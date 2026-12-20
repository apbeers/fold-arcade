// Cragmoor checks, in plain Node: changing a world already made (games/cragmoor/edit/).
//   - a live change (weather, the day's length) takes effect at once;
//   - a new-land change (trees, ores) leaves every chunk already made byte for byte as it was, also when it
//     is made again from the seed, while land made afterwards follows the new settings;
//   - a world never changed is made exactly as before (revision 0 is the world's own land);
//   - the settings a new-land change may touch are read only inside one chunk's own making;
//   - going back (undo) restores the live settings, and land made meanwhile keeps what it was made with;
//   - locked parts (the seed, places, towns) are refused, with a reason;
//   - an old save (save version 1) converts: revision 0, and the land it had made kept at revision 0;
//   - the chat's Change world mode with a stand-in for the model shows the change and applies it;
//   - its prompt fits the model's budget;
//   - playing together, the host's change reaches a guest.
//
//   node tools/tests/bots/cragmoor-edit-world.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { startGame, run, SEED, LAND } from '../lib/cragmoor.mjs';
import { generateChunk } from '../../../games/cragmoor/gen.js';
import { LOCAL_KEYS, localOf, withLocal, genOf } from '../../../games/cragmoor/worldgen.js';
import { stageList } from '../../../games/cragmoor/gen/index.js';
import { F, upgradeSave, editsFromSave, EDIT_REGION } from '../../../games/cragmoor/formats.js';
import { promptTokens, PROMPT_BUDGET } from '../../../games/cragmoor/maker.js';
import { patchMessages, patchSchema } from '../../../games/cragmoor/maker/patch.js';
import { startCopy, joinCopies, until } from '../lib/twocopies.mjs';

const copy = (v) => JSON.parse(JSON.stringify(v));
// FNV-1a over a chunk's blocks and meta
function hashChunk(c) {
  let h = 0x811c9dc5;
  for (const arr of [c.blocks, c.meta]) for (let i = 0; i < arr.length; i++) { h ^= arr[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16);
}

const g = await startGame();
const d = g.debug;
const { history: H, change: C, chat: CH, target: TG } = d.edits.parts;
const S = () => d.S;
S().setMode('creative');      // no harm while it flies about
run(g, 3);

// ---------------------------------------------------------------- a world never changed: as before
const made = [...d.world.chunks.values()].filter((c) => c.blocks && !c.edited);
check('the world has land made round the player', made.length > 20, made.length);
const before = new Map();       // key -> hash of the chunk as it was made
let sameAsPlain = 0, sameAsWorld = 0;
for (const c of made) {
  const local = H.landLocalAt(c.cx, c.cz);
  const h = hashChunk(generateChunk(SEED, c.cx, c.cz, LAND, local));
  before.set(c.key, h);
  if (h === hashChunk(generateChunk(SEED, c.cx, c.cz, LAND))) sameAsPlain++;
  if (h === hashChunk(c)) sameAsWorld++;
}
check('every chunk of a world never changed is made exactly as without edits (revision 0 is its own land)', sameAsPlain === made.length, `${sameAsPlain}/${made.length}`);
check('…and the world made them so', sameAsWorld >= made.length - 2, `${sameAsWorld}/${made.length}`);
const G = genOf(SEED);
check('withLocal: the same settings object when nothing differs', withLocal(G, localOf(G)) === G && withLocal(G, null) === G);
const E0 = S().edits;
check('every region of land made is recorded at revision 0', E0 && Object.keys(E0.land).length > 0 && Object.values(E0.land).every((i) => i === 0), JSON.stringify(E0?.land));

// the settings a new-land change may touch are read only by a chunk's own stages (no plans across chunks)
const readers = stageList().filter((st) => st.reads.some((k) => LOCAL_KEYS.includes(k)));
check('the new-land settings are read only by stages with no plan across chunks', readers.length >= 4 && readers.every((st) => !st.plan), readers.map((st) => st.name).join(' '));
const sec = d.recipes.SECTIONS.find((s) => s.key === 'land');
check('the land section lets exactly those settings change for new land', LOCAL_KEYS.every((k) => d.recipes.existingClass('land', k) === 'new-land') && d.recipes.existingClass('land', 'mountains') === 'locked' && !!sec);

// ---------------------------------------------------------------- a live change: at once
const r0 = copy(C.recipeOf(S()));
const day0 = d.dayLength();
const wanted = copy(r0);
wanted.rules.dayLength = 2;
wanted.weather.frequency = { ...wanted.weather.frequency, rain: 2, storm: 2 };
let p = C.proposeChange(S(), wanted);
check('a live change is proposed as changing now', p.now.some((e) => e.path === 'rules.dayLength') && p.now.some((e) => e.sec === 'weather') && !p.newLand.length && !p.refused.length, JSON.stringify(p.now.map((e) => e.path)));
check('…in words', p.now.every((e) => typeof e.label === 'string' && typeof e.words === 'string' && e.cls === 'live'));
let n = await TG.applyTo(TG.liveTarget(), p, 'screen');
check('applied: revision 1', n === 1 && S().edits.revs.length === 2 && S().edits.revs[0].how === 'made');
check('a live change takes effect at once: the day is twice as long', d.dayLength() === day0 * 2 && S().recipe.weather.frequency.rain === 2, `${day0} → ${d.dayLength()}`);
check('…and changes nothing about the land', S().edits.lands.length === 1 && S().edits.cur === 0);

// ---------------------------------------------------------------- a new-land change: made land stays
const w2 = copy(S().recipe);
w2.land.trees = 0; w2.land.ores = 2;
p = C.proposeChange(S(), w2);
check('trees and ores are proposed as new land only', p.newLand.length === 2 && p.newLand.every((e) => e.cls === 'new-land') && !p.now.length, JSON.stringify(p.newLand.map((e) => e.path)));
n = await TG.applyTo(TG.liveTarget(), p, 'screen');
const E = S().edits;
check('a new land revision is the one new land is made with', n === 2 && E.lands.length === 2 && E.cur === 1 && E.lands[1].trees === 0 && E.lands[1].ores === 2);
check('the world’s own land settings never change', S().gen === LAND || S().gen?.trees === 1);
let same = 0, sameWorld = 0;
for (const c of made) {
  const local = H.landLocalAt(c.cx, c.cz);
  if (hashChunk(generateChunk(SEED, c.cx, c.cz, LAND, local)) === before.get(c.key)) same++;
  const live = d.world.chunks.get(c.key);
  if (live?.blocks && hashChunk(live) === hashChunk(c)) sameWorld++;
}
check('every chunk already made, made again from the seed, is byte for byte as before', same === made.length, `${same}/${made.length}`);
check('…and the loaded ones weren’t touched', sameWorld === made.length);
// unload some and let the world make them again
const some = made.slice(0, 6);
const wasHash = new Map(some.map((c) => [c.key, hashChunk(c)]));
for (const c of some) d.world.unload(d.world.chunks.get(c.key));
run(g, 2);
const again = some.map((c) => d.world.chunks.get(c.key)).filter((c) => c?.blocks);
check('chunks unloaded and made again by the world are as they were', again.length === some.length && again.every((c) => hashChunk(c) === wasHash.get(c.key)), `${again.length}/${some.length}`);

// far away: land not made yet follows the new settings
const P = S().player;
const home = { x: P.x, y: P.y, z: P.z };
Object.assign(P, { x: P.x + 3000, z: P.z + 1200, y: 120, vx: 0, vy: 0, vz: 0, flying: true, frozen: false });
run(g, 4);
const far = [...d.world.chunks.values()].filter((c) => c.blocks && !c.edited && Math.abs(c.cx * 16 - P.x) < 120 && Math.abs(c.cz * 16 - P.z) < 120);
let follows = 0, differs = 0;
for (const c of far) {
  const key = H.regionOf(c.cx, c.cz);
  const h = hashChunk(c);
  if (E.land[key] === 1 && h === hashChunk(generateChunk(SEED, c.cx, c.cz, LAND, E.lands[1]))) follows++;
  if (h !== hashChunk(generateChunk(SEED, c.cx, c.cz, LAND))) differs++;
}
check('new land is made with the new revision', far.length > 10 && follows === far.length, `${follows}/${far.length}`);
check('…and it really is other land (no trees, more ore)', differs > far.length / 2, `${differs}/${far.length}`);
const farHash = new Map(far.map((c) => [c.key, hashChunk(c)]));

// ---------------------------------------------------------------- undo
const back = H.revisionRecipe(S(), 0);
p = C.proposeUndo(S(), back);
check('going back to how it was made: the live settings and the land settings come back', p.now.some((e) => e.path === 'rules.dayLength') && p.newLand.length === 2);
n = await TG.applyTo(TG.liveTarget(), p, 'undo');
check('after going back the day is its old length again', d.dayLength() === day0 && S().recipe.rules.dayLength === r0.rules.dayLength);
check('…new land is made with the first land revision again (no new one)', E.cur === 0 && E.lands.length === 2 && S().edits.revs.at(-1).how === 'undo');
let keep = 0;
for (const c of far) if (hashChunk(generateChunk(SEED, c.cx, c.cz, LAND, H.landLocalAt(c.cx, c.cz))) === farHash.get(c.key)) keep++;
check('…and land made while the change was on keeps what it was made with', keep === far.length, `${keep}/${far.length}`);
check('History lines say what each change was', typeof C.revisionLine(S().edits.revs[0], S().edits.revs[1], S()) === 'string');
Object.assign(P, home);
run(g, 1);

// ---------------------------------------------------------------- locked parts are refused
const w3 = copy(S().recipe);
w3.places.villages = 0; w3.world.seed = 'other'; w3.settlements.towns = 2; w3.land.mountains = 2;
p = C.proposeChange(S(), w3);
const refused = p.refused.map((e) => e.path);
check('locked parts are refused', ['places.villages', 'world.seed', 'settlements.towns', 'land.mountains'].every((k) => refused.includes(k)) && !C.changeCount(p), JSON.stringify(refused));
check('…each with a reason in plain words', p.refused.every((e) => typeof e.why === 'string' && e.why.length > 10));
check('…and the proposed recipe keeps them as they are', p.recipe.places.villages === S().recipe.places.villages && p.recipe.land.mountains === S().recipe.land.mountains);
check('a guest can’t change the host’s world; a copy of a friend’s world can’t be changed', /host/.test(C.whyNotChange(S(), { guest: true })) && /only they/.test(C.whyNotChange({ from: { kind: 'nearby', host: 'Ana' } })));
check('a land 1 world has no land settings to change', C.classOf('land', 'trees', { gen: 1 }) === 'locked' && C.classOf('land', 'trees', { gen: 3 }) === 'new-land');

// ---------------------------------------------------------------- an old save converts
{
  const old = copy(g.game.save(g.k));
  delete old.edits; old.sv = 1;
  old.player.x = 5000; old.player.z = -3000;
  const up = upgradeSave(old);
  const ed = up.edits;
  check('a save from version 1 converts to the current version', F.save >= 2 && up.sv === F.save, `${up.sv} / ${F.save}`);
  check('…with revision 0: its own land, no changes yet', ed && ed.cur === 0 && ed.lands.length === 1 && ed.revs.length === 0 && LOCAL_KEYS.every((k) => ed.lands[0][k] === 1));
  const rx = Math.floor(5000 / (16 * EDIT_REGION)), rz = Math.floor(-3000 / (16 * EDIT_REGION));
  check('…and the land round where it has been is kept at revision 0', ed.old && ed.old[0] <= rx && ed.old[2] >= rx && ed.old[1] <= rz && ed.old[3] >= rz, JSON.stringify(ed.old));
  const E1 = copy(ed);
  E1.lands.push({ ...ed.lands[0], trees: 0 }); E1.cur = 1;
  check('…so after a change, land there is still made with revision 0, and land outside with the new one',
    H.landIndex(`${rx},${rz}`, E1) === 0 && H.landIndex(`${ed.old[2] + 1},${rz}`, E1) === 1);
  const ed2 = upgradeSave({ ...old, gen: 1 }).edits;
  check('a land 1 world converts too (nothing to keep apart)', ed2.lands[0] === null);
  check('the conversion is plain data (it gives the same for the same save)', JSON.stringify(editsFromSave(old)) === JSON.stringify(editsFromSave(copy(old))));
  const saved = H.cleanEdits(copy(S().edits));
  check('the record is saved and read back the same', JSON.stringify(saved) === JSON.stringify(S().edits));
  check('a damaged record is rebuilt, not lost', H.cleanEdits({ lands: 'x' }, { seed: 1, gen: 3, player: { x: 0, z: 0 } })?.old?.length === 4);
}

// ---------------------------------------------------------------- the chat, with a stand-in for the model
{
  const msgs = patchMessages(S(), S().recipe, 'much more snow and no monsters at all, and twice as many trees '.repeat(8));
  check('the Change world prompt fits the model’s budget', promptTokens(msgs) < PROMPT_BUDGET, promptTokens(msgs));
  const sch = patchSchema(S());
  check('its schema offers only what can change', !!sch.properties.weather && !!sch.properties.land?.properties?.trees && !sch.properties.land?.properties?.mountains && !sch.properties.places);
  const calls = [];
  g.k.helper = {
    status: () => ({ state: 'ready' }),
    async generate(o) { calls.push(o); o.onProgress?.({ tokens: 4 }); return { rules: { dayLength: 3 }, creatures: { monsters: 0 }, places: { villages: 0 }, land: { plants: 2 } }; },
  };
  const said = [];
  const api = { say: (text, o = {}) => said.push({ text, ...o }), thinking: () => ({ text() {}, remove() {} }), close() {}, signal: null };
  CH.CHANGE_MODE.intro(api);
  await CH.CHANGE_MODE.reply('longer days, no monsters and fewer villages', api);
  const cardOut = said.at(-1);
  check('the model was asked, with the change prompt', calls.length === 1 && calls[0].messages.length === 4 && !!calls[0].schema);
  const rows = Object.fromEntries((cardOut?.rows || []).map(([a, b]) => [a, b]));
  check('the chat shows the change: now, new land only, and what can’t change', !!rows['Changes now'] && !!rows['New land only'] && /Villages/i.test(rows['Can’t change'] || ''), JSON.stringify(cardOut?.rows));
  check('…with Apply, See it on the screen and Cancel', ['Apply', 'See it on the screen', 'Cancel'].every((l) => cardOut.buttons?.some((b) => b.label === l)));
  check('nothing changes before Apply', S().recipe.rules.dayLength === r0.rules.dayLength);
  const revs = S().edits.revs.length;
  await cardOut.buttons.find((b) => b.label === 'Apply').go();
  check('Apply makes the change', S().recipe.rules.dayLength === 3 && S().recipe.creatures.monsters === 0 && S().edits.revs.length === revs + 1 && S().edits.revs.at(-1).how === 'chat');
  check('…new land follows the new plants', S().edits.lands[S().edits.cur].plants === 2);
  check('…the villages stayed as they were', S().recipe.places.villages === r0.places.villages);
  // without the model: the plain words
  g.k.helper = null;
  said.length = 0;
  await CH.CHANGE_MODE.reply('more rain', api);
  check('without the model, plain words still make a change to look at', said.at(-1)?.rows?.length > 0 && said.at(-1).buttons?.some((b) => b.label === 'Apply'), JSON.stringify(said.at(-1)).slice(0, 200));
  await said.at(-1).buttons.find((b) => b.label === 'Cancel').go();
  check('Cancel changes nothing', /Nothing was changed/.test(said.at(-1).text));
}

// ---------------------------------------------------------------- playing together: the host's change reaches a guest
{
  const host = await startCopy(4242);
  const guest = await startCopy(777);
  const ok = await joinCopies(host, guest);
  check('two phones play together', ok);
  if (ok) {
    const hd = host.debug, gd = guest.debug;
    const w = copy(hd.edits.parts.change.recipeOf(hd.S));
    w.rules.dayLength = 2; w.land.trees = 0.5;
    const pp = hd.edits.parts.change.proposeChange(hd.S, w);
    await hd.edits.parts.target.applyTo(hd.edits.parts.target.liveTarget(), pp, 'screen');
    const got = await until(host, guest, () => gd.S.recipe?.rules?.dayLength === 2 && gd.S.edits?.lands?.length === hd.S.edits.lands.length, 10);
    check('the host’s change reaches the guest: the rules at once, the land revision too', got && gd.S.edits.cur === hd.S.edits.cur && gd.S.edits.lands.at(-1).trees === 0.5);
    check('a guest can’t change the world itself', !!gd.edits.parts.target.whyNot(gd.edits.parts.target.liveTarget()));
    // the regions each phone made are swapped; the host's record wins
    await until(host, guest, () => false, 3);
    const hk = Object.entries(hd.S.edits.land), gk = gd.S.edits.land;
    check('the regions of land made are shared, the same on both phones', hk.length > 0 && hk.filter(([k]) => k in gk).length >= hk.length / 2 && hk.every(([k, i]) => gk[k] === undefined || gk[k] === i), `${hk.filter(([k]) => k in gk).length}/${hk.length}`);
  }
}

done();
