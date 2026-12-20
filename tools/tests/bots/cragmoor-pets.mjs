// Cragmoor checks, in plain Node: pets and companions (pets.js): owners, the pet menu (follow, sit, stay, go
// home to a pet bed), names, collars, saving, someone else's pet, horses, digging up treasures, the recipe.
//
//   node tools/tests/bots/cragmoor-pets.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { MOBS, packAnimals, unpackAnimals } from '../../../games/cragmoor/mobs.js';
import { B, I, RECIPES, BLOCKS } from '../../../games/cragmoor/defs.js';
import { DEFAULT_RECIPE, repairRecipe, compactSchema, recipeCatalog } from '../../../games/cragmoor/recipe.js';
import { startGame, run, flatSpot } from '../lib/cragmoor.mjs';

// ---------------------------------------------------------------- the recipe
{
  check('a new world’s recipe has pets digging, every 6 minutes or so', DEFAULT_RECIPE.rules.pets?.digging === true && DEFAULT_RECIPE.rules.pets.digMinutes === 6, JSON.stringify(DEFAULT_RECIPE.rules.pets));
  const r1 = repairRecipe({ rules: { pets: { digging: false, digMinutes: 99 } } }).recipe.rules.pets;
  const r2 = repairRecipe({ rules: { pets: false } }).recipe.rules.pets;
  const r3 = repairRecipe({ rules: { digMinutes: 2 } }).recipe.rules.pets;
  check('a recipe can turn digging off and set how often (kept within 1 to 30 minutes)', r1.digging === false && r1.digMinutes === 30 && r2.digging === false && r3.digMinutes === 2, JSON.stringify([r1, r2, r3]));
  check('the world maker can set pets (compact schema and catalog)', !!compactSchema().properties.rules.properties.pets && /pets.*digMinutes/.test(recipeCatalog({ compact: true })));
  check('a pet bed is made at a workbench', RECIPES.some((r) => r.out === B.petbed && r.at === 'bench') && BLOCKS[B.petbed]?.name === 'Pet Bed');
}

// ---------------------------------------------------------------- a dog of your own
{
  const g = await startGame();
  const d = g.debug, S = d.S, P = S.player, w = d.world, pets = d.pets;
  flatSpot(d);
  run(g, 0.3);
  S.mobs = S.mobs.filter((m) => !MOBS[m.type].hostile && !MOBS[m.type].pet);
  const near = (type, dx = 3, dz = 0) => { const m = d.spawnMob(type, P.x + dx, P.y, P.z + dz); S.mobs.push(m); return m; };
  const hold = (id, n = 1) => { P.inv[P.hand] = id ? { id, n } : null; };
  const me = pets.myPid();

  const dog = near('dog');
  hold(I.rawmeat, 10);
  for (let i = 0; i < 6 && !dog.tame; i++) d.feedAnimal(dog, P.inv[P.hand], g.k);
  check('a dog you tame is yours (it remembers you)', dog.tame && dog.pet?.o === me && dog.pet.md === 'follow', JSON.stringify(dog.pet));

  hold(0);
  S.reader = null;
  check('X on your dog with nothing it eats opens its menu', pets.usePet(dog, null, g.k) && S.reader?.mode === 'talk' && S.reader.options.map((o) => o.label).join('|').match(/Follow me.*Sit.*Stay here.*Go home to bed.*Name/), S.reader?.options?.map((o) => o.label).join('|'));
  const homeOpt = S.reader.options.find((o) => /Go home/.test(o.label));
  check('with no pet bed near, Go home says how to make one', homeOpt.off && /pet bed/.test(homeOpt.why));
  S.reader.options.find((o) => o.label === 'Sit').go();
  check('Sit: it sits', dog.pet.md === 'sit' && !S.reader);
  const at = [dog.x, dog.z];
  P.x += 10;
  run(g, 4);
  check('a sitting dog stays put while you walk off', Math.hypot(dog.x - at[0], dog.z - at[1]) < 1, `${Math.hypot(dog.x - at[0], dog.z - at[1]).toFixed(2)} blocks`);

  pets.openPetMenu(dog, g.k); S.reader.options.find((o) => /^Stay here/.test(o.label)).go();
  check('Stay here: it keeps to that spot', dog.pet.md === 'stay' && Array.isArray(dog.pet.sp));
  P.x += 10;
  run(g, 8);
  check('a staying dog stays near its spot', Math.hypot(dog.x - dog.pet.sp[0], dog.z - dog.pet.sp[2]) < 4.5, `${Math.hypot(dog.x - dog.pet.sp[0], dog.z - dog.pet.sp[2]).toFixed(1)}`);

  pets.openPetMenu(dog, g.k); S.reader.options.find((o) => /^Follow me/.test(o.label)).go();
  run(g, 8);
  check('Follow me: it comes back to you', dog.pet.md === 'follow' && Math.hypot(dog.x - P.x, dog.z - P.z) < 4.5, `${Math.hypot(dog.x - P.x, dog.z - P.z).toFixed(1)} blocks`);

  // a pet bed: go home, and on it at night
  const bx = Math.floor(P.x) + 6, bz = Math.floor(P.z) + 2, by = Math.floor(P.y);
  w.set(bx, by, bz, B.petbed, 0);
  pets.openPetMenu(dog, g.k);
  const home = S.reader.options.find((o) => /Go home/.test(o.label));
  check('with a pet bed near, Go home to bed is there', !home.off);
  home.go();
  check('Go home: it knows its bed', dog.pet.md === 'home' && dog.pet.h?.[0] === bx + 0.5 && dog.pet.h[2] === bz + 0.5, JSON.stringify(dog.pet.h));
  d.setTime(0.75);
  P.x -= 12;
  run(g, 10);
  check('at night it goes to its bed and lies there', Math.hypot(dog.x - (bx + 0.5), dog.z - (bz + 0.5)) < 1.2, `${Math.hypot(dog.x - (bx + 0.5), dog.z - (bz + 0.5)).toFixed(2)} blocks from the bed`);
  d.setTime(0.25);

  // names and collars
  check('it can be named, and the name is kept short', pets.applyPet(dog, 'name', '  Bramble the Very Good Dog of the Moor ') && dog.pet.n === 'Bramble the Very Goo', dog.pet.n);
  hold(195 + 9);   // blue dye
  check('a dye in hand gives it a collar of that colour', pets.usePet(dog, P.inv[P.hand], g.k) && dog.pet.c === 9 && !S.reader);
  hold(I.rawmeat, 5);
  check('food in hand still feeds it, not the menu', !pets.usePet(dog, P.inv[P.hand], g.k));
  hold(0);

  // saved with the kept animals
  const back = unpackAnimals(JSON.parse(JSON.stringify(packAnimals([dog]))))[0];
  check('its owner, name, collar, bed and what it was told are saved', back?.pet?.o === me && back.pet.n === dog.pet.n && back.pet.c === 9 && back.pet.md === 'home' && back.pet.h?.[0] === bx + 0.5, JSON.stringify(back?.pet));
  const old = unpackAnimals([['dog', 1, 70, 1, 0, 12, 0, 0, 0, 1, 0, 0]])[0];
  check('a pet saved before pets had names loads as before', old?.tame && !old.pet);

  // someone else's
  const theirs = near('dog', -3);
  theirs.tame = true; theirs.kept = true; theirs.pet = { o: 'someone-else', md: 'follow', c: -1 };
  S.reader = null;
  check('someone else’s pet won’t take your orders', pets.usePet(theirs, null, g.k) && !S.reader && /someone else/.test(S.toast?.text || '') && pets.applyPet(theirs, 'sit') === null && theirs.pet.md === 'follow');
  const was = [theirs.x, theirs.z];
  run(g, 4);
  check('it doesn’t follow you about', Math.hypot(theirs.x - P.x, theirs.z - P.z) > 2 || Math.hypot(theirs.x - was[0], theirs.z - was[1]) < 3);
  check('a guest’s command comes from their own id (another player’s dog stays theirs)', pets.applyPet(dog, 'sit', null, 'guest-peer') === null && dog.pet.o === me);

  // horses: a name and staying put; a saddled one is for riding
  const horse = near('horse', 0, 3);
  horse.tame = true; horse.kept = true;
  S.reader = null;
  check('a tame horse gets Stay here, Free to roam and Name', pets.usePet(horse, null, g.k) && /Stay here.*Free to roam.*Name/.test(S.reader?.options?.map((o) => o.label).join('|')));
  S.reader.options[0].go();
  check('a horse told to stay keeps to its spot', horse.pet?.md === 'stay');
  horse.saddled = true; S.reader = null;
  check('a saddled horse: X rides it, no menu', !pets.usePet(horse, null, g.k) && !S.reader);

  // names drawn over their heads (the HUD), without a camera nothing breaks
  let drew = true;
  try { pets.drawPetNames({ save() {}, restore() {}, measureText: () => ({ width: 20 }), fillRect() {}, fillText() {} }); } catch { drew = false; }
  check('drawing pets’ names is safe without a 3D camera', drew);

  // digging
  S.mobs = S.mobs.filter((m) => m !== theirs && m !== horse);
  pets.applyPet(dog, 'follow');
  dog.x = P.x + 1.5; dog.z = P.z; dog.y = P.y; dog.onGround = true;
  const gx = Math.floor(dog.x), gy = Math.floor(dog.y - 0.5), gz = Math.floor(dog.z);
  w.set(gx, gy, gz, B.dirt, 0);
  S.recipe = { ...(S.recipe || {}), rules: { ...(S.recipe?.rules || {}), pets: { digging: true, digMinutes: 1 } } };
  const n0 = S.loose.length;
  dog.pet.dg = 0.05;
  dog.vx = dog.vz = 0;
  pets.tickPets(0.1);
  check('a dog following you digs up a small treasure now and then', S.loose.length === n0 + 1 && dog.pet.dg > 30 && dog.pet.dg <= 60 * 1.4, `${S.loose.length - n0} found, next in ${dog.pet.dg?.toFixed(0)}s`);
  const kinds = new Set(Array.from({ length: 200 }, (_, i) => pets.treasure(i / 200)[0]));
  check('treasures: shells, fossils, coins, flint and now and then a curio', kinds.has(I.coin) && kinds.size >= 4, [...kinds].join(','));
  S.recipe.rules.pets = { digging: false, digMinutes: 1 };
  dog.pet.dg = 0;
  const n1 = S.loose.length;
  pets.tickPets(0.1);
  check('with digging off in the recipe, pets never dig', S.loose.length === n1);
  S.recipe.rules.pets = { digging: true, digMinutes: 1 };
  pets.applyPet(dog, 'sit'); dog.pet.dg = 0;
  pets.tickPets(0.1);
  check('a sitting pet doesn’t dig', S.loose.length === n1);
}

done();
