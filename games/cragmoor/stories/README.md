# Cragmoor stories

A story is one data file in this folder. The engine (`../story.js`) runs it and has no story text of its
own, so a new story needs a data file and a line in `index.js`, not a code change. The first story is
**The Moor Chronicle** (`moor.js`), in two acts: act 1 (the prologue and chapters 1 to 3: Wren, the
lighthouse, the monks and the wizards, the heart-shard) and act 2 (chapters 4 to 6 and an epilogue: the long
road to Emberhold, the Deserters, gathering allies, the siege, the Regent and the young Cragmaw, three
endings). See "The Moor Chronicle's act 2" below for the parts outside the data file.

| File | What it is |
|---|---|
| `index.js` | Lists the stories (`STORIES`), the default for new worlds, and the Create New World choices. Registers every book. |
| `moor.js` | The Moor Chronicle: books and letters, memorial-stone texts, places, characters and chapters. |
| `library.js` | The land's own books (poems, recipes, almanacs, tales): on library shelves whether a story is on or not. |
| `../story.js` | The engine: progress, steps, places, characters, journal pages, shelves, signs, multiplayer. |
| `../reader.js` | The reader over the game: books, the journal, signs, people talking, the "Are you sure?" choice. |
| `../books.js` | Every book by number. A Book item (`I.book`, 4096) keeps its book's number in `dmg`. |
| `../libraries.js` | Generation (pure): where you begin, the cottage near it, Great Libraries, village libraries, shelf kinds, `nearestPlace`. |
| `../emberhold.js` | Generation (pure): Emberhold, the one fortress in each world, and its camp; the plan's lists (gate, levers, seal, posts, banners, traders). |
| `../siege.js` | The siege of Emberhold: the garrison, the war bell, allies, archers, the gate, the Regent, the young Cragmaw, losing. |
| `../aftermath.js` | What each ending changes in the world afterwards (festival, relit lamps, Emberhold at peace). |
| `steps.js` | The kinds of step in words, the fields each uses, and which work in a story that is only data (a world recipe's). |

## Files

<!-- filemap: .. story.js books.js aftermath.js -->
| File | What it is |
|---|---|
| `../aftermath.js` | What stays changed in the world after a story's ending (the Moor Chronicle's choice at the keep of Emberhold, its `siege.ends` choice). |
| `../books.js` | Every book in the game, by number. |
| `../story.js` | The story engine. It runs a story written as data (stories/<id>.js, explained in stories/README.md): chapters of steps (talk to someone, read a book, visit a place,… |
<!-- /filemap -->

<!-- filemap: . -->
| File | What it is |
|---|---|
| `index.js` | Every story the game knows, and the land's own books. |
| `library.js` | The land's own books, on library shelves and in chests whether a story is on or not: poems, recipes, almanacs, local legends. |
| `moor.js` | "The Moor Chronicle", the first story. |
| `steps.js` | The kinds of story step, in words, with the fields each one uses. |
<!-- /filemap -->

## How it plays

- A new world asks **Story** in Create New World: a story, or None (free play). `S.story.id` is the story's
  id or `'none'`. Edit World turns a world's story off and on (`S.story.off`). A world from before stories
  gets the default story, not begun: it begins when someone talks to its first character.
- A new world starts with the story's `start.letter` in the bag.
- Each chapter is a list of **steps**, done in order. The step to do is `S.story.step` (null: the first).
  The journal's **Now** page shows that step's `journal` text. When a step is done, its `learned` text joins
  the **Known** page, its `give` goes to whoever did it, its `ink` places go on the Chronicle Map, and the
  next step whose `requires` flags fit becomes the one to do.
- Everything is shared by everyone in the world and saved with it (`S.story`, scope `'world'`). The host
  runs it. A guest's actions go to the host as `storyact` messages; the host sends the whole story back as
  `storyst` when it changes (and every few seconds), rewards as `storygive`, and what someone says as
  `storysay`. Online servers (dedicated.js) run it the same way, with no player of their own.

## The data file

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

### Books and letters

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

### Memorial stones

`stones: { lighthouse: [lines], burned: [...], shrine, city, caverns, cottage, greatlib, wreck }`: what the
memorial stone at each kind of place says. Generation places the stones (block 257, its meta a
`MEMORIAL` index from `defs.js`); a new kind of stone needs a new `MEMORIAL` entry and a `w.set(…, B.memorial,
MEMORIAL.kind)` where that place is built.

### Places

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

### Characters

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

### Chapters and steps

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

### Leads (word of mouth)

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

### Text templates

In any journal, learned, rumour or book text:

- `{place:id}`: the story place's name in this world (`Oldglen Light`)
- `{dir:id}`: which way it lies from the cottage (from where you began, for `home`): `north-east`
- `{dist:id}`: about how far (`about 550 blocks`)
- `{who:id}`: a character's name
- `{by:choice}`: who made a choice: `I` on that player's phone, their name on everyone else's
- `{count:allies}`: how many would march now (`allyCount`)

### Choices and flags

A `choose` step writes `S.story.flags[flag] = optionId` and pushes `{ id, opt, by, day }` to
`S.story.choices` (`by`: the chooser's name, '' alone). Later steps use `requires: { shard: 'monks' }` to
run only on one branch; steps without `requires` run on every branch. The journal's Choices page lists
each `choices` entry of the data: made (who, what) or not yet. The guest's choice goes to the host, which
records it; a choice that arrives when it no longer fits (someone else chose first) is refused and its
item given back.

## The engine's API (story.js)

- `ST()`: the story state (`S.story`). `storyData()`: this world's story data, or null. `storyOn()`.
- `currentStep()`: the step to do (with `chapter` and `ci`), or null when done or none.
- `storyEvent(ev)`: something a player did: `{ type: 'read', book }`, `{ type: 'talk', who }`,
  `{ type: 'bring', who, items }`, `{ type: 'choose', choice, opt, items }`, `{ type: 'visit', place }`,
  or a type of your own. Alone or on the host it's applied; on a guest it goes to the host.
- `STEP_TYPES[type] = { match(step, ev) }`: add a step type, or fill in a stub. `match` returns true when
  the event completes the step. For a step that completes from something the host watches (like `visit`),
  check it in `tickStory` and call `applyEvent` (host only) with `by` the player's id (null for the host's
  own player).
- `placeOf(id)`: a story place, found the first time (host). `findPlace(seed, def, spawn)`: pure.
- `ink(key, place)`, `inkedList()`: the Chronicle Map's marks.
- `talkStory(m, k)`: talking to a character. `openTalk({ title, sub, lines, options })`: someone says
  something (the reader's talk page; `options: [{ label, go, off, why }]`).
- `readBook(n)`, `useShelf(x, y, z)`, `useSign(x, y, z, id)`, `setSign(key, text)`.
- `journalNow()`, `journalKnown()`, `journalLore()`, `journalChoices()`: the journal's pages.
- `allyCount()`: `{ n, houses, tasks }` (host; guests read the host's `S.story.allies`).
- `rewind(id)`: back to an earlier step, forgetting what was learned from it on (a lost siege).
- `optionsOpen(step)`, `offerChoice(step)`: a choice's options as they stand; show them now.
- `storyMessages(T)`: the multiplayer messages, set up once (game.js).
- `_debug.story` has these for tests; `tools/tests/bots/cragmoor-story.mjs` walks act 1,
  `cragmoor-siege.mjs` act 2.

## Ids

- Blocks: 256 Sign (meta & 3 facing, & 4 a road's signpost), 257 Memorial Stone (meta: `MEMORIAL` index).
- Items: 4096 Book (dmg: book number), 4097 Wayfarer's Journal, 4098 Chronicle Map, 4099 Heart-shard.
  Next free: block 258, item 4100. Act 2 added no block or item ids: Emberhold is built of existing blocks
  (its seal is the Carving block with the moon, its stone at the camp `MEMORIAL.emberhold`, 8).
- Book numbers: 1 to 999 the land's books (`library.js`, 1 to 15 used); 1001 up the Moor Chronicle's
  (1001 to 1026 used: act 2's are 1016 to 1026). A new story takes the next free thousand.
- Saved fields (`saved.js`): `story`, `shelves`, `signs`, `aftermath` (world), `reading` (player). The siege
  itself isn't saved (`S.siege`): a siege left half way starts again from the bell.
- Creatures (`mobs.js`, `soldier: true`, `side`): `ally`, `allyarcher` (yours), `guard`, `archer`, `regent`
  (the Regent's), `youngmaw` (side `beast`). Villager trades: `festival`, `monk`, `crystal`,
  `quartermaster`, `steward`.
- Step ids are kept: act 1's `c4.todo` is moved to `c4.wren` (`moved`).
- Achievements: `chronicle_begun`, `chronicle_c1`, `shard_choice`, `chronicle_act1`, `bookworm`,
  `siege_won`, `ending_quiet`, `ending_relight`, `ending_crown`.

## A story written into a world recipe

A world recipe (`../recipes/README.md`) may carry a whole story as data, in this format, with no code and no
line in `index.js`: `recipes/lantern.js` is one. `repairRecipe` checks and mends it; the engine runs it as
the story `custom` (`CUSTOM_STORY`), from the world's saved recipe (`S.recipe.story`, `inlineStory()`), and
registers its books from 9001 (`CUSTOM_BASE` + `n`). Its `id` and `bookBase` are always those.

- **Step types that work as data** (`steps.js`, `DATA_STEPS`): `talk`, `read`, `visit`, `bring`, `choose`,
  `rebuild`, `rally`. `win` is reported by code written for one story (`siege.js`) and `todo` never
  finishes: a recipe's story can't use them.
- **Endings:** `endings: [{ requires: { choiceId: optionId }, text }]`: the first that fits is said when the
  last step is done and stays on the journal's Now page (`endText`); `end` when none fits. Built-in
  stories can use them too.
- Places are by kind (any `STORY_PLACE_KINDS`), characters stand at those places, books can be in chests or
  on shelves of the kinds named in `where`, and `give` may hand over `book:<id>` for the story's own books.
- Not for a recipe's story: `achievements`, Emberhold's `one` place parts beyond finding it, and anything
  act 2 of the Moor Chronicle does in code.

## Writing a new story

1. Copy the shape of `moor.js` into `stories/<id>.js` with a new `id` and `bookBase` (2000, 3000, …).
2. Add it to `STORIES` in `index.js`. It appears in Create New World's Story choices.
3. Use the existing place kinds where you can. A new kind needs generation work (see Places).
4. Write the steps. Keep each `journal` in the player's voice and saying where to go (a direction and a
   place name, never coordinates). Give every step a rumour or two, so villagers can point the way.
5. Add achievements to `games/games.js` and name them in the story's `achievements`.
6. Test it: copy the walkthrough part of `tools/tests/bots/cragmoor-story.mjs`.

## The Moor Chronicle's act 2

The data is in `moor.js` (chapters `c4` The Long Road, `c5` Gathering, `c6` The Siege of Emberhold, `ep`
Afterwards). Three parts of the game serve it, and know nothing of its text:

- **Emberhold** (`emberhold.js`): one per world, 1,500 to 2,500 blocks from spawn, chosen from the seed on
  the flattest dry land of up to 72 candidates (a region a big site already uses only if nothing better).
  A square fortress 93 blocks across with a moat, outer and inner curtain walls, 25 towers, a gatehouse with
  a plank gate and two levers, barracks, armoury, stables, a training yard, a great hall, and the keep with
  the throne and the moon seal over a shaft down to the young Cragmaw's crystal chamber; the camp with the
  war bell outside, on the road from the gate. Built a chunk at a time like every big site (`sites.js`
  `bigSite` asks `emberholdIn` first; regions outside its ring never work its plan out). Its plan lists what
  the rest uses: `levers`, `gateShut`/`gateUp`, `seal`, `posts` (archers on towers, guards in the wards and
  keep), `banners`, `traders`, `camp.bell`, `camp.wake`.
- **The siege** (`siege.js`): the garrison while the ending is to come; the war bell (when the step is `win`
  `bell`) brings the rallied allies (14 at once, the rest as reinforcements); soldiers' AI is
  `soldierStep`, called by `mobs.js` for `soldier` creatures; arrows are `S.bolts`. Sends `win` events for
  `gate` (open by lever, by hand or by ram), `regent` and `beast` (both `yields`: they kneel at 1 HP). Nobody
  alive near the fortress: `loseSiege` (fighters gone, seal mended, `rewind` to the bell, wake at the camp).
  Every hit on a player goes through `harmPlayer` (soldiers aren't monsters: Peaceful players get a gentle
  hit, and the garrison only goes for them once the siege is on or they've struck one).
- **The endings** (`aftermath.js`): the choice at the keep (`c6.seal`, offered `at: 'keep'`) sets
  `flags.seal`: `quiet` (needs the monks' shard; the fallback), `relight` (the wizards'), `crown` (the
  deserters spared and their letters read). Each has two epilogue books and a lasting change, carried out
  by the host near players as the ground loads.

To change the fight's size, see `SIEGE` in `siege.js` (allies at once, garrison at once, total cap).
