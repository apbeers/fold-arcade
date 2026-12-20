# Cragmoor stories

A story is one data file in this folder. The engine (`../story.js`) runs it and has no story text of its
own, so a new story needs a data file and a line in `index.js`, not a code change. The first story is
**The Moor Chronicle** (`moor.js`), in two acts: act 1 (the prologue and chapters 1 to 3: Wren, the
lighthouse, the monks and the wizards, the heart-shard) and act 2 (chapters 4 to 6 and an epilogue: the long
road to Emberhold, the Deserters, gathering allies, the siege, the Regent and the young Cragmaw, three
endings). See "The Moor Chronicle's act 2" below for the parts outside the data file.

The engine's other parts live beside it in `games/cragmoor/` (`reader.js` the reader, `libraries.js` and
`emberhold.js` the places they need, `siege.js` the siege); the maps below are generated from file headers.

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

Every field of a story's data file (books and letters, memorial stones, places, characters, chapters and
steps, leads, text templates, choices and flags): [`format.md`](format.md). Read it before writing or changing
a story.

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
