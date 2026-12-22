// The Guide's text and its search, in plain Node (no browser). Every game in games/games.js ships
// games/<id>/manual.js with the right shape, and the search (kit/manual-data.js) finds the page that answers a
// player's question, in the game's own pages and in the arcade's: it is the one place for help.
//
//   node tools/tests/bots/manual.mjs

import { readdirSync, existsSync, statSync } from 'node:fs';
import { check, done } from '../lib/kit-stub.mjs';
import { GAMES } from '../../../games/games.js';
import { loadManual, normalize, searchManual } from '../../../kit/manual-data.js';

const root = new URL('../../../', import.meta.url).pathname;

// Questions a player might ask, and the title of the section that answers each.
const ASK = {
  snake: [['how do I get the gold apple', 'Gold apples'], ['which buttons steer', 'Controls'], ['why does the snake get faster', 'Speed']],
  breakout: [['what does the M capsule do', 'Power-ups'], ['how many points is a grey brick', 'Bricks and points'], ['how do I aim the ball at an angle', 'Aiming the ball'], ['how does the combo bonus work', 'Combos']],
  karts: [['what do the yellow boost pads do', 'Boost pads'], ['what happens if I drive on the grass', 'Driving tips'], ['how do I race my friend on another phone', 'Online'], ['how do I brake and reverse', 'Controls'], ['race friends online with an invite code', 'Online']],
  karts3d: [['how do I choose a different track', 'Title screen'], ['where are my best lap records', 'Records'], ['play with a friend on two phones', 'Online']],
  trucks: [['how do I upgrade my engine', 'Garage and upgrades'], ['how many coins for a backflip', 'Coins'], ['my truck is stuck what do I do', 'Wrecks and getting stuck'], ['how do I unlock Junkyard', 'Stages']],
  rivet: [['how do I ride the Strider walker', 'The Strider'], ['what does the Fanshot gun do', 'Guns and grenades'], ['what happens when I run out of lives', 'Lives and continues'], ['who is the boss of Smelter Heights', 'Missions']],
  knockabout: [['how do I recover when knocked off the stage', 'Getting back to the stage'], ['what is Gearjack\'s down special turret', 'Fighters'], ['what happens if my shield breaks', 'Shield and dodges'], ['how does arcade mode work', 'Modes']],
  cragmoor: [['how do I tame a horse and ride it', 'Horses and boats'], ['how do I catch fish', 'Fishing'], ['how do I make a pickaxe and workbench on my first day', 'First day'], ['where do I find the Cragmaw vault', 'Ruins and the Cragmaw'], ['how do I dye wool', 'Sheep and colours'], ['how do I change the texture pack to relief', 'Looks']],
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
  for (const [q, want] of ASK[id] || []) {
    const top = searchManual(m, q)[0];
    check(`${id}: "${q}" finds "${want}" first`, top?.section.title === want, `got "${top?.section.title}"`);
  }
  if (!ASK[id]) check(`${id}: has search questions in this test`, false, 'add a few to ASK');
}

// Cragmoor's manual is its in-game Guide, not a copy.
const { GUIDE } = await import('../../../games/cragmoor/guide.js');
const crag = await loadManual('cragmoor');
check('cragmoor: the manual is the Guide (same topics, same text)', crag.length === GUIDE.length && crag.every((s, i) => s.title === GUIDE[i][0] && s.body === GUIDE[i][1]));

// The arcade's own pages (platform-manual.js): every game's Guide ends with them, and its search covers them too
const { PLATFORM_MANUAL } = await import('../../../kit/platform-manual.js');
check('the platform manual has the arcade\'s topics', normalize(PLATFORM_MANUAL)?.length === PLATFORM_MANUAL.length && ['Saving your game', 'Playing together', 'Settings', 'Graphics'].every((t) => PLATFORM_MANUAL.some((s) => s.title === t)));
{
  const body = (t) => PLATFORM_MANUAL.find((s) => s.title === t)?.body || '';
  check('…and is true to what\'s live: cloud saves, signing your devices in, private and friend codes, sharing worlds, online play, chat and friends, nothing left "coming"',
    /Cloud saves are on by default/.test(body('Cloud saves and your devices')) && /scan your private code/.test(body('Cloud saves and your devices'))
    && /My code/.test(body('Player card and codes')) && /Share world/.test(body('Playing together')) && /Chat/.test(body('Playing together'))
    && /Ask to join/.test(body('Friends')) && !PLATFORM_MANUAL.some((x) => /\bComing\b/i.test(x.body)));
}
const PLATFORM_ASK = [['is my save safe with no connection in airplane mode', 'Saving your game'], ['how do I join my friend on another phone', 'Playing together'],
  ['how do I move the split between the game and the controller', 'Settings'], ['do cloud saves follow me to my other devices', 'Cloud saves and your devices'],
  ['how do I change the graphics quality', 'Graphics'], ['where is the player code for signing in', 'Player card and codes'],
  ['how do I see which friends are online and join them', 'Friends'], ['play online with friends anywhere in my world', 'Playing together'],
  ['multiplayer', 'Playing together'], ['cloud sync', 'Cloud saves and your devices'], ['backup', 'Saving your game'], ['airplane', 'Saving your game'],
  ['how do I use a bluetooth gamepad', 'Controls on a phone, controller or computer'], ['left-handed', 'Controls on a phone, controller or computer'],
  ['how do I add a friend', 'Friends'], ['private code', 'Player card and codes'], ['my game is slow', 'Graphics'], ['check for updates', 'Offline and updates']];
for (const id of ['snake', 'cragmoor', 'strumline']) {
  const m = [...(await loadManual(id)), ...PLATFORM_MANUAL];
  for (const [q, want] of PLATFORM_ASK) {
    const top = searchManual(m, q)[0];
    check(`${id} + the arcade's pages: "${q}" finds "${want}" first`, top?.section.title === want, `got "${top?.section.title}"`);
  }
}

// Search box, the no-model answer, and edge cases.
const snake = await loadManual('snake');
check('search finds a known term', searchManual(snake, 'gold')[0]?.section.title === 'Gold apples');
check('search with nothing typed lists every section', searchManual(snake, '').length === snake.length);
check('search with no match lists nothing', searchManual(snake, 'zzqx').length === 0);
const titles = (q) => searchManual(snake, q).map((r) => r.section.title);
check('search works as you type (the start of a word)', titles('gol')[0] === 'Gold apples' && titles('how do I get the gol')[0] === 'Gold apples', titles('gol').join(' | '));
check('…with other endings, and accents or capitals', titles('APPLES')[0] !== undefined && titles('Göld')[0] === 'Gold apples');
check('a whole question leaves out the pages that have little to do with it', titles('how do I get the gold apple').length < snake.length, titles('how do I get the gold apple').join(' | '));
check('a word that isn’t there doesn’t hide the pages that match the rest', titles('gold zzqx')[0] === 'Gold apples');
check('small words alone still search', searchManual(snake, 'play').length < snake.length);
check('a broken manual is refused', normalize([{ title: 'x' }]) === null && normalize('nope') === null);
check('a game without a manual loads as none', (await loadManual('no-such-game')) === null && (await loadManual('../kit')) === null);
done();
