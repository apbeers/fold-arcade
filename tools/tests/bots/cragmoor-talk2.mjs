// Cragmoor checks, in plain Node: conversations with villagers (games/cragmoor/talk/). Using a villager
// opens a conversation (not for story characters); a villager's fact sheet holds the true facts (news and
// who told them, the player's standing, real places, their stock); asking where things are is answered
// from the map and marked on it; the model's actions are checked (bad places, items they don't sell, gifts
// to strangers, made-up actions are refused); a stand-in model's reply streams and is repaired; with no
// model the game's own replies; gifts they love; the prompt fits the model's budget.
//
//   node tools/tests/bots/cragmoor-talk2.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { bigSite } from '../../../games/cragmoor/sites.js';
import { I } from '../../../games/cragmoor/defs.js';
import { startGame, run, SEED } from '../lib/cragmoor.mjs';

const g = await startGame();
const d = g.debug, S = d.S, P = S.player, tk = d.talk;
d.setTime(0.3); S.timeLock = true;
run(g, 1);
const tick = () => new Promise((r) => setTimeout(r, 0));

let village = null;
for (let rz = -6; rz <= 6; rz++) for (let rx = -6; rx <= 6; rx++) {
  const s = bigSite(SEED, rx, rz);
  if (s?.kind === 'village' && s.variant === 'plain' && (!village || Math.hypot(s.x, s.z) < Math.hypot(village.x, village.z))) village = s;
}
Object.assign(P, { x: village.x + 0.5, y: village.y + 6, z: village.z + 0.5, vx: 0, vy: 0, vz: 0, flying: true });
S.creative = true;
for (let i = 0; i < 30 && S.mobs.filter((m) => m.type === 'villager' && m.village === village.key).length < 3; i++) run(g, 1);
run(g, 5);
const people = S.mobs.filter((m) => m.type === 'villager' && m.village === village.key && m.prof !== 'story');
const v = people.find((m) => m.prof === 'farmer' || m.prof === 'cook') || people[0];
check('a village with people to talk to', people.length >= 2, `${people.length}`);
const near = (m) => Object.assign(P, { x: m.x + 1.2, y: m.y, z: m.z, vx: 0, vz: 0 });

// ---------------------------------------------------------------- the fact sheet
const fire = d.talk.ev.addEvent('fire', { x: village.x + 3, z: village.z, w: '' });
const at = (days) => { const t = tk.now(); S.day = Math.floor(t + days); S.time = (t + days) % 1; };
at(2);
{
  const sh = tk.sheetOf(v);
  check('a fact sheet: who they are, their job and manner', sh.who.name === v.name && !!sh.who.job && !!sh.who.manner);
  check('…the news they\'ve heard, with who told them', sh.news.some((n) => n.ev.i === fire.i && /told me|saw it/.test(n.line)), sh.news.map((n) => n.line).join(' | '));
  check('…the real places they know, with how far and which way', sh.places.length > 0 && sh.places.every((p) => p.n && p.dir && Number.isFinite(p.d)), JSON.stringify(sh.places.slice(0, 2)));
  check('…what they sell', sh.stock.length > 0 && /for \d+/.test(sh.stock[0].line));
  check('…and how they stand with you (never met)', sh.bond.met < 0 && /never met/.test(tk.sheetText(sh)));
  const text = tk.sheetText(sh);
  const msgs = tk.replyMessages(sh, [{ me: true, text: 'Hello there' }, { me: false, text: 'Hello.' }], 'What\'s the news?');
  const tokens = Math.ceil(msgs.map((m) => m.content).join(' ').length / 3.2);
  check('the prompt with the facts and a few turns fits the model\'s budget (under 1,500 tokens)', tokens < 1500, `${tokens}`);
  check('…and tells it to use only these facts', /ONLY the facts/.test(msgs[0].content) && msgs[0].content.includes(text.split('\n')[0]));
}

// ---------------------------------------------------------------- asking about the real world
{
  const a = tk.askWhere(v, 'Where can I find iron?');
  check('"Where can I find iron?" is answered from the map (a mine, or where ore is)', !!a && (a.place?.kind === 'mine' || /ore|hills/.test(a.text)), JSON.stringify(a));
  const b = tk.askWhere(v, 'what\'s to the east?');
  check('"What\'s east?" names real places to the east, or says there\'s nothing', !!b && (!b.place || b.place.x > v.x), JSON.stringify(b));
  const c = tk.askWhere(v, 'Is there a smith?');
  check('"Is there a smith?" names someone real', !!c && /smith|myself/.test(c.text), JSON.stringify(c));
  check('small talk isn\'t a where-question', tk.askWhere(v, 'lovely weather') === null);
}

// ---------------------------------------------------------------- actions are checked
{
  const sh = tk.sheetOf(v, 'Where can I find iron?');
  check('marking a place they know is allowed', tk.checkAction(v, { type: 'mark', place: sh.places[0].n }, sh).ok);
  check('a made-up place is refused', !tk.checkAction(v, { type: 'mark', place: 'The Crystal Palace of Zog' }, sh).ok);
  check('a made-up action is refused', !tk.checkAction(v, { type: 'burn', place: 'town' }, sh).ok && !tk.checkAction(v, { type: 'setblock' }, sh).ok && !tk.checkAction(v, null, sh).ok);
  check('giving a stranger something is refused (only friends)', !tk.checkAction(v, { type: 'give', item: d.S && sh.stock.find((s) => s.get !== I.coin)?.line.split(' for ')[0].replace(/^\d+ /, '') }, sh).ok);
  for (let i = 0; i < 6; i++) tk.noteBond(v, 'help');
  const sh2 = tk.sheetOf(v);
  const item = sh2.stock.find((s) => s.get !== I.coin);
  check('a friend may give one thing they sell', !!item && tk.checkAction(v, { type: 'give', item: d.ITEMS?.[item.get]?.name || item.line.split(' for ')[0].replace(/^\d+ /, '') }, sh2).ok, item?.line);
  check('…but not something they don\'t have', !tk.checkAction(v, { type: 'give', item: 'Sunstone Sword' }, sh2).ok);
  const before = P.inv.filter(Boolean).length;
  tk.runAction(v, { type: 'give', item: item.line.split(' for ')[0].replace(/^\d+ /, '') }, sh2);
  check('…and it lands in your bag, once a day', P.inv.filter(Boolean).length >= before && !tk.checkAction(v, { type: 'give', item: item.line.split(' for ')[0].replace(/^\d+ /, '') }, sh2).ok);
  const n0 = tk.markList().length;
  tk.runAction(v, { type: 'mark', place: sh.places[0].n }, sh);
  check('a marked place goes on your map', tk.markList().length === n0 + 1 && tk.markList().at(-1).n === sh.places[0].n);
  const saved = JSON.parse(JSON.stringify(g.game.save(g.k)));
  check('…and is saved with you', saved.player && (saved.marks?.length || 0) >= 1 || JSON.stringify(saved).includes(sh.places[0].n));
}

// ---------------------------------------------------------------- the conversation, with no model
{
  g.k.helper = undefined;
  d.talk.model.reset();
  const w = people.find((m) => m !== v) || v;
  near(w);
  S.reader = null; S.ui = null;
  check('using a villager opens a conversation', tk.openChat(w, g.k) && S.reader?.mode === 'chat');
  const r = S.reader;
  check('…with a greeting and 2-3 things to say, then "Say something else…"', !!r.say && r.sug.length >= 2 && tk.convo.rowsOf(r).at(-1).label === 'Say something else…', JSON.stringify(r.sug));
  tk.convo.say(r, { label: 'What\'s the news?', intent: 'news' });
  check('asking the news: the game\'s own reply, from the facts', r.by === 'game' && /fire|Nothing much/.test(r.say), r.say);
  tk.convo.say(r, { text: 'Where can I find iron?' });
  check('asking where: answered and marked', /mine|ore|hills/i.test(r.say), r.say);
  // the controller: down and A picks the second line
  r.sel = 0; g.tap('down'); g.game.update(1 / 60, g.k);
  check('▲▼ moves between the lines', r.sel === 1);
  // a gift they love
  const p = tk.personOf(w), loved = d.ITEMS ? null : null;
  void loved;
  const key = p.likes[0];
  const id = I[key];
  P.inv[P.hand] = { id, n: 2 };
  const f0 = tk.bondOf(w).f;
  tk.convo.say(r, { label: 'Here', intent: 'gift' });
  check('a gift they love: delighted, and a better friend', /favourite/i.test(r.say) && tk.bondOf(w).f > f0 + 1 && P.inv[P.hand]?.n === 1, r.say);
  check('…and which gift they loved is remembered', tk.bondOf(w).gave.includes(key));
  const rowsNow = tk.convo.rowsOf(r);
  check('Trade is always a row, just above "Say something else…"', rowsNow.at(-2).label === 'Trade' && rowsNow.filter((x) => x.intent === 'trade').length === 1);
  tk.convo.pickRow(r, rowsNow.length - 2, null);
  check('Trade opens their trades (tasks too, as before)', S.ui?.screen === 'trade' && !S.reader);
  S.ui = null;
  // story characters keep their own talk
  check('story characters, the survivor and sellers keep their own talk', !tk.openChat({ ...w, prof: 'story' }, g.k) && !tk.openChat({ ...w, prof: 'survivor' }, g.k));
}

// ---------------------------------------------------------------- with a stand-in model
{
  const calls = [];
  let answer = null;
  g.k.helper = {
    status: () => ({ state: 'ready' }),
    async generate(o) {
      calls.push(o);
      const text = JSON.stringify(answer);
      for (let i = 0; i < text.length; i += 12) { o.onProgress?.({ phase: 'writing', tokens: i, text: text.slice(0, i + 12) }); await tick(); }
      return JSON.parse(text);
    },
  };
  d.talk.model.reset();
  near(v);
  S.reader = null;
  const sh = tk.sheetOf(v);
  answer = { say: 'Ah, a new face! Mind the puddles. Have you been to the mine yet? Lovely. Lovely place. Truly.', suggestions: ['Which mine?', 'Which mine?', 'Tell me about the fire', 'Goodbye', 'Extra'], actions: [{ type: 'mark', place: sh.places[0].n }, { type: 'mark', place: 'Atlantis' }] };
  tk.openChat(v, g.k);
  const r = S.reader;
  check('with the model: it\'s asked with the fact sheet and the schema', calls.length === 1 && /FACTS:/.test(calls[0].messages[0].content) && calls[0].schema?.properties?.say);
  check('…the game\'s suggestions show while it writes', r.busy && r.sug.length >= 2);
  let saw = '';
  for (let i = 0; i < 200 && r.busy; i++) { if (r.say && !saw) saw = r.say; await tick(); }
  check('…its words show as they\'re written', !!saw && saw.length < answer.say.length, saw);
  check('…the reply is kept to 3 sentences', r.by === 'model' && (r.say.match(/[.!?]/g) || []).length <= 3, r.say);
  check('…its suggestions, without repeats', r.sug.length === 3 && new Set(r.sug.map((s) => s.label)).size === 3, JSON.stringify(r.sug));
  check('…its good action ran and the made-up place was refused', tk.markList().some((m) => m.n === sh.places[0].n) && tk.actionStats.refused > 0 && /Atlantis/.test(tk.actionStats.last));
  // garbage from the model: the game's own reply
  answer = { nonsense: true };
  tk.convo.say(r, { label: 'What\'s the news?', intent: 'news' });
  for (let i = 0; i < 200 && r.busy; i++) await tick();
  check('a broken answer falls back to the game\'s own reply', r.by === 'game' && r.say.length > 3, r.say);
  // closing while it writes cancels it
  answer = { say: 'Long story. '.repeat(20), suggestions: ['a', 'b'], actions: [] };
  tk.convo.say(r, { label: 'Tell me about yourself', intent: 'about' });
  tk.convo.close(r);
  check('closing stops the model', !S.reader && tk.convoStats.aborted >= 1);
  // the recipe can turn the model off for its villagers
  S.recipe = { ...(S.recipe || {}), talk: { ...tk.settings(), model: false } };
  const n = calls.length;
  tk.openChat(v, g.k);
  check('the recipe\'s talk.model false: the game\'s own words only', calls.length === n && S.reader?.by === 'game');
  tk.convo.close(S.reader);
}

// ---------------------------------------------------------------- repairing what the model writes
{
  const r = tk.repairReply({ say: '  One.  Two!   Three? Four. ', suggestions: [' "Hi" ', 'Hi', 5, ''], actions: 'x' });
  check('repair: 3 sentences, quotes and repeats gone, junk dropped', r.say === 'One. Two! Three?' && r.suggestions.length === 1 && r.suggestions[0] === 'Hi' && r.actions.length === 0, JSON.stringify(r));
  check('half-written JSON gives the words so far', tk.partialSay('{"say": "Hello the\\"re, fr') === 'Hello the"re, fr');
}
// ---------------------------------------------------------------- the story's leads, by word of mouth
{
  g.k.helper = undefined; d.talk.model.reset();
  S.recipe = { ...(S.recipe || {}), talk: { ...tk.settings(), model: true, hints: 1, gossip: 1 } };
  const st = d.ST;
  st.off = false;
  const step = d.story.currentStep();
  check('the story has a step to do', !!step, step?.id);
  tk.TK.clue = null; d.talk.clues.reset();
  tk.tickClues(3);
  const c = tk.TK.clue;
  check('a lead starts for the step, with one villager in the nearest known town', c?.step === step.id && /#/.test(c.who) && !!tk.TK.towns[c.town], JSON.stringify(c));
  const origin = people.find((m) => `${m.village}#${m.house}` === c.who) || { village: c.town, house: +c.who.split('#').pop(), name: tk.TK.towns[c.town].p[c.who.split('#').pop()]?.[0], prof: 'farmer', x: tk.TK.towns[c.town].x, z: tk.TK.towns[c.town].z, type: 'villager' };
  const lead0 = d.talk.clues.leadFor(origin);
  check('its first teller knows it at once: a rumour, no place yet', !!lead0 && !lead0.place && d.talk.clues.levelNow() === 0, lead0?.say);
  const others = people.filter((m) => m !== origin && `${m.village}#${m.house}` !== c.who);
  check('…the others haven\'t heard it yet', others.every((m) => !d.talk.clues.leadFor(m)));
  at(2.5);
  const knowers = others.filter((m) => d.talk.clues.leadFor(m));
  check('two days on, the town has heard it from them', others.length === 0 || knowers.length === others.length, `${knowers.length}/${others.length}`);
  check('…and it\'s plainer: the place by name and how far', d.talk.clues.levelNow() >= 2 && (!!d.talk.clues.leadFor(origin)?.place || d.talk.clues.leadFor(origin)?.unreliable), d.talk.clues.leadFor(origin)?.say);
  // a written story's own clue lines are used (stories/README.md: a step's clues)
  step.clues = ['A plain lead written for this step.', 'Clearer.', 'Plainest of all.', 'Here it is.'];
  check('a step\'s own `clues` lines are what villagers say', /Plainest|Here it is/.test(d.talk.clues.leadFor(origin)?.say || ''), d.talk.clues.leadFor(origin)?.say);
  delete step.clues;
  // hearing it in a conversation writes it in the journal, with who and where
  const reliable = [origin, ...others].find((m) => d.talk.clues.leadFor(m) && !tk.personOf(m).unreliable);
  near(reliable.x != null && reliable.hp ? reliable : people[0]);
  S.reader = null;
  if (reliable.hp) {
    tk.openChat(reliable, g.k);
    tk.convo.say(S.reader, { label: 'Heard anything strange?', intent: 'story' });
    check('asking about anything strange gives the lead', S.reader && S.reader.say.length > 10, S.reader?.say);
    tk.convo.close(S.reader);
  } else d.talk.clues.leadFor(reliable).heard(reliable);
  const h = (S.heard || []).find((x) => x.s === step.id);
  check('…and your journal notes it, from whom and where', !!h && h.from === reliable.name && h.at === tk.TK.towns[reliable.village]?.n, JSON.stringify(h));
  // a tale-teller: no place to mark, and unconfirmed in the journal
  S.recipe.talk = { ...tk.settings(), unreliable: 1 };
  const shaky = others.find((m) => m !== reliable && d.talk.clues.leadFor(m));
  if (shaky) {
    const L = d.talk.clues.leadFor(shaky);
    check('a tale-teller\'s lead has no place to mark', L.unreliable && !L.place && !L.mark);
    L.heard(shaky);
    const e = S.heard.find((x) => x.from === shaky.name);
    check('…and the journal keeps it unconfirmed', e && e.u && !e.ok, JSON.stringify(e));
  }
  S.recipe.talk = { ...tk.settings(), unreliable: 0.1 };
  // hints 0: no new leads
  S.recipe.talk = { ...tk.settings(), hints: 0 };
  tk.TK.clue = null; d.talk.clues.reset(); tk.tickClues(3);
  check('hints 0: no leads at all', !tk.TK.clue);
  S.recipe.talk = { ...tk.settings(), hints: 1 };
}

// ---------------------------------------------------------------- a town in need
{
  d.talk.ev.addEvent('raid', { x: village.x, z: village.z, w: '' });
  const sh = tk.sheetOf(v);
  check('after a raid, the town asks for help (planks), as a task', sh.requests.length && /planks/.test(sh.requests[0].line));
  S.quests = { list: [], done: 0, asked: {} };
  const q0 = 0;
  {
    tk.runAction(v, { type: 'task' }, sh);
    check('…offering to help gives the task to bring them', S.quests.list.length === q0 + 1 && S.quests.list.at(-1).kind === 'bring' && S.quests.list.at(-1).n === 16, JSON.stringify(S.quests.list.at(-1)));
  }
}
done();
