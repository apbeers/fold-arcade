# World recipes and the world maker (`recipe/`, `recipe.js`, `maker.js`, `chatmaker.js`, `recipes/`)

Every world is made from a **recipe**: one plain JSON object saying what the world is made of (land, places,
settlements, realms, creatures, rules, story, weather, seasons, the air's colour, giant builds). Create New
World's presets are built-in recipes (`recipes/`); Describe… and the chat write one from a player's words
with the on-phone model (`maker.js`, `chatmaker.js`); the online server takes one too.

## How it fits together

- `recipe.js` is the facade: it assembles the **sections** in `recipe/sections/` (a registry: one file per
  part of a recipe, in `order`) into `DEFAULT_RECIPE`, `RECIPE_SCHEMA`, `repairRecipe` (anything in → a
  working recipe and notes), `recipeGen` (the recipe → the world's land settings, `gen`), `recipeFromGen`,
  the catalog and compact schema the world maker's prompt uses (`recipeCatalog`, `compactSchema`,
  `makerCatalogLines`, `makerSchemaRules`).
- A section (`recipe/sections/_example.js`) owns its schema, defaults, repair, `gen` mapping, catalog text,
  compact schema text and **its class on an existing world** (`existing`: `'live'` — read as the game runs,
  so a change applies at once; `'new-land'` — only land made from now on follows it: allowed only for the
  chunk-local land settings, `LOCAL_KEYS` in `worldgen.js`, which `edit/` pins per region; `'locked'` — fixed
  when the world was made: anything planned across chunks, with `lockedWhy` in player words).
  `existingClass(key, field)` reads it; `edit/` (Change this world, the Change world chat, `maker/patch.js`)
  uses it to change an existing world.
- **Prompts carry only the sections a request is about** (`maker/route.js`): the model reads and writes 4,096
  tokens at most, too few for every section. A keyword router (no model pass) scores each section by its key,
  its `words`, its maker line's words and its fields' names; Make a world and Change something always carry
  the `makerRequired` sections, then the asked-for ones while the prompt fits `ROUTE_BUDGET` (2,400, under
  `PROMPT_BUDGET` 3,000); Change world (`maker/patch.js`) only the asked-for ones. A section left out keeps its
  defaults (Make) or stays as it is (Change), and the model's schema leaves it out too. So a new section
  needs no maker code: give it `makerLines`, `words` (synonyms players use) and, for a rule the model must
  follow when it's in, `makerHints`. `bots/cragmoor-maker.mjs` adds 30 made-up sections and checks every mode
  still fits; `bots/cragmoor-recipes.mjs` keeps each section's own share small (maker lines ≤ 500 tokens,
  compact schema ≤ 600).

## The base game: one file

`recipes/base.js` is the base game: every section's settings as designed, as plain data. **To change the base
game, edit `recipes/base.js`** (nothing else: every world whose recipe leaves a setting out follows it; land
fields change new worlds' land, and the land pins will say so). **To add a setting, add the field to its
section (schema, repair, catalog) plus its default in `recipes/base.js`**. Sections never keep defaults;
running code that needs one reads it from base (as `talk/store.js` `DEFAULTS` does). Built-in recipes in
`recipes/` are only what they change on top of base. `bots/cragmoor-recipes.mjs` checks every field has a
default there and none is left in a section.

## Presets: Plain by default

`recipes/presets/` (a registry: one recipe file each, ordered by `rank`) holds what a new world starts from:
**Plain** (the default: a calm, regular game, every extra system off), Classic Plus, Explorer, Living World,
Everything. A recipe's `preset` field builds it on one (`presetLayer`: each preset on the one it names,
section by section, a field replacing the one below); `repairRecipe` resolves it, so a saved recipe is always
whole. No `preset`: base alone (every recipe and world from before presets). Themes (`recipes/<key>.js`)
carry no preset: New World puts them on the one picked (`builtinRecipe(key, preset)`); the maker and the chat
start from it (`onPreset`: maps merged, so only what was asked is added); Change this world moves a world up or
down (`movePreset`). **To add a preset: copy `recipes/presets/_example.js`** (nothing else; the New World
page, Change world's Preset row, the schema and `bots/cragmoor-presets.mjs` pick it up). Presets stack: one
never turns off what the one it builds on has (the test checks).

## Rules

- **Every world feature is configurable from the recipe and the world maker**: add a section, not code in
  the maker. A recipe without the new part makes exactly the same world as before (default `gen` byte for
  byte: `bots/cragmoor-recipes.mjs`).
- `repairRecipe` never throws and never loses a valid part; a model's mistakes are repaired with a note.
- The recipe is saved whole as the world's `recipe`; `gen` stays the land's truth.
- A system that a recipe can switch off doesn't run when it's off (a `when` on its `system()`): Plain must be
  cheap. Items, blocks and crafting are fixed game content, never a recipe's.

## Files

<!-- filemap: .. recipe.js maker.js chatmaker.js maker/ recipes/ -->
| File | What it is |
|---|---|
| `../chatmaker.js` | Making a world by talking, in the kit's helper chat (k.chat, kit/chat.js). |
| `../maker.js` | The world maker. A player describes a world in their own words ("a frozen archipelago of fishing villages with a ghost story"), and the helper's language model on the… |
| `../recipe.js` | World recipes. A recipe is one plain JSON object that says what a new world is made of: its land (worldgen.js settings, biome by biome), which places stand in it and… |
| `../maker/` | The parts of `maker.js` (it imports and re-exports them). |
| [`../recipes/`](../recipes/README.md) | A **recipe** is a small JSON file that says what a new world is made of: its land, which places and wonders are in it and how many, what the villages are called and… |
<!-- /filemap -->

<!-- filemap: . -->
| File | What it is |
|---|---|
| `homes.js` | World recipes: where a field found in the wrong place belongs, for the fields two sections share a name for. |
| `parts.js` | World recipes: the parts a recipe can name, made from the game's own lists (kinds of land and place, wonders, eras, realms, creatures, items, stories, weather), with… |
| `story.js` | World recipes: a story written as data, right in a recipe (stories/README.md): its schema, and the repair that checks it against the story engine (story.js) and fixes… |
| `util.js` | World recipes' small helpers (pure): reading loose values (numbers as words, yes/no), matching loosely named keys, weighing maps, clamping numbers with a note, and the… |
| `sections/` | The world recipe's sections, one file each; recipe.js orders them by `order` (and `orders`) and builds the format from them. |
<!-- /filemap -->

<!-- filemap: sections -->
| File | What it is |
|---|---|
| `sections/_example.js` | Recipe section 'example': a template. |
| `sections/community.js` | Recipe section 'community': what players build together (games/cragmoor/community/): founding your own town with a town charter and how readily villagers move in,… |
| `sections/creatures.js` | Recipe section 'creatures': monsters at night or not, how many animals and monsters, which creatures turn up. |
| `sections/giants.js` | Recipe section 'giants': really big builds, from large to colossal (land 4 and later, gen/giants.js). |
| `sections/index.js` | @registry each file is one section of the world recipe (recipe/sections/_example.js lists what it exports) The world recipe's sections, one file each; recipe.js orders… |
| `sections/land.js` | Recipe section 'land': the shape of the ground (worldgen.js settings) and how much of each kind of land. |
| `sections/pastimes.js` | Recipe section 'pastimes': travel between waystones (on or off, what it costs, roads' speed), towns' noticeboards and their bounties, how much fruit trees bear and… |
| `sections/places.js` | Recipe section 'places': which places stand in the world and how many, wonders of nature, place names, what village houses are built of. |
| `sections/realms.js` | Recipe section 'realms': the deep realms, towns in huge caverns far under ground (land 5 and later). |
| `sections/rules.js` | Recipe section 'rules': the mode, the day's length, what you start with, keeping your things, fire, pets. |
| `sections/seasons.js` | Recipe section 'seasons': spring, summer, autumn and winter: on or off, how long, one that never changes. |
| `sections/settlements.js` | Recipe section 'settlements': the eras' villages, towns and cities (land 4 and later). |
| `sections/skies.js` | Recipe section 'skies': what the weather does beyond how often each kind comes (weather/): how tall storm clouds tower, weather systems crossing the map, fronts seen… |
| `sections/story.js` | Recipe section 'story': the story the world tells: a built-in one, none, or one written right in the recipe as data (recipe/story.js). |
| `sections/talk.js` | Recipe section 'talk': how villagers talk (games/cragmoor/talk/): how often they speak up as you pass, how fast news travels, how plainly they hint at the story's next… |
| `sections/theme.js` | Recipe section 'theme': the colour of the air and how thick it is. |
| `sections/towns.js` | Recipe section 'towns': living towns (games/cragmoor/towns/): how detailed villagers' days are, how fast towns mend what's broken, grow and decline, how often settlers… |
| `sections/weather.js` | Recipe section 'weather': how often each kind of weather comes, the wind, the climate (climate.js). |
| `sections/world.js` | Recipe section 'world': the world's name, the words shown when it begins, and its seed. |
<!-- /filemap -->

How to write a recipe, every part: `recipes/README.md`.

## Test

`tools/tests/run.sh recipes presets maker chat` (`bots/cragmoor-recipes.mjs`, `bots/cragmoor-presets.mjs`, `bots/cragmoor-maker.mjs`,
`browser/cragmoor-maker.cjs`, `browser/cragmoor-chat.cjs`, with a stand-in for the model).
