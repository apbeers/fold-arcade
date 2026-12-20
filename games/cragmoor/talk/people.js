// Villagers' talk: who each villager is. A personality (a manner, a quirk, two things they love to be given,
// one they can't stand, a small secret, whether they tell tales) made from the world's seed and the
// villager's key when it's first asked for: never saved, so it's the same every time and costs no save
// space, and old worlds get personalities too. The world's recipe can write anyone's own (recipe.talk.people,
// by a villager's or a story character's name or id): what it gives replaces what the seed made.

import { I, B, ITEMS } from '../defs.js';
import { hashOf, pick, settings, vkey } from './store.js';
import { PROF_NAMES } from '../villagers.js';
import { eraOf } from '../eras/index.js';

export const MANNERS = ['warm', 'gruff', 'shy', 'cheerful', 'dry', 'nosy', 'dreamy', 'fussy'];
const MANNER_WORDS = {
  warm: 'kind and motherly, calls people "love"', gruff: 'short-spoken and blunt, kind underneath', shy: 'quiet, trails off, apologises',
  cheerful: 'bright and chatty, laughs easily', dry: 'deadpan, wry jokes', nosy: 'loves news, asks questions back', dreamy: 'drifts off, talks about the sky and old tales', fussy: 'particular, worries about mess and rules',
};
export const QUIRKS = ['hums while working', 'names every hen', 'collects odd stones', 'keeps a diary of the weather', 'never takes off their hat', 'counts the stars at night',
  'is learning to whistle', 'talks to the bees', 'swears the well is haunted', 'bakes too much bread', 'knits when nervous', 'reads the clouds for luck',
  'keeps a list of every traveller', 'is scared of frogs', 'tells the same joke twice', 'grows giant sweetroot'];
export const SECRETS = ['once got lost in a mine for a whole night', 'can\'t swim, and hides it', 'buried a box of coins under the old tree', 'writes poems nobody has seen',
  'is afraid of the dark', 'borrowed a book from the library years ago and never gave it back', 'saw a light on the moor and never told anyone', 'is saving up to see the sea',
  'broke the well bucket and blamed the wind', 'once met a wizard and still has his hat', 'thinks the cook\'s pies are too salty', 'wants to leave and become a sailor'];
// Gifts: what a villager might love (by trade first) and what they can't stand: item keys in defs.js
const GIFTS = ['apple', 'bread', 'pie', 'honey', 'honeycake', 'fishstew', 'stew', 'berries', 'egg', 'grilledfish', 'feather', 'shard', 'curio', 'lantern', 'compass', 'dye_red', 'dye_blue', 'dye_yellow', 'sweetroot', 'torch'];
// and a cooked dish each loves too (pastimes/kitchen.js), a third like after the two above (which never change)
const DISHES = ['gardenstew', 'tomatosoup', 'herbbread', 'applepie', 'cherrypie', 'plumjam', 'peartart', 'onionsoup', 'fishchowder'];
const PROF_GIFTS = { farmer: ['honeycake', 'pie'], smith: ['coal', 'iron'], fisher: ['grilledfish', 'fishstew'], shepherd: ['dye_blue', 'dye_red'], cartographer: ['compass', 'feather'],
  cook: ['honey', 'egg'], librarian: ['feather', 'curio'], decorator: ['dye_yellow', 'lantern'], hermit: ['moortrout', 'shard'] };
const idOf = (key) => I[key] ?? B[key] ?? -1;
export const giftName = (key) => ITEMS[idOf(key)]?.name || key;

const cache = new Map();
// A villager's personality (m: a villager; or { village, house, name, prof, era } for one not loaded)
export function personOf(m) {
  if (!m) return null;
  const key = m.prof === 'story' ? `story:${m.house}` : vkey(m);
  const own = settings().people?.[m.name] || settings().people?.[key] || (m.prof === 'story' ? settings().people?.[m.house] : null);
  const ck = `${key}|${m.name}|${own ? JSON.stringify(own) : ''}|${settings().unreliable}`;
  if (cache.has(ck)) return cache.get(ck);
  if (cache.size > 400) cache.clear();
  const pool = [...(PROF_GIFTS[m.prof] || []), ...GIFTS].filter((k) => idOf(k) > 0);
  const love = [pick(pool.slice(0, 4), key, 'love1'), pick(GIFTS, key, 'love2'), pick(DISHES, key, 'dish')].filter((v, i, a) => idOf(v) > 0 && a.indexOf(v) === i);
  const hate = GIFTS.filter((k) => !love.includes(k) && idOf(k) > 0);
  const p = {
    key, name: m.name || 'Villager', job: PROF_NAMES[m.prof] || 'villager', prof: m.prof || '', era: m.era ? eraOf(m.era).name || '' : '',
    manner: pick(MANNERS, key, 'manner'), quirk: pick(QUIRKS, key, 'quirk'), likes: love, dislikes: [pick(hate, key, 'hate')],
    secret: pick(SECRETS, key, 'secret'),
    // some tell tales: what they pass on may not be true (the journal marks it unconfirmed)
    unreliable: m.prof !== 'story' && hashOf(key, 'tales') < (settings().unreliable ?? 0.1),
    voice: Math.floor(hashOf(key, 'voice') * 1000),
  };
  if (own && typeof own === 'object') {
    for (const f of ['manner', 'quirk', 'secret', 'job']) if (typeof own[f] === 'string' && own[f]) p[f] = own[f].slice(0, 80);
    for (const f of ['likes', 'dislikes']) {
      const list = (Array.isArray(own[f]) ? own[f] : typeof own[f] === 'string' ? [own[f]] : []).filter((k) => idOf(k) > 0).slice(0, 3);
      if (list.length) p[f] = list;
    }
    if (typeof own.unreliable === 'boolean') p.unreliable = own.unreliable;
  }
  cache.set(ck, p);
  return p;
}
export const mannerWords = (p) => MANNER_WORDS[p?.manner] || p?.manner || '';
// What they think of being given item id: 2 loves it, 1 fine, -1 can't stand it
export function giftTaste(p, id) {
  if (p.likes.some((k) => idOf(k) === id)) return 2;
  if (p.dislikes.some((k) => idOf(k) === id)) return -1;
  return 1;
}
export const giftKeys = () => GIFTS.filter((k) => idOf(k) > 0);
export { idOf };
