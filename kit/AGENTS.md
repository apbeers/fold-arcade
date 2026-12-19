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
| Pause menu (Resume, New game, Sound, Adjust split, Home) | automatic on START, Escape, or Android's Back gesture (which never leaves the game); `newGameModes: [['Survival', 'survival'], ...]` adds a mode choice, read as `k.newGameMode` in `init` | `kit.js` |
| Resume where you left off | `save()` returns plain JSON, `load(data, k, how)` restores it (`how.opening` is true when the app has just opened, so a game may show its own title menu first instead of `resumePlaying`); `saveVersion`; `k.save.clear()` at game over. The kit saves every 3 minutes of play (`k.saveReason === 'auto'`: spread heavy writes over the next frames) and on pause, leaving or switching apps (`'now'`: write everything). `k.autosaveSecs` is the interval; tests shorten it with `play.html?g=<id>&autosave=2` (bots: set `k.autosaveSecs`) | `storage.js` |
| High scores | `k.scores.submit(score)` → `{ rank, best }`, `k.scores.best` | `storage.js` |
| Achievements and play stats (shown on the home screen) | list them in the game's `games.js` entry: `achievements: [[id, name, how, { score: N } \| { minutes: N } \| { plays: N }]]`; score, time and play-count ones unlock by themselves; for the rest call `k.achieve(id)` (safe to call every frame) | `achievements.js` |
| Button remapping, left-handed controller | automatic, from Settings → Controls (`input.remap`, `createPad({ lefty, remap })`); games need do nothing | `input.js`, `pad.js` |
| Backup and restore of every save and world | automatic, Settings → Backup (one JSON file; typed arrays as base64) | `backup.js` |
| Small settings and stats | `k.store.get(key, fallback)`, `k.store.set(key, value)` | `storage.js` |
| Big data (worlds, levels) | `k.db.get/set/del/keys(prefix)` (IndexedDB, async; `null` where missing). A connection iOS closed under the page (back from the background or the back-forward cache) is opened again and the call retried once | `db.js` |
| Text, HUD, title and game-over panels, menus beside the status bar | `k.ui.text`, `hud`, `panel`, `blink`, `fitMenu`, `menuPoint` | `ui.js` |
| Particles and floating text | `k.fx.burst(x, y, color)`, `k.fx.text(x, y, '+50')` | `fx.js` |
| Sound effects without audio files | `k.sound.play('coin' \| 'hit' \| 'jump' \| 'shoot' \| 'explode' \| 'power' \| 'die' \| 'clear' \| 'start' \| 'select' \| 'bump')`, `tone()`, `noise()`, `loop()` | `sound.js` |
| Background music without audio files | `music: true`, then `k.music.play({ mood: 'day' \| 'night' \| 'cave' \| 'title' })`, `k.music.set({ mood })`, `k.music.stop()`; adds Music On/Off to the menu | `music.js` |
| Wind, rain, water hiss | `k.sound.loop({ noise: true, filter: 600, vol: 0.02 })`, `.set({ vol, filter })` | `sound.js` |
| Maths and collisions | `k.util.clamp`, `lerp`, `randInt`, `pick`, `dist`, `rectsOverlap`, `circleRect`, `timers()` | `util.js` |
| Screen shake, clock | `k.shake(px)`, `k.time` | `kit.js` |
| 3D | `renderer: 'three'` → `k.three = { THREE, scene, camera, renderer }`; set `k.three.render` to draw the frame yourself | `vendor/three.min.js` |
| Rhythm games (guitar-style) | `pad: 'frets'`: four coloured fret buttons in a row (`a b x y`, green red yellow blue; hold several for chords) and a strum zone: touching it presses `down`, each swipe back the other way presses `up` or `down` (the keyboard's arrows and a controller's d-pad strum the same way); L / R on top | `pad.js` |
| First-person controls | `pad: 'fps'` + `mouseLook: true`: stick, look pad (`k.input.look()`), hold = `zr`, tap = `zl`, drag on a held button keeps it held and looks | `pad.js`, `input.js` |
| Two or more phones | `k.net.host()/join()`, `k.net.Lockstep`, `k.net.session()` (`s.connected`: open and someone still linked; a host whose guests all left, or a guest whose link died, isn't), `k.net.Smooth` | `net.js`, `lockstep.js`, `session.js`, `docs/multiplayer.md` |
| Online: an account per phone, cloud saves, always-on game servers | `k.online.account()`, `name`, `createServer(name, settings)`, `myServers()`, `serverInfo(id)`, `session(serverId, opts)` (a `Session` to join as a guest), `ui.create()` / `ui.show(server)` / `ui.join()` (name a server, show its QR and id, scan or type one), `ui.saveFile()` / `ui.openFile()` (a file out of or into the game), `takeJoin()`; the game's save slot goes to the cloud by itself, and `cloudWorld(k)` adds a world kept in `k.db`. See "Online" below and `docs/online.md` | `online.js` |
| Updates, offline play, diagnostics | automatic: see "Offline and updates" below; Settings → Copy report | `offline.js`, `updates.js`, `diagnostics.js`, `../sw.js` |
| Stats overlay (fps, frame time, memory, GPU) | automatic: Settings → Show stats, or each game's pause menu → Stats | `stats.js` |
| Bluetooth / USB controller | automatic: when one is connected the touch controller hides and the game fills the screen in any orientation, on either screen | `layout.js` (`controller` mode), `input.js` |
| Saves that survive updates | `saveVersion` + `saveMigrations: { 2: (data) => newData }`; chained for old saves; a save that fails to convert or load is kept aside and retried after the next update | `storage.js` |
| In-game manual (**every game must ship one**) | `games/<id>/manual.js`: `export const MANUAL = [{ title, body }, ...]`, plain text, short sections. The pause menu gets **Manual**: topics, pages and search, by touch or controller (d-pad, A open, B back, Y search, ✕). No manual.js: no Manual and no Ask. Cragmoor builds its manual from its Guide (`guide.js`): keep one text | `manual.js`, `manual-data.js`, `help.js`, `help.css` |
| Game helper (ask how the game works) | automatic from the same `manual.js`: the pause menu's **Ask** (and Ask in the Manual) opens a chat that answers from the manual only. Full screen pauses the game; minimized it sits in a corner of the game screen (drag or ⇄) while the game runs. With the on-device model (Qwen2.5 0.5B via WebLLM, `vendor/web-llm/`, ~290 MB, downloaded in the background from the home screen, Settings → Game helper) it writes the answer; without it (no WebGPU, not downloaded) it shows the best-matching manual sections. Works offline either way. Retrieval is BM25 keyword ranking over the sections | `chat.js`, `helper.js`, `helper-worker.js`, `manual-data.js` |

3D notes: Three.js r187, bundled and minified from the npm package with esbuild into `vendor/three.min.js`;
import it only through the kit. The kit renders after `draw()`, and the 2D `ctx` is a transparent HUD layer on
top. Pixel ratio is capped at 2 for battery. Kart Rally 3D shares its race logic with Kart Rally
(`games/karts/race.js`); Cragmoor draws its own frame with post-processing.

## Online (`online.js`, `docs/online.md`)

An extra on top of offline play: nothing needs it, and every call fails gently with no connection.

- **The account.** A random id (UUID) and character name from the server (`POST /api/devices`), made the first
  time it's needed (Settings → Account makes it as soon as it opens online). Kept in localStorage
  `fold-arcade.account`; no password, the id is the account. Settings shows it (Copy), renames it, saves the
  recovery file `fold-arcade-account.json` (`{ id, name, exported }`) and loads one (`importRecovery`: adopts the
  id, pulls the preferences and cloud saves). The arcade settings follow the account (`onSettingsChange` in
  `storage.js` → `PATCH prefs`).
- **Cloud saves** (on by default once there's an account; Settings → Cloud saves). After each kit save, the game's
  slot (the localStorage save JSON) is sent at most once a minute (`PUT …/saves/<game>/save`), and on `pagehide`
  with `fetch keepalive` if under 60 KB. A game's `cloudWorld(k)` (Cragmoor) returns `{ id, prefixes }`: those
  `k.db` entries go up as slot `world:<id>` (typed arrays as base64, `backup.js` `encode`) at most every 5 minutes,
  or on leaving, and only when changed; over 5 MB they are skipped with a console note. `restoreSaves()` brings
  slots back when newer and worlds the phone doesn't have.
- **Text boxes.** `k.online.ui.askName({ title, value, help, button, placeholder, inputMode })` shows a text box
  over the game and resolves to the text (or null if closed); games use it for any short name (Cragmoor: world
  names and seeds). `button` and `placeholder` default to a server's ('Create', 'Server name').
- **Files.** `k.online.ui.saveFile({ title, help, name, text, type })` shows a Save button over the game that
  shares the file (the phone's share sheet) or downloads it; `k.online.ui.openFile({ title, help, accept })` a
  Choose file button, resolving to `{ name, text }` or null. Behind a button because phones only share, download
  or open the file picker on a tap. Work offline. Cragmoor saves and loads world recipes with them.
- **Servers.** `k.online.ui.create(defaultName, settings)` asks a name, makes the server (`POST /api/servers`, with
  the game's own `settings` if given: Cragmoor sends `{ seed, mode, recipe }`, checked by `server/games/<id>.py`) and shows its QR code
  (a link to `play.html?g=<game>&join=<id>`) and the id as text with Copy. `ui.join()` scans a QR or takes a typed
  id. `k.online.session(id, opts)` is a `Session` whose `pair(false)` opens `/ws/play/<id>/?device=<account>` and
  resolves once the server's world speaks (`{ m }` frames; `{ sys: 'waiting' }` while it opens). Its link closes
  when the socket does, and also when the page comes back (shown again, focused, or restored from the
  back-forward cache) to find the socket no longer open, as iOS can drop it without a close event: the
  `Session` then ends for the guest. Joined servers are remembered on the phone too (`fold-arcade.online-servers`).
- **The server** lives at `ONLINE_URL` (`online.js`); `localStorage['fold-arcade.online-url']` or `?online=<url>`
  override it. Browser tests never reach the real one (`tools/tests/lib/browser.cjs` blocks it);
  `browser/online.cjs` uses a pretend server, `bots/online.mjs` the world worker, `online-e2e.sh` the real thing.
- `Session.accept(link)` takes a link that arrived by itself (the world worker's players), and
  `new Session(null, { dedicated: true, max })` is a host with no player of its own.

## Rules the kit enforces for games

- Games never touch the DOM or add event listeners; all input comes through `k.input`.
- Games draw only in 320 × 225 game coordinates; the kit scales them.
- Saved data is plain JSON. Storage keys are all `fold-arcade.*` in localStorage (`<id>.save`, `<id>.scores`,
  `<id>.<key>`, `settings`); big data is in IndexedDB. Settings → Clear removes both.

## Changing the kit

Every game depends on the kit, so changes here need the most care.

1. Keep existing behaviour working: add options rather than change what games already rely on.
2. Bump `KIT_VERSION` in `kit/version.js` and run `node tools/precache.mjs` (new kit files are picked up by it).
3. Document the addition: the header of `kit/kit.js` (game API) and this file's table.
4. Run `browser/layout.cjs`, `touch.cjs`, `saves.cjs`, `updates.cjs` and `screens.cjs`, plus the bots of games
   that use what you changed (`docs/testing.md`).
5. Layout changes: test the open Duo, the closed Duo, a plain phone and sideways (`browser/layout.cjs` covers them).

## Offline and updates

Offline play is a core requirement: everything must work in airplane mode once the app has been opened online.

- `tools/precache.mjs` writes `files.json`: every file, grouped into the **platform** (pages, kit, icons,
  `games/games.js`, home-screen pictures) and **one group per game**, with sizes and content hashes. The
  deploy regenerates it and stamps each group's version (its commit count), last commit and date.
- `kit/offline.js` (run by `startApp({ home: true })` on the home screen and Settings, at launch and every time
  they're shown again) downloads each group whose hash changed into a new cache, and switches to it only when
  every file has arrived; a failed download keeps the old copy. The home screen shows a ring on each game's
  tile while it downloads. Games need the platform to be current, so it goes first.
- `sw.js` answers every request from the current cache of the file's group, then the network. It never
  decides what to download, so it rarely changes.
- Nothing reloads under a game. Only the home screen reloads itself, once and while showing, after the
  platform updated. Settings → Updates lists the platform and every game (version, commit, date, status),
  checks now, updates one game, or downloads everything again.
- Tests: `tools/tests/browser/updates.cjs` (offline for every game, per-game updates, failed downloads).
