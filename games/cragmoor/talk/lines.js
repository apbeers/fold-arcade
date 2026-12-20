// Villagers' talk: the game's own words. How an event is told, who it was heard from, greetings by how well
// they know you, short barks, and every scripted line used when the on-phone model isn't there (or while
// it's writing). Everything comes from the same facts the model gets (sheet.js), so a villager says the
// same true things either way; only the wording is plainer.

import { pick, playerName, now } from './store.js';
import { friendWord } from './bonds.js';

const who = (key, listener) => (key ? (key === listener ? 'you' : playerName(key)) : '');
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const at = (ev) => (ev.p ? ` at ${ev.p}` : '');
const near = (ev) => (ev.p ? ` near ${ev.p}` : '');
// An event in a few plain words, from the listener's side ("you beat the Cragmaw", "Ash found Highmoor")
export function eventText(ev, listener = 'me') {
  const w = who(ev.w, listener) || 'someone';
  switch (ev.k) {
    case 'fire': return `a fire broke out${at(ev)}`;
    case 'storm': return `a ${String(ev.a || 'storm').toLowerCase()} blew over${near(ev)}`;
    case 'raid': return `monsters came to${ev.p ? ` ${ev.p}` : ' the town'} in the night`;
    case 'build': return `${w} ${w === 'you' ? 'have' : 'has'} been building${near(ev)}`;
    case 'boss': return `${w} beat ${ev.a ? `the ${ev.a}` : 'a great beast'}`;
    case 'choice': return `${w} made a choice: ${ev.a}${ev.p ? ` (${ev.p})` : ''}`;
    case 'story': return `${ev.a ? `"${ev.a}" is over: ` : ''}things are changing on the moor`;
    case 'death': return `${w} ${w === 'you' ? 'were' : 'was'} hurt badly${near(ev)}`;
    case 'found': return `${w} found ${ev.a || 'a new place'}`;
    case 'trade': return `${w} traded with ${ev.a || 'a villager'}`;
    case 'harm': return `${w} hurt a ${String(ev.a || 'animal').toLowerCase()}${at(ev)}`;
    case 'help': return `${w} helped ${ev.a || 'someone'}${at(ev)}`;
    case 'rebuild': return `${w} rebuilt a house${at(ev)}`;
    case 'gift': return `${w} gave ${ev.a || 'a gift'}${at(ev)}`;
    case 'drought': return 'there\'s been no rain for days';
    case 'clue': return ev.a || 'there\'s talk of something strange';
    default: return ev.a || 'something happened';
  }
}
// Where they heard it: '' they saw it; '@key' the player told them; else a name ("Bram the smith")
export function fromText(from, listener = 'me') {
  if (from === '' || from == null) return 'I saw it myself';
  if (from[0] === '@') { const w = who(from.slice(1), listener); return w === 'you' ? 'you told us' : `${w} told us`; }
  if (from === 'travellers') return 'travellers say';
  return `${from} told me`;
}
export const ago = (d) => { const t = now() - d; return t < 0.15 ? 'just now' : t < 0.6 ? 'today' : t < 1.6 ? 'yesterday' : `${Math.round(t)} days ago`; };
// One line of news as said aloud
export function newsLine(n, listener = 'me', p = null) {
  const shaky = p?.unreliable && n.from !== '' ? pick(['or so they say', 'I think', 'don\'t quote me'], n.ev.i, p.key) : '';
  return `${cap(fromText(n.from, listener))}: ${eventText(n.ev, listener)}${n.ev.k === 'storm' || n.ev.k === 'drought' ? '' : `, ${ago(n.ev.d)}`}${shaky ? `, ${shaky}` : ''}.`;
}

// A greeting by how well they know you, and their manner
export function greeting(p, bond, name = '') {
  const f = bond?.f ?? 0, them = name && name !== 'you' ? `, ${name}` : '';
  if (bond?.met < 0) return pick([`Hello. Don't think we've met. I'm ${p.name}, the ${p.job.toLowerCase()}.`, `Oh! A new face. ${p.name}, ${p.job.toLowerCase()}. Pleased to meet you.`], p.key, 'hello');
  if (f <= -3) return pick(['What do you want?', 'You. Keep your hands to yourself this time.'], p.key, 'cross');
  if (f >= 5) return pick([`There you are${them}! Always good to see you.`, `My favourite traveller${them}! Come in, come in.`], p.key, now() | 0);
  if (f >= 2) return pick([`Hello again${them}.`, `Back again${them}? Good.`], p.key, now() | 0);
  return pick([`Hello${them}.`, 'Can I help you?', `${p.manner === 'gruff' ? 'Hm.' : 'Afternoon.'} What is it?`], p.key, now() | 0);
}
export const farewell = (p) => pick(['Mind how you go.', 'Safe travels.', 'Come back soon.', 'Off you go, then.'], p.key, now() | 0);
export const mood = (bond) => friendWord(bond?.f ?? 0);

// ---------------------------------------------------------------- barks: a few words as you pass
export const BARKS = {
  rain: ['Wet enough for you?', 'Rain again. Good for the crops, I suppose.', 'Come in out of the rain!'],
  snow: ['Mind the ice!', 'Snow! The little ones will be out sledging.', 'Cold enough to freeze your ears off.'],
  storm: ['Get indoors, quick!', 'Hear that thunder? Stay off the hills.'],
  night: ['Late to be out wandering.', 'Watch yourself in the dark.', 'Lanterns lit? Good.'],
  nightBare: ['Out at night with no armour? Brave. Or daft.'],
  armour: ['That\'s fine armour.', 'Off to fight something, are we?', 'Ooh, shiny.'],
  fire: ['Fire! Fetch water!', 'Something\'s burning!', 'Smoke! Where\'s it coming from?'],
  harm: ['Oi! Leave our animals alone!', 'Hey! That\'s my hen!', 'Stop that this instant!'],
  friend: ['Hello, friend!', 'Good to see you!', 'Ah, it\'s you!'],
  cross: ['Hmph.', 'Keep away from my animals.', 'I\'m watching you.'],
  drought: ['So dry. If only it would rain.', 'The well\'s getting low.'],
  hello: ['Morning!', 'Afternoon.', 'Lovely day.', 'Hello there.', 'Busy, busy.'],
};
export const barkOf = (kind, key, salt = 0) => pick(BARKS[kind] || BARKS.hello, key, kind, salt);
// Two neighbours talking (overheard): an opener about the news, and a reply
export function chatterPair(n, a, b) {
  const t = eventText(n.ev, '');
  return [pick([`Did you hear? ${cap(t)}.`, `They say ${t}.`, `${cap(t)}, you know.`], a.key, n.ev.i),
    pick(['Never!', 'I heard that too.', 'Well I never.', 'Who told you that?', 'Hm. I\'ll believe it when I see it.'], b.key, n.ev.i)];
}
// Their manner, in one plain word for the scripted lines' flavour
export const tag = (p) => ({ warm: 'love', gruff: '', shy: '', cheerful: '', dry: '', nosy: '', dreamy: '', fussy: '' }[p.manner] || '');
