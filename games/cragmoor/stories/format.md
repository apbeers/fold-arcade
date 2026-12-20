# A story's data file (`games/cragmoor/stories/<id>.js`)

The format of a story's data, field by field (the map of stories: [`README.md`](README.md)).

```js
export default {
  id: 'moor', title: 'The Moor Chronicle', blurb: '…',
  bookBase: 1000,                    // its books are numbers bookBase + n (never change either once shipped)
  start: { letter: 'wren_letter' },  // a book id given to a new world's player
  books: [ … ], stones: { … }, places: { … }, characters: { … }, chapters: [ … ],
  choices: { shard: { title: 'The Shard', flag: 'shard' } },
  achievements: { start: 'chronicle_begun', choose: 'shard_choice', chapter: { c1: 'chronicle_c1' },
    flags: { 'seal:quiet': 'ending_quiet' }, steps: { stepId: 'achievement' } },   // also on a flag's value, a step done
  moved: { 'c4.todo': 'c4.wren' },   // a step id a newer version took away -> the step in its place
  allies: { base, house, task, tasks, flags: { flag: { value: n } }, trust: { flag, is, by } },   // rally steps
  siege: { ends: 'seal' },           // siege.js: the choice that ends it (the garrison stands until then)
};
```

## Books and letters

`{ n, id, title, author, pages: [text, …], chronicle, where }`

- `n`: the book's number within the story (1, 2, …). Its item is `I.book` with `dmg = bookBase + n`.
  **Never renumber**: players' bags keep the number. Add new books with new numbers.
- `pages`: short screens of text, `\n` for a new line, about 400 letters each. A longer page runs onto
  another screen by itself.
- `chronicle`: its place on the journal's **Lore** page (the history in order, with a gap for each one you
  haven't read). Letters and gifts leave it out.
- `where.shelves`: the library kinds whose shelves may hold it: `'library'` (a village's), `'great'` (a
  Great Library), `'wizard'` (a wizard's tower), `'deep'` (a buried city's hall of records), `'cottage'`.
- `where.chests`: chest kinds it may turn up in (`structures.js` LOOT keys: `'castle'`, `'wreck'`, …), at
  `where.chance` (default 0.1). A story's books only turn up while that story is on.
- Text may use the templates below.

## Memorial stones

`stones: { lighthouse: [lines], burned: [...], shrine, city, caverns, cottage, greatlib, wreck }`: what the
memorial stone at each kind of place says. Generation places the stones (block 257, its meta a
`MEMORIAL` index from `defs.js`); a new kind of stone needs a new `MEMORIAL` entry and a `w.set(…, B.memorial,
MEMORIAL.kind)` where that place is built.

## Places

`places: { id: { kinds, then, max } | { home: true } | { one, part } }`

The host finds each place the first time the story needs it: the nearest site of any of `kinds` to where
everyone began (the world's spawn), within `max` blocks (default 1200); then any of `then`; then either
within 2600 blocks; then the nearest of a fixed list of notable kinds. The result is kept in
`S.story.places[id]` (`{ key, kind, n, x, y, z, r }`) and never moves.

- A kind is a place kind from `sites.js` `KIND_NAMES` (`'lighthouse'`, `'monastery'`, `'wizard'`, `'shrine'`,
  `'icecave'`, `'caverns'`, `'city'`, `'greatlib'`, …), a kind of village (`'village:fishing'`), or
  `'library'` (a village with a library house).
- **A place in an era's town or city** (land 4, `eras/`): a town's centre and its special buildings are
  places too, by the kinds their era names (`ERA_PLACE_KINDS` in `eras/index.js`): `square`, `inn`, `hall`,
  `market`, `chapel`, `marketsquare`, `cathedral`, `keep`, `guildhall`, `tavern`, `mill` (Frontier and
  Medieval); `thingstead`, `meadhall`, `grove`, `boathouse` (Norse); `forum`, `temple`, `basilica`, `arena`,
  `baths`, `aqueduct` (Roman); `obelisksquare`, `pyramid`, `palmgrove`, `house of records` (Egyptian);
  `shrineyard`, `castle`, `dojo`, `teahouse`, `blossom court`, `shrine` (Samurai); `templeplaza`,
  `ball court`, `floating garden`, `house of eagles` (Aztec); `palacesquare`, `palace`, `pagoda`,
  `examination hall`, `silk market` (Dynasty); `harbourfront`, `fort`, `governor's house` (Pirates); and in
  any port, `harbour` and `ship` (a ship at anchor you can board). `nearestPlace` finds them inside the
  settlements, like any place: `{ kinds: ['forum'], then: ['village'] }`. A world with no town of that era
  falls back to `then`.
- **A deep realm** (land 5, `gen/realms.js`): `realm` (any, its heart's middle), `realm:miners`, `realm:mushroom`,
  `realm:crystal`, `realm:forge`, `realm:ruined` (a kind), `realmheart` (the heart's square) and `realmgate` (the
  top of its way down; a hidden realm has none). They lie deep under ground: give a `then` for older worlds,
  `{ kinds: ['realmheart'], then: ['caverns', 'mine'] }`.
- `{ home: true }`: the cottage near where you begin (`libraries.js` homeChunk: always 4 to 12 chunks from
  spawn, on land no other place uses).
- `{ one: 'emberhold', part }`: a place there's only one of in a world (`sites.js` `oneSite`): the fortress
  itself, or a part of it (`'camp'`, `'keep'`) with its own name, spot and size.
- **A new kind of place**: plan it in `sites.js` (a big site in `bigSite`, one a region, or a small one in
  `planSmallBase`, one a chunk), give it a name in `placeName` and `KIND_NAMES`, build it in `buildSites`
  (big) or `SMALL` (small), and keep it pure (from the seed alone: the world worker runs it). Add it to
  `BIG_KINDS` in `libraries.js` if it's a big one, so `nearestPlace` looks in the right list. Add its
  discovery colour to `KIND_COLOR` in `places.js`. Check generation time with the tests (under 25 ms a chunk).

## Characters

`characters: { id: { name, title, at, color, from, requires, gone, talk: { chapterId: [lines] } } }`

- `at`: the story place they live at. The first place-`home` character stands inside the cottage; others
  stand on open ground just outside their place.
- `from`: the step from which they're there (null: always). The host brings them in (a villager with
  `prof: 'story'`, `house: id`) when a player is within 72 blocks. They can't be hurt.
- `requires: { flag: value }`: only there while the flags are so (Ismay, after The Crown Mended); `gone:
  { flag: value }`: gone once any is so (Maudry, once the deserters are turned in). The host takes them
  away when it stops fitting.
- `role` (in a story written as data): one of the eras' roles (`ERA_ROLES` in `eras/index.js`, listed in the
  recipe catalog: `elder`, `innkeeper`, `knight`, `abbot`, `guildmaster`, `jarl`, `skald`, `seer`, `senator`,
  `centurion`, `augur`, `pharaoh`, `priestess`, `scribe`, `daimyo`, `sensei`, `teamaster`, `speaker`,
  `sunpriest`, `ballplayer`, `magistrate`, `scholar`, `merchant`, `captain`, `governor`, `quartermaster`). It gives
  the character the role's title and colour when the story gives none, and when `at` is left out, a place of
  the role's kind (a senator at a `forum`, a captain on a `ship`), else a village.
- `talk`: what they say when no step wants them: the latest chapter at or before the story's.
- Talking to them (using them, like any villager) does `talk` and `bring` steps that name them, and
  offers a `choose` step's options that name them.

## Chapters and steps

`chapters: [{ id, title, label, act, steps: [step, …] }]` (`label`: what the journal calls it, like "Prologue"; otherwise "Chapter N")

Every step has an `id` (unique in the story; saves keep it, so don't rename one a player may be on),
a `type`, and:

| Field | Meaning |
|---|---|
| `journal` | The journal's Now page while it's the step to do, in the player's own voice. |
| `learned` | Added to the Known page when it's done. |
| `rumours` | What villagers say (their Chat row) while it's the step to do; also the step's lead when it has no `clues` (below). |
| `clues` | Optional: the step's lead, plainer each time, `[rumour, which way, the place, they'll mark it]` (1 to 4 lines, templates allowed). See "Leads". |
| `ink` | Story places inked on the Chronicle Map when it's done ("she marked it on my map"). |
| `give` | What whoever did it gets: `[[spec, n], …]`. A spec is an item key (`'coal'`), `'book:<id>'`, or a tool or armor piece with an enchantment (`'pick:iron:keen'`, `'helm:iron:warded'`). |
| `requires` | `{ flag: value }`: the step is skipped unless the flags match (steps after a choice). |

The step types (`STEP_TYPES` in `story.js`; each says which event completes it):

| type | Fields | Done when |
|---|---|---|
| `talk` | `who`, `say: [lines]` | someone talks to that character |
| `read` | `book`, `shelf` | someone reads that book. `shelf: true`: the first library shelf anyone tries holds it |
| `visit` | `place`, `arrive: [lines]` | someone reaches the place (its place is inked when the step starts) |
| `bring` | `who`, `items: [[spec, n]]`, `need: [lines]`, `say` | someone brings the items to that character (`need` is said until they have them) |
| `choose` | `choice`, `options: { opt: { who, label, item, confirm, say, give, learned, done, requires, after, fallback } }`, `at`, `title`, `sub`, `ask` | someone picks an option, talking to its `who`, after "Are you sure? This changes the story" (`confirm` adds a line). `item`: what they must hand over. Sets the flag `choices[choice].flag` to the option id, and records who chose. `at: place`: offered by the place instead, to whoever stands there (the options come up on their phone, `ask` as the question, again after a while if closed). Only options whose `requires` flags fit and whose `after` steps are done are offered; if none, those marked `fallback`; never none (`optionsOpen`) |
| `rebuild` | `place` | someone rebuilds a house in any burned village (villagers.js, through `talk.rebuilt`); already done when any house has been rebuilt. If the world's `place` isn't a burned village, reaching it does it |
| `rally` | `who`, `need`, `say`, `need_say` | talking to `who` with `need` allies or more (`allyCount`, from the story's `allies`); `need_say` (with `{count:allies}`) until then |
| `win` | `goal` | a feature sends `{ type: 'win', goal }` (siege.js: `bell`, `gate`, `regent`, `beast`) |
| `todo` | | never: a placeholder (the end of what's written) |

## Leads (word of mouth)

When a step becomes the one to do, its lead starts with **one** villager in the town nearest where it points
(its `place`, `at`, or its `who`'s `at`) and spreads like any news (`talk/gossip.js`): through that town over a
day or so, then to near towns. Talking to anyone who knows it counts as finding it: the journal's Now page
writes "What I've heard", from whom and where. The longer the player is stuck, the plainer it gets: a rumour,
then which way, then the place and how far, then they offer to mark it on the map. A step's `clues` lines
are used for those levels in order; without them the game uses `rumours` (or a general line) and adds the
direction and the place itself. The recipe's `talk.hints` sets how soon (0: no leads; 3: quickly) and
`talk.unreliable` how many villagers are tale-tellers (they may point the wrong way and never name the
place; their leads stay "unconfirmed" until a second villager says it or you get there). A `choose` step's
lead only says who to see: big choices stay with the story's own characters. Recipe stories work the same.

## Text templates

In any journal, learned, rumour or book text:

- `{place:id}`: the story place's name in this world (`Oldglen Light`)
- `{dir:id}`: which way it lies from the cottage (from where you began, for `home`): `north-east`
- `{dist:id}`: about how far (`about 550 blocks`)
- `{who:id}`: a character's name
- `{by:choice}`: who made a choice: `I` on that player's phone, their name on everyone else's
- `{count:allies}`: how many would march now (`allyCount`)

## Choices and flags

A `choose` step writes `S.story.flags[flag] = optionId` and pushes `{ id, opt, by, day }` to
`S.story.choices` (`by`: the chooser's name, '' alone). Later steps use `requires: { shard: 'monks' }` to
run only on one branch; steps without `requires` run on every branch. The journal's Choices page lists
each `choices` entry of the data: made (who, what) or not yet. The guest's choice goes to the host, which
records it; a choice that arrives when it no longer fits (someone else chose first) is refused and its
item given back.

