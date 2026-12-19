# Cragmoor stories

A story is one data file in this folder. The engine (`../story.js`) runs it and has no story text of its
own, so a new story needs a data file and a line in `index.js`, not a code change. The first story is
**The Moor Chronicle** (`moor.js`). Act 1 (the prologue and chapters 1 to 3) is written; act 2 is a stub
(see "What's left for act 2" below).

| File | What it is |
|---|---|
| `index.js` | Lists the stories (`STORIES`), the default for new worlds, and the Create New World choices. Registers every book. |
| `moor.js` | The Moor Chronicle: books and letters, memorial-stone texts, places, characters and chapters. |
| `library.js` | The land's own books (poems, recipes, almanacs, tales): on library shelves whether a story is on or not. |
| `../story.js` | The engine: progress, steps, places, characters, journal pages, shelves, signs, multiplayer. |
| `../reader.js` | The reader over the game: books, the journal, signs, people talking, the "Are you sure?" choice. |
| `../books.js` | Every book by number. A Book item (`I.book`, 4096) keeps its book's number in `dmg`. |
| `../libraries.js` | Generation (pure): where you begin, the cottage near it, Great Libraries, village libraries, shelf kinds, `nearestPlace`. |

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
  achievements: { start: 'chronicle_begun', choose: 'shard_choice', chapter: { c1: 'chronicle_c1' } },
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

`places: { id: { kinds, then, max } | { home: true } }`

The host finds each place the first time the story needs it: the nearest site of any of `kinds` to where
everyone began (the world's spawn), within `max` blocks (default 1200); then any of `then`; then either
within 2600 blocks; then the nearest of a fixed list of notable kinds. The result is kept in
`S.story.places[id]` (`{ key, kind, n, x, y, z, r }`) and never moves.

- A kind is a place kind from `sites.js` `KIND_NAMES` (`'lighthouse'`, `'monastery'`, `'wizard'`, `'shrine'`,
  `'icecave'`, `'caverns'`, `'city'`, `'greatlib'`, …), a kind of village (`'village:fishing'`), or
  `'library'` (a village with a library house).
- `{ home: true }`: the cottage near where you begin (`libraries.js` homeChunk: always 4 to 12 chunks from
  spawn, on land no other place uses).
- **A new kind of place**: plan it in `sites.js` (a big site in `bigSite`, one a region, or a small one in
  `planSmallBase`, one a chunk), give it a name in `placeName` and `KIND_NAMES`, build it in `buildSites`
  (big) or `SMALL` (small), and keep it pure (from the seed alone: the world worker runs it). Add it to
  `BIG_KINDS` in `libraries.js` if it's a big one, so `nearestPlace` looks in the right list. Add its
  discovery colour to `KIND_COLOR` in `places.js`. Check generation time with the tests (under 25 ms a chunk).

### Characters

`characters: { id: { name, title, at, color, from, talk: { chapterId: [lines] } } }`

- `at`: the story place they live at. The first place-`home` character stands inside the cottage; others
  stand on open ground just outside their place.
- `from`: the step from which they're there (null: always). The host brings them in (a villager with
  `prof: 'story'`, `house: id`) when a player is within 72 blocks. They can't be hurt.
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
| `rumours` | What villagers say (their Chat row) while it's the step to do. |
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
| `choose` | `choice`, `options: { opt: { who, label, item, confirm, say, give, learned, done } }` | someone picks an option, talking to its `who`, after "Are you sure? This changes the story" (`confirm` adds a line). `item`: what they must hand over. Sets the flag `choices[choice].flag` to the option id, and records who chose |
| `todo` | | never: a placeholder (the end of what's written) |
| `rebuild`, `rally`, `win` | | stubs for act 2: they never complete yet |

### Text templates

In any journal, learned, rumour or book text:

- `{place:id}`: the story place's name in this world (`Oldglen Light`)
- `{dir:id}`: which way it lies from the cottage (from where you began, for `home`): `north-east`
- `{dist:id}`: about how far (`about 550 blocks`)
- `{who:id}`: a character's name
- `{by:choice}`: who made a choice: `I` on that player's phone, their name on everyone else's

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
- `storyMessages(T)`: the multiplayer messages, set up once (game.js).
- `_debug.story` has these for tests; `tools/tests/bots/cragmoor-story.mjs` walks act 1.

## Ids

- Blocks: 256 Sign (meta & 3 facing, & 4 a road's signpost), 257 Memorial Stone (meta: `MEMORIAL` index).
- Items: 4096 Book (dmg: book number), 4097 Wayfarer's Journal, 4098 Chronicle Map, 4099 Heart-shard.
  Next free: block 258, item 4100.
- Book numbers: 1 to 999 the land's books (`library.js`, 1 to 15 used); 1001 up the Moor Chronicle's
  (1001 to 1015 used). A new story takes the next free thousand.
- Saved fields (`saved.js`): `story`, `shelves`, `signs` (world), `reading` (player).
- Achievements: `chronicle_begun`, `chronicle_c1`, `shard_choice`, `chronicle_act1`, `bookworm`.

## Writing a new story

1. Copy the shape of `moor.js` into `stories/<id>.js` with a new `id` and `bookBase` (2000, 3000, …).
2. Add it to `STORIES` in `index.js`. It appears in Create New World's Story choices.
3. Use the existing place kinds where you can. A new kind needs generation work (see Places).
4. Write the steps. Keep each `journal` in the player's voice and saying where to go (a direction and a
   place name, never coordinates). Give every step a rumour or two, so villagers can point the way.
5. Add achievements to `games/games.js` and name them in the story's `achievements`.
6. Test it: copy the walkthrough part of `tools/tests/bots/cragmoor-story.mjs`.

## What's left for act 2 (The Moor Chronicle)

Act 1 ends at step `c3.home`: Wren tells of the old north road and the fortress **Emberhold**. The step
after it is `c4.todo`, a placeholder whose journal says the story continues in a later update. Act 2, to be
written in `moor.js` and the engine:

- **Emberhold**: a new big place kind (a great fortress), placed 1,500 to 2,500 blocks from spawn
  (one per world, found by the story, not stumbled on). Not placed yet. Add it to `places` as `emberhold`.
- **The Deserters choice** (`choices.deserters`): the Regent's deserters, spared or turned in (flag
  `deserters`).
- Gathering allies (`rally` steps), the Great Library's deeper volumes (new books with
  `where.shelves: ['great']` and `chronicle` numbers after 12), rebuilding (`rebuild`), the march on
  Emberhold and the siege, with many AI fighters who can die (`win`), the Ashen Regent, a young Cragmaw
  bursting up.
- **The Seal choice** (`choices.seal`) and three endings: The Long Quiet (re-seal; easier with the monks'
  song, flag `shard: 'monks'`), The Relighting (slay and relight; the wizards' help, `shard: 'wizards'`),
  The Crown Mended (spare the Regent).
- Fill in `STEP_TYPES.rally`, `rebuild` and `win` in `story.js`, and remove the `todo` step.
