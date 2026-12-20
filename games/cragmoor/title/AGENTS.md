# Menus, HUD and controls (`title/`, `title.js`, `screens.js`, `options/`, `guide/` and the UI files beside them)

Everything 2D: the main menu over the turning world, the HUD, the in-game screens (Bag, Craft, Book, Items,
Options, Worlds, Guide), the map, the reader, photo mode, keyboard and mouse. All drawn at 320 × 225 game
pixels on the kit's 2D canvas, over the 3D view.

## How it fits together

- **The main menu** (`title.js`, its parts in `title/`): its state is `H`, not `S`. A page is a function in
  `PAGES` (`title/pages.js`, `title/pages-more.js`) returning its items; `pageOf()` picks the current one;
  `title/input.js` moves through them by touch (`k.ui.fitMenu` / `menuPoint`) and controller; `title/draw.js`
  draws. Game modes (Survival, Peaceful, Creative: each player's own) are `title/modes.js`.
- **In play:** `screens.js` draws the HUD and the screen open in `S.ui` (tabs; `openScreen`, `updateScreen`,
  `closeScreen`); Options rows come from the `options/` registry, Guide topics from `guide/` (through
  `guide.js`). Mouse clicks in menus are `mouseScreen`; keys that aren't kit buttons are `desktop.js`.
- The pause menu is the kit's (START); Cragmoor adds items to it (`menuItems`: photo mode, the album).

## Rules

- Menus work both by tapping the game screen and with the controller (and mouse and keyboard on a computer),
  and always have a visible way to close (✕, B, a tap outside, Esc).
- Text stays below `k.insetTop` (the top 40 rows sit under the status bar); full-width menus go through
  `k.ui.fitMenu` (`docs/devices.md` at the root).
- A new feature players must learn gets a Guide topic (`guide/_example.js`); its setting an Options row
  (`options/_example.js`) or, if it's the world's, a recipe section.
- Tests find rows and pages by their labels: rename one only with its test.

## Files

<!-- filemap: .. title.js screens.js guide.js manual.js desktop.js reader.js mapview.js book.js photo.js guide/ options/ -->
| File | What it is |
|---|---|
| `../book.js` | The collection book. Everything you find (fish, bugs, shells, fossils, flowers: collect.js SETS) goes in it the first time it's in your bag; a finished set wins a curio… |
| `../desktop.js` | Cragmoor on a computer: its keyboard and mouse (the kit's game.keys, input.js), and what its own keys do. |
| `../guide.js` | The Guide tab's topics, gathered from guide/ (one file per feature, each with an `order`). |
| `../manual.js` | Player manual: the kit's Manual viewer and the game helper (Ask) read it. |
| `../mapview.js` | The map and the compass. |
| `../photo.js` | Photo mode and the Photo Album (pause menu → Photo mode / Photo album). |
| `../reader.js` | The reader, over the game: a book's pages, the Wayfarer's Journal, a sign or memorial stone, what someone says to you, and "Are you sure?" before a story choice. |
| `../screens.js` | 2D layer: the HUD (crosshair, hotbar, health, hunger, air) and the screens you open with Y: Bag (inventory and armor), Craft, Chest and Options. |
| `../title.js` | World modes (Survival, Peaceful, Creative) and the main menu, drawn over the slowly turning world behind it. |
| `../guide/` | The Guide's topics, one file per feature (guide.js puts them in order). |
| [`../options/`](../options/README.md) | The rows of Cragmoor's Options screen, a file per feature. |
<!-- /filemap -->

<!-- filemap: . -->
| File | What it is |
|---|---|
| `describe.js` | Describe a world… (maker.js): the Writing page's progress and Cancel, the summary page's Create, Tweak…, Try again, Save… and Create online server, and without the… |
| `draw.js` | Drawing the main menu over the turning world: the logo, pages, buttons, settings and sliders, the world list with its icons, the Writing and summary pages, and the new… |
| `input.js` | The main menu's input: touch (taps and drags on items and sliders, through k.ui.fitMenu and menuPoint) and the controller (moving the focus to the nearest item, A, B,… |
| `land.js` | Customise land (the sliders for worldgen.js RANGE, a page each of biome weights, kinds of place and wonders, eras, deep realms and giants), typing names and seeds, and… |
| `layout.js` | The main menu's layout: boxes in game pixels and the shared positions and colours the pages, input and drawing use (a leaf module: nothing here reads the menu's state). |
| `menu.js` | The main menu's own state (H: which page, what's picked, the new world's settings; not S) and what its buttons do: going between pages, the worlds on this phone, online… |
| `modes.js` | Game modes (Survival, Peaceful, Creative): each player's own (S.pmode, saved with the player), whether a guest may play Creative (the world's guestCreative), setting a… |
| `pages-more.js` | More of the menu's pages: Customise land and its sub-pages, Add Server, confirmations, Play Multiplayer, Direct Connect and joining a nearby phone's world. |
| `pages.js` | The menu's pages, by H.page (pageOf): each returns its title, items with their boxes and actions, list, keys and hint; the shared row layout (box, rowOf, settingRow). |
<!-- /filemap -->

## Test

`tools/tests/run.sh --area cragmoor-ui`. Look at a screen: `node tools/cragmoor-shot.cjs guide "d.openScreen(d.S, 'guide')"`.
