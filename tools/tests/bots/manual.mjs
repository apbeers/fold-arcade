// Game manuals and the helper's retrieval, in plain Node (no browser, no model).
// Every game in games/games.js ships games/<id>/manual.js with the right shape, and for a few
// questions per game (its ASK export) the helper's keyword ranking (kit/manual-data.js) puts the section that
// answers it first. The same ranking picks the manual text the model gets, and is the answer
// itself when there is no model, so this is what keeps the helper on topic.
//
//   node tools/tests/bots/manual.mjs

import { readdirSync, existsSync, statSync } from 'node:fs';
import { check, done } from '../lib/kit-stub.mjs';
import { GAMES } from '../../../games/games.js';
import { loadManual, normalize, rankSections, searchManual, contextFor, manualAnswer, systemPrompt } from '../../../kit/manual-data.js';

const root = new URL('../../../', import.meta.url).pathname;

// Every game folder (and every game on the home screen) has a manual.
const folders = readdirSync(root + 'games').filter((d) => !d.startsWith('_') && statSync(root + 'games/' + d).isDirectory());
for (const id of new Set([...GAMES.map((g) => g.id), ...folders])) {
  if (!existsSync(`${root}games/${id}/game.js`)) continue;
  const { MANUAL: raw = null, ASK = [] } = existsSync(`${root}games/${id}/manual.js`) ? await import(`../../../games/${id}/manual.js`) : {};
  const okShape = Array.isArray(raw) && raw.length >= 3 && raw.every((s) => s && typeof s.title === 'string' && typeof s.body === 'string' && s.title.trim() && s.body.trim().length > 40);
  check(`${id}: manual.js exports MANUAL [{ title, body }] with 3+ sections`, okShape, raw ? `${raw.length} sections` : 'missing');
  if (!okShape) continue;
  const titles = raw.map((s) => s.title);
  check(`${id}: section titles are unique and short`, new Set(titles).size === titles.length && titles.every((t) => t.length <= 40), titles.join(' | ').slice(0, 120));
  const m = await loadManual(id);
  check(`${id}: the kit loads it`, m && m.length === raw.length);
  for (const [q, want] of ASK) {
    const top = rankSections(m, q)[0];
    check(`${id}: "${q}" ranks "${want}" first`, top.section.title === want && top.score > 0, `got "${top.section.title}"`);
  }
  if (!ASK.length) check(`${id}: its manual.js exports ASK, a few questions and the section that answers each`, false);
  // The model's context: the best section comes first, within the budget.
  const [q, want] = ASK[0] || ['controls', ''];
  const ctx = contextFor(m, q, 1500);
  check(`${id}: context for the model fits its budget and starts with the best section`, ctx.text.length <= 1500 && (!want || ctx.text.startsWith(`## ${want}`)), `${ctx.text.length} chars`);
}

// Cragmoor's manual is its in-game Guide, not a copy.
const { GUIDE } = await import('../../../games/cragmoor/guide.js');
const crag = await loadManual('cragmoor');
check('cragmoor: the manual is the Guide (same topics, same text)', crag.length === GUIDE.length && crag.every((s, i) => s.title === GUIDE[i][0] && s.body === GUIDE[i][1]));

// The arcade's own pages (platform-manual.js): every game's Guide ends with them and Ask answers from them too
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
  ['how do I see which friends are online and join them', 'Friends'], ['play online with friends anywhere in my world', 'Playing together']];
for (const id of ['snake', 'cragmoor', 'strumline']) {
  const m = [...(await loadManual(id)), ...PLATFORM_MANUAL];
  for (const [q, want] of PLATFORM_ASK) {
    const top = rankSections(m, q)[0];
    check(`${id} + the arcade's pages: "${q}" ranks "${want}" first`, top.section.title === want, `got "${top.section.title}"`);
  }
}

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
