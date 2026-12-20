# Cragmoor world recipes

A **recipe** is a small JSON file that says what a new world is made of: its land, which places and wonders
are in it and how many, what the villages are called and built from, which creatures live there, the rules,
the story (a built-in one, none, or one written right in the recipe), and the colour of the air. The world
is still made by the game's own generators: a recipe only picks and weighs the parts they already have.

People pick recipes in **Create New World → Recipe**, load them from a file (**Load recipe…**), and save
one from any world (**Edit World → Save recipe…**). **Add Server** makes an online server from one.
**Describe…** has the game helper's model write one from a player's words (`../maker.js`): the world against
`compactSchema()` without the story, then, if asked, a story with only data-only steps; both go through
`repairRecipe`, so whatever the model writes makes a world that plays.

| File | What it is |
|---|---|
| `../recipe.js` | The format: `RECIPE_SCHEMA`, `DEFAULT_RECIPE`, `repairRecipe`, `recipeCatalog`, `recipeGen` and the rest. Pure: loads in Node |
| `base.js` | **The base game**: every setting of every section as designed, as plain data. Tune the base game here; every recipe (built-in or written) is only what it changes on top of it |
| `index.js` | The built-in recipes, in the order Create New World shows them (`BUILTIN`, `{ key, recipe }`; a key never changes once shipped) |
| `default.js` … `compact.js` | The land presets that were there before recipes (Default, Empty, Wild, Bustling, Islands, Mountains, Compact): they make exactly the land they always did |
| `frozen.js`, `volcanic.js`, `cozy.js`, `lantern.js` | Themed worlds: Frozen Isles, Volcanic Wastes, Cozy Village Life (no story, no monsters, you keep your things), Lantern Coast (a story of its own, written as data) |
| `roman.js`, `norse.js`, `pirates.js`, `dynasty.js`, `egyptian.js`, `aztec.js`, `samurai.js`, `medieval.js`, `ages.js` | The eras' worlds (land 4, `../eras/`): Roman Frontier, Norse Fjords, Pirate Isles (hostile crews), Jade Dynasty, Sands of the River Kings, Sun Temple Lakes, Blossom Shogunate, Castle Kingdoms, and Crossroads of Ages (every era) |
| `deep.js` | The deep realms' world (land 5, `../gen/realms.js`): The Underhalls, towns under the mountains |
| `../stories/steps.js` | The kinds of story step, which work in a story written as data, and their fields |
| `../maker.js` | Describe a world: the prompts, the schemas the model writes to, turning its story into chapters, the closest built-in recipe without the model |
| `tools/tests/bots/cragmoor-recipes.mjs` | The test: the format, repair, every built-in recipe, a data-only story played to its end, saving, a guest, a server |

## Presets

`presets/` holds the presets a new world starts from, one recipe file each (`presets/_example.js` says how to
add one): Plain (what Create New World picks first), Classic Plus, Explorer, Living World and Everything.
`"preset": "plain"` in any recipe means "as Plain has it, then what this recipe says"; without one, a recipe
builds on `base.js` (as every recipe from before presets does). The themes here carry no preset: Create New
World puts the one picked under them.

## The format

Every field is optional. Anything left out is as designed, so `{}` is the default world. Numbers that are
amounts are 1 for "as designed", 0 for "none", and more for more.

```json
{
  "format": 1,
  "name": "Frozen Isles",
  "about": "One line for the menu.",
  "world":     { "name": "", "intro": "Shown when the world begins.", "seed": "a number or any word" },
  "land":      { "size": 1, "variety": 1, "ocean": 1.7, "mountains": 1.3, "rivers": 1, "lakes": 1, "trees": 0.6,
                 "plants": 1, "caves": 1, "ores": 1, "volcanic": 0.3, "wonders": 1, "underground": 1,
                 "biomes": { "glacier": 2, "icespikes": 3, "jungle": 0 } },
  "places":    { "places": 1, "villages": 1, "structures": 1, "storyPlaces": true,
                 "kinds": { "icecave": 2, "village:snowy": 2, "temple": 0 },
                 "wonders": { "boulder": 3, "geyser": 0 },
                 "names": { "first": ["Frost", "Rime"], "second": ["holm", "fell"] },
                 "palette": { "wall": "pineplanks", "post": "pinelog", "floor": "", "roof": "darkplanks", "shape": "gable" } },
  "creatures": { "hostile": true, "animals": 1, "monsters": 1, "spawns": { "fox": 2, "goat": 2, "turtle": 0 } },
  "rules":     { "mode": "survival", "dayLength": 1, "startKit": [["apple", 3], ["torch", 4]],
                 "guestCreative": false, "keepInventory": false, "goalHints": false, "fireSpread": true },
  "story": "moor",
  "settlements": { "eras": { "roman": 2, "egyptian": 1 }, "towns": 1.5, "cities": 1, "citySize": 1.2, "walls": 1,
                   "ports": 1, "detail": 1, "crews": "friendly" },
  "weather":   { "climate": "cold", "wind": 2, "frequency": { "blizzard": 2, "sandstorm": 0 }, "biomes": { "taiga": "stormy" } },
  "seasons":   { "on": true, "length": 7, "fixed": null, "start": "winter", "winterCrops": 0.4 },
  "skies":     { "clouds": 1, "systems": 1, "events": 1, "fronts": true, "weatherMatters": true, "life": true,
                 "water": true, "sea": true, "redMoon": true, "winter": true, "microclimates": true, "seasonal": true },
  "pastimes":  { "fastTravel": true, "travelCost": 1, "roads": true, "boards": true, "bounties": 1, "fruit": 1,
                 "buffs": true, "skills": true, "skillPace": 1 },
  "theme":     { "fog": "#c8dcf0", "haze": 0.3 }
}
```

- **land** is the world's land settings (`worldgen.js` `DEFAULT_GEN` and `RANGE`): the same numbers as the
  Customise sliders. `biomes` weighs each kind of land: 0 off, 1 normal, 2 more, 3 lots.
- **places**: `places`, `villages` and `structures` are how many of each family (the sliders). `kinds` turns
  each kind of place off (0), down (0.4), as designed (1) or up (to 2); one-of-a-kind big places (castles,
  cities, Emberhold…) go no higher than 1. `village:<kind>` weighs one kind of village (`village:fishing`).
  `wonders` weighs each wonder of nature (0 to 3). `storyPlaces` keeps a story's places even where places are
  thinned out (on by itself when the recipe has a story). `names` gives place names their own halves
  (Frost + holm = Frostholm; at least two of each). `palette` builds villages' houses of other blocks
  (empty: as their land has it).
- **creatures**: `hostile: false` means no monsters at night; `animals` and `monsters` scale how many there
  are at once; `spawns` weighs each kind (0 never, up to 3).
- **rules**: the game mode new players start in, how long a day lasts (2 is twice as long), what you start
  with (not in Creative; `book:<id>` for one of the recipe's own story's books, `pick:iron:keen` for an
  enchanted tool), Creative for guests, keeping your things when you die, goal hints, and whether fire spreads
  (`fireSpread`, on unless set false: off, fire burns only where it's lit and never burns anything away; the
  world's Options → Fire spreads changes it later, `fire.js`).
- **settlements** (land 4, every new world; `../eras/README.md`): `eras` weighs the eras villages, towns and
  cities are built in (0 to 3: `frontier`, `medieval`, `norse`, `roman`, `egyptian`, `samurai`, `aztec`,
  `dynasty`, `pirates`; none listed: the Frontier's light villages, as the first worlds had). A single
  `"era": "roman"`, a list, or other words (`viking`, `rome`, `japan`, `china`, `pirate`) are repaired in.
  `towns` and `cities` are how many (0 none, the default; 1 some; up to 3), `citySize` how big (0.5 to 4: 1 normal, 2 vast, 3 huge, 4 colossal, cities up to 220 blocks across with a
  second ring of streets; words like `"enormous"` are repaired in),
  `walls` how many towns are walled (0 to 2), `ports` harbours and ships where towns meet water (0 to 2),
  `detail` how much is in and round each building (0 plain to 2 rich), `crews` whether pirate ports' crews
  are `"friendly"` (sailors to trade with) or `"hostile"` (corsairs; `"pirates": { "hostile": true }` too).
  An era's settlement is more likely in the lands it suits.
- **realms** (land 5, every new world; `../gen/realms.js`): the deep realms, towns of the deep folk in huge
  caverns far under ground. `count` how many (0 none, 1 as designed: about a third of the big stretches of
  land, up to 3), `size` how big their caverns are and how many homes (0.5 to 2), `depth` how deep (0.5 just
  under the ground, 1 as deep and tall as fits, 2 down by the lava), `kinds` weighs `miners`, `mushroom`,
  `crystal`, `forge` and `ruined` (0 to 3; none listed: all alike; words like `dwarven`, `gems` or `ruins` are
  repaired in), `folk` who builds them (`deep` their own look, `eras` the world's eras, `mixed`, or an era's
  key), and `hidden` how many have no way in from the surface (0 to 1; the default 0.25). `"realms": 2`
  alone sets the count. `deep.js` (The Underhalls) is the world full of them.
- **story**: `"moor"` (the Moor Chronicle), `"none"` (free play), or a story written as data (below).
- **weather** (`climate.js`, `weather.js`): `frequency` weighs each kind of weather, 0 never to 3 lots:
  `clear` (sunny and partly cloudy), `cloudy` (overcast), `rain` (drizzle and rain), `storm` (thunderstorms),
  `snow` (flurries and snow), `blizzard`, `hail` (hail and sleet), `fog` (also the morning mist) and
  `sandstorm` (only over dry lands). `wind` is 0 calm, 1 as designed, 3 gales. `climate` changes every land's
  own (each kind of land has one: deserts dry, jungles tropical, glaciers cold): `normal`, `dry`, `wet`,
  `cold`, `stormy` or `calm`; `biomes` gives one kind of land its own (`{ "desert": "wet" }`). Rain still
  falls as snow in the cold and a sandstorm still needs dry land: the climate sets how often, the place how.
- **seasons** (`climate.js`, `seasons.js`): `on` (false: no seasons), `length` days each (7: a 28-day year,
  1 to 56), `fixed` (one season always: `"winter"`; null: they change), `start` (a new world's first season)
  and `winterCrops` (how fast crops grow in winter, 0 to 1: 0 they wait for spring). Words are repaired in:
  `"seasons": "always winter"` keeps winter, `"seasons": false` turns them off, `"wind": "gale"` is 3.
- **skies** (`../weather/`, every field live on an existing world): `clouds` (0 flat to 3 huge thunderheads),
  `systems` (storms crossing the map, 0 none to 3 lots), `events` (meteor showers, harvest and red moons,
  eclipses, waterspouts, golden calm: 0 none to 3 often), and true/false: `fronts` (storms seen coming),
  `weatherMatters` (cold, wet, heat and lightning in Survival), `life` (rain on crops, barrels, animals and
  villagers sheltering, bugs), `water` (lakes freezing over in deep winter), `sea` (storm waves, rocking boats,
  sailing downwind), `redMoon`, `winter` (snowballs, snowmen, sleds, skating), `microclimates` (windy peaks,
  coastal fog, jungle downpours, dust devils), `seasonal` (spring storms, summer heatwaves, autumn gales,
  winter blizzards). Words: `"skies": "wild"` or `"gentle"`, `true`/`false` (weather matters or not).
- **pastimes** (`../pastimes/`, every field live on an existing world): `fastTravel` (waystones take you to
  each other; off: they only mark the way), `travelCost` (0 free to 3 dear: food, and time passing), `roads`
  (paths and cobbles speed walkers and horses), `boards` (towns' noticeboards), `bounties` (0 none to 3: more
  and better paid), `fruit` (0 none to 3: how much fruit trees bear), `buffs` (dishes' buffs), `skills` and
  `skillPace` (0.25 slow to 3 fast). `"pastimes": false` turns them off.
- **theme**: the colour of the air (`fog`, `#rrggbb`) and how thick it is (`haze`, 0 to 1).
- **talk** (`talk/`): how villagers talk. `chattiness` 0 to 2 (how often they speak up as you pass; 0 never),
  `gossip` 0 to 3 (how fast news spreads through a town and between towns; 0 only those who saw it), `hints`
  0 to 3 (how soon and how plainly they hint at the story's next lead when you're stuck), `unreliable` 0 to 1
  (the share who tell tales), `voices` (speak aloud with the phone's voices), `model` (false: the game's own
  lines, never the on-phone model), and `people`: personalities by a villager's or story character's name,
  `{ "Bram": { "job", "manner", "quirk", "likes": ["honeycake"], "dislikes": [], "secret", "unreliable" } }`
  (up to 12). `"talk": "off"` keeps villagers quiet. Every part can change on a world already made.
- **towns** (`towns/`): living towns. `life` 0 to 2 (villagers' days: work, meals, the tavern, their own beds;
  0 they wander as before), `repair` 0 to 3 (how fast builders mend broken blocks), `growth` and `decline` 0 to 3
  (thriving towns build new houses, farms, stalls and towers; struggling ones lose families and fields),
  `settlers` 0 to 3 (ruins resettled, hamlets founded by the roads), `commissions` (friendly villagers build for
  the player and do favours), `trust` 0 to 10 (the friendship that takes), `traders` and `bandits` 0 to 3 (on the
  roads; bandits 0 by default), `economy` 0 to 2 (how much prices follow a town's stock; 0 fixed) and `festivals`.
  `"towns": "off"` keeps towns as they were made. Every part can change on a world already made.
- **community** (`community/`): what players build with the world's people. `charters` (a Town Charter founds a
  town of your own), `movers` 0 to 3 (how soon villagers move into it; 0 never), `projects` 0 to 3 (how often towns
  take on a shared project; 0 never) and `projectSize` 0.5 to 2 (how much one needs), `roles` (party roles and
  goals) and `perks` 0 to 2 (how strong a role's perk is), `addWorld` `"off"`, `"creative"` or `"on"` (adding
  things from the chat: never, in Creative only, or in Survival too as a town's commission) and `addPieces`
  1 to 12 (pieces in one addition). `"community": "off"` turns it all off. Every part can change on a world already made.
- **giants** (land 4, `../gen/giants.js`): really big builds, one at most in each 3 × 3 regions, away from
  cities, Emberhold and where you start: `amount` (0 none, the default; 1 some; up to 3), `scale` (1 large,
  2 huge, 3 colossal) and `kinds` weighing each (0 to 3): `citadel`, `pyramid`, `temple`, `statue`, `wall`,
  `bridge`, `ship` (in deep sea), `ruins` (a ruined arena). Words are repaired in: `"giants": "a colossal
  castle and pyramids"`, `"kinds": ["fortress", "colosseum"]` (castle, fortress and keep are a citadel; arena
  and colosseum the ruins), `"scale": "huge"`; kinds without an amount make some, an amount without kinds
  every kind. A world with giants or a town size over 2 is new to phones from before them: they're told to
  update to join it.

## Writing a story into a recipe

`story` may be a whole story in the `stories/` format (`../stories/README.md`), with no code: its own
books, places chosen by kind, characters, chapters of steps, choices and endings. `recipes/lantern.js`
uses every part. The engine runs it as the story `custom`; its books are numbered from 9001.
In a land 5 world it may send you to a deep realm (`realm`, `realm:<kind>`, its heart `realmheart`, the way
down `realmgate`). In a land 4 world its places may be the eras' (a `forum`, a `meadhall`, a `ship`: `ERA_PLACE_KINDS`) and
its characters may take an era's `role` (`"role": "captain"`: the title, colour and a place of the role's
kind come with it; `../stories/README.md`).

- **Steps that work as data:** `talk`, `read`, `visit`, `bring`, `choose` (by a person, or `at` a place),
  `rebuild` and `rally` (`../stories/steps.js`, `DATA_STEPS`). `win` needs code written for one story (the
  siege of Emberhold) and is left out of a recipe's story, as is `todo`.
- **Places** are found by kind: `{ "kinds": ["lighthouse"], "then": ["dock"] }` is the nearest lighthouse to
  where the world begins, or failing that the nearest dock. `{ "home": true }` is the cottage near where the
  world begins. Kinds a story names are kept in its world even where those places are turned down.
- **Endings:** `endings` is a list of `{ "requires": { "choiceId": "optionId" }, "text": "…" }`; the first
  that fits the choices made is said when the story ends, and stays on the journal's Now page. `end` is said
  when none fits.
- Not in a recipe's story: achievements, memorial-stone texts beyond `stones`, and anything the Moor
  Chronicle's act 2 does with code (Emberhold's siege, the aftermath).

## Repair, never refuse

`repairRecipe(anything)` returns `{ recipe, notes }`: a recipe that works, and what it changed in plain
words. It parses JSON text; moves a field put in the wrong section (`"trees": 2` at the top goes to
`land`); reads numbers from text and words (`"lots"`, `"none"`, `"50%"`, `"twice"`); brings numbers into
range; matches names loosely (`"Snowy Peaks"`, `"castles"`); leaves out what the game doesn't have; and
mends a story (a character with nowhere to be goes home; a step that names nobody talks to the first
character; a step type the game can't run as data, or a book that isn't there, is left out; a story with
no steps left is no story). Repairing a repaired recipe changes nothing.

## Using recipes from code

```js
import { RECIPE_SCHEMA, compactSchema, recipeCatalog, repairRecipe, recipeGen } from './recipe.js';
const { recipe, notes } = repairRecipe(modelOutput);   // anything in, a recipe out
addRecipe(recipe);                                      // title.js: kept on the phone, picked in Create New World
createFromRecipe(recipe, { name, seed, mode });         // title.js: a new world from it, started at once
k.online.createServer(name, { seed, mode, recipe });   // an online server made from it
```

- `RECIPE_SCHEMA` is a JSON Schema (2020-12) built from the game's registries, so new kinds of land, place,
  creature, item and story step appear in it by themselves. `compactSchema()` is the same shape without
  descriptions, with the common items only and no story insides, for a small model's prompt.
- `recipeCatalog({ compact })` is a plain-text list of every part a recipe can name, a line each.
  `roughTokens(text)` estimates its size.
- `recipeGen(recipe)` is the world's land settings (`gen`) from a recipe; `recipeFromGen(gen, base)` the
  other way. `recipeFile(recipe)` is `{ name, text }` for saving it as `<name>.cragmoor-recipe.json`.

## How a recipe reaches a world

- A world keeps its recipe whole as the saved field `recipe` (world scope); the land itself is still `gen`,
  the source of truth for the ground. A world from before recipes has no recipe and plays by today's rules.
- The recipe's extras that change where places are (`kinds`, `wonders`, `names`, `palette`, `keep`) go into
  `gen` only when set, so the default recipe makes exactly plain land 3, byte for byte. A world with any of
  them is welcomed with a world format `RECIPE_WF` (50) higher, so a phone from before recipes is told to
  update rather than making other places for it.
- A guest gets the recipe in the host's welcome; an online server keeps it in `server:meta` (the app's Add
  Server sends `{ seed, mode, recipe }`, checked by `server/games/cragmoor.py`, up to 64 KB).

## Adding a built-in recipe

1. Write `recipes/<key>.js` (`export default { … }`, plain JSON inside), original names and text.
2. Add it to `index.js`. It appears in Create New World and Add Server.
3. Run `node tools/tests/bots/cragmoor-recipes.mjs`: every built-in recipe must be valid, need no repair,
   and make a world that plays.
