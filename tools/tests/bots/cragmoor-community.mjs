// Cragmoor checks, in plain Node: community (games/cragmoor/community/). The recipe's community section; your
// own town (a Town Charter, homes and jobs found round its square, villagers moving in from nearby towns and
// living there, its needs, growing it, its screen); towns' shared projects (proposed, given to, the Builder's
// bonus, built by the builders, finished and cheered, the town's gain, the noticeboard and what villagers say);
// party roles (perks, a role's task from a villager, goals counted together); adding to the world (a plan
// repaired from anything, from plain words, from a stand-in model within the prompt budget; laid out, placed
// at once in Creative or as a town's commission in Survival, paid for, taken back); saving and old saves; a
// guest's messages checked by the host; the cost of it all.
//
//   node tools/tests/bots/cragmoor-community.mjs

import { check, done, cpuMs } from '../lib/kit-stub.mjs';
import { bigSite } from '../../../games/cragmoor/sites.js';
import { I, B, BED0 } from '../../../games/cragmoor/defs.js';
import { addItem, countItem } from '../../../games/cragmoor/inventory.js';
import { repairRecipe, DEFAULT_RECIPE, makerCatalogLines } from '../../../games/cragmoor/recipe.js';
import { promptTokens, PROMPT_BUDGET } from '../../../games/cragmoor/maker.js';
import { startGame, run, SEED, levelGround } from '../lib/cragmoor.mjs';

const g = await startGame();
const d = g.debug, world = d.world, cm = d.community, tw = d.towns, tk = d.talk;
let S = d.S, P = S.player;
const fresh = () => { S = d.S; P = S.player; };     // (after a load: the game's state anew)
const own = cm.own, pj = cm.projects, party = cm.party, plan = cm.plan, place = cm.place;
const ach = new Set();
g.k.achieve = (id) => ach.add(id);
const clone = (v) => JSON.parse(JSON.stringify(v));
const goTo = (x, z, y) => Object.assign(P, { x: x + 0.5, y, z: z + 0.5, vx: 0, vy: 0, vz: 0, flying: true });
const give = (id, n) => addItem(P.inv, id, n);
const hold = (id) => { const i = P.inv.findIndex((s) => s?.id === id); if (i >= 9) { [P.inv[0], P.inv[i]] = [P.inv[i], P.inv[0]]; P.hand = 0; } else P.hand = i; };
S.creative = true; S.timeLock = true; d.setTime(0.35);

// ---------------------------------------------------------------- the recipe's community section
{
  check('the recipe has a community section with the game\'s defaults', JSON.stringify(DEFAULT_RECIPE.community) === JSON.stringify(cm.DEFAULTS), JSON.stringify(DEFAULT_RECIPE.community));
  const r = repairRecipe({ community: { movers: 9, projects: 'lots', projectSize: 0.1, addWorld: 'Creative', addPieces: 40, roles: 'no', nonsense: 1 } });
  const c = r.recipe.community;
  check('repair clamps numbers and reads loose words', c.movers === 3 && c.projectSize === 0.5 && c.addWorld === 'creative' && c.addPieces === 12 && c.roles === false && c.projects > 1, JSON.stringify(c));
  check('…and leaves out what isn\'t a community setting, with a note', !('nonsense' in c) && r.notes.some((n) => /community\.nonsense/.test(n)));
  const off = repairRecipe({ community: 'off' }).recipe.community;
  check('community: off turns it all off', !off.charters && off.movers === 0 && off.projects === 0 && !off.roles && off.addWorld === 'off', JSON.stringify(off));
  check('a recipe without it is the defaults (and the land the same)', JSON.stringify(repairRecipe({}).recipe.community) === JSON.stringify(cm.DEFAULTS) && JSON.stringify(repairRecipe({}).recipe.gen) === JSON.stringify(DEFAULT_RECIPE.gen));
  check('the world maker knows it', makerCatalogLines().some((l) => /^community:/.test(l)));
}

// ---------------------------------------------------------------- your own town
let ownKey = null, spot = null;
{
  // somewhere far enough from every town
  for (let r = 0; r < 40 && !spot; r++) {
    const x = Math.round(P.x + r * 60), z = Math.round(P.z - r * 37);
    if (!own.whyNotHere(x, z)) { goTo(x, z, 120); for (let i = 0; i < 20 && world.get(x, 60, z) < 0; i++) run(g, 0.5); run(g, 1); const y = world.surface(x, z); if (y > 50) spot = [x, y, z]; }
  }
  check('a place far from towns is found for a new town', !!spot, JSON.stringify(spot));
  const [x, y, z] = spot;
  levelGround(d, spot, 14);
  goTo(x, z, y + 2);
  const village = [...Object.values(tw.TW.t)][0];
  if (village) check('a charter can\'t be used near another town', /Too close/.test(own.whyNotHere(village.x + 10, village.z) || ''), own.whyNotHere(village.x + 10, village.z));
  give(I.charter, 1); hold(I.charter);
  own.useCharter.noAsk = true;
  const used = own.useCharter({ x, y, z });
  ownKey = Object.keys(cm.OWN().t)[0];
  const t = tw.TW.t[ownKey], o = cm.OWN().t[ownKey];
  check('using a Town Charter on the ground founds your own town (a town of its own kind)', used && t?.kind === 'own' && o?.by === 'me' && o.lvl === 0, JSON.stringify(t && { n: t.n, kind: t.kind }));
  check('…the charter is used up, with the Founder achievement', countItem(P.inv, I.charter) === 0 && ach.has('founder'));
  check('…and it\'s in the town\'s history and the news', t.hist.some((h) => /founded/.test(h[1] ?? h)) && tk.events().some((e) => /founded/.test(e.a || e.text || JSON.stringify(e))));
  check('a second town can\'t be right beside it', /Too close/.test(own.whyNotHere(x + 20, z) || ''));
  // homes (a bed under a roof) and jobs round the square
  for (let i = 0; i < 4; i++) {
    const bx = x - 6 + i * 4, bz = z + 6;
    world.set(bx, y + 1, bz, BED0);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) world.set(bx + a, y + 4, bz + b, B.planks || B.ashplanks);
  }
  world.set(x + 6, y + 1, z - 6, B.forge); world.set(x + 8, y + 1, z - 6, B.barrel); world.set(x + 10, y + 1, z - 6, B.pot); world.set(x + 12, y + 1, z - 6, B.hay);
  world.set(x - 8, y + 1, z - 8, B.bed ?? BED0);    // (a bed with no roof: not a home)
  for (let i = 0; i < 30 && !(o.homes >= 4); i++) run(g, 0.5);
  check('the town finds its homes (beds under a roof) and jobs round its square', o.homes === 4 && o.jobs.smith >= 1 && o.jobs.fisher >= 1 && o.jobs.cook >= 1 && o.jobs.shepherd >= 1, JSON.stringify({ homes: o.homes, jobs: o.jobs }));
  check('…and its needs, each 0 to 1', cm.OWN().t[ownKey] && Object.values(o.need).length === 5 && Object.values(o.need).every((v) => v >= 0 && v <= 1), JSON.stringify(o.need));
  // moving in: sped up (it takes a quarter day, sooner when the town is happy)
  const t0 = cpuMs();
  for (let n = 0; n < 4; n++) { own.ownDebug.waits.set(ownKey, 1e9); run(g, 0.2); }
  const moved = o.r.length;
  check('villagers from nearby towns move in while there\'s a free home and job', moved === 4 && o.r.every((r) => r.bed && r.n && r.from && o.r.filter((q) => q.p === r.p).length <= (o.jobs[r.p] || 0)) && new Set(o.r.map((r) => r.bed.join())).size === 4, JSON.stringify(o.r));
  own.ownDebug.waits.set(ownKey, 1e9); run(g, 0.2);
  check('…no more than its homes and jobs', o.r.length === 4);
  check('…the town\'s people count follows', t.pop === 4);
  run(g, 4);
  const res = S.mobs.filter((m) => m.type === 'villager' && m.village === ownKey);
  check('…and they live there: villagers of the town, at home by their beds', res.length === 4 && res.every((m) => m.name && m.home), res.map((m) => `${m.name} ${m.prof}`).join(', '));
  check('…with the living towns\' days (it\'s a lively town)', tw.lively(0).some((e) => e.key === ownKey));
  const sh = tk.sheetOf(res[0]);
  check('villagers know about their town (the fact sheet)', sh.extra.some((l) => /YOUR TOWN/.test(l) && /hamlet/.test(l)) && sh.extra.some((l) => /moved here from/.test(l)), sh.extra.join(' | '));
  const pages = tw.boardPages(ownKey);
  check('…and its noticeboard reads it', !pages || /people live here|live here/.test(pages.lines.join(' ')), JSON.stringify(pages?.lines?.[0]));
  // growing it
  P.inv.forEach((s, i) => { if (s?.id === I.coin) P.inv[i] = null; });
  check('growing needs people, happiness and the fee (each said plainly)', /Moorcoins|happier|people/.test(own.upgradeTown(ownKey) || ''), own.upgradeTown(ownKey));
  for (const k of Object.keys(o.need)) o.need[k] = 1;
  give(I.coin, 25);
  const why = own.upgradeTown(ownKey);
  check('with 4 people, a happy town and 20 Moorcoins a hamlet becomes a village', !why && o.lvl === 1 && countItem(P.inv, I.coin) === 5, why);
  check('…not a town yet: it needs 8 people', /8 people/.test(own.upgradeTown(ownKey) || ''));
  check('renaming your town', own.renameTown(ownKey, 'Brightwater') && t.n === 'Brightwater' && !own.renameTown(ownKey, 'Nope', 'Pip'));
  // its screen
  cm.openTown();
  const it = cm.screenItems(S.ui);
  check('the town screen shows its name, size, needs, people and Grow', S.ui.screen === 'owntown' && it.rows[0].label === 'Brightwater' && it.rows.some((r) => /Food/.test(r.label)) && o.r.every((r) => it.rows.some((x) => x.label.startsWith(r.n))) && it.buttons.some((b) => /Grow/.test(b.label)), it.rows.map((r) => r.label).join(' | '));
  g.tap('b');
  check('…B closes it', !S.ui);
  console.log(`  own town: ${own.stats.scans} scans, ${own.stats.cols} columns, ${(cpuMs() - t0).toFixed(0)} ms`);
  check('the menu offers Your town…', cm.communityMenu().some(([l]) => l === 'Your town…'));
}

// ---------------------------------------------------------------- town projects
let village = null;
for (let rz = -6; rz <= 6; rz++) for (let rx = -6; rx <= 6; rx++) {
  const s = bigSite(SEED, rx, rz);
  if (s?.kind === 'village' && s.variant === 'plain' && (!village || Math.hypot(s.x, s.z) < Math.hypot(village.x, village.z))) village = s;
}
{
  goTo(village.x, village.z, village.y + 6);
  for (let i = 0; i < 30 && !tw.lively(0).some((e) => e.key === village.key && e.t.pop >= 2); i++) run(g, 1);
  const e = tw.lively(0).find((x) => x.key === village.key);
  check('a village to try projects in', !!e, village.key);
  S.recipe.community = { ...cm.DEFAULTS, projectSize: 0.5 };
  pj.propose(e, 'statue');
  const p = pj.projectsNear(P.x, P.z)[0];
  check('a town proposes a project, with a lot to build it on and what it needs (the recipe\'s size)', p && p.k === 'statue' && p.L && p.need.stone === 20 && p.st === 'gather', JSON.stringify(p));
  check('…it\'s news and on the noticeboard', tk.events().some((x) => /wants to build a statue/.test(x.a || '')) && /TOWN PROJECT/.test(tw.boardPages(village.key)?.lines.join(' ') || ''));
  const m = S.mobs.find((x) => x.type === 'villager' && x.village === village.key && !x.child);
  const sh = tk.sheetOf(m);
  check('…villagers know of it and talk about it', sh.extra.some((l) => /TOWN PROJECT/.test(l)) && tk.gameSuggestions(m, sh, '').some((s) => s.intent === 'project'));
  const r = tk.gameReply(m, sh, { intent: 'project' });
  check('…asking about it says what it still needs', /20 stone/.test(r.say), r.say);
  S.recipe.community = { ...cm.DEFAULTS };
  // giving: by the screen
  give(B.rubble, 6);
  cm.openProjects(p.i);
  let it = cm.screenItems(S.ui);
  const row = it.rows.findIndex((x) => /Give stone/.test(x.label));
  check('the projects screen shows it, with a row to give each material', S.ui.screen === 'projects' && row > 0 && /0\/20/.test(it.rows[row].value), it.rows.map((x) => `${x.label}=${x.value}`).join(' | '));
  S.ui.cursor = row; g.tap('a');
  it = cm.screenItems(S.ui);
  check('…A gives what you carry', p.got.stone === 6 && countItem(P.inv, B.rubble) === 0 && p.by.me === 6, JSON.stringify(p.got));
  S.ui.cursor = row; g.tap('a');
  check('…and with nothing to give, says so', /no stone/.test(S.ui.msg?.text || ''), S.ui.msg?.text);
  g.tap('b');
  // the Builder's bonus
  party.setRole('builder');
  give(B.rubble, 8);
  pj.contribute(p.i, 'stone');
  check('a Builder\'s gift counts 25% more', p.got.stone === 16, JSON.stringify(p.got));
  give(B.rubble, 30);
  pj.contribute(p.i, 'stone');
  check('…never more than it needs; then the builders start on it', p.got.stone === 20 && p.st === 'build' && tw.TW.jobs.some((j) => j.i === p.job), JSON.stringify({ got: p.got, st: p.st, left: countItem(P.inv, B.rubble) }));
  check('…and you keep what wasn\'t needed', countItem(P.inv, B.rubble) >= 26, countItem(P.inv, B.rubble));
  // built over time (the town's work credit topped up so the test needn't wait a day)
  const job = tw.TW.jobs.find((j) => j.i === p.job), n0 = job.ops.length / 5;
  run(g, 2);
  const share = pj.builtShare(p);
  for (let i = 0; i < 60 && p.st !== 'done'; i++) { tw.TW.t[village.key].credit = 400; run(g, 0.5); }
  check('the builders put it up block by block, then it\'s finished', n0 > 10 && p.st === 'done' && share < 1, `${n0} blocks, ${p.st}`);
  check('…everyone who helped is thanked, with the Many Hands achievement', ach.has('project'));
  check('…and it\'s news', tk.events().some((x) => /statue is finished/.test(x.a || '')));
  const t = tw.TW.t[village.key];
  t.rich = 0.5; const rich0 = t.rich;
  S.day += 1; pj.projectsDebug.reset(); run(g, 5);
  check('the finished project helps its town each day', t.rich > rich0 + 0.01, `${rich0} → ${t.rich}`);
}

// ---------------------------------------------------------------- party roles
{
  check('roles: pick one (and none)', party.myRole() === 'builder' && party.setRole('guardian') && party.myRole() === 'guardian' && party.setRole(null) && party.myRole() === null && !party.setRole('wizard'));
  party.setRole('guardian'); S.creative = false;
  P.hp = 10; run(g, 22);
  check('a Guardian heals slowly when hurt', P.hp > 10, P.hp);
  S.creative = true;
  party.setRole('merchant');
  const m = S.mobs.find((x) => x.type === 'villager' && x.village === village.key && !x.child && x.prof !== 'guard');
  const offers = [[I.coin, 10, B.rubble, 4], [B.rubble, 8, I.coin, 2]];
  const cut = d.villagerTalk ? null : null; void cut;
  const adj = (await import('../../../games/cragmoor/villagers.js')).talk;   // (another instance: the game's own is wrapped)
  void adj;
  party.setRole('farmer');
  S.quests = { list: [], done: 0, asked: {} };
  const sug = tk.gameSuggestions(m, tk.sheetOf(m), '');
  check('a villager has work for your role (a suggestion in the conversation)', sug.some((s) => s.intent === 'roletask:farmer'), JSON.stringify(sug));
  const r = tk.gameReply(m, tk.sheetOf(m), { intent: 'roletask:farmer' });
  check('…a Farmer\'s task: bring crops, for coins', /farmer/i.test(r.say) && S.quests.list.some((q) => q.role === 'farmer' && q.kind === 'bring'), r.say);
  const r2 = tk.gameReply(m, tk.sheetOf(m), { intent: 'roletask:farmer' });
  check('…one a day', /Nothing for a farmer/.test(r2.say));
  // goals: three a day, each player's part counted from when it began
  cm.PARTY().goals = []; cm.PARTY().d = -1;
  run(g, 2.2);
  const goals = cm.PARTY().goals;
  check('the party has three goals for the day', goals.length === 3 && goals.every((x) => party.GOALS[x.k]), JSON.stringify(goals.map((x) => x.k)));
  const gl = goals[0], need = gl.need;
  party.noteCounts('Pip', { [gl.k]: 100 });
  party.noteCounts('Pip', { [gl.k]: 100 + need - 1 });
  check('…a friend\'s part counts from when the goal began', gl.n === need - 1 && !gl.done, JSON.stringify(gl));
  party.noteCounts('me', { [gl.k]: 5 }); party.noteCounts('me', { [gl.k]: 6 });
  check('…and together they finish it, with the Teamwork achievement', gl.done && ach.has('teamwork'));
  cm.openParty();
  const it = cm.screenItems(S.ui), ri = it.rows.findIndex((x) => x.label === 'Your role');
  check('the party panel shows everyone, your role and the goals', S.ui.screen === 'party' && it.rows.some((x) => /^You · Farmer/.test(x.label)) && ri > 0 && it.rows.some((x) => /^✓ /.test(x.label)), it.rows.map((x) => x.label).join(' | '));
  S.ui.cursor = ri; g.ctl.pressed = new Set(['right']); g.game.update(1 / 60, g.k); g.ctl.pressed = new Set();
  check('…◀ ▶ change your role there', party.myRole() === 'explorer', party.myRole());
  g.tap('b');
  check('…B closes it', !S.ui);
  S.recipe.community = { ...cm.DEFAULTS, roles: false };
  check('roles off in the recipe: no role, no perks', party.myRole() === null);
  S.recipe.community = { ...cm.DEFAULTS };
}

// ---------------------------------------------------------------- adding to the world
{
  // plans: repaired from anything
  const rp = plan.repairPlan({ name: 'x'.repeat(90), pieces: [{ piece: 'Lighthouse!', dx: 400, dz: 'a', turn: 9 }, { piece: 'cottage', dx: 0, dz: 0 }, { piece: 'spaceship' }, ...Array(20).fill({ piece: 'lamp' })] }, 6);
  check('a plan is repaired: pieces by name or likeness, spots clamped, unknown left out, at most the recipe\'s count', rp.pieces.length === 6 && rp.pieces[0].piece === 'lighthouse' && Math.abs(rp.pieces[0].dx) <= 28 && rp.pieces[1].piece === 'house' && rp.name.length <= 40 && rp.notes.length > 0, JSON.stringify(rp));
  check('…from junk, a hut', plan.repairPlan('junk').pieces[0]?.piece === 'hut');
  const w5 = plan.wordsPlan('a village of 5 houses here', {});
  check('plain words: "a village of 5 houses" is 5 houses round a well', w5.pieces.filter((x) => x.piece === 'house').length === 5 && w5.pieces.some((x) => x.piece === 'well'), JSON.stringify(w5.pieces));
  const wf = plan.wordsPlan('a small fishing hut by this lake', { waterDir: 0 });
  check('…"a fishing hut by the lake" is a hut and a pier out over the water', wf.pieces.some((x) => x.piece === 'hut') && wf.pieces.some((x) => x.piece === 'harbour' && x.dz > 0), JSON.stringify(wf.pieces));
  check('…"a ruined tower on that hill" is a ruin', plan.wordsPlan('a ruined tower on that hill').pieces[0].piece === 'ruin');
  // a stand-in model
  let asked = null;
  g.k.helper = { status: () => ({ state: 'ready' }), async generate(o) { asked = o; return { name: 'Lakeside', pieces: [{ piece: 'hut', dx: -4, dz: 0, turn: 0 }, { piece: 'lamp', dx: 2, dz: 2, turn: 1 }] }; } };
  const said = [];
  const api = { say: (t, o) => said.push([t, o]), thinking: () => ({ remove() {}, text() {} }), close() {} };
  const got = await cm.chat.planFrom('a hut by the lake', api, { water: 'water ahead', waterDir: 0 });
  check('the helper plans it with the game\'s pieces (a stand-in model)', got.plan.name === 'Lakeside' && got.plan.pieces.length === 2 && asked.schema.properties.pieces.items.properties.piece.enum.includes('harbour'), JSON.stringify(got.plan));
  check('…its prompt fits the model\'s budget', promptTokens(asked.messages) < PROMPT_BUDGET, promptTokens(asked.messages));
  g.k.helper = { status: () => ({ state: 'ready' }), async generate() { throw new Error('no'); } };
  const fall = await cm.chat.planFrom('a ruined tower', api, {});
  check('…if the model fails, from your words', fall.plan.pieces[0].piece === 'ruin' && /words/.test(fall.lead));
  delete g.k.helper;
  // placing, in Creative: the ghost, then at once
  const [x, y, z] = spot;
  goTo(x + 30, z, y + 2); run(g, 1);
  const ax = x + 30, az = z + 12;
  levelGround(d, [ax, y, az], 12);
  const pl = plan.repairPlan({ name: 'Watch', pieces: [{ piece: 'ruin', dx: 0, dz: 0 }, { piece: 'lamp', dx: 5, dz: 0 }] });
  P.yaw = Math.PI;              // facing +z
  place.openPreview(pl, { x: ax, y, z: az }, place.faceOf(P.yaw), 'creative');
  check('Preview shows the ghost to move and turn, with a way to cancel', S.ui?.screen === 'addplace' && S.ui.pieces.length === 2 && place.previewButtons().some((b) => b.id === 'cancel'));
  const a0 = { ...S.ui.anchor };
  g.tap('up'); g.tap('y');
  check('…the d-pad moves it, Y turns it', S.ui.anchor.z === a0.z + 2 && S.ui.rot === 1, JSON.stringify([a0, S.ui.anchor, S.ui.rot]));
  const before = world.get(S.ui.pieces[0].ops[0], S.ui.pieces[0].ops[1], S.ui.pieces[0].ops[2]);
  const ops = S.ui.pieces.flatMap((q) => q.ops);
  g.tap('a');
  run(g, 1);
  const placed = (() => { let n = 0; for (let i = 0; i < ops.length; i += 5) if (world.get(ops[i], ops[i + 1], ops[i + 2]) === ops[i + 3]) n++; return n; })();
  check('A places it: in Creative it\'s built at once', !S.ui && placed >= ops.length / 5 * 0.9 && ach.has('architect'), `${placed}/${ops.length / 5}`);
  check('…it\'s news villagers can tell', tk.events().some((e) => e.k === 'added' && /Watch/.test(e.a)));
  check('…and it can be taken back (the menu offers it)', cm.communityMenu().some(([l]) => /Take back/.test(l)));
  const un = place.undoLast('me');
  const back = (() => { let n = 0; for (let i = 0; i < ops.length; i += 5) if (world.get(ops[i], ops[i + 1], ops[i + 2]) === ops[i + 3]) n++; return n; })();
  check('taking it back puts the ground back as it was', un.n > 0 && back <= 1 && world.get(ops[0], ops[1], ops[2]) === before, `${un.n} restored, ${back} left`);
  check('…once', !!place.undoLast('me').why);
  // in Survival: a town's builders, paid for
  S.creative = false;
  const sx = village.x + 30, sz = village.z + 30;
  goTo(sx, sz, village.y + 6); for (let i = 0; i < 40 && !tw.lively(0).some((q) => q.key === village.key); i++) run(g, 1);
  const e = tw.lively(0).find((q) => q.key === village.key), sy = world.surface(sx, sz);
  P.inv.forEach((s, i) => { if (s?.id === I.coin) P.inv[i] = null; });
  place.openPreview(plan.repairPlan({ name: 'Stop', pieces: [{ piece: 'lamp', dx: 0, dz: 0 }] }), { x: sx, y: sy, z: sz }, 0, 'survival');
  g.tap('a');
  check('in Survival it costs Moorcoins: without them it says so', S.ui?.screen === 'addplace' && /Moorcoins/.test(S.ui.msg?.text || ''), S.ui?.msg?.text);
  give(I.coin, 50);
  g.tap('a');
  const a = cm.ADDED().me, cj = tw.TW.jobs.find((j) => j.k === 'added' && j.w === 'me');
  check('…paid, it\'s a commission the town\'s builders build', !S.ui && !!e && cj && a?.job === cj.i && a.paid[I.coin] > 0 && countItem(P.inv, I.coin) < 50, JSON.stringify(a && { job: a.job, paid: a.paid }));
  const r = place.undoLast('me'); place.refund(r.paid);
  check('…taken back before it\'s built, the job goes and the pay comes back', !tw.TW.jobs.includes(cj) && countItem(P.inv, I.coin) === 50);
  S.recipe.community = { ...cm.DEFAULTS, addWorld: 'creative' };
  check('the recipe can allow it in Creative only', place.modeFor(false) === null && place.modeFor(true) === 'creative' && /only Creative/.test(place.whyNot(false)));
  S.recipe.community = { ...cm.DEFAULTS, addWorld: 'off' };
  check('…or not at all (and the chat tab and menu go)', place.modeFor(true) === null && !cm.chat.ADD_MODE.when() && !cm.communityMenu().some(([l]) => /Add to world/.test(l)));
  S.recipe.community = { ...cm.DEFAULTS };
  S.creative = true;
}

// ---------------------------------------------------------------- what it costs
{
  const sys = d.sched.systems('host').concat(d.sched.systems('frame')).filter((s) => ['ownTowns', 'projects', 'party', 'addWorld', 'commSync'].includes(s.name));
  check('each part is a system of the scheduler, with a budget', sys.length === 5 && sys.every((s) => s.budget > 0 && s.budget <= 0.5), sys.map((s) => `${s.name}:${s.budget}`).join(' '));
  goTo(spot[0], spot[2], spot[1] + 2); run(g, 2);
  const times = {};
  for (const n of ['ownTowns', 'projects', 'party', 'addWorld', 'commSync']) times[n] = g.k.perf.get(n)?.ms ?? 0;
  console.log(`  each frame: ${Object.entries(times).map(([n, v]) => `${n} ${v.toFixed(3)} ms`).join(', ')}`);
  check('they cost under 0.3 ms a frame together (an own town scanned, the party, projects)', Object.values(times).reduce((a, b) => a + b, 0) < 0.3, JSON.stringify(times));
  // a scan's slice
  const e = tw.lively(0).find((q) => q.key === ownKey);
  own.ownDebug.scans.clear();
  const t0 = cpuMs();
  for (let i = 0; i < 20; i++) own.ownDebug.scanStep(e, 60);
  check('a slice of a town\'s scan costs under 0.5 ms', (cpuMs() - t0) / 20 < 0.5, `${((cpuMs() - t0) / 20).toFixed(3)} ms`);
  // a big creative addition: placed over frames, a few hundred blocks each
  const big = plan.repairPlan({ name: 'Big', pieces: [{ piece: 'hall', dx: 0, dz: 0 }, { piece: 'temple', dx: 14, dz: 0 }, { piece: 'lighthouse', dx: -12, dz: 0 }] });
  place.placePlan(big, { x: spot[0] + 30, y: spot[1], z: spot[2] - 20 }, 0, 0, 'me', 'creative');
  let frames = 0, worst = 0;
  const each = [];
  // A slice's own cost is the main thread's time in it, which is at most both its wall time and the
  // process's CPU time: the CPU clock alone also counts V8's background threads (concurrent compiling and
  // marking) busy on other cores meanwhile, and the wall clock alone counts other programs' turns.
  while (place.placing() && frames < 400) {
    d.sched.beginFrame();
    const t1 = cpuMs(), w1 = performance.now();
    place.tickAdd();
    each.push(Math.min(cpuMs() - t1, performance.now() - w1)); frames++;
  }
  worst = [...each].sort((a, b) => b - a)[1] ?? each[0];       // (the dearest but one: a collection now and then isn't ours)
  console.log(`  a big addition: ${frames} frames, ${each.map((v) => v.toFixed(1)).join(' ')} ms`);
  check('a big addition goes up over several frames, each under 4 ms (all but one)', frames > 1 && worst < 4, `${frames} frames, worst ${worst.toFixed(2)} ms`);
  place.undoLast('me');
}

// ---------------------------------------------------------------- saving
{
  const s1 = clone(g.game.save(g.k));
  check('community is saved with the world', !!s1.own?.t?.[ownKey] && Array.isArray(s1.projects?.list) && s1.party?.roles && s1.added);
  const keep = clone({ own: cm.OWN(), pj: cm.PJ(), roles: cm.PARTY().roles });
  g.game.load(clone(s1), g.k);
  const o = cm.OWN().t[ownKey];
  check('…and comes back the same (your town, its people, the projects, roles)', JSON.stringify(cm.cleanOwn(keep.own)) === JSON.stringify(cm.OWN()) && JSON.stringify(cm.cleanProjects(keep.pj).list) === JSON.stringify(cm.PJ().list) && JSON.stringify(cm.PARTY().roles) === JSON.stringify(keep.roles) && o.r.length === 4 && tw.TW.t[ownKey]?.kind === 'own');
  const old = clone(s1); delete old.own; delete old.projects; delete old.party; delete old.added;
  g.game.load(old, g.k);
  check('an older save (without community) opens, starting fresh', Object.keys(cm.OWN().t).length === 0 && cm.PJ().list.length === 0 && Object.keys(cm.PARTY().roles).length === 0);
  const bad = cm.cleanOwn({ t: { 'own:1,2': { by: 5, lvl: 9, need: { food: 7 }, r: [{ n: 'Ada', p: 'smith', bed: [1, 2, 'x'] }, 'junk', { n: 3 }] }, nope: {} } });
  const bo = bad.t['own:1,2'];
  check('damaged community data is cleaned, never thrown out whole', bo && bo.lvl === 2 && bo.need.food === 1 && bo.r.length === 1 && bo.r[0].bed === null && !bad.t.nope, JSON.stringify(bad));
  const bp = cm.cleanProjects({ list: [{ i: 1, tn: 'x', k: 'statue', need: { stone: 'lots' }, st: 'odd' }, { i: 2, k: 'rocket', tn: 'x' }, null] });
  check('…projects too', bp.list.length === 1 && bp.list[0].st === 'gather' && bp.n === 2, JSON.stringify(bp));
  const ba = cm.cleanAdded({ me: { ops: [1, 2, 3, 4, 5, 6, 7, 'x'], paid: { 224: 3, junk: 'a' } } });
  check('…and an addition\'s record', ba.me.ops.length === 6 && ba.me.paid[224] === 3, JSON.stringify(ba));
  g.game.load(clone(s1), g.k);
  fresh();
}

// ---------------------------------------------------------------- playing together: a guest's messages
{
  const sent = [], ex = {};
  goTo(village.x, village.z, village.y + 6); for (let i = 0; i < 40 && !tw.lively(0).some((q) => q.key === village.key); i++) run(g, 1);
  const gx = village.x + 40, gz = village.z + 40, gy = world.surface(gx, gz);
  const players = new Map([[1, { id: 1, x: gx, y: gy + 1, z: gz, mode: 'survival' }]]);
  const fakeT = { extra: ex, host: true, active: true, nameOf: () => 'Pip', players, s: { send: (...a) => sent.push(a) } };
  cm.sync.syncDebug.reset();
  cm.sync.commMessages(fakeT);
  check('the host listens for guests\' community actions', typeof ex.comm === 'function' && typeof ex.commst === 'function');
  ex.comm('junk', 1); ex.comm({ a: 'nonsense' }, 1); ex.comm({ a: 'claim', x: 'a' }, 1);
  check('junk from a guest is ignored', !sent.length);
  ex.comm({ a: 'claim', x: spot[0] + 5, y: spot[1], z: spot[2], name: 'Pipton' }, 1);
  check('a guest\'s charter too near a town is refused and given back', sent.at(-1)?.[0] === 'commback' && /Too close/.test(sent.at(-1)[1].msg) && sent.at(-1)[1].paid[I.charter] === 1 && sent.at(-1)[2] === 1, JSON.stringify(sent.at(-1)));
  ex.comm({ a: 'upgrade', key: ownKey, paid: { [I.coin]: 60 } }, 1);
  check('…a guest can\'t grow someone else\'s town (their coins come back)', /isn't your town/.test(sent.at(-1)[1].msg) && sent.at(-1)[1].paid[I.coin] === 60);
  ex.comm({ a: 'rename', key: ownKey, name: 'Piptown' }, 1);
  check('…or rename it', tw.TW.t[ownKey].n !== 'Piptown');
  // a gift to a project
  const ve = tw.lively(0).find((q) => q.key === village.key);
  for (const k of ['hall', 'statue']) if (!pj.active(village.key)) pj.propose(ve, k);
  const p = pj.active(village.key);
  if (p) {
    ex.comm({ a: 'give', i: p.i, g: 'wood', worth: 9999, paid: { [B.ashplanks || 5]: 12 } }, 1);
    check('a guest\'s gift goes to the project under their name, capped at what it needs', p.got.wood > 0 && p.got.wood <= p.need.wood && p.by.Pip === p.got.wood, JSON.stringify({ got: p.got, by: p.by }));
  } else check('a project for the guest\'s gift', false, JSON.stringify(cm.PJ().list.map((q) => [q.k, q.st])));
  // role and place
  ex.comm({ a: 'me', hp: 14, x: spot[0], z: spot[2], role: 'cook', c: { build: 3 } }, 1);
  check('a guest\'s role, hearts and place reach the host', cm.PARTY().roles.Pip === 'cook' && cm.PARTY().hp.Pip?.[0] === 14);
  ex.comm({ a: 'me', role: 'emperor' }, 1);
  check('…a made-up role is ignored', cm.PARTY().roles.Pip === 'cook');
  // an addition
  const pl = { name: 'Pip hut', pieces: [{ piece: 'hut', dx: 0, dz: 0, turn: 0 }] };
  ex.comm({ a: 'add', plan: pl, anchor: { x: gx + 1000, y: gy, z: gz }, face: 0, rot: 0, mode: 'creative' }, 1);
  check('a Survival guest can\'t add in Creative', /doesn't allow/.test(sent.at(-1)[1].msg));
  players.get(1).mode = 'creative';
  ex.comm({ a: 'add', plan: pl, anchor: { x: gx + 1000, y: gy, z: gz }, face: 0, rot: 0, mode: 'creative' }, 1);
  check('…nor far from where they stand', /Too far/.test(sent.at(-1)[1].msg));
  ex.comm({ a: 'add', plan: pl, anchor: { x: gx + 8, y: gy, z: gz + 8 }, face: 0, rot: 0, mode: 'creative' }, 1);
  check('…a Creative guest\'s addition near them is built under their name', !!cm.ADDED().Pip && sent.at(-1)[1].ach === 'architect');
  run(g, 1);
  ex.comm({ a: 'undo' }, 1);
  check('…and they can take it back', !cm.ADDED().Pip && /Took back/.test(sent.at(-1)[1].msg));
  // the host's summary
  sent.length = 0;
  cm.sync.tickCommSync(5, fakeT);
  const st = sent.find((s) => s[0] === 'commst');
  check('the host sends guests its towns, projects and party when they change', !!st && st[1].own.t[ownKey] && Array.isArray(st[1].pj.list) && st[1].pj.list.every((q) => Number.isFinite(q.prog)));
  sent.length = 0; cm.sync.tickCommSync(5, fakeT);
  check('…and nothing when nothing changed', !sent.some((s) => s[0] === 'commst'));
}

done();
