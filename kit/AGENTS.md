# The kit (`kit/`)

The shell every game runs in. Games reach it through `k` only. Look here before writing anything a game "needs".
The top of `kit.js` is the game API; each file's header says how to use it. This page is what to look for, and the rules.

## What a game gets

| Need | Use | File |
|---|---|---|
| Opening: something on screen at once, never a black screen | nothing to do | `opening.js` |
| Leaving for another page: saved, and nothing left open | `leaving.go(url, how)`, never `location` | `leaving.js`, animated by `motion.js` |
| Loop, screen on every phone, pause menu, resume, crash page | nothing to do | `loop.js`, `screen.js`, `layout.js`, `pause.js` |
| Buttons, sticks, taps, mouse look, keys on a computer | `pad` (which there are: `pad.js`), `fourWay`, `padLabels`, `keys`, `k.input` | `input.js`, `pad.js`, `desktop.js`, `controls.js` |
| Menus, confirm boxes, text boxes, parts that fold, long lists | `k.menu.show(page)`, `push`, `confirm`; `long: true` | `menu.js` (drawn by `frame.js`), `textbox.js` |
| A short message | `k.notice(text, { tone })` | `notice.js` |
| HUD, particles, shaking; a title or game over is a page on `k.menu` | `k.ui.hud`, `k.fx`, `k.shake` | `ui.js`, `fx.js` |
| Pictures drawn in code: drawn once, sharp everywhere | `k.picture(name, w, h, paint)` | `picture.js` |
| Sound effects, wind and rain, music, all made in code | `k.sound.play`, `loop`; `k.music` | `sound.js`, `music.js` |
| Resume, scores, small values | `save`/`load`, `k.scores`, `k.store` | `storage.js` |
| Choices that differ between phones and computers | `k.prefs` | `prefs.js` |
| Big data, worlds | `k.db`, `k.worlds` | `storage.js`, `vault.js` |
| Continue on the home screen | `continue(k)` says its words; `k.launch.continue` when it's tapped | `continue.js` |
| Achievements | `achievements` in its `about.json`, `k.achieve(id)` | `achievements.js` |
| Playing together: invite, lobby, errors, chat | `together: {...}`, `k.together.open()`, `chat: true` | `together.js`, `docs/multiplayer.md` |
| …everyone sees the same, with no messages to write | `together: { me, shared, take, asks }`, `k.together.ask()` | `shared.js` |
| …and it goes on another day | `keep: true` in `together` | `kept.js` |
| Questions answered from the game's guide ("?") | `ask: { guide, things, picture, ... }`, `k.ask` | `ask.js`; a small model finds the right part (`ask-meaning.js`, got in the background by `ask-ahead.js`); after changing a guide: `node tools/ask.mjs guides` |
| A small button beside the chat button | `corner: <free game pixels>`, `k.corner.button({...})` | `corner.js` |
| A wait in a game (joining, opening a world): said, with Cancel, always ends | `k.going.to({ title, run })` | `going.js` |
| 3D, graphics choice, keeping it at 60 fps | `renderer: 'three'`, `graphics: true`, `k.quality` | `graphics.js`, `quality.js` |
| Maths, collisions, timers | `k.util` | `util.js` |
| Bluetooth controllers | Nothing to do: `k.input` has them; `padLabels` says what the buttons do | `controller.js` |
| A guitar-style or first-person controller | `pad: 'frets'`, `pad: 'fps'` with `mouseLook: true` | `pad.js` |
| Its own menu colours | `menuTheme` | `theme.js` |

Something wrong? `docs/common-bugs.md`. The platform's own pages also use `fold.js` (sections that fold up), `share.js` (cards, codes, scanner), `your-player.js`,
`home-games.js`, `home-people.js`, `save-status.js`, `archive.js` (Clear, Archived saves), `days.js` (daily snapshots), `earlier-days.js`, `offline.js`, `updates.js`, `diagnostics.js` (Copy report).

## Rules, and why

- **One look, in one place.** Colours, fonts, corners and motion are named values in `themes/<id>.js`; css and code read
  `var(--fa-name)`. A colour written anywhere else stays behind when the player switches theme, so `kit/tests/theme.mjs`
  fails on it. A new theme is one file and one line in `themes/index.js`. A game's `menuTheme` lies over Classic
  whatever the player picked, because its colours were chosen on that.
- **One menu frame, one kind of notice, one scanner.** Never draw another: the shared ones already stay clear of
  the status bar, work with every input and speak in the same words. Every ✕ is top-left, since the closed Duo's
  status bar covers the top right. (Cragmoor's bag and map are its own, for drag and drop.)
- **Only `vault.js` and `vault-cloud.js` touch the phone's storage or the server's save API** (`tools/tests/checks/storage-only.mjs`),
  so every save gets the same retries, sync and safety. Read `docs/saves.md` before changing either.
- **A save that fails is never silent.** A `k.db` or world write that keeps failing rejects: the game keeps the data in
  memory and tries again. Never `.catch(() => {})` on a save path.
- **No wait without an end.** After a sleep iOS can leave the phone's storage never answering, with no error. The vault finds
  that out and asks on a new connection, and each page watches its own opening (`opening.js`): a new step in starting a
  page or game needs a name there; a wait inside a game is `k.going`. A save that couldn't be read is never taken for no save: nothing starts over it.
- **Never wait on the network** to start, play or save. Send later, from a queue.
- **People share two codes, and they never look alike.** Invite (four words, in a game: "Join my game") lets a friend into
  the world being played, from anyone in it. My code (five words, on the home screen: "Add me as a friend") only adds a
  friend. The six-word private code signs someone in **as** you: it stays in Settings behind a confirm, and never goes on
  a card, in a share, a notice, a log or a report. A scanned code goes straight in; only a link
  opened from outside asks first, since anyone can send one.
- **iOS lies about sizes** just after a turn, a fold or a launch. `layout.js` measures again; don't read `innerHeight`
  yourself (`docs/devices.md`).
- **Nothing reloads under a game.** Only the home screen reloads itself for an update.
- **Three.js** (r187, bundled from npm with esbuild into `vendor/three.min.js`) is imported only through the kit, which
  loads it only for 3D games. Its sharpness is capped at 2, for the battery.

## Changing the kit

Every game depends on it, and old saves on its storage.

1. Add options; don't change what games already rely on. Say it in the file's header, and in `kit.js`'s if games use it.
2. A new file needs a test, `kit/tests/<file>.mjs` (or `.cjs`, in a browser). Other tests it needs: a line in `kit/tests/lib/parts.mjs`.
   A new part of `k` is used by one of the games in `kit/tests/games/` too (`kit/tests/contract.mjs`).
3. `tools/tests/run.sh --changed` runs the platform's tests, on those games. The real ones are all run on GitHub after your push.
4. Layout: `kit/tests/layout.cjs` covers the screens, `kit/tests/layout-folds.cjs` folding in iOS's odd orders. Any order
   must end up like a cold start at the last size.
