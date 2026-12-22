// The arcade's word codes, read the same way everywhere (the scanner, the paste box, a link opened from a
// QR): what kind of code some text is, and the link a QR carries for it (docs/online.md → Codes). The word list
// is the server's (server/accounts/codes.py; bots/kit-codes.mjs checks they match). Pure: no DOM, no network.
//
//   readCode(text)        { kind: 'player' | 'friend' | 'invite', code } or null ("That's not a Fold Arcade
//                         code"): a link with #p= / #f= / #w=, or the bare words in any case and spacing;
//                         the number of words says the kind (6 player = PRIVATE, 4 invite; 5 friend: older versions'
//                         friend codes, known only to say they're gone)
//   codeLink(kind, code)  'https://andrewbeers.me/fold-arcade/#w=otter-maple-ruby-cedar'
//   linkHash(hash)        the code a page was opened with (location.hash), or null

export const SITE = 'https://andrewbeers.me/fold-arcade/';
export const KINDS = { player: { words: 6, tag: 'p' }, friend: { words: 5, tag: 'f' }, invite: { words: 4, tag: 'w' } };
export const WORDS = [
  'acorn amber anchor apple arrow aspen autumn badge bagel bamboo banjo barley basil beach kitten bean',
  'berry birch biscuit blaze bloom blossom bramble branch breeze brick bridge brook bubble bucket bunny',
  'butter cabin cactus camel candle canoe canyon carrot castle cedar cello cherry chess cider citrus',
  'clay cliff clover cobalt cocoa comet copper coral cotton cougar crane crayon cricket crystal cupcake',
  'daisy dawn delta denim desert dingo dolphin donut dragon dream drum dune eagle echo elbow elm ember',
  'emerald engine falcon fawn feather fern fiddle fig finch flame flint flute forest fossil fox frost',
  'fudge galaxy garden garnet gecko ginger glacier glider globe goose granite grape gravel guitar gull',
  'harbor harp hazel heron hickory hill honey horizon hummus igloo indigo iris island ivory ivy jacket',
  'jade jaguar jasmine jelly jewel jigsaw juniper kayak kettle kiwi koala lagoon lantern lark laurel',
  'lava lemon lilac lily lime linen lotus lunar magnet mango maple marble meadow melon meteor mint',
  'mitten moose moss muffin nectar nest noodle nutmeg oak oasis ocean olive onyx orbit orchid otter owl',
  'paddle panda papaya parrot peach pebble pepper pickle pine planet plum pocket polar pony poppy',
  'prairie pretzel puffin pumpkin quail quartz quill rabbit radish rain raven reef ribbon river robin',
  'rocket ruby saddle saffron sage salmon sand satin school scarf shell sierra silver sky slate sleet',
  'snow sparrow spruce squid star stone storm summer sun swan taco teal thistle thunder tiger timber',
  'toast topaz tulip tundra turtle valley velvet violet volcano waffle walnut walrus willow window',
  'winter wizard wolf yarn zebra zinc zipper',
].join(' ').split(' ');
const WORD_SET = new Set(WORDS);
const BY_TAG = { p: 'player', f: 'friend', w: 'invite' };

function words(text) {
  const parts = String(text || '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
  return parts.length && parts.every((p) => WORD_SET.has(p)) ? parts : null;
}

export function readCode(text) {
  const s = String(text || '').trim();
  if (!s || s.length > 300) return null;
  const m = s.match(/#([pwf])=([^&\s]*)([^&]*)/i);           // (what follows a pasted link is not the code, unless its dashes became spaces)
  const need = m && KINDS[BY_TAG[m[1].toLowerCase()]].words;
  const parts = m ? [words(m[2]), words(m[2] + m[3])].find((p) => p?.length === need) : words(s);
  if (!parts) return null;
  const kind = Object.keys(KINDS).find((k) => KINDS[k].words === parts.length);
  if (!kind) return null;
  return { kind, code: parts.join('-') };
}

export const codeLink = (kind, code) => `${SITE}#${KINDS[kind].tag}=${code}`;

export function linkHash(hash) {
  return /^#[pwf]=/i.test(String(hash || '')) ? readCode(hash) : null;
}
