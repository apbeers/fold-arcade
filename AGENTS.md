# Fold Arcade: start here (for coding agents)

Web games installed as home-screen web apps (PWAs). Made for a folding phone, the iPhone Duo, held like a
handheld console: the game on the top half, a touch controller on the bottom half. Plain phones held upright
work too. Live at https://andrewbeers.me/fold-arcade/, and every push to `main` deploys it.

The people asking you for changes are usually not programmers. They describe what they want to play;
you build it, test it, and explain the result in plain words. `CONTRIBUTING.md` is their side of this.

## Who decides the architecture

The project's owner (the repository owner, apbeers) is its **architect**. The kit, the offline and update
system, the save formats, the multiplayer models and these rules are theirs. When you work for another
contributor:

- Build inside the existing architecture: a game in its own folder, using the kit as it is.
- Don't restructure, rename or remove anything in `kit/`, `sw.js`, `files.json`'s generator, the deploy
  workflow, the tests' shared helpers, or another game's folder. Don't change how saving, offline play,
  updates or multiplayer work. Adding a small, documented, backwards-compatible option to the kit is fine
  when a game truly needs it (see "Changing the kit" in `kit/AGENTS.md`).
- If what's asked would need one of those changes, or would break another game or players' saves, stop and
  explain that to the person: it's a change for the owner to decide, not one to make on the way.
- Never weaken a test to get green, and never push a change that fails one.

## Golden rules

1. **Reuse the kit.** `kit/` already gives every game a game loop, touch controller, keyboard and Bluetooth
   controller input, screen layout for every phone, saving and resuming, high scores, sound, particles, HUD
   and menu helpers, 3D (Three.js), big storage (IndexedDB) and multiplayer between phones. Read
   `kit/AGENTS.md` before writing anything a game "needs": it is probably there.
2. **Keep games isolated.** A game lives in `games/<id>/` and talks to the kit only through the `k` object
   it is given. It never touches the DOM, adds its own event listeners, or imports another game's files
   (the one exception, sharing race logic between Kart Rally and Kart Rally 3D, is deliberate).
3. **Shared needs go in the kit.** If a second game needs something a game built for itself, move it into
   `kit/`, document it in `kit/AGENTS.md`, and have both games use it. Multiplayer always lives in the kit.
4. **No build step.** Plain ES modules served as static files. Don't add npm packages, bundlers or
   frameworks unless a game truly can't work without them.
5. **Test before you push.** See `docs/testing.md`. Every game has a bot or browser test; new features get
   new checks.
6. **Offline first, always.** Everything on the platform must work with no connection once the app has
   been opened online: every game, page and asset is listed in `files.json` (`node tools/precache.mjs`),
   downloaded to the phone and served from there. No game may need the network to start or play (only
   multiplayer's phone-to-phone link and the first download). Nothing loads from another site at runtime,
   except the game helper's model, downloaded once and kept on the phone.
7. **Saves survive updates.** A player's save from any older version must still load. Bump `saveVersion`
   and add a conversion in `saveMigrations` (the kit chains them and keeps any save that fails to convert,
   so a fixed update can bring it back). Big games like Cragmoor always do this; never just drop old saves.
8. **Cragmoor's worlds never change under a player.** Old land output never changes: a change to what world
   generation makes goes behind a new land version (land 6 is live, so the next is 7). Every world feature
   is configurable from the world recipe and the world maker. (`games/cragmoor/AGENTS.md`)
9. **Original work only.** Games may be in a familiar genre, but names, characters, art, music and levels
   are our own. Never copy an existing game's look or content.

## Where things are

| Path | What it is | Read |
|---|---|---|
| `games/<id>/` | One folder per game; `game.js` is its entry | `games/AGENTS.md` (how to make or change a game) |
| `games/cragmoor/` | The biggest game: a block world with survival, farming, multiplayer | `games/cragmoor/AGENTS.md` |
| `games/games.js` | The list of games on the home screen | |
| `games/_template/` | Copied by `npm run new -- <id> "<Title>"` for a new game | |
| `kit/` | The shared shell every game runs in | `kit/AGENTS.md` |
| `index.html`, `play.html`, `settings.html`, `site.css` | Home screen, game page, settings page | |
| `sw.js`, `files.json` | Offline: the service worker serves every file from the phone; `files.json` lists them (generated) | `kit/AGENTS.md` → "Offline and updates" |
| `probe/` | Fold Probe, a tool that measures the phone's screen | |
| `tools/tests/` | Game bots (Node) and browser tests (Playwright) | `tools/tests/README.md`, `docs/testing.md` |
| `docs/` | Topic guides: `devices.md` (screens and phones), `testing.md` (tests, server, deploys), `multiplayer.md`, `online.md`, `helper.md` (the on-phone model), `parallel-work.md` (several agents at once), `roadmap.md` (paused and queued work: read when resuming) | |
| `tools/` | `precache.mjs` (the offline list, and the generated registries and file maps), `filemap.mjs`, `registries.mjs`, `deploy-wait.sh`, screenshot tools | |

## The usual workflow

1. Read this file, then the `AGENTS.md` nearest the code you'll change.
2. Make the change in the game's folder (or the kit, if it's shared).
3. Run the tests for what you touched while working (`tools/tests/run.sh --area <area>`; the area maps say
   which), and the whole suite once before pushing (`tools/tests/run.sh`). Add checks for new features.
   Several agents at once: each in its own worktree, merging `main` before pushing (`docs/parallel-work.md`).
4. Commit with a message that says what changed for the player. Push to `main` to put it live, then run
   `tools/deploy-wait.sh` (it waits for the deploy, never poll the site).
5. Tell the person what changed, what to try on the phone, and anything you couldn't test (real phones,
   real cameras, two real devices).

## Conventions every change follows

- Every game draws at **320 × 225 game pixels**; the top 40 rows sit under the status bar (gameplay may go
  there, text may not). Details: `docs/devices.md`.
- Input only through `k.input`. Menus and settings work both by tapping the game screen and with the
  controller, and always have a visible way to close them (✕, B, or a tap outside).
- START opens the kit's pause menu: don't build a pause screen.
- Saves are plain JSON. Bump the game's `saveVersion` when the saved shape changes, with a conversion.
- When any file is added, removed or changed: run `node tools/precache.mjs` (writes `files.json`, the offline
  file list; tests fail if it's stale). When `kit/` changes, also bump `KIT_VERSION` in `kit/version.js`.
  Each game and the platform get their version number, commit and date from git at deploy.
- Write for players in user-facing text and commit messages: what it does, not how.

## Context files (how these docs work)

- Three layers: this file (always read: rules and the map); one `AGENTS.md` per area (a map: file → purpose,
  how to test, the area's rules); topic docs read only when needed (`docs/`, READMEs). Maps point to the
  code and docs for HOW; NEVER/MUST rules are stated in the maps themselves. No change history in them.
- **Every code file starts with a one-paragraph header comment** (what it's for, what it owns). The file
  tables in the maps are generated from those headers (`<!-- filemap -->` blocks, `tools/filemap.mjs`, run
  by `precache.mjs`): write the header, never edit a table. A new file goes on its area's map.
- **Registries:** where features keep adding things (Guide topics, recipe sections, creatures, Options rows),
  a feature adds a file to a folder with an `index.js` generated by `tools/registries.mjs`, an `_example`
  to copy and a checklist README. Prefer adding a file to editing a shared list.
- `bots/docs.mjs` checks size budgets (this file ≤ 150 lines, area maps ≤ 200), links between docs, headers,
  file maps and registries. Its failures name the rule and the doc to read.
