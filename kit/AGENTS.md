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
| Pause menu (Resume, New game, Sound, Adjust split, Home) | automatic on START, Escape, or Android's Back gesture (which never leaves the game), and when the phone is turned or folded mid-game; `inMenu(k)` returning true (the game is on its own title menu) stops the automatic pauses, so the player comes back to that menu; `newGameModes: [['Survival', 'survival'], ...]` adds a mode choice, read as `k.newGameMode` in `init`; `menuItems(k)` → `[[label, fn], ...]` adds the game's own entries after New game (asked each time the menu opens; the menu closes before `fn` runs: Cragmoor's Photo mode and Photo album) | `kit.js` |
| Resume where you left off | `save()` returns plain JSON, `load(data, k, how)` restores it (`how.opening` is true when the app has just opened, so a game may show its own title menu first instead of `resumePlaying`); `saveVersion`; `k.save.clear()` at game over. The kit saves every 3 minutes of play (`k.saveReason === 'auto'`: spread heavy writes over the next frames) and on pause, leaving or switching apps (`'now'`: write everything). `k.autosaveSecs` is the interval; tests shorten it with `play.html?g=<id>&autosave=2` (bots: set `k.autosaveSecs`). Kept in IndexedDB (read into memory before `init`, so reads stay synchronous; written in the background, read back and checked, the previous copy kept; old localStorage saves copied in and kept as a fallback): see "Where saves live" below. Tests read a landed save with `savedGame(p, id)` (`lib/browser.cjs`) | `storage.js`, `saves.js` |
| High scores | `k.scores.submit(score)` → `{ rank, best }`, `k.scores.best` | `storage.js` |
| Achievements and play stats (shown on the home screen) | list them in the game's `games.js` entry: `achievements: [[id, name, how, { score: N } \| { minutes: N } \| { plays: N }]]`; score, time and play-count ones unlock by themselves; for the rest call `k.achieve(id)` (safe to call every frame) | `achievements.js` |
| Button remapping, left-handed controller | automatic, from Settings → Controls (`input.remap`, `createPad({ lefty, remap })`); games need do nothing | `input.js`, `pad.js` |
| Backup and restore of every save and world | automatic, Settings: the whole arcade, one game or one Cragmoor world, as a streamed gzip file (`.fabackup`: one JSON record a line, a count line at the end; built in Blob parts, never one giant string; checked whole before anything is written; asks before replacing). Old single-JSON backups still open (`backup.js`). Saves go back through `restoreSave` (saves.js), never straight into localStorage | `archive.js`, `backup.js` |
| Storage health | automatic: Settings → Storage (kept safe yes/no and Ask again, space used, each Cragmoor world, the album, offline files, the helper; Clean up deletes only stale offline copies and the runtime cache, **never saves, worlds, the current offline files or the helper**); a gentle notice in games once a day when nearly full; Safari on iOS not installed: a one-time note on the home screen about the 7-day wipe | `storage-info.js`, `index.html` |
| Storage that fails (full, blocked) | automatic, never silent: a refused `k.save`/`k.store` write is reported (a notice over the page, `k.problem`-style note for Copy report), kept in memory, read back from there and retried until it lands; a refused `k.db.set/del` is reported the same way and **rejects: the game must keep the data and retry** (Cragmoor: `World.put`). Never `.catch(() => {})` a save path without that | `health.js`, `storage.js`, `db.js` |
| The same game in two tabs or windows | automatic: one writes (a Web Lock per game; a localStorage lease without), the other opens read only (every write skipped: `isReadOnly(id)`) with a notice and **Play here instead** (the writer saves, lets go and says so; the new one reloads from that save). Games need do nothing | `locks.js` |
| Small settings and stats | `k.store.get(key, fallback)`, `k.store.set(key, value)` | `storage.js` |
| Big data (worlds, levels) | `k.db.get/set/del/keys(prefix)` (IndexedDB, async; `null` where missing). A connection iOS closed under the page (back from the background or the back-forward cache) is opened again and the call retried once; `get(key, { timeout: ms })` also gives up on a read that never answers (iOS), retries once, then rejects with name `'StorageTimeout'` (for reads a player waits on; writes are never timed out) | `db.js` |
| Text, HUD, title and game-over panels, menus beside the status bar | `k.ui.text`, `hud`, `panel`, `blink`, `fitMenu`, `menuPoint` | `ui.js` |
| Particles and floating text | `k.fx.burst(x, y, color)`, `k.fx.text(x, y, '+50')` | `fx.js` |
| Sound effects without audio files | `k.sound.play('coin' \| 'hit' \| 'jump' \| 'shoot' \| 'explode' \| 'power' \| 'die' \| 'clear' \| 'start' \| 'select' \| 'bump')`, `tone()`, `noise()`, `loop()` | `sound.js` |
| Background music without audio files | `music: true`, then `k.music.play({ mood: 'day' \| 'night' \| 'cave' \| 'title' })`, `k.music.set({ mood })`, `k.music.set({ duck: 0.4 })` (quieter, 1 to come back), `k.music.stop()`; adds Music On/Off to the menu | `music.js` |
| Wind, rain, water hiss | `k.sound.loop({ noise: true, filter: 600, vol: 0.02 })`, `.set({ vol, filter, pan })`; `tone`/`noise` take `pan` (-1..1), `attack`, and `noise` a low-pass `filter` | `sound.js` |
| Maths and collisions | `k.util.clamp`, `lerp`, `randInt`, `pick`, `dist`, `rectsOverlap`, `circleRect`, `timers()` | `util.js` |
| Screen shake, clock | `k.shake(px)`, `k.time` | `kit.js` |
| 3D | `renderer: 'three'` → `k.three = { THREE, scene, camera, renderer }`; set `k.three.render` to draw the frame yourself | `vendor/three.min.js` |
| Rhythm games (guitar-style) | `pad: 'frets'`: four coloured fret buttons in a row (`a b x y`, green red yellow blue; hold several for chords) and a strum zone: touching it presses `down`, each swipe back the other way presses `up` or `down` (the keyboard's arrows and a controller's d-pad strum the same way); L / R on top | `pad.js` |
| First-person controls | `pad: 'fps'` + `mouseLook: true`: stick, look pad (`k.input.look()`), hold = `zr`, tap = `zl`, drag on a held button keeps it held and looks | `pad.js`, `input.js` |
| Two or more phones | `k.net.host()/join()`, `k.net.Lockstep`, `k.net.session()` (`s.connected`: open and someone still linked; a host whose guests all left, or a guest whose link died, isn't), `k.net.Smooth` | `net.js`, `lockstep.js`, `session.js`, `docs/multiplayer.md` |
| Online: an account per phone, cloud saves, always-on game servers | `k.online.account()`, `name`, `createServer(name, settings)`, `myServers()`, `serverInfo(id)`, `session(serverId, opts)` (a `Session` to join as a guest), `ui.create()` / `ui.show(server)` / `ui.join()` (name a server, show its QR and id, scan or type one), `ui.saveFile()` / `ui.openFile()` (a file out of or into the game), `takeJoin()`; the game's save slot goes to the cloud by itself, and `cloudWorld(k)` adds a world kept in `k.db`. See "Online" below and `docs/online.md` | `online.js` |
| Updates, offline play, diagnostics | automatic: see "Offline and updates" below; Settings → Copy report (with the last problems games noted: `k.problem(text)`, `problems.js`) | `offline.js`, `updates.js`, `diagnostics.js`, `../sw.js` |
| Stats overlay (fps, frame time, memory, GPU) | automatic: Settings → Show stats, or each game's pause menu → Stats | `stats.js` |
| The game's own performance numbers | `k.perf.add(name, ms, budget)` / `time(name, fn)`, `count(name, n)`, `note(name, text)`: shown in the stats overlay; `k.perf.report()` as text; `k.perf.publish(k.store)` keeps it for Settings → Copy report | `perf.js` |
| Keyboard and mouse on a computer | automatic: on a computer (no touch, or a fine pointer held landscape) the game fills the window and the pad hides (`k.desktop`). Every kit button has default keys (`KEYS` in `input.js`; Esc pauses, F11 full screen, F3 stats); the pause menu's **Controls** (`controls.js`) and Settings → Keyboard and mouse rebind them, saved per device (`fold-arcade.keys`), and the Manual gains a Keyboard and mouse page. A game may set `keys: { a: ['Space'], myAction: ['KeyQ'] }` (kit buttons or its own action names, read with `k.input.pressed('myAction')`; desktop only), `mouseButtons: true` (mouse buttons as codes `Mouse0/1/2` without pointer lock), `escape(k)` (Esc closes its own screens first: return true, or a button name to press once), `wideView: true` (3D fills the window: `k.view` is the visible rect in game pixels, `k.renderScale` lowers the 3D resolution; the player's Controls → Interface size shrinks the 320 × 225 for a big monitor, so `k.view` reaches further). Also `k.input.keyHeld(code)`, `keyPressed(code)`, `wheel()`, `hover()`, pointer `{ mouse, button, shift, ctrl }`; `mouseLook` captures the mouse on a click (raw input when the browser has it; speed and invert in Controls); `k.openHelp('chat' \| 'manual')`. Typing in a text box never reaches the game | `input.js`, `controls.js`, `kit.js`, `layout.js` |
| VR headsets (WebXR) | automatic: Enter VR where `immersive-vr` exists; every game on a floating screen, controllers as a Bluetooth controller, a laser tapping it; Settings → VR. A 3D game with `vr: { enter, exit }` is played inside (`k.xr`: the header of `xr.js`; Cragmoor's `vr.js`) | `xr.js` |
| Bluetooth / USB controller | automatic: when one is connected the touch controller hides and the game fills the screen in any orientation, on either screen | `layout.js` (`controller` mode), `input.js` |
| Saves that survive updates | `saveVersion` + `saveMigrations: { 2: (data) => newData }`; chained for old saves; a save that fails to convert or load is kept aside and retried after the next update | `storage.js` |
| In-game manual (**every game must ship one**) | `games/<id>/manual.js`: `export const MANUAL = [{ title, body }, ...]`, plain text, short sections. The pause menu gets **Manual**: topics, pages and search, by touch or controller (d-pad, A open, B back, Y search, ✕). No manual.js: no Manual and no Ask. Cragmoor builds its manual from its Guide (`guide.js`): keep one text | `manual.js`, `manual-data.js`, `help.js`, `help.css` |
| Game helper (ask how the game works) | automatic from the same `manual.js`: the pause menu's **Ask** (and Ask in the Manual) opens a chat that answers from the manual only. Three sizes: maximized (⤢: nearly the whole phone, over the controller, safe areas kept; not offered where it would be no bigger, as with a Bluetooth controller), normal (⤡: the game screen) and collapsed (▾: a corner of the game screen, drag or ⇄, while the game runs); big sizes pause the game. The last size and corner are kept per game (`k.store` `chat`: `{ menus, play, corner }`): one size for the game's menus (`k.chat.menus` true; maximized until changed) and one for play (normal until changed), so a chat maximized on a title screen never hides the controller mid-game. While typing, the panel keeps above the on-screen keyboard (`visualViewport`). With the on-device model (Qwen2.5 1.5B via WebLLM, `vendor/web-llm/`, ~0.9 GB, downloaded in the background from the home screen, Settings → Game helper) it writes the answer; without it (no WebGPU, not downloaded) it shows the best-matching manual sections. Works offline either way. Retrieval is BM25 keyword ranking over the sections | `chat.js`, `helper.js`, `helper-worker.js`, `manual-data.js` |
| The helper's model writing JSON for the game (worlds, stories, levels) | `k.helper.status()` → `{ state: 'ready' \| 'downloading' \| 'unavailable' \| 'checking', progress, reason, model }`, `refresh()`, `onStatus(fn)`, `generate({ system, prompt, messages, schema, maxTokens, temperature, onProgress, signal })` → the parsed JSON, held to the JSON Schema as it's written; `parseJSON(text)`. See "The game helper's model" below | `helper.js` |
| The game's own uses of the helper chat (making a world by talking) | `k.chat.addMode({ id, label, title, placeholder, when(), intro(api), reply(text, api) })` adds a tab next to Ask while `when()` is true, with its own conversation; `api`: `say(text, { title, about, rows: [[label, value]], notes, chips, buttons: [{ label, go, main }] })` → `{ text(), thinking(), buttons(), remove() }` (only the newest message's buttons stay pressable), `thinking(text)`, `send(text)` (as if typed), `signal` (Send turns to Stop while `reply` runs), `setPlaceholder`, `focusInput`, `setSize('max' \| 'full' \| 'mini')`, `collapse`, `close`, `clear`. `removeMode(id)`, `refresh()`, `open({ mode, size, question })` (→ the size it opened in, or false: no manual), `close()`, `isOpen`, `size`, `mode`, `menus` (set it true while the game shows its own menus). Cragmoor's Make a world (`games/cragmoor/chatmaker.js`); tests `browser/cragmoor-chat.cjs` | `kit.js`, `chat.js`, `help.js` |
| A bigger text box (a description) | `k.online.ui.askText({ title, value, help, button, placeholder, maxLength, examples, toggles })` → `{ text, toggles }` or null: several lines, example chips, tick boxes; by touch, keys and controller (d-pad moves, A, B) | `online.js` |

3D notes: Three.js r187, bundled and minified from the npm package with esbuild into `vendor/three.min.js`;
import it only through the kit. The kit renders after `draw()`, and the 2D `ctx` is a transparent HUD layer on
top. Pixel ratio is capped at 2 for battery. Kart Rally 3D shares its race logic with Kart Rally
(`games/karts/race.js`); Cragmoor draws its own frame with post-processing.

## The game helper's model (`helper.js`)

One on-device model does both jobs: Ask (`chat.js`) and writing JSON for games (`k.helper.generate`).

- **The model.** Qwen2.5-1.5B-Instruct, 4-bit (`q4f16_1`, or `q4f32_1` on GPUs without shader-f16), the mlc-ai
  builds on Hugging Face, with WebLLM 0.2.89's prebuilt libraries (`v0_2_87/base/Qwen2-1.5B-Instruct-*_cs1k-webgpu.wasm`).
  About 0.9 GB (f16) or 1.0 GB (f32) to download (`MODELS[...].bytes` is an estimate until the model's
  `tensor-cache.json` lists the shards), about 1.6 GB (f16) or 1.9 GB (f32) of GPU memory with a 4,096-token
  context. Downloaded once, in the background, into WebLLM's own Cache Storage; works offline after.
- **Phones that had the 0.5B** (`SMALL_MODELS`) keep using it for Ask while the 1.5B downloads (`status.usable`);
  when the 1.5B is whole, the 0.5B's files are deleted. **A GPU that can't hold the 1.5B** (its load fails for
  lack of memory) falls back to the 0.5B for Ask, recorded in `fold-arcade.helper.fallback` (`status.fallback`
  says why); `k.helper.status()` is then `unavailable` with that reason, so games show their no-model path.
  Settings → Game helper → Delete clears it (the next download tries the 1.5B again).
- **`k.helper.generate(opts)`** runs in the helper's worker (`helper-worker.js`), so the game keeps its frame
  rate. `schema` (a JSON Schema object) goes to WebLLM as `response_format: { type: 'json_object', schema }`:
  xgrammar holds every token to it, so the answer always parses and follows the shape (a schema its compiler
  can't take falls back to plain JSON mode). Properties are written in the schema's order: put what decides
  the rest (a name, a theme) first. `messages` (system, user, assistant turns: worked examples as earlier turns
  work well) or `system` + `prompt`; `maxTokens` (the prompt and the answer share 4,096 tokens: keep prompts
  under about 3,000); `temperature` (0.7 default); `onProgress({ phase: 'loading', progress } | { phase:
  'writing', tokens, text })`; `signal` (an AbortController's: Cancel). Rejects with `name` `'AbortError'`,
  `'HelperUnavailable'` (`.reason`, in words for players) or `'HelperJSONError'` (`.text`, the raw answer). The
  answer is read forgivingly (`parseJSON`: code fences, trailing commas, an answer cut off at `maxTokens` closed
  at its last whole item); a game should still repair what it gets (Cragmoor: `repairRecipe`).
- **Tests** stand in for the model: `window.__FA_HELPER_ENGINE__ = { chat(messages, opts), generate(messages,
  { schema, maxTokens, signal, onToken }) }` returning text (canned JSON, or nonsense to test the fallbacks), or
  `setEngineFactory(fn)`. With a stand-in, `status()` is `ready`. `browser/manual.cjs` (download, the 0.5B
  handover), `browser/cragmoor-maker.cjs` (generate through a game's pages).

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
- **Worlds backed up in parts** (opt-in: Settings → Back up worlds to the cloud, `account().worldBackup`):
  `pushWorldParts` replaces the 5 MB world snapshot: chunks grouped by region (8 × 8, split at 1.5 MB) as slots
  `wb:<id>:r<x>,<z>.<n>`, the rest `wb:<id>:meta.<n>`, then the index `wb:<id>` (`{ groups, probe, meta }`)
  once all are up; only parts whose contents changed, at most 24 a run, resuming where a run stopped.
  `restoreSaves` brings a world back from its index when the phone lacks it (`probe`). The server lists by
  `?game=&prefix=` and refuses an account's saves over `DEVICE_SAVES_MAX_BYTES` (413 "cloud storage full").
- **Text boxes.** `k.online.ui.askName({ title, value, help, button, placeholder, inputMode })` shows a text box
  over the game and resolves to the text (or null if closed); games use it for any short name (Cragmoor: world
  names and seeds). `button` and `placeholder` default to a server's ('Create', 'Server name').
  `k.online.ui.askText({ title, value, help, button, placeholder, maxLength, examples, toggles })` is the bigger
  one: a several-line box (Enter makes a new line, the button sends), `examples` as chips that fill it (a
  controller's d-pad moves between them, A picks), `toggles: [{ id, label, on }]` as tick boxes; resolves to
  `{ text, toggles: { id: bool } }` or null (Cragmoor's Describe a world).
- **Files.** `k.online.ui.saveFile({ title, help, name, text, type })` shows a Save button over the game that
  shares the file (the phone's share sheet) or downloads it; `k.online.ui.openFile({ title, help, accept })` a
  Choose file button, resolving to `{ name, text }` or null (`maxBytes`, default 1 MB). `text` may also be a
  `Blob` (a picture: Cragmoor's photos). Behind a button because phones only share, download or open the file
  picker on a tap. Work offline. Cragmoor saves and loads world recipes and shared worlds with them.
- **Codes.** `k.online.ui.showCode({ title, help, code, qr })` shows a short code as text with Copy and as a QR
  code (the kit's `qrCanvas`; a code too long for one shows as text only); `ui.scanCode({ title, help,
  placeholder, button, check })` scans a QR code with the camera or takes a typed / pasted one, resolving to
  `check(text)`'s answer (null: not a code, keep asking) or null when closed. Cragmoor's world codes.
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
- Saved data is plain JSON. Small things are `fold-arcade.*` in localStorage (`<id>.scores`, `<id>.<key>`,
  `settings`); the save slot and big data are in IndexedDB. Settings → Clear removes both.

## Where saves live (`saves.js`, `storage.js`, `db.js`)

- One IndexedDB database (`fold-arcade`, store `kv`): a game's `k.db` keys are `<id>:<key>`; the kit's own are
  `@save/<id>/…` (the save slot: two alternating copies `a`/`b`, `ptr` the last good one, `kept.v<N>`,
  `backup.v<N>`, broken copies kept aside) and `@store/<id>/<key>` (a `k.store` value over 48 KB; localStorage
  holds `{ $idb: bytes }`). localStorage keeps `<id>.save.idb` (an index for the home screen's "game in
  progress") and `<id>.save.moved`. The header of `saves.js` has the details.
- **Never** delete or overwrite a player's only copy: write the new copy, read it back, then switch (saves.js
  does); a copy that can't be read is kept aside, never dropped; the localStorage save from before stays.
- Without IndexedDB (Node bots, some private modes) or if it fails to open, the kit uses localStorage as before.
- Pages without the game open read a save with `peekSave(id)` (`online.js`); `hasSave(id)` is synchronous.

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
  decides what to download, so it rarely changes. It adds COOP/COEP headers to pages and scripts, so pages
  it serves are cross-origin isolated (`crossOriginIsolated`: `SharedArrayBuffer` for workers); the first
  visit, or a browser without it, isn't, and code must work both ways. Never load anything from another site
  without CORS (it would be blocked).
- Nothing reloads under a game. Only the home screen reloads itself, once and while showing, after the
  platform updated. Settings → Updates lists the platform and every game (version, commit, date, status),
  checks now, updates one game, or downloads everything again.
- Tests: `tools/tests/browser/updates.cjs` (offline for every game, per-game updates, failed downloads).
