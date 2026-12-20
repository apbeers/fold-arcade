// Cragmoor's act 2 (stories/moor.js chapters 4 to 6 and the epilogue): Emberhold (emberhold.js) placed and
// built from the seed, and how long its chunks take; the Deserters choice and the allies it brings
// (story.js allyCount); the siege (siege.js): the war bell, allies and the garrison fighting, archers,
// the gate by lever and by ram, the Regent, the seal breaking and the young Cragmaw, the choice at the keep;
// each ending's requirements, world change (aftermath.js) and epilogue; losing and trying again; a Peaceful
// player's gentle hits; saving mid-siege and after the end; the mob cap; and a guest at the siege. The fights
// are driven by teleporting and striking, not by walking, so it stays quick. One world, reused throughout.
//
//   node tools/tests/bots/cragmoor-siege.mjs

import { check, done, cpuMs } from '../lib/kit-stub.mjs';
import { startGame, run, LAND } from '../lib/cragmoor.mjs';
import { startCopy, joinCopies, until } from '../lib/twocopies.mjs';
import { I, B, CHUNK, WOOL0, CARVING } from '../../../games/cragmoor/defs.js';
import { generateChunk, setGen, genOf } from '../../../games/cragmoor/gen.js';
import { oneSite, smallSite } from '../../../games/cragmoor/sites.js';
import { spawnPoint, nearestPlace } from '../../../games/cragmoor/libraries.js';
import { emberholdPlan, emberholdPlanned, EMBER } from '../../../games/cragmoor/emberhold.js';
import { MOBS } from '../../../games/cragmoor/mobs.js';
import { STORIES } from '../../../games/cragmoor/stories/index.js';

const moor = STORIES.moor;

// ---------------------------------------------------------------- Emberhold in the land, from seeds
const SEEDS = [12345, 777, 4242, 99, 31337];
const dists = [];
let parts = true;
for (const seed of SEEDS) {
  setGen(seed, LAND);                   // the bots' land (lib/cragmoor.mjs), as the world will have it
  const [sx, , sz] = spawnPoint(seed);
  const e = emberholdPlan(seed), camp = oneSite(seed, 'emberhold', 'camp'), keep = oneSite(seed, 'emberhold', 'keep');
  dists.push(e ? Math.round(Math.hypot(e.x - sx, e.z - sz)) : -1);
  if (!e || camp?.kind !== 'warcamp' || keep?.kind !== 'keep' || e.posts.length < 30 || e.levers.length !== 2) parts = false;
}
check(`exactly one Emberhold, 1,500 to 2,500 blocks from where you begin, for ${SEEDS.length} seeds`, dists.every((d) => d >= EMBER.near[0] && d <= EMBER.near[1]), dists.join(', '));
check('…with its camp, its keep, the garrison’s posts and the gate’s levers', parts);

// built: the gate's planks and levers, the seal in the keep's floor, the bell at the camp, banners, towers
const seed = 12345, e = emberholdPlan(seed);
const chunks = new Map();
let genMs = 0, genN = 0, genWorst = 0;
const chunkAt = (x, z) => {
  const key = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
  if (!chunks.has(key)) { const t = cpuMs(), c = generateChunk(seed, Math.floor(x / CHUNK), Math.floor(z / CHUNK)); const ms = cpuMs() - t; genMs += ms; genN++; genWorst = Math.max(genWorst, ms); chunks.set(key, c); }
  return chunks.get(key);
};
const blockAt = (x, y, z) => { const c = chunkAt(x, z), lx = ((x % CHUNK) + CHUNK) % CHUNK, lz = ((z % CHUNK) + CHUNK) % CHUNK; return [c.blocks[y * 256 + lz * 16 + lx], c.meta[y * 256 + lz * 16 + lx]]; };
// every chunk of its footprint, timed (the first one warms the code up: not counted), each in turn with an
// ordinary chunk nearby for comparison, so both are timed in the same moments of a busy machine. The ordinary
// chunks are land 3's, the yardstick this check was set against: lands 4 and up make ordinary chunks faster,
// while Emberhold costs the same on every land, so on those lands they're made apart, as land 3, afterwards.
const cx0 = Math.floor(e.x0 / CHUNK), cx1 = Math.floor(e.x1 / CHUNK), cz0 = Math.floor(e.z0 / CHUNK), cz1 = Math.floor(e.z1 / CHUNK);
const G0 = genOf(seed), other = (G0?.v || 1) !== 3;
chunkAt(e.x, e.z); genMs = 0; genN = 0; genWorst = 0; chunks.clear();
let plainMs = 0, plainN = 0;
const plain = (n) => { const t = cpuMs(); generateChunk(seed, cx1 + 6 + (n % 4), cz0 + Math.floor((n % 12) / 4)); plainMs += cpuMs() - t; plainN++; };   // the same 12, in turn
for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) { chunkAt(cx * CHUNK, cz * CHUNK); if (!other) plain(plainN); }
if (other) {
  setGen(seed, { ...G0, v: 3 }); generateChunk(seed, cx1 + 6, cz0 + 3);   // (land 3's plans made fresh first: not counted)
  for (let i = 0; i < 12; i++) plain(i);
  setGen(seed, G0);
}
const emberAvg = genMs / genN, emberWorst = genWorst;
const plainAvg = plainMs / plainN;
check('the gate is shut with planks, and has its two levers', e.gateShut.every(([x, y, z]) => blockAt(x, y, z)[0] === B.pineplanks) && e.levers.every(([x, y, z]) => blockAt(x, y, z)[0] === B.lever));
check('the moon-carved seal lies in the keep’s floor, over a shaft', e.seal.every(([x, y, z]) => blockAt(x, y, z)[0] === B.carving && blockAt(x, y, z)[1] === CARVING.moon) && blockAt(e.seal[4][0], e.seal[4][1] - 3, e.seal[4][2])[0] === 0);
check('the war bell hangs at the camp', blockAt(...e.camp.bell)[0] === B.bell);
check('red banners hang on the gatehouse and the keep', e.banners.filter(([x, y, z]) => blockAt(x, y, z)[0] === WOOL0 + 4).length >= e.banners.length * 0.8);
check('archers’ posts stand on tower tops, high above the courtyard', e.posts.filter((p) => p.kind === 'archer').every((p) => p.at[1] >= e.y + 15 && blockAt(p.at[0], p.at[1] - 1, p.at[2])[0] > 0));
check('its chunks generate quickly: no slower than a few ordinary ones', emberAvg < Math.max(8, plainAvg * 4) && emberWorst < 60, `${genN} chunks: ${emberAvg.toFixed(1)} ms each (ordinary land 3 ${plainAvg.toFixed(1)} ms), worst ${emberWorst.toFixed(1)} ms`);
// a new world's first chunks never work out where Emberhold is
const fresh = 424242;
setGen(fresh, LAND);
const [fx, , fz] = spawnPoint(fresh);
for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) generateChunk(fresh, Math.floor(fx / CHUNK) + dx, Math.floor(fz / CHUNK) + dz);
check('…and a new world’s first chunks never need its plan', !emberholdPlanned(fresh));

// ---------------------------------------------------------------- the story, from act 1's end
const g = await startGame();
const got = new Set();
g.k.achieve = (id) => got.add(id);
const d = g.debug, S = () => d.S, P = () => d.S.player, st = () => d.ST, story = d.story, siege = d.siege;
const go = (x, y, z) => Object.assign(P(), { x: x + 0.5, y, z: z + 0.5, vx: 0, vy: 0, vz: 0, fallPeak: null, hp: 20 });
const bookN = (id) => [...d.BOOKS.values()].find((b) => b.id === id && b.story === 'moor')?.n;
const has = (id, dmg) => P().inv.some((s) => s?.id === id && (dmg == null || s.dmg === dmg));
const fake = (cid) => ({ prof: 'story', house: cid, name: moor.characters[cid].name, x: P().x, z: P().z });
const loaded = (x, y, z, secs = 12) => { for (let t = 0; t < secs && d.world.get(x, y, z) < 0; t += 0.25) run(g, 0.25); return d.world.get(x, y, z) >= 0; };
const kinds = () => { const c = {}; for (const m of S().mobs) if (MOBS[m.type].soldier) c[m.type] = (c[m.type] || 0) + 1; return c; };

// a world at the end of act 1, the wizards given the shard
Object.assign(st(), { on: true, step: 'c4.wren', flags: { shard: 'wizards' }, choices: [{ id: 'shard', opt: 'wizards', by: '', day: 0 }], learned: ['p.wren', 'c3.home'] });
story.talkStory(fake('wren'), g.k);
check('Wren starts act 2: Emberhold’s direction, and the Great Library inked', st().step === 'c4.lib' && !!st().inked.greatlib && /Emberhold lies (north|south|east|west)/.test(S().reader.lines.join(' ')), S().reader?.lines?.[1]);
S().reader = null;
const visitStep = (id) => { const p = st().places[id] || story.placeOf(id); go(p.x, p.y + 1, p.z); story.resetTimers(); story.tickStory(1); S().reader = null; };
visitStep('greatlib');
check('reaching the Great Library does the visit', st().step === 'c4.vol6', st().step);
story.readBook(bookN('vol6')); S().reader = null; story.resetTimers(); story.tickStory(1);
check('the sixth volume, about the last queen, moves it on to the deserters', st().step === 'c4.find' && !!st().places.deserters);
visitStep('deserters');
story.talkStory(fake('maudry'), g.k); S().reader = null;
check('Sergeant Maudry tells why they ran', st().step === 'c4.choose');
story.talkStory(fake('maudry'), g.k);
const desOpts = S().reader?.options || [];
check('the Deserters choice: spare them, or turn them in', desOpts.length === 2 && desOpts.some((o) => /secret/.test(o.label)) && desOpts.some((o) => /villages/.test(o.label)));
const beforeChoice = JSON.parse(JSON.stringify(g.game.save(g.k)));
desOpts.find((o) => /secret/.test(o.label)).go();
check('…asking first, with what it means', S().reader?.mode === 'confirm' && /fight beside you/.test(S().reader.lines[1]));
S().reader.go(); S().reader = null;
check('sparing them: the flag, their letters, the journal says who chose', st().flags.deserters === 'spared' && has(I.book, bookN('letters')) && st().step === 'c4.letters' && story.journalChoices().some((c) => c.title === 'The Deserters' && c.text.startsWith('I kept the deserters’ secret')));
const sparedAllies = story.allyCount().n;
story.readBook(bookN('letters')); S().reader = null;
check('reading the Regent’s letters', st().step === 'c5.wren' && st().learned.includes('c4.letters'));
// the other way, from the same moment: turning them in
g.game.load(JSON.parse(JSON.stringify(beforeChoice)), g.k);
story.talkStory(fake('maudry'), g.k);
S().reader.options.find((o) => /villages/.test(o.label)).go(); S().reader.go(); S().reader = null;
check('turning them in: the flag, the reward, and the letters step skipped', st().flags.deserters === 'turnedin' && st().step === 'c5.wren' && has(I.shield));
// allies: houses rebuilt and tasks done count, twice over once the villages trust you
const turned = story.allyCount();
S().rebuilt = { 'v:1': 2 }; S().quests.done = 3;
const trusted = story.allyCount().n;
g.game.load(JSON.parse(JSON.stringify(beforeChoice)), g.k);
Object.assign(st().flags, { deserters: 'spared' }); S().rebuilt = { 'v:1': 2 }; S().quests.done = 3;
const spared2 = story.allyCount().n;
check('rally: a few march from the start, more for the deserters spared', sparedAllies === 10 && turned.n === 7, `spared ${sparedAllies}, turned in ${turned.n}`);
check('…each house rebuilt and task done adds more, twice as many when the villages trust you', trusted === 7 + (2 * 2 + 3) * 2 && spared2 === 10 + 2 * 2 + 3, `trusted ${trusted}, spared ${spared2}`);
S().rebuilt = {}; S().quests.done = 0;

// chapter 5: Wren, the seventh volume, rebuilding, the camp, Hollin and the rally
Object.assign(st(), { step: 'c5.wren', flags: { shard: 'wizards', deserters: 'spared' } }); st().learned.push('c4.letters');
story.talkStory(fake('wren'), g.k); S().reader = null;
check('Wren gives the seventh volume and inks a burned village', st().step === 'c5.vol7' && has(I.book, bookN('vol7')) && !!st().inked.burned);
story.readBook(bookN('vol7')); S().reader = null;
check('the fleet came home: now to rebuild', st().step === 'c5.rebuild');
story.storyEvent({ type: 'rebuild' });
check('a house rebuilt in a burned village does the step', st().step === 'c5.camp');
visitStep('camp');
check('reaching the camp: Emberhold is inked on the Chronicle Map', st().step === 'c5.hollin' && !!st().inked.emberhold && !!st().inked.camp);
story.talkStory(fake('hollin'), g.k); S().reader = null;
check('Marshal Hollin gives the plan of Emberhold', st().step === 'c5.rally' && has(I.book, bookN('plan')));
Object.assign(st().flags, { deserters: 'turnedin' });
story.talkStory(fake('hollin'), g.k);
check('too few allies: Hollin says how many, and the step waits', st().step === 'c5.rally' && /7 would march/.test(S().reader.lines.join(' ')));
S().reader = null;
Object.assign(st().flags, { deserters: 'spared' });
story.talkStory(fake('hollin'), g.k); S().reader = null;
check('enough: the rally is done, and the war bell is next', st().step === 'c6.bell');

// ---------------------------------------------------------------- the siege
const camp = e.camp;
go(camp.wake[0], camp.wake[1] + 1, camp.wake[2]);
check('the camp’s ground loads', loaded(...camp.bell));
const mid = JSON.parse(JSON.stringify(g.game.save(g.k)));
d.interact({ id: B.bell, x: camp.bell[0], y: camp.bell[1], z: camp.bell[2] }, g.k);
const allies = () => S().mobs.filter((m) => MOBS[m.type].side === 'ally');
check('ringing the war bell: the siege begins, and the step after it', siege.SG().on && st().step === 'c6.gate');
check('…allies march out round whoever rang it, archers among them', allies().length === 10 && allies().every((m) => Math.hypot(m.x - P().x, m.z - P().z) < 10) && allies().some((m) => m.type === 'allyarcher'), `${allies().length}`);
// to the gate: the garrison comes in; archers shoot; allies ram the gate
go(e.gateOut[0], e.gateOut[1] + 1, e.gateOut[2]);
for (const m of allies()) Object.assign(m, { x: e.gateOut[0] + 0.5 + (m.id % 3) - 1, z: e.gateOut[2] + 0.5, y: e.gateOut[1] + 1 });
const shots0 = S().siegeShots || 0;
for (let i = 0; i < 24; i++) { run(g, 0.5); P().hp = 20; }
const k1 = kinds();
check('the Regent’s garrison stands at its posts: guards and archers in ash and ember', (k1.guard || 0) >= 3 && (k1.archer || 0) >= 4, JSON.stringify(k1));
check('archers on the towers shoot', (S().siegeShots || 0) - shots0 >= 5, `${(S().siegeShots || 0) - shots0} shots`);
check('allies ram the shut gate', siege.SG().ram > 0, `${siege.SG().ram}`);
check('no more fighters than a phone can draw', siege.soldiers() <= siege.SIEGE.total, `${siege.soldiers()} of ${siege.SIEGE.total}`);
// the lever in the gatehouse raises the gate
const [lx, ly, lz] = e.levers[0];
loaded(lx, ly, lz);
// (if the allies broke it down already, it's mended first: this is the levers' test)
for (const [x, y, z] of e.gateShut) d.world.set(x, y, z, B.pineplanks);
siege.SG().ram = 0;
check('…until it gives way (or someone pulls a lever)', !siege.gateOpen(e));
d.interact({ id: B.lever, x: lx, y: ly, z: lz }, g.k);
check('the gate’s lever raises the great gate', siege.gateOpen(e) && e.gateUp.every(([x, y, z]) => d.world.get(x, y, z) === B.pineplanks));
run(g, 1.5);
check('…and the step after the gate is the Regent', st().step === 'c6.regent');
// inside: allies and guards fight; some are hurt, some fall
go(e.courtyard[0], e.courtyard[1] + 1, e.courtyard[2]);
for (const m of allies()) Object.assign(m, { x: e.gateIn[0] + 0.5 + (m.id % 5) - 2, z: e.gateIn[2] + 0.5, y: e.gateIn[1] + 0.2 });
const allyN0 = allies().length;
// each side's hurt by name: an ally who lost health or fell (an archer has less to lose than a
// swordsman, and reinforcements come up at full health), and guards below full health. 20 s of
// fighting, longer (to 40 s) while either side is still untouched: who meets whom first is chance,
// and the allies can win the first clash unhurt; then they're brought to the next guard at its post
const guardsHurt = new Set(), alliesHurt = new Set(), allyHp = new Map(allies().map((m) => [m.id, m.hp]));
for (let i = 0; i < 80 && (i < 40 || !alliesHurt.size || guardsHurt.size < 2); i++) {
  if (i >= 40 && i % 10 === 0) {
    const gd = S().mobs.find((m) => m.type === 'guard' && !m.yielded && m.hp > 0);
    if (gd) for (const m of allies()) Object.assign(m, { x: gd.x + (m.id % 3) - 1, z: gd.z + 1.5, y: gd.y, vx: 0, vy: 0, vz: 0 });
  }
  run(g, 0.5); P().hp = 20;
  for (const m of S().mobs) if (MOBS[m.type].side === 'regent' && m.hp < MOBS[m.type].hp) guardsHurt.add(m.id);
  for (const [id, hp] of allyHp) {
    const m = allies().find((a) => a.id === id);
    if (!m || m.hp < hp) alliesHurt.add(id);
    if (m) allyHp.set(id, m.hp);
  }
}
check('allies and the garrison fight: both sides take hurt', alliesHurt.size > 0 && guardsHurt.size >= 2, `allies hurt ${alliesHurt.size} (${allies().length} of ${allyN0} standing), guards hurt ${guardsHurt.size}`);
check('…and fighters fall (or kneel)', Object.keys(siege.SG().fallen).length > 0 || allies().length < allyN0, `${Object.keys(siege.SG().fallen).length} posts fallen, ${allyN0 - allies().length} allies down`);
check('still within the cap, with reinforcements coming up', siege.soldiers() <= siege.SIEGE.total);
// a Peaceful player near the fighting: guards hit gently
S().peaceful = true;
const guard = S().mobs.find((m) => m.type === 'guard' && !m.yielded);
P().hp = 20; P().hurtT = 0;   // (just hit in the fight above: a moment of no further hurt)
d.harmPlayer(S().player, 3, guard);
const gentle = 20 - P().hp;
S().peaceful = false; P().hp = 20; P().hurtT = 0;
d.harmPlayer(S().player, 3, guard);
const full = 20 - P().hp;
check('a Peaceful player takes a gentle hit from a guard (a quarter), a Survival one the whole', gentle > 0 && gentle <= 1 && full >= 2, `${gentle} and ${full}`);
check('guards aren’t night monsters: they still fight a Peaceful player in the siege', !!guard && siege.enemiesOf(guard, MOBS.guard).includes(S().player));

// the keep: the Regent wakes, cracks the seal half beaten, the young Cragmaw climbs out
// (five blocks from the throne, toward the keep's middle: inside the keep whichever way it faces)
function inKeep(e) {
  const mx = (e.keep.x0 + e.keep.x1) / 2, mz = (e.keep.z0 + e.keep.z1) / 2, dx = mx - e.throne[0], dz = mz - e.throne[2];
  const [sx, sz] = Math.abs(dx) > Math.abs(dz) ? [Math.sign(dx) * 5, 0] : [0, Math.sign(dz) * 5];
  return [e.throne[0] + sx, e.throne[1] + 1, e.throne[2] + sz];
}
go(...inKeep(e));
for (let i = 0; i < 8 && !S().mobs.some((m) => m.type === 'regent'); i++) run(g, 0.5);
const regent = S().mobs.find((m) => m.type === 'regent');
P().hp = 20;
check('the Ashen Regent rises in the keep, with a boss bar', !!regent && S().boss?.name === 'The Ashen Regent');
for (let i = 0; i < 30 && regent.hp > MOBS.regent.hp * 0.45; i++) { d.hitMob(regent, 6); run(g, 0.2); P().hp = 20; }
check('half beaten, the Regent strikes the seal open', siege.SG().cracked && e.seal.every(([x, y, z]) => d.world.get(x, y, z) === 0));
for (let i = 0; i < 8 && !S().mobs.some((m) => m.type === 'youngmaw'); i++) run(g, 0.5);
const beast = S().mobs.find((m) => m.type === 'youngmaw');
check('…and a young Cragmaw bursts up from the deep', !!beast);
for (let i = 0; i < 60 && !regent.yielded; i++) { d.hitMob(regent, 6); run(g, 0.1); P().hp = 20; }
run(g, 0.5);
check('beaten, the Regent kneels rather than dies: the beast is the last fight', regent.yielded && regent.hp === 1 && S().mobs.includes(regent) && st().step === 'c6.beast');
d.hitMob(regent, 50);
check('…a kneeling Regent takes no more hits', regent.hp === 1);
for (let i = 0; i < 60 && !beast.yielded; i++) { d.hitMob(beast, 6); run(g, 0.1); P().hp = 20; }
run(g, 0.5);
check('the young Cragmaw is beaten: now the choice at the keep', beast.yielded && st().step === 'c6.seal');
for (let i = 0; i < 8 && !S().reader?.options; i++) run(g, 0.5);
const sealOpts = (S().reader?.options || []).map((o) => o.label);
check('the choice comes up for the player standing in the keep', sealOpts.length === 2 && sealOpts.some((l) => /relight/i.test(l)) && sealOpts.some((l) => /Regent/.test(l)), sealOpts.join(' / '));
const atChoice = JSON.parse(JSON.stringify(g.game.save(g.k)));
S().reader = null;

// which endings each world can reach
const step = story.currentStep();
const open = (flags, learned = []) => { const was = { f: { ...st().flags }, l: [...st().learned] }; Object.assign(st(), { flags: { ...flags }, learned: [...st().learned.filter((x) => x !== 'c4.letters'), ...learned] }); const o = story.optionsOpen(step).map(([id]) => id).sort().join(','); Object.assign(st(), { flags: was.f, learned: was.l }); return o; };
check('the endings each need what was done before', open({ shard: 'monks', deserters: 'turnedin' }) === 'quiet' && open({ shard: 'wizards', deserters: 'turnedin' }) === 'relight'
  && open({ shard: 'monks', deserters: 'spared' }, ['c4.letters']) === 'crown,quiet' && open({ shard: 'wizards', deserters: 'spared' }) === 'relight' && open({}) === 'quiet',
  [open({ shard: 'monks', deserters: 'turnedin' }), open({ shard: 'wizards', deserters: 'spared' }, ['c4.letters']), open({})].join(' | '));

// ---------------------------------------------------------------- The Crown Mended
const choose = (label) => { story.offerChoice(); const o = S().reader.options.find((x) => label.test(x.label)); o.go(); S().reader.go(); S().reader = null; };
choose(/Regent/);
check('sparing the Regent: the flag, the first epilogue book, the journal says who chose', st().flags.seal === 'crown' && has(I.book, bookN('crown1')) && story.journalChoices().some((c) => c.title === 'The Broken Seal' && c.text.startsWith('I spared the Regent')));
for (let i = 0; i < 6; i++) run(g, 1);
const blue = e.banners.filter(([x, y, z]) => d.world.get(x, y, z) === WOOL0 + 9).length, red = e.banners.filter(([x, y, z]) => d.world.get(x, y, z) === WOOL0 + 4).length;
check('Emberhold’s banners turn the Crown’s blue', blue > 0 && red === 0, `${blue} blue, ${red} red`);
const folk = S().mobs.filter((m) => m.village === e.key).map((m) => m.prof);
check('its people keep the place as a town: a quartermaster and a steward trade there', folk.includes('quartermaster') && folk.includes('steward') && d.offersOf({ prof: 'quartermaster' }).length > 0, folk.join(','));
const ismay = S().mobs.find((m) => m.prof === 'story' && m.house === 'regent');
check('Ismay Corvane, once the Regent, stays in the keep to talk to', !!ismay);
check('no garrison any more: the guards kneel and go home', !siege.garrisonUp() && S().mobs.every((m) => MOBS[m.type].side !== 'regent' || m.yielded));
story.resetTimers(); story.tickStory(1);
check('achievements: the siege won, and The Crown Mended', got.has('siege_won') && got.has('ending_crown'), [...got].join(','));
story.talkStory(fake('regent'), g.k); S().reader = null;
check('the epilogue: Ismay gives her letters, sent at last', has(I.book, bookN('crown2')) && st().step === 'ep.home');
story.talkStory(fake('wren'), g.k); S().reader = null;
check('…and home to Wren: the story is told', st().done);
const after = JSON.parse(JSON.stringify(g.game.save(g.k)));
g.game.load(after, g.k);
check('after the ending, saving and loading keeps it all', st().done && st().flags.seal === 'crown' && S().aftermath.done === 'crown' && S().aftermath.banners);

// ---------------------------------------------------------------- The Relighting
g.game.load(JSON.parse(JSON.stringify(atChoice)), g.k);
choose(/relight/i);
check('slaying the beast: the flag, the book and a reward', st().flags.seal === 'relight' && has(I.book, bookN('relight1')) && has(I.sunstone));
const [sx, , sz] = spawnPoint(seed);
const city = nearestPlace(seed, e.x, e.z, ['city'], 2600, smallSite) || nearestPlace(seed, sx, sz, ['city'], 2600, smallSite);
let lit0 = 0, lit1 = 0;
if (city) {
  go(city.x, city.floor + 1, city.z);
  loaded(city.x + 21, city.floor, city.z + 21, 20); loaded(city.x - 21, city.floor, city.z - 21, 10);
  const lamps = () => { let n = 0; for (let dx = -21; dx <= 21; dx++) for (let dz = -21; dz <= 21; dz++) for (let y = city.floor + 1; y <= city.floor + 5; y++) if (d.world.get(city.x + dx, y, city.z + dz) === B.glowcap) n++; return n; };
  lit0 = lamps();
  for (let i = 0; i < 4; i++) run(g, 1);
  d.aftermath.tick();
  lit1 = lamps();
}
check('Deephollow’s lamps are lit again as a buried city loads', !!city && S().aftermath.relit[city.key] && lit1 >= lit0 + 10, city ? `${lit0} → ${lit1} lamps` : 'no city');
check('…and a crystal trader keeps a stall there', S().mobs.some((m) => m.prof === 'crystal'));

// ---------------------------------------------------------------- The Long Quiet
g.game.load(JSON.parse(JSON.stringify(atChoice)), g.k);
st().flags.shard = 'monks';
choose(/sleep/);
loaded(...e.seal[0]);
check('singing the beast to sleep: the flag, the book, the seal closed again', st().flags.seal === 'quiet' && has(I.book, bookN('quiet1')) && (d.aftermath.tick(), e.seal.every(([x, y, z]) => d.world.get(x, y, z) === B.carving)));
const vil = nearestPlace(seed, sx, sz, ['village:plain'], 2600, smallSite);
go(vil.x, vil.y + 2, vil.z);
loaded(vil.x, vil.y, vil.z);
S().day = S().aftermath.day + 1;
for (let i = 0; i < 4; i++) { run(g, 1); d.aftermath.tick(); }
const here = S().mobs.filter((m) => m.village === vil.key).map((m) => m.prof);
let posts = 0;
for (let i = 0; i < 8; i++) { const x = Math.round(vil.x + Math.cos(i * Math.PI / 4) * 6), z = Math.round(vil.z + Math.sin(i * Math.PI / 4) * 6); for (let y = vil.y - 3; y <= vil.y + 6; y++) if (d.world.get(x, y, z) === B.lantern) posts++; }
check('the next day, a harvest festival: lanterns round the well, a festival trader and a visiting monk', here.includes('festival') && here.includes('monk') && posts >= 3, `${here.join(',')}; ${posts} lanterns`);
S().day += 1;
for (let i = 0; i < 2; i++) { run(g, 1); d.aftermath.tick(); }
check('…for a day: the visitors go home after', !S().mobs.some((m) => m.prof === 'festival' || m.prof === 'monk'));

// ---------------------------------------------------------------- losing, and trying again
g.game.load(JSON.parse(JSON.stringify(mid)), g.k);
go(camp.wake[0], camp.wake[1] + 1, camp.wake[2]);
loaded(...camp.bell);
d.interact({ id: B.bell, x: camp.bell[0], y: camp.bell[1], z: camp.bell[2] }, g.k);
check('a second try at the siege', siege.SG().on);
// a save in the middle of the siege goes back to the bell
const midSiege = JSON.parse(JSON.stringify(g.game.save(g.k)));
// the player falls: everyone near the fortress is down
P().hp = 1; P().hurtT = 0; d.hurtPlayer(5, null, g.k);
check('falling in the siege', S().phase === 'dead');
d.respawn();
check('losing: the fighters go, and the story goes back to the war bell', !siege.SG().on && st().step === 'c6.bell' && !S().mobs.some((m) => MOBS[m.type].side === 'ally'));
check('…and you wake at the camp', Math.hypot(P().x - camp.wake[0] - 0.5, P().z - camp.wake[2] - 0.5) < 1.5, `${Math.round(P().x)},${Math.round(P().z)}`);
// fleeing: nobody near the fortress for a moment
d.interact({ id: B.bell, x: camp.bell[0], y: camp.bell[1], z: camp.bell[2] }, g.k);
const onAgain = siege.SG().on;
const away = Math.hypot(camp.x - e.x, camp.z - e.z), ffx = Math.round(camp.x + (camp.x - e.x) / away * 70), ffz = Math.round(camp.z + (camp.z - e.z) / away * 70);
go(ffx, 120, ffz);
loaded(ffx, 60, ffz);
for (let i = 0; i < 40 && siege.SG().on; i++) run(g, 0.25);
check('fleeing far from the fortress loses it too, and the bell can be rung again', onAgain && !siege.SG().on && st().step === 'c6.bell', `${onAgain} ${siege.SG().on} ${st().step}`);
g.game.load(midSiege, g.k);
run(g, 1);
check('a siege saved half way starts again from the bell', st().step === 'c6.bell' && !siege.SG().on);

// ---------------------------------------------------------------- playing together: a guest at the siege
const host = await startCopy(seed), guest = await startCopy(777);
const hd = host.debug, gd = guest.debug;
check('a guest joins the host’s world', await joinCopies(host, guest));
Object.assign(hd.ST, { on: true, step: 'c6.bell', flags: { shard: 'wizards', deserters: 'spared' } });
hd.story.setDirty();
const hgo = (dd, x, y, z) => Object.assign(dd.S.player, { x: x + 0.5, y, z: z + 0.5, vx: 0, vy: 0, vz: 0, fallPeak: null, hp: 20 });
hgo(hd, camp.wake[0], camp.wake[1] + 1, camp.wake[2]); hgo(gd, camp.wake[0] + 1, camp.wake[1] + 1, camp.wake[2]);
check('the guest gets the story’s step', await until(host, guest, () => gd.ST.step === 'c6.bell' && hd.world.get(...camp.bell) >= 0 && gd.world.get(...camp.bell) >= 0, 20), gd.ST.step);
gd.interact({ id: B.bell, x: camp.bell[0], y: camp.bell[1], z: camp.bell[2] }, guest.k);
check('a guest rings the bell: the host starts the siege round them', await until(host, guest, () => hd.siege.SG().on, 4) && hd.S.mobs.filter((m) => MOBS[m.type].side === 'ally').some((m) => Math.hypot(m.x - gd.S.player.x, m.z - gd.S.player.z) < 10));
check('…and the guest sees the siege, and its allies', await until(host, guest, () => gd.siege.SG().on && gd.S.mobs.some((m) => m.type === 'ally'), 4));
// the guest walks into the keep: the Regent's bar shows on the guest too
hgo(gd, ...inKeep(e)); hgo(hd, e.gateOut[0], e.gateOut[1] + 1, e.gateOut[2]);
await until(host, guest, () => hd.world.get(...e.throne) >= 0 && hd.S.mobs.some((m) => m.type === 'regent'), 20);
const hreg = hd.S.mobs.find((m) => m.type === 'regent');
if (hreg) hreg.hp = 90;
check('the Regent wakes for a guest in the keep, and the guest sees the bar, hurt', await until(host, guest, () => gd.S.boss?.name === 'The Ashen Regent' && gd.S.boss.hp <= 90, 4), JSON.stringify(gd.S.boss));
done();
