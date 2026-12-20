// Cragmoor: World modes (Survival, Peaceful, Creative) and the main menu, drawn over the slowly turning
// world behind it. Laid out like the classic block-game menus, in Cragmoor's own look:
//   main     Singleplayer, Multiplayer, Options, Guide (and a small Continue line for the newest world)
//   single   Select World: this phone's own worlds (not copies of other people's), newest first;
//            Play Selected World, Create New World, Edit, Delete, Back. H.host: pick one to host nearby
//   create   Create New World: name, game mode, seed, goal hints, story, Recipe (recipe.js: a built-in one,
//            or one loaded from a file with Load recipe…; "Custom" once its land is changed), Customise and
//            Describe… (a world written from your words)
//   making   Describe a world (maker.js): the helper's model writing a recipe from the player's words, with
//            its progress and Cancel
//   made     what it wrote (or, without the model, the closest ready-made world): name, intro, land, places,
//            life, story, what was fixed; Create, Tweak (the Customise pages), Try again, Save…, Online server
//   land     Customise land: sliders for the land settings (worldgen.js RANGE), and on to
//   biomes   each kind of land off, normal, more or lots, and
//   kinds    each kind of place and wonder of nature off, few, on or more. From Edit World all three are
//            read-only (H.view): a world's land never changes once it's made
//   edit     Edit World: rename, game mode, goal hints, Creative for guests, its Recipe (to look at), Host
//            for nearby phones, Save recipe… (a file to make another world like it)
//   server   Add Server: the recipe a new online server is made from, and whether its players may use Creative
//   confirm  Are you sure? (deleting)
//   multi    Play Multiplayer: online servers and copies of nearby phones' worlds; Join, Direct Connect,
//            Add Server, Host Nearby, Delete, Refresh, Back
//   direct   Direct Connect: an online server's code or id, or a nearby phone's code
//   nearby   Joining a nearby phone's world again: they host it, you scan (or play your copy alone)
// Works by tapping the screen (drawn and read through k.ui.fitMenu / menuPoint) and with the controller:
// the d-pad moves (▲▼ in a list, then on to the buttons), ◀▶ change a setting, A picks, B goes back,
// X and Y are shortcuts shown on each page. The menu's state is `H`, not `S` (it lives through a new seed).

export { MODES, MODE_NAMES, MODE_HELP, modeOf, creativeAllowed, setMode, clearMonsters } from './title/modes.js';
export { homePage, homeState, takePendingHost, setReseed, savedWorlds, refreshServers, multiRows, addRecipe, createFromRecipe, landLabel, chosenPreset } from './title/menu.js';
export { DESCRIBE_EXAMPLES } from './title/describe.js';
export { SLIDERS, BIOME_LIST, KIND_LIST, ERA_LIST, REALM_LIST, GIANT_LIST } from './title/land.js';
export { titlePage } from './title/pages.js';
export { titleInput } from './title/input.js';
export { playedAt, startingStep, drawTitle } from './title/draw.js';


