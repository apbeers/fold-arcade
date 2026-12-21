// Cragmoor checks, in plain Node: walking, mining, placing, survival, creatures, world rules, saving, touch menus.
// Shared helpers: tools/tests/lib/cragmoor.mjs. All Cragmoor bots: tools/tests/run.sh cragmoor
//
//   node tools/tests/bots/cragmoor-play.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { GROW_UP, MOBS, damageMob, packAnimals, unpackAnimals } from '../../../games/cragmoor/mobs.js';
import { generateChunk, column } from '../../../games/cragmoor/gen.js';
import { meshChunk, buildRegion, computeLight } from '../../../games/cragmoor/mesh.js';
import { B, I, BLOCKS, ITEMS, RECIPES, CHUNK, HEIGHT, SEA, toolId, TAGS, SOLID } from '../../../games/cragmoor/defs.js';
import { craft, countItem, recipeList, newBag, addItem } from '../../../games/cragmoor/inventory.js';
import { SEED, startGame, run, flatSpot } from '../lib/cragmoor.mjs';

{
  const g = await startGame();
  const d = g.debug, P = d.S.player;
  check('game starts and the player stands on the ground', d.S.phase === 'play' && !P.frozen && P.onGround, `at ${P.x.toFixed(1)}, ${P.y.toFixed(1)}, ${P.z.toFixed(1)}`);
  const spot = flatSpot(d);
  check('found flat ground to test on', !!spot);
  run(g, 0.5);
  const y0 = P.y;
  run(g, 2);
  check('standing still stays put', Math.abs(P.y - y0) < 0.01 && P.onGround);

  // walk
  const x0 = P.x, z0 = P.z;
  g.ctl.y = -1;
  run(g, 3);
  g.ctl.y = 0;
  run(g, 0.5);
  const walked = Math.hypot(P.x - x0, P.z - z0);
  check('walking forward covers ground (auto jump over steps)', walked > 8 && Number.isFinite(P.y), `${walked.toFixed(1)} blocks in 3 s`);

  // mine: look straight down and hold B
  flatSpot(d);
  run(g, 0.3);
  P.pitch = -Math.PI / 2 + 0.01;
  const bx = Math.floor(P.x), by = Math.floor(P.y) - 1, bz = Math.floor(P.z);
  const below = d.world.get(bx, by, bz);
  d.give(toolId('shovel', 1), 1);
  P.hand = P.inv.findIndex((s) => s && s.id === toolId('shovel', 1));
  g.ctl.held = new Set(['b']);
  let secs = 0;
  while (d.world.get(bx, by, bz) === below && secs < 5) { run(g, 0.1); secs += 0.1; }
  g.ctl.held = new Set();
  run(g, 1);                                   // it pops out as a little block, and you pick it up
  const dirtId = BLOCKS[below].drop;
  check('holding B digs the block underfoot, and it goes in the bag', d.world.get(bx, by, bz) !== below && countItem(P.inv, dirtId) > 0, `${BLOCKS[below].name} in ${secs.toFixed(1)} s`);
  run(g, 1);

  // place: look at the ground ahead and press X with planks
  flatSpot(d);
  run(g, 0.3);
  d.give(B.ashplanks, 10);
  P.hand = P.inv.findIndex((s) => s && s.id === B.ashplanks);
  P.yaw = 0; P.pitch = -0.7;
  const before = countItem(P.inv, B.ashplanks);
  g.tap('x');
  run(g, 0.1);
  const placed = d.S.stats.placed;
  check('X places the held block', placed === 1 && countItem(P.inv, B.ashplanks) === before - 1);

  // fall damage
  flatSpot(d);
  P.y += 12; P.vy = 0; P.fallPeak = null; P.hp = 20;
  run(g, 3);
  check('a 12-block fall hurts', P.hp < 20 && P.hp > 5, `health ${P.hp} / 20`);

  // hunger: sprint for a while
  P.hp = 20; P.food = 20; P.exhaust = 0;
  g.ctl.y = -1; g.ctl.x = 0;
  const f0 = P.food;
  for (let i = 0; i < 20; i++) { run(g, 1); if (Math.abs(P.vx) + Math.abs(P.vz) < 0.5) P.yaw += 1; }
  g.ctl.y = 0;
  check('sprinting makes you hungry', P.food < f0, `food ${f0} → ${P.food}`);
  // eating
  P.food = 10;
  d.give(I.roast, 1);
  P.hand = P.inv.findIndex((s) => s && s.id === I.roast);
  g.tap('x');
  run(g, 0.5);
  check('a quick tap of X with food doesn’t eat it', P.food === 10 && countItem(P.inv, I.roast) === 1, `food ${P.food}`);
  g.ctl.pressed = new Set(['x']); g.ctl.held = new Set(['x']);
  run(g, 1 / 60); g.ctl.pressed = new Set();
  run(g, 0.8);
  const mid = P.food, munching = !!P.eating;
  g.ctl.held = new Set();
  run(g, 0.3);
  check('letting go of X halfway stops eating', mid === 10 && munching && !P.eating && P.food === 10, `food ${mid}`);
  g.ctl.pressed = new Set(['x']); g.ctl.held = new Set(['x']);
  run(g, 1 / 60); g.ctl.pressed = new Set();
  run(g, d.EAT_TIME + 0.2);
  g.ctl.held = new Set();
  check('holding X with food eats it after a moment: roast meat fills you up', P.food === 18 && countItem(P.inv, I.roast) === 0, `food ${P.food}`);
  // starving stops at one heart
  P.food = 0; P.hp = 6;
  run(g, 30);
  check('starving hurts but never kills', P.hp === 1, `health ${P.hp}`);
  P.food = 20;
  run(g, 20);
  check('a full stomach heals', P.hp > 3, `health ${P.hp}`);
}

// ---------------------------------------------------------------- creatures
{
  const g = await startGame();
  const d = g.debug, P = d.S.player;
  flatSpot(d);
  d.setTime(0.75);       // midnight
  run(g, 0.5);
  P.hp = 20;
  const m = d.spawnMob('shambler', P.x + 6, P.y, P.z);
  d.S.mobs.push(m);
  let t = 0;
  while (P.hp === 20 && t < 15) { run(g, 0.1); t += 0.1; }
  check('a Shambler comes for you at night and hits', P.hp < 20, `hit after ${t.toFixed(1)} s`);
  // fight back with an iron sword
  d.give(toolId('sword', 4), 1);
  P.hand = P.inv.findIndex((s) => s && s.id === toolId('sword', 4));
  g.ctl.held = new Set(['b']);
  t = 0;
  while (d.S.mobs.includes(m) && m.hp > 0 && t < 15) {
    P.yaw = Math.atan2(-(m.x - P.x), -(m.z - P.z));
    P.pitch = Math.atan2(m.y + 1 - (P.y + 1.62), Math.hypot(m.x - P.x, m.z - P.z));
    run(g, 0.1); t += 0.1;
    P.hp = Math.max(P.hp, 10);
  }
  g.ctl.held = new Set();
  check('an iron sword brings it down', m.hp <= 0, `in ${t.toFixed(1)} s, kills ${d.S.stats.kills}`);
  // hit an animal and keep B held: the view follows it as it runs
  d.S.mobs.length = 0;
  d.setTime(0.25);
  P.hand = P.inv.findIndex((s) => !s);                  // bare hands: it survives the first hits
  const a = d.spawnMob('tusker', P.x, P.y, P.z - 2.2);
  a.hp = 99;
  d.S.mobs.push(a);
  P.yaw = 0; P.pitch = Math.atan2(a.y + a.h * 0.55 - (P.y + 1.62), 2.2); P.attackT = 0;
  g.ctl.held = new Set(['b']);
  run(g, 0.2);
  const hitOnce = a.hp < 99;
  // it bolts sideways (pushed here, so the test doesn't depend on how it flees)
  let worst = 0;
  for (let i = 0; i < 60; i++) {
    a.x += 0.06; a.z -= 0.02; run(g, 1 / 60);
    if (i > 20) {
      const want = Math.atan2(-(a.x - P.x), -(a.z - P.z));
      worst = Math.max(worst, Math.abs(((want - P.yaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI));
    }
  }
  const lockedOn = !!P.foe;
  g.ctl.held = new Set(); run(g, 0.05);
  const yawLet = P.yaw; a.x += 2; run(g, 0.5);
  check('holding B after hitting an animal keeps facing it as it runs; letting go stops', hitOnce && lockedOn && worst < 0.12 && !P.foe && P.yaw === yawLet, `hit ${hitOnce}, worst ${worst.toFixed(3)} rad, let go: ${!P.foe}`);
  d.S.opts.track = false;
  Object.assign(a, { x: P.x, y: P.y, z: P.z - 2.2, vx: 0, vy: 0, vz: 0, hp: 99, hurtT: 0, fleeT: 0 }); P.yaw = 0; P.attackT = 0;
  P.pitch = Math.atan2(a.y + a.h * 0.55 - (P.y + 1.62), 2.2);
  g.ctl.held = new Set(['b']); run(g, 0.2);
  const hit2 = a.hp < 99, foe2 = P.foe;
  g.ctl.held = new Set();
  d.S.opts.track = true;
  check('Face what you hit: Off leaves the view alone', hit2 && !foe2, `hit ${hit2}, following ${!!foe2}`);
  // spawning
  d.S.mobs.length = 0;
  run(g, 20);
  const hostile = d.S.mobs.filter((x) => ['shambler', 'skitter', 'spitter'].includes(x.type)).length;
  check('creatures spawn in the dark', hostile > 0, `${d.S.mobs.length} creatures: ${[...new Set(d.S.mobs.map((x) => x.type))].join(', ')}`);
  // dying and waking up (clear the creatures first: one may have just hit you, and a hit
  // leaves half a second when nothing else can)
  d.S.mobs.length = 0; P.hurtT = 0;
  P.hp = 2;
  d.S.peaceful = false; d.S.creative = false;
  d.give(I.apple, 5); P.armor[0] = { id: P.armor[0]?.id ?? ITEMS.findIndex((it) => it?.armor), n: 1, dmg: 3 };
  const carried = P.inv.filter(Boolean).reduce((a, s) => a + s.n, 0) + 1;
  const fellAt = { x: P.x, y: P.y, z: P.z };
  d.hurtPlayer(5, null, g.k, { armor: false });
  check('running out of health ends in the wake-up screen', d.S.phase === 'dead');
  const lying = d.S.loose.filter((l) => l.keep);
  check('dying in Survival drops your bag and armor where you fell', P.inv.every((s) => !s) && P.armor.every((s) => !s) && lying.reduce((a, l) => a + l.n, 0) === carried && lying.every((l) => Math.hypot(l.x - fellAt.x, l.z - fellAt.z) < 4),
    `${lying.length} stacks, ${lying.reduce((a, l) => a + l.n, 0)} of ${carried} things`);
  const kept = JSON.parse(JSON.stringify(g.game.save())).loose.filter((l) => l[7]).length;
  run(g, 1.5); d.S.mobs.length = 0; g.tap('a'); run(g, 0.5);
  check('pressing A wakes you, healed', d.S.phase === 'play' && P.hp === 20);
  check('what you dropped is saved with the world and doesn’t vanish', kept === lying.length && d.S.loose.filter((l) => l.keep).length === lying.length);
  // go back for it
  for (const l of d.S.loose.filter((x) => x.keep)) { Object.assign(P, { x: l.x, y: l.y, z: l.z, vx: 0, vy: 0, vz: 0, fallPeak: null }); run(g, 0.3); }
  run(g, 1);
  const back = P.inv.filter(Boolean).reduce((a, s) => a + s.n, 0) + P.armor.filter(Boolean).length;
  check('walking over your things picks them back up', back === carried && !d.S.loose.some((l) => l.keep), `${back} of ${carried}`);
  // Peaceful keeps everything
  d.S.peaceful = true; P.hurtT = 0; P.hp = 1;
  const inv1 = JSON.stringify(P.inv);
  d.S.phase = 'play'; P.dead = false;
  { const L0 = d.S.loose.length; d.hurtPlayer(5, null, g.k, { armor: false }); void L0; }
  const stillDead = d.S.phase;
  check('in Peaceful you keep your things', stillDead === 'dead' && JSON.stringify(P.inv) === inv1 && P.inv.some(Boolean), stillDead);
  run(g, 1.5); g.tap('a'); run(g, 0.5);
  d.S.peaceful = false;
}

// ---------------------------------------------------------------- world rules
{
  const g = await startGame();
  const d = g.debug, w = d.world, P = d.S.player;
  const [x, y, z] = flatSpot(d);
  run(g, 0.3);
  // sand falls
  const sx = x + 2, sz = z + 2;
  w.set(sx, y + 1, sz, B.stone); w.set(sx, y + 2, sz, B.sand);
  w.set(sx, y + 1, sz, 0);
  check('sand falls when the block under it goes', w.get(sx, y + 1, sz) === B.sand && w.get(sx, y + 2, sz) === 0);
  // a torch on a wall drops when the wall goes
  w.set(x - 2, y + 1, z, B.stone);
  P.hand = 0; P.inv[0] = { id: B.torch, n: 4 };
  const ok = d.place({ x: x - 2, y: y + 1, z, id: B.stone, face: [1, 0, 0], hitY: 0.5 }, g.k);
  const tm = w.getMeta(x - 1, y + 1, z);
  w.set(x - 2, y + 1, z, 0);
  const torches = countItem(P.inv, B.torch) + d.S.loose.filter((l) => l.item === B.torch).reduce((a, l) => a + l.n, 0);
  check('wall torch hangs on its wall and drops when it goes', ok && tm > 0 && w.get(x - 1, y + 1, z) === 0 && torches === 4, `${torches} torches`);
  // doors
  P.inv[0] = { id: I.door, n: 1 };
  const placedDoor = d.place({ x: x + 2, y, z: z - 2, id: w.get(x + 2, y, z - 2), face: [0, 1, 0], hitY: 1 }, g.k);
  const lo = w.get(x + 2, y + 1, z - 2), hi = w.get(x + 2, y + 2, z - 2);
  d.interact({ x: x + 2, y: y + 1, z: z - 2, id: B.doorlo }, g.k);
  const open = (w.getMeta(x + 2, y + 1, z - 2) & 4) && (w.getMeta(x + 2, y + 2, z - 2) & 4);
  check('a door is two blocks tall and opens', placedDoor && lo === B.doorlo && hi === B.doorhi && !!open);
  // water flows into a hole next to it
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) w.set(x + i, y, z + 3 + j, 0);
  w.set(x - 1, y, z + 3, B.water, 0);
  run(g, 4);
  let wet = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (w.get(x + i, y, z + 3 + j) === B.water) wet++;
  check('water flows into a hole', wet >= 5, `${wet}/9 cells wet`);
  // drowning
  const [px, py, pz] = [Math.floor(P.x), Math.floor(P.y), Math.floor(P.z)];
  for (let i = 0; i < 3; i++) w.set(px, py + i, pz, B.water, 0, { quiet: true });
  w.set(px, py + 3, pz, B.stone, 0, { quiet: true });
  Object.assign(P, { x: px + 0.5, y: py, z: pz + 0.5, vx: 0, vz: 0, hp: 20 });
  run(g, 20);
  check('underwater you run out of air, then take damage', P.hp < 20 && P.air === 0, `air ${P.air}, health ${P.hp}`);
}

// ---------------------------------------------------------------- saving
{
  const g = await startGame();
  const d = g.debug, P = d.S.player;
  flatSpot(d);
  d.give(B.torch, 7);
  P.hp = 13; P.yaw = 1.25; d.S.day = 3;
  const data = JSON.parse(JSON.stringify(g.game.save(g.k)));
  const g2 = await loadGame('cragmoor');
  g2.game.init(g2.k);
  g2.game.load(data, g2.k);
  for (let i = 0; i < 20; i++) g2.game.update(1 / 60, g2.k);
  const Q = g2.debug.S.player;
  check('save and load bring back the world, player and bag', g2.debug.S.seed === SEED && Q.hp === 13 && Q.yaw === 1.25 && countItem(Q.inv, B.torch) === 7 && g2.debug.S.day === 3 && Math.abs(Q.x - P.x) < 0.01);
  let threw = false;
  try { g2.game.load({ nonsense: 1 }, g2.k); } catch { threw = true; }
  check('a broken save is refused', threw);
}

// ---------------------------------------------------------------- touching the screen
{
  const g = await startGame();
  const d = g.debug, S = d.S, P = S.player;
  // one tap at game pixel (x, y): down on one step, up on the next
  // (the bag and the other screens are a canvas on the kit's menu frame: its pointer events are in that canvas's
  // pixels, game pixels from row 56 down; the hotbar is on the game screen itself)
  const onFrame = () => g.k.menu.open && g.k.menu.page()?.custom;
  const touch = (x, y) => {
    const c = onFrame();
    if (c) {
      c.pointer({ type: 'down', x, y: y - 56 }); g.game.update(1 / 60, g.k);
      c.pointer({ type: 'up', x, y: y - 56 }); g.game.update(1 / 60, g.k);
      return;
    }
    g.ctl.ptr = { x, y, down: true, pressed: true, released: false }; g.game.update(1 / 60, g.k);
    g.ctl.ptr = { x, y, down: false, pressed: false, released: true }; g.game.update(1 / 60, g.k);
    g.ctl.ptr = null;
  };
  touch(70 + 4 * 20 + 10, 215);
  check('tapping a hotbar slot holds it', P.hand === 4, `hand ${P.hand}`);
  touch(70 + 4 * 20 + 10, 215);
  check('tapping the held slot again opens the bag', S.ui?.screen === 'bag');
  // tabs are buttons on the frame: Bag, Craft, Options, Guide
  g.game.update(1 / 60, g.k);
  check('the bag is a page on the kit\'s menu frame, with its tabs', g.k.menu.open && g.k.menu.page().cragScreen && g.k.menu.items().map((i) => i.label).join() === 'Bag,Craft,Options,Guide' && g.k.menu.canBack());
  g.k.menu.choose('Options'); g.game.update(1 / 60, g.k);
  check('tapping the Options tab opens Options on the kit\'s menu frame', !S.ui && g.k.menu.open && g.k.menu.page().title === 'Options');
  const inv0 = S.opts.invert;
  g.k.menu.choose('Invert look');
  check('picking the Invert look row changes it', S.opts.invert === !inv0);
  g.tap('b');
  check('B closes it', !g.k.menu.open);
  g.tap('y'); g.game.update(1 / 60, g.k); g.tap('r');
  check('R on the tabs reaches Options too, and A opens it', S.ui?.screen === 'craft' && (g.tap('r'), S.ui?.screen === 'options') && (g.tap('a'), g.k.menu.open && !S.ui));
  g.k.menu.close();
  g.debug.openScreen(S, 'options'); g.game.update(1 / 60, g.k); touch(160, 120);
  check('a tap on the Options tab\'s panel opens it too', !S.ui && g.k.menu.open && g.k.menu.page().title === 'Options');
  g.k.menu.close();
  touch(150, g.debug.optionY('Invert'));
  g.k.menu.choose('Bag'); g.game.update(1 / 60, g.k);
  g.k.menu.back(); g.game.update(1 / 60, g.k);
  check('✕ closes the screen', S.ui === null && !g.k.menu.open);
  g.tap('y'); g.game.update(1 / 60, g.k); g.tap('b');
  check('B closes the screen too', S.ui === null);
  g.tap('y'); g.game.update(1 / 60, g.k); touch(20, 200);
  check('tapping the game outside the screen closes it', S.ui === null);
  g.tap('y'); g.game.update(1 / 60, g.k); touch(150, 100);
  check('tapping inside the screen keeps it open', S.ui?.screen === 'bag');
  g.tap('b');
  // crafting by touch: tap the picked recipe (or the Craft button) to make it
  d.give(B.ashlog, 2);
  g.tap('select'); g.game.update(1 / 60, g.k);
  const c0 = S.stats.crafted || 0;
  touch(90, 60 + 8);                                   // row 0 is already picked: makes it
  touch(240, 177);                                     // the Craft button
  check('tapping a recipe and the Craft button craft', S.ui?.screen === 'craft' && (S.stats.crafted || 0) === c0 + 2, `crafted ${(S.stats.crafted || 0) - c0}`);
  g.tap('b');

  // dragging in the bag: an item dropped on another swaps places with it
  const drag = (x0, y0, x1, y1) => {
    const c = g.k.menu.page().custom;
    const steps = [['down', x0, y0], ['move', (x0 + x1) / 2, (y0 + y1) / 2], ['move', x1, y1], ['up', x1, y1]];
    for (const [type, x, y] of steps) { c.pointer({ type, x, y: y - 56 }); g.game.update(1 / 60, g.k); }
  };
  P.inv[9] = { id: B.stone, n: 5 }; P.inv[10] = { id: B.ashlog, n: 3 }; P.inv[11] = null; P.inv[12] = null;
  g.tap('y'); g.game.update(1 / 60, g.k);
  drag(82 + 9, 62 + 9, 82 + 19 + 9, 62 + 9);
  check('dragging an item onto another swaps them', P.inv[9]?.id === B.ashlog && P.inv[10]?.id === B.stone && S.ui?.screen === 'bag',
    `${P.inv[9]?.id} ${P.inv[10]?.id}`);
  drag(82 + 19 + 9, 62 + 9, 82 + 38 + 9, 62 + 9);
  check('dragging onto an empty slot moves it', !P.inv[10] && P.inv[11]?.id === B.stone && P.inv[11].n === 5);
  P.inv[12] = { id: B.stone, n: 2 };
  drag(82 + 57 + 9, 62 + 9, 82 + 38 + 9, 62 + 9);
  check('dragging onto the same item stacks them', !P.inv[12] && P.inv[11]?.n === 7);
  drag(82 + 38 + 9, 62 + 9, 5, 200);
  check('dropping outside the slots puts it back', P.inv[11]?.n === 7 && S.ui?.screen === 'bag');
  g.tap('b');

  // the Guide tab: topics by touch and stick, every topic has text
  g.tap('y'); g.game.update(1 / 60, g.k); for (let i = 0; i < 6 && S.ui?.screen !== 'guide'; i++) g.tap('r');
  check('the Guide is a tab', S.ui?.screen === 'guide');
  touch(40, 62 + 8 * 12 + 4);
  check('tapping a Guide topic opens it', S.ui?.cursor === 8, `cursor ${S.ui?.cursor}`);
  g.ctl.y = 1; g.game.update(1 / 60, g.k); g.ctl.y = 0; g.game.update(1 / 60, g.k);
  check('the stick moves through topics', S.ui?.cursor === 9, `cursor ${S.ui?.cursor}`);
  const { GUIDE } = await import('../../../games/cragmoor/guide.js');
  check('every Guide topic has a title and text', GUIDE.length >= 10 && GUIDE.every(([t, b]) => t && b.length > 80));
  g.tap('b');
}


done();
