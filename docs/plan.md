# Plan: platform first (2026-12-22, waiting for the owner's go)

From a review of the whole codebase at aaa537c. The product is the platform: saves, cloud saves, offline copies,
multiplayer, friends, and context that lets anyone's agent add a game. The games are proofs of concept.
R = reproduced by running the code, T = traced in the code only (reproduce it first, then fix).
Delete each item when it ships; delete this file when it's empty.

## 1. Saves you can trust
- R Clear on a joined world wipes it for its owner: leave shared worlds instead; server refuses a non-owner's bulk deletes (`vault.js` clearSpace, `worlds/views.py` world_saves).
- R An open game overwrites newer progress from another device: pull briefly before loading; if a newer save lands mid-game offer it, keep a copy of whichever loses (`storage.js`, `kit.js`).
- R Signing in on a new device can replace the account's save: the account's copy wins, the local one goes to `keep` (`vault-cloud.js` switchTo/merge).
- R "Erase all" also erases the sign-in, so cloud saves can't be reached: keep the sign-in, or show the private code first (`vault.js`, `settings.html`).
- R Players in a shared Cragmoor world overwrite each other's bag and position: a per-player record in each world, from the kit, with a save conversion.
- R One refused store stops the rest syncing; "Synced" is green with things still pending (`vault-cloud.js`, `save-status.js`).
- R Deleted worlds linger on other devices. T A 401 silently makes a new player: say "signed out" and ask.
- T An old host's saves can beat the new host's: accept saves only from the current host and its epoch. T Newest is by phone clock: use the server's revision.
- T Opening Cragmoor re-saves the world with a new time, so an old tablet could win.
- T Server keeps every old save version for ever: keep about 5 per piece, 30 days; lower quotas; prune asks, links, closed rooms. Check/schedule database backups and try one restore.

## 2. Playing together that survives a phone
- R A short connection drop loses a guest's actions and the host forgets them: relink after every re-entry, keep unsent messages (`peer.js`, `online.js`).
- R A host with a dead socket can keep renewing: require presence, send the existing ping. R A server crash can close live rooms: grace after start.
- R A removed player can rejoin with the old code. T Same for a removed friend.
- T Two-phone (lockstep) games end on any blip: 10 s grace.
- T Cragmoor: a guest's full bag loses items; dropped stacks become 1 on a host change; breaking an unopened chest destroys loot; the world stops when the host dies; dying while riding; the boss after a host change; goals reset on rejoin.

## 3. Safety net
- Browser game tests before each deploy (bots plus a short browser smoke; full suite nightly).
- Generate `files.json` and the kit version instead of committing them (parallel branches collide on them).
- `map.mjs` changes run only `testmap`; split Cragmoor's rule by file (any change runs 40 files today); game lists come from `games.js`; `kit/util.js` changes run nothing.
- `deploy-wait.sh` reads only one of the two workflow runs.
- `.claude/settings.json`: deny rules for what can't be undone (force push, hard reset, merging `full-features`); a quick check when an agent stops. The debug log stops accepting `DJANGO_SECRET_KEY`.
- Missing tests: a scaffolded game runs; signed out remotely; quota full; opening a game from a friend's Join.

## 4. Remove and simplify
- Dead: `kit/worlds-screen.js` (~115), unused menu/frame canvas pages (~60), `newGameMode`, unused exports, `net.pairing` check, relay-to-all, `GET /asks/<id>`, `retire_old_schema`, stale map patterns and wording ("signalling", relay 60/s).
- One share/scan path: `net.js` screens into `share.js`; `k.online` stops repeating `cloud`; `session.js` folds into `online.js`; one `add_member` on the server.
- People see two codes: My code (add me) and Invite (join this). The private sign-in code lives in Settings. "Once" invites and the 3-word add-me code go.
- A kit "play together" screen: host, join, lobby, errors, leaving, "you're alone". Kart Rally, Knockabout, Cragmoor and the template use it.
- Split `kit.js` (991 lines) into desktop/mouse, layout, pause menu. A game that throws shows a message and Home, not a black screen.
- If the owner agrees: the AI helper model, games and Cragmoor extras below.

## 5. Easy to add a game
- Template: joining works by touch (it says Y; the pad has A and B), shows online errors, opens from `k.launch.world`, uses `k.menu`, exports `_debug`, passes the tests as generated. The test stub gains `k.util`, `k.scores`, `k.achieve`.
- Context files, by the claude.dev guide (Dec 16, 2026): keep what the code can't tell, with reasons; no file tours; enforce hard rules with tests or settings. Keep a short map for contributors' agents.
  Targets: root 4-5 KB (platform first, fix the "online server is on full-features" line) · games 5 · kit 22 → 7 · Cragmoor 15 → 7 · `docs/online.md` 25 → 4 with the wire contract in `server/API.md` · tests README 18 → 3. A test checks sizes and dead links.

## Owner decisions
1. Remove the on-device AI model (keep Guide search)? 2. Which games stay? 3. Cragmoor extras (vaults and boss, bees and cooking, two of three texture packs, many option rows)? 4. Test gate now, or later?
Assumed unless the owner says otherwise: on sign-in the account's save wins; Remove really keeps someone out; old save versions last 30 days. The old-save importer stays until the owner says their wife's old world has carried over.
