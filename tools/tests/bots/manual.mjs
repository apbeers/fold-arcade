// Game manuals and the helper's retrieval, in plain Node (no browser, no model).
// Every game in games/games.js ships games/<id>/manual.js with the right shape, and for a few
// questions per game the helper's keyword ranking (kit/manual-data.js) puts the section that
// answers it first. The same ranking picks the manual text the model gets, and is the answer
// itself when there is no model, so this is what keeps the helper on topic.
//
//   node tools/tests/bots/manual.mjs

import { readdirSync, existsSync, statSync } from 'node:fs';
import { check, done } from '../lib/kit-stub.mjs';
import { GAMES } from '../../../games/games.js';
import { loadManual, normalize, rankSections, searchManual, contextFor, manualAnswer, systemPrompt } from '../../../kit/manual-data.js';

const root = new URL('../../../', import.meta.url).pathname;
const { ASK: CRAG_ASK } = await import('../../../games/cragmoor/guide.js');   // Cragmoor's guide files add their own

// Questions a player might ask, and the title of the section that answers each.
const ASK = {
  snake: [['how do I get the gold apple', 'Gold apples'], ['which buttons steer', 'Controls'], ['why does the snake get faster', 'Speed']],
  breakout: [['what does the M capsule do', 'Power-ups'], ['how many points is a grey brick', 'Bricks and points'], ['how do I aim the ball at an angle', 'Aiming the ball'], ['how does the combo bonus work', 'Combos']],
  karts: [['what do the yellow boost pads do', 'Boost pads'], ['what happens if I drive on the grass', 'Driving tips'], ['how do I race my friend on another phone', 'Two phones'], ['how do I brake and reverse', 'Controls']],
  karts3d: [['how do I choose a different track', 'Title screen'], ['where are my best lap records', 'Records'], ['play with a friend on two phones', 'Two phones']],
  trucks: [['how do I upgrade my engine', 'Garage and upgrades'], ['how many coins for a backflip', 'Coins'], ['my truck is stuck what do I do', 'Wrecks and getting stuck'], ['how do I unlock Junkyard', 'Stages']],
  rivet: [['how do I ride the Strider walker', 'The Strider'], ['what does the Fanshot gun do', 'Guns and grenades'], ['what happens when I run out of lives', 'Lives and continues'], ['who is the boss of Smelter Heights', 'Missions']],
  knockabout: [['how do I recover when knocked off the stage', 'Getting back to the stage'], ['what is Gearjack\'s down special turret', 'Fighters'], ['what happens if my shield breaks', 'Shield and dodges'], ['how does arcade mode work', 'Modes']],
  cragmoor: [['why is it snowing and the pond frozen', 'Seasons'], ['why do the leaves turn red and fall', 'Seasons'], ['what is a sandstorm and does hail hurt', 'Weather'], ['how do I turn off rain and fog effects on my slow phone', 'Weather'], ['how do I tame a horse and ride it', 'Horses and boats'], ['how do I catch fish', 'Fishing'], ['how do I make a pickaxe and workbench on my first day', 'First day'], ['where do I find the Cragmaw vault', 'Ruins and the Cragmaw'], ['how do I dye wool', 'Sheep and colours'], ['how do I change the texture pack to relief', 'Looks'], ['how do I create an online server and share its id', 'Online servers'], ['how do I trade with villagers for moorcoins', 'Villagers and trading'], ['how do I ride a minecart on rails', 'Rails and minecarts'], ['how do I hang a painting and change the picture', 'Decorating your home'], ['where do I buy furniture like a sofa or lamp', 'Decorating your home'], ['how do I lower the drawbridge of a castle', 'Castles'], ['the survivor wants planks and stone to rebuild the burned village', 'Burned villages'], ['where is the frozen shrine on the peaks', 'Mountains'], ['what is in a fishing village on stilts', 'Places to discover'], ['how do I catch butterflies with a bug net', 'Bugs and the bug net'], ['where do shells and message bottles wash up', 'Beachcombing'], ['how do I dig up a fossil and get it identified', 'Fossils'], ['what do I get for completing a set in my collection book', 'Collection book'], ['how do I donate to the museum', 'Museums'], ['how do I shake a fruit tree for apples', 'Daily life'], ['how is my home rated with stars', 'Home rating'], ['how do I open the temple vault door with the levers', 'Temples'], ['how do I enchant my pickaxe', 'Enchanting'], ['what does the glowsight brew do', 'Brews'], ['how do I get a task from a villager', 'Villager tasks'], ['where do I find a buried city', 'Deep places'], ['what does a hot spring do', 'Wild places'], ['how do I rename a world', 'Modes and worlds'], ['how do I turn on goal hints', 'Modes and worlds'], ['can my friend play peaceful while I play survival together', 'Modes and worlds'], ['how do I let guests play creative in my world', 'Modes and worlds'], ['do monsters attack a peaceful player', 'Modes and worlds'], ['how do I play a world I joined on my friend’s phone again', 'Playing together'], ['how do I rejoin an online server', 'Online servers'], ['where does Old Wren live and how does the story start', 'The Moor Chronicle'], ['how do I read my journal and see what I know', 'Wayfarer\'s Journal'], ['how do I get a librarian to ink a place on my chronicle map', 'Chronicle Map'], ['how do I read a book from a library shelf', 'Books and libraries'], ['how do I write on a sign', 'Signs and memorial stones'], ['should I give the heart-shard to the wizards or the monks', 'Story choices'], ['how far away is emberhold and what should I bring', 'The road to Emberhold'], ['how do I get more allies to march with me', 'Allies'], ['how do I open the great gate in the siege', 'The siege of Emberhold'], ['what happens if I die during the siege', 'The siege of Emberhold'], ['how many endings are there', 'Endings'], ['what biomes are there like jungle badlands and swamp', 'Lands and biomes'], ['how do I make a world with no villages or an empty land', 'Lands and biomes'], ['how do I use the sliders to make a world with more rivers and fewer villages', 'Lands and biomes'], ['where do I find a geyser or a volcano', 'Wonders of nature'], ['how do I get skyiron for the best tools', 'Wonders of nature'], ['where are glow berries and stalactites in caves', 'Caves of the deep'], ['how do I describe a world in my own words and have the helper write it', 'Describe a world'], ['can the helper write a story with a quest and a choice for my new world', 'Describe a world'], ['how do I make flint and steel to light a fire', 'Fire'], ['how do I put out a fire that is burning my house', 'Fire'], ['can I turn off fire spreading', 'Fire'], ['how do I make a world with vikings or romans or samurai', 'Eras'], ['what does the egyptian era have like pyramids and obelisks', 'Eras'], ['do shops in a city have traders and where is the city centre', 'Towns and cities'], ['are the pirate crews hostile and can I sail a sloop', 'Towns and cities'], ['how do I take a screenshot with a free camera and hide the HUD', 'Photo mode'], ['how do I delete a photo or save it to my phone', 'Photo album'], ['how do I name my dog and make it sit or stay', 'Your pet: commands, names, beds'], ['how do I make a pet bed for my cat', 'Your pet: commands, names, beds'], ['how do I send my world with everything I built to a friend', 'Sharing worlds'], ['how do I import a world code or scan a qr code for a world', 'Sharing worlds'], ['can I make a world in the chat instead of the describe form', 'Making a world by chat'], ['how do I change something in the world the chat made before I make it', 'Making a world by chat'], ['how do I maximize or collapse the chat', 'Making a world by chat'], ['how do I make a world with a colossal citadel and giant statues', 'Giant builds'], ['how big can a pyramid or a city be', 'Giant builds'], ['how do I find an underground town of the deep folk', 'Deep realms'], ['how do I grow glowroot under ground', 'Deep realms'], ['how do I make a world with more deep realms and caverns', 'Deep realms']],
  strumline: [['how do I use surge for double points', 'Surge'], ['the notes feel late, how do I fix the audio offset', 'Audio offset'], ['what does the multiplier do', 'Streak and multiplier'], ['how many stars do I need', 'Stars and scores']],
};

// Every game folder (and every game on the home screen) has a manual.
const folders = readdirSync(root + 'games').filter((d) => !d.startsWith('_') && statSync(root + 'games/' + d).isDirectory());
for (const id of new Set([...GAMES.map((g) => g.id), ...folders])) {
  if (!existsSync(`${root}games/${id}/game.js`)) continue;
  const raw = existsSync(`${root}games/${id}/manual.js`) ? (await import(`../../../games/${id}/manual.js`)).MANUAL : null;
  const okShape = Array.isArray(raw) && raw.length >= 3 && raw.every((s) => s && typeof s.title === 'string' && typeof s.body === 'string' && s.title.trim() && s.body.trim().length > 40);
  check(`${id}: manual.js exports MANUAL [{ title, body }] with 3+ sections`, okShape, raw ? `${raw.length} sections` : 'missing');
  if (!okShape) continue;
  const titles = raw.map((s) => s.title);
  check(`${id}: section titles are unique and short`, new Set(titles).size === titles.length && titles.every((t) => t.length <= 40), titles.join(' | ').slice(0, 120));
  const m = await loadManual(id);
  check(`${id}: the kit loads it`, m && m.length === raw.length);
  for (const [q, want] of [...(ASK[id] || []), ...(id === 'cragmoor' ? CRAG_ASK : [])]) {
    const top = rankSections(m, q)[0];
    check(`${id}: "${q}" ranks "${want}" first`, top.section.title === want && top.score > 0, `got "${top.section.title}"`);
  }
  if (!ASK[id]) check(`${id}: has retrieval questions in this test`, false, 'add a few to ASK');
  // The model's context: the best section comes first, within the budget.
  const [q, want] = (ASK[id] || [['controls', '']])[0];
  const ctx = contextFor(m, q, 1500);
  check(`${id}: context for the model fits its budget and starts with the best section`, ctx.text.length <= 1500 && (!want || ctx.text.startsWith(`## ${want}`)), `${ctx.text.length} chars`);
}

// Cragmoor's manual is its in-game Guide, not a copy.
const { GUIDE } = await import('../../../games/cragmoor/guide.js');
const crag = await loadManual('cragmoor');
check('cragmoor: the manual is the Guide (same topics, same text)', crag.length === GUIDE.length && crag.every((s, i) => s.title === GUIDE[i][0] && s.body === GUIDE[i][1]));

// Search box, the no-model answer, and edge cases.
const snake = await loadManual('snake');
check('search finds a known term', searchManual(snake, 'gold')[0]?.section.title === 'Gold apples');
check('search with nothing typed lists every section', searchManual(snake, '').length === snake.length);
check('search with no match lists nothing', searchManual(snake, 'zzqx').length === 0);
const ans = manualAnswer(snake, 'how long does the gold apple stay');
check('the no-model answer quotes the matching section', ans.found && ans.text.startsWith('Gold apples\n') && ans.text.includes('six seconds'));
check('the no-model answer says so when the manual has nothing', !manualAnswer(snake, 'zzqx wibble').found);
check('a question with no keywords still gets the first sections as context', contextFor(snake, 'what?', 800).sections[0] === 0);
check('system prompt keeps the model to the manual', /ONLY the game manual/.test(systemPrompt('Snake', 'x')) && /does not cover/.test(systemPrompt('Snake', 'x')));
check('a broken manual is refused', normalize([{ title: 'x' }]) === null && normalize('nope') === null);
check('a game without a manual loads as none', (await loadManual('no-such-game')) === null && (await loadManual('../kit')) === null);
done();
