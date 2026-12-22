# The kit (`kit/`)

The shared shell every game runs in. A game gets everything below through the `k` object passed to its
`init`, `update`, `draw`, `save` and `load`. **Before writing something for a game, check here**: if the kit
has it, use it; if a second game needs it, add it here instead of to the game.

The game API (every field a game module can set) is documented at the top of `kit/kit.js`.

## What every game gets for free

| Need | Use | File |
|---|---|---|
| A game loop at a fixed 60 steps/s | `update(dt, k)`, `draw(ctx, k)` | `kit.js` |
| Touch controller on screen | `pad: 'dpad-ab' \| 'dpad-abxy' \| 'dpad' \| 'stick-ab' \| 'stick-abxy' \| 'dual-stick' \| 'fps' \| 'frets'`, `padLabels: { a: 'JUMP' }` | `pad.js` |
| Buttons and sticks (touch, keyboard, Bluetooth controller) | `k.input.pressed('a')`, `held('b')`, `dir()`, `axis('rx')`, `look()` (fps pad), `pointer()` (finger or mouse on the game screen, in game pixels: `{ x, y, down, pressed, released }`) | `input.js` |
| Every screen and phone laid out | automatic; `k.width` 320, `k.height` 225, `k.insetTop` 40, `k.cover`, `k.hudRight` | `layout.js`, `docs/devices.md` |
| Pause menu (Resume, Guide, Graphics, Sound, Home; Controls on a computer) | automatic on START, Escape, or Android's Back gesture (which never leaves the game), and when the phone is turned or folded mid-game; `inMenu(k)` returning true (the game is on its own title menu) stops the automatic pauses, so the player comes back to that menu. New games start from each game's own main screen; Adjust split is in Settings → Screen (`calibrate.js`). Its saved / synced line shows `vault.status()` as green or red dots (`saveStatus()` in `kit.js`); My QR code / Share world and Scan code are in it (below) | `kit.js`, `menu.js`, `frame.js` |
| Menus: lists, buttons, settings, text boxes, confirm boxes | `k.menu.show(page)`, `push`, `confirm({ title, yes, go })` (pages are plain data: `menu.js` header). One frame for every game and the pause menu: big, centred on the game screen, every button clear of the status bar pill, by touch, mouse, keys and controller; ✕, B, Esc and a tap outside go back. While it's open the game gets no input. (Cragmoor draws its slots and drag and drop itself.) Never draw a menu of your own | `menu.js`, `frame.js`, `frame.css` |
| How menus look (colours, fonts, panel and button shape, backdrop, select sound) | `menuTheme: {...}` in the game module, given once (keys: `THEME_VARS` in `frame.js`); it themes the pause menu, `k.menu` and notices, never how they work (`menu.js`). No theme: the default look (`frame.css` variable defaults). Cragmoor (`game.js`) and Kart Rally (`karts/race.js`) are the examples. Every pop-up's ✕ is top-left (the status bar pill covers the top right); Share and Scan grow over the controller half on the open Duo (`placeOverGame(el, { grow: true })`); a game's own menus stay on the top half | `frame.js`, `frame.css`, `menu.js`, `kit.js` |
| Short messages that fade (the top pill: "Saved", "Downloaded again", "Sam joined", "You're offline", achievements) | `k.notice(text, { tone: 'ok' \| 'warn' \| 'bad', ms, id, sticky, action })`; pages (home, Settings) `notice()` from `notice.js`. The only way anything shows such a message: never draw a toast or pill of your own. One style, below the status bar, clear of the pill, themed with the menus. A box that saves a value (Settings → Your player's name) has a **Save** button and answers with the "Saved" pill | `notice.js` |
| A text box (names, codes, chat) | a menu item `{ kind: 'text', value, input(v) }`; pages use `createTextBox()`: rounded, the send arrow inside, phone keyboard, controller and computer keys | `textbox.js` |
| Graphics choice (Auto, Low, Medium, High, Ultra; Resolution on a computer) | `graphics: true` (or `{ resolution: true }`) adds Graphics to the pause menu; read `k.graphics.mode` / `.resolution`, `onChange(fn)`; kept per game and per device, never synced. Simple games leave it out | `graphics.js` |
| Resume where you left off | `save()` returns plain JSON, `load(data, k, how)` restores it (`how.opening`: the app has just opened, so a game may show its own title menu first); `saveVersion`; `k.save.clear()` at game over. The kit saves every 3 minutes of play (`k.saveReason === 'auto'`: spread heavy writes over the next frames) and on pause, leaving or switching apps (`'now'`: write everything). `k.autosaveSecs` is the interval; tests shorten it with `play.html?g=<id>&autosave=2` (bots: set `k.autosaveSecs`). Kept on the phone and synced online, read into memory before `init` (reads stay synchronous): see "Where saves live". Tests read a landed save with `savedGame(p, id)` (`lib/browser.cjs`) | `storage.js` |
| High scores | `k.scores.submit(score)` → `{ rank, best }`, `k.scores.best` | `storage.js` |
| Achievements and play stats (shown on the home screen) | list them in the game's `games.js` entry: `achievements: [[id, name, how, { score: N } \| { minutes: N } \| { plays: N }]]`; score, time and play-count ones unlock by themselves; for the rest call `k.achieve(id)` (safe to call every frame) | `achievements.js` |
| Button remapping, left-handed controller | automatic, from Settings → Controls (`input.remap`, `createPad({ lefty, remap })`); games need do nothing | `input.js`, `pad.js` |
| Backup and restore of every save and world | automatic, Settings → Backup (one JSON file; typed arrays as base64) | `backup.js` |
| Storage that fails (full, blocked) | automatic, never silent: a refused write is reported (a notice over the page, a note for Copy report), kept queued and retried until it lands; a `k.db`/world write that keeps failing **rejects: the game must keep the data and retry** (Cragmoor: `World.put`). Never `.catch(() => {})` a save path without that | `health.js`, `vault.js` |
| The same game in two tabs or windows | automatic: one writes (a Web Lock per game; a localStorage lease without), the other opens read only (`isReadOnly(id)`) with a notice and **Play here instead**. Games need do nothing | `locks.js` |
| Small settings and stats | `k.store.get(key, fallback)`, `k.store.set(key, value)` (synced to the player's other devices); `k.deviceStore` the same for this device only (graphics, anything about its screen or speed) | `storage.js` |
| Big data (levels, worlds) | `k.db.get/set/del/keys(prefix)` (async; `null` where missing); worlds: `k.worlds.store(id)` (the same calls, one store per world, saved in pieces and shared online), `name`, `remove`, `ids`, `newId`. `get(key, { timeout: ms })`: a read that doesn't answer is retried on a fresh connection, then rejects with name `'StorageTimeout'` | `storage.js`, `vault.js` |
| Text, HUD, title and game-over panels | `k.ui.text`, `hud`, `panel`, `blink` (`fitMenu` / `menuPoint` are the older way to fit a canvas menu beside the status pill: Cragmoor's menus and map and Strumline's menus use it; new menus are `k.menu` pages) | `ui.js` |
| Particles and floating text | `k.fx.burst(x, y, color)`, `k.fx.text(x, y, '+50')` | `fx.js` |
| Sound effects without audio files | `k.sound.play('coin' \| 'hit' \| 'jump' \| 'shoot' \| 'explode' \| 'power' \| 'die' \| 'clear' \| 'start' \| 'select' \| 'bump')`, `tone()`, `noise()`, `loop()` | `sound.js` |
| Background music without audio files | `music: true`, then `k.music.play({ mood: 'day' \| 'night' \| 'cave' \| 'title' })`, `k.music.set({ mood })`, `k.music.stop()`; adds Music On/Off to the menu | `music.js` |
| A Sound on/off row in the game's own options | `k.soundOn()` reads the player's choice (the pause menu's), `k.soundOn(true or false)` sets it | `kit.js` |
| Wind, rain, water hiss | `k.sound.loop({ noise: true, filter: 600, vol: 0.02 })`, `.set({ vol, filter })` | `sound.js` |
| Maths and collisions | `k.util.clamp`, `lerp`, `randInt`, `pick`, `dist`, `rectsOverlap`, `circleRect`, `timers()` | `util.js` |
| Screen shake, clock | `k.shake(px)`, `k.time` | `kit.js` |
| 3D | `renderer: 'three'` → `k.three = { THREE, scene, camera, renderer }`; set `k.three.render` to draw the frame yourself | `vendor/three.min.js` |
| Rhythm games (guitar-style) | `pad: 'frets'`: four coloured fret buttons in a row (`a b x y`, green red yellow blue; hold several for chords) and a strum zone: touching it presses `down`, each swipe back the other way presses `up` or `down` (the keyboard's arrows and a controller's d-pad strum the same way); L / R on top | `pad.js` |
| First-person controls | `pad: 'fps'` + `mouseLook: true`: stick, look pad (`k.input.look()`), hold = `zr`, tap = `zl`, drag on a held button keeps it held and looks | `pad.js`, `input.js` |
| Two phones running the same game (lockstep) | `k.online.duo({ host, world })` links two phones with a code (null if closed; throws a short message), `k.net.Lockstep(link)` swaps their button presses; `k.net.Smooth` steadies other players' positions. Needs the internet | `duo.js`, `lockstep.js`, `session.js`, `net.js`, `docs/multiplayer.md` |
| A debug log of joining and online play | automatic: `cloud.log` (`add(kind, detail)`, `join(how)`) queues join steps and errors on the phone and sends them to the server when online; never codes, tokens, chat or addresses (`server/AGENTS.md`, "The debug log"). Games need do nothing; an online host's game keeps running under the pause menu | `clientlog.js` |
| Online play with friends anywhere (rooms and shared worlds, host swaps, every message relayed by the server, chat) | `k.online.create/join/enter/invite/askCode/showInvite`, a room is a session (`send`, `poll`, `'host'` events); `chat: true` adds the chat overlay | `online.js`, `peer.js`, `talk.js`, `docs/online.md` ("Add online play to a game") |
| Who you are, sharing and friends | automatic: the pause menu (and the home screen) has My QR code (the **friend card**: name, picture, 5-word friend code as QR and words, Copy, Share; safe to share, it only lets people add you) or, in a world the player owns, **Share world** (its invite card beside the friend card: QR, words, Copy, Share, Always / Once, people, Friends can play without me, New code), and Scan code (camera or typed words; one confirm card for each kind of code: a friend code asks "Add Ann as a friend?"; a **private** 6-word player code first gets a strong red warning). The private code lives only in Settings → Your player → "Sign in on another device (private)": hidden until shown behind a confirm, no Share button, Copy behind another confirm, hides after 60 s, in the background and on leaving; never on a card, share text, notice, log or report. "Friend code" = safe, "Private code" = never share: use these two names everywhere. Asks to join show there too. A game with worlds tells the kit which one is played: `k.worlds.playing(id, { name })` (null on its menus); the kit then shares it, takes its picture now and then as it saves, and tells friends where you are. `k.scan()` opens the scanner (Join a friend), `k.share({ world })` a world's cards, `k.launch.world` the world a Join or invite opened the game for (its id online), game `onShare(k, world)` (the owner opened Share world: put it online). Scan also reads a picture of a code (photo library or files; `readQRFromImage`, on the device). Home: the friends strip always shows (how to add friends when empty) and a saved / synced dot (`save-status.js`) sits beside My code and Scan; Settings → Your player | `share.js`, `share-game.js`, `people.js`, `codes.js`, `qr.js`, `save-status.js`, `home-people.js`, `your-player.js` |
| Updates, offline play, diagnostics | automatic: see "Offline and updates" below; Settings → Copy report (with the last problems games noted: `k.problem(text)`, `problems.js`) | `offline.js`, `updates.js`, `diagnostics.js`, `../sw.js` |
| Auto graphics quality | `k.quality.define(levels, { start, onChange })` (a ladder, best first), `setMode('auto' \| level)`, `level`, `current`; Auto aims for 60 fps on phones (a computer: its display's rate), steps down only after missed frames and back up after steady headroom; a level picked by hand never changes. `k.renderScale` (0.25–1) sharpens or softens the 3D view | `quality.js`, `kit.js` |
| Stats overlay (fps, frame time, memory, GPU) | automatic: Settings → Show stats is the one place to turn it on and off (F3 on a computer for the game you're in); not in the pause menu | `stats.js` |
| Keyboard and mouse on a computer | automatic: on a computer (no touch, or a fine pointer held landscape) the game fills the window and the pad hides (`k.desktop`). Every kit button has default keys (`KEYS` in `input.js`; Esc pauses, F11 full screen, F3 stats), shown in a key hint across the top (`keyHint`: while paused and the first seconds of play). The pause menu's **Controls** (`controls.js`) and Settings → Keyboard and mouse rebind them, saved per device (`platform/device/keys`), with one mouse speed and Invert mouse (off by default); the Manual gains a Keyboard and mouse page. A game may set `keys: { a: ['Space'], myAction: ['KeyQ'], b: { label: 'Brake' } }` (kit buttons or its own action names, read with `k.input.pressed('myAction')`; a label alone names a kit button and keeps its keys; desktop only), `escape(k)` (Esc closes its own screens first: return true, or a button name to press once), `wideView: true` (3D fills the window: `k.view` is the visible rect in game pixels; Controls → Interface size shrinks the 320 × 225 on a big monitor, so `k.view` reaches further). Also `k.input.keyHeld(code)`, `keyPressed(code)`, `wheel()`, `hover()`, pointer `{ mouse, button, shift, ctrl }`; `mouseLook` captures the mouse on a click (pointer lock, raw input where the browser has it; "Click to play" until it does); `k.openHelp('manual' \| 'search')` opens the Guide. Typing in a text box never reaches the game | `input.js`, `controls.js`, `kit.js`, `layout.js` |
| Bluetooth / USB controller | automatic: when one is connected the touch controller hides and the game fills the screen in any orientation, on either screen | `layout.js` (`controller` mode), `input.js` |
| Saves that survive updates | `saveVersion` + `saveMigrations: { 2: (data) => newData }`; chained for old saves; a save that fails to convert or load is kept aside and retried after the next update. Changes to how everything is stored: a migration script (below) | `storage.js`, `migrate.js` |
| In-game manual (**every game must ship one**) | `games/<id>/manual.js`: `export const MANUAL = [{ title, body }, ...]`, plain text, short sections. Every game's pause menu gets the **Guide**: its manual, then the arcade's own pages (`platform-manual.js`: saves, playing together, settings, controls; keep it true to what's live), with topics, pages and one search over both (`searchManual`: whole questions work; it is the one place for help, so name things as a player would), by touch or controller (d-pad, A open, B back, Y search, ✕). Cragmoor builds its manual from its Guide (`guide.js`): keep one text | `manual.js`, `manual-data.js`, `help.js`, `help.css` |
| A game that breaks | automatic: thrown at start, or in every frame for about a third of a second, it's stopped and a page says so (Try again, Home); nothing is saved any more, so the last good save stays. One bad frame is noted and play goes on. Both are in Copy report | `kit.js` |

3D notes: Three.js r187, bundled and minified from the npm package with esbuild into `vendor/three.min.js`;
import it only through the kit. The kit renders after `draw()`, and the 2D `ctx` is a transparent HUD layer on
top. Pixel ratio is capped at 2 for battery. Kart Rally 3D shares its race logic with Kart Rally
(`games/karts/race.js`); Cragmoor draws its own frame with post-processing.

## Rules the kit enforces for games

- Games never touch the DOM or add event listeners; all input comes through `k.input`.
- Games draw only in 320 × 225 game coordinates; the kit scales them.
- Saved data is plain JSON (typed arrays allowed in big stores). Games never pick storage names: the kit does.

## Where saves live (`vault.js`, `vault-cloud.js`, `storage.js`)

- **One storage layer**: `vault.js` is the only file that touches localStorage, sessionStorage or IndexedDB,
  and `vault-cloud.js` the only one that talks to the server's save and sync API (`docs/online.md`).
  `bots/storage-only.mjs` fails on any other file doing so.
- **Names**: `<space>/<store>/<key>`; space is a game id or `platform` (the arcade's own settings, controls,
  problems); the stores and which are synced, per device or big are listed in `vault.js`'s header, the game
  API's names in `storage.js`'s.
- **Cloud save is on for everything** but the `device` and `keep` stores (this phone only: graphics, split,
  interface size, keys, the device token). Nothing waits on the network: writes land on the phone, a queue
  uploads them (`base` revisions; a conflict keeps the newest by the server's clock and puts the other in `keep`; scores are
  merged). Signing in: the account's saves win. Signed out by the server: never a new player without asking. A newer save
  arriving mid-game is offered to the player (`kit.js` `newerProgress`); before opening a world, `await k.worlds.fresh(id)`. The player and device are
  made on the first online launch (`cloud.player()`, `setName`, `playerCode`, `signIn(code)`, `addMe()`).
- **Status** for the UI: `vault.status()` / `vault.onStatus(fn)`: `local { savedAt, ok, error }`,
  `cloud { state, syncedAt, pending, error, player }`.
- **Versions**: every vault record carries `sv`, the kit's format version of its kind (none = 1); the
  vault's own layout has `LAYOUT_VERSION`; games' data versions (a save's `v`, Cragmoor's `sv` and format) are
  listed through `registerGame` / the game's `dataVersions`. One table, `versions.js`, shown in Copy report. Records also say which code wrote them: `cm`, the short commit from `build.json` (`dev` without one; none = written before stamps; never added by rewriting a record; a world's chunk pieces don't carry it, its `meta` and `format` do; synced like any field).
- **Data migrations** (`migrate.js`, scripts in `migrations/`): ordered scripts `{ id, from, to, run(ctx) }` that
  move a phone from one layout to the next, once, at startup before any game reads its storage (`boot()`, the
  home and Settings pages wait for it; the cloud sync is held meanwhile). Each is idempotent, only adds, and
  verifies what it wrote; a failure keeps everything as it was, is reported (Copy report, `k.problem` list) and
  is tried again next start; play is never blocked. The record, this phone only: `platform/device/migrations`.
  Scripts are permanent. The first, `legacy-fold-arcade.js` (what was kept before the vault), is the worked example. **Standing rule: every change to a save's version or shape (a game's save, a Cragmoor world, a platform store, a kit record kind) ships with its conversion or script, so all existing data is brought to the latest version and stays there**; `bots/kit-versions.mjs` fails when a current version has no path from version 1 (a script declares the kind versions it brings in `kinds: { settings: 2 }`).
  **Which one:** a game's own save shape → `saveVersion` + `saveMigrations` in the game (no script); where or how
  the kit stores things → a script. **To add a script:**
  1. `kit/migrations/<name>.js`; it must finish its own half-done work, and cope with data that isn't there:
     ```js
     export const splitSettings = {
       id: 'split-settings', title: 'Sound settings per device', from: 1, to: 2,   // from: today's LAYOUT_VERSION
       kinds: { settings: 2 },                      // only if a record kind's version rises (KINDS, versions.js)
       async run({ vault }) {
         const old = vault.get('platform', 'settings', 'sound', null);
         if (old === null || vault.get('platform', 'device', 'sound', null) !== null) return { moved: 0 };
         vault.set('platform', 'device', 'sound', old);                            // add; leave the old record
         if (vault.get('platform', 'device', 'sound', null) !== old) throw new Error('sound was not kept');   // tried again
         return { moved: 1 };
       },
     };
     ```
  2. Its line in `MIGRATIONS` (`migrate.js`), and `LAYOUT_VERSION` (and the kind) raised in `versions.js`.
  3. `bots/kit-migrate-<name>.mjs`, like `kit-migrate-legacy.mjs`: old data arrives, nothing old is lost, a second
     run changes nothing, a failure is retried. `bots/kit-versions.mjs` checks the chain.
- **Never** delete or overwrite a player's only copy: a save that can't be read or converted is kept aside
  (`keep`), never dropped. Pages without the game open read a save with `peekSave(id)`; `hasSave(id)` is
  synchronous.

## Changing the kit

Every game depends on the kit, so changes here need the most care.

1. Keep existing behaviour working: add options rather than change what games already rely on.
2. Document the addition: the header of `kit/kit.js` (game API) and this file's table.
3. Run `tools/tests/run.sh --changed`: the module's contract tests (`bots/kit-<module>.mjs`, add one for a new
   module) and a smoke run of every game that uses it; a new kit file needs a line in `tools/tests/map.mjs`.
4. Layout changes: test the open Duo, the closed Duo, a plain phone and sideways (`browser/layout.cjs` covers them), and folds in iOS's event orders (`browser/layout-folds.cjs`: any history must equal a cold start at the final size).

## Offline and updates

Offline play is a core requirement: everything must work in airplane mode once the app has been opened online.

- `tools/precache.mjs` writes `files.json`: every file, grouped into the **platform** (pages, kit, icons,
  `games/games.js`, home-screen pictures) and **one group per game**, with sizes and content hashes. It is
  generated, never committed (by the deploy, the test runner and the test server); the deploy also numbers the
  kit (`KIT_VERSION`) and stamps each group's version (its commit count), last commit and date.
- `kit/offline.js` (run by `startApp({ home: true })` on the home screen and Settings, at launch and every time
  they're shown again) downloads each group whose hash changed into a new cache, and switches to it only when
  every file has arrived; a failed download keeps the old copy and what it already fetched, so the next try only
  gets the rest. The home screen shows a ring on each game's
  tile while it downloads. Games need the platform to be current, so it goes first.
- `sw.js` answers every request from the current cache of the file's group, then the network. It never
  decides what to download, so it rarely changes.
- Nothing reloads under a game. Only the home screen reloads itself, once and while showing, after the
  platform updated. Settings → Updates lists the platform and every game (version, commit, date, status),
  checks now, updates one game, or downloads everything again.
- `retired.js` gives back, once, the space a removed feature took (the Ask helper's model).
- Tests: `bots/kit-offline.mjs` (resuming, failed downloads), `browser/updates.cjs` (offline for every game, updates).
