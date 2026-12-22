# Plan: platform first (2026-12-22, approved, in progress)

From a review of the whole codebase at aaa537c. The product is the platform: saves, cloud saves, offline copies,
multiplayer, friends, and context that lets anyone's agent add a game. The games are proofs of concept.
R = reproduced by running the code, T = traced in the code only (reproduce it first, then fix).
Delete each item when it ships; delete this file when it's empty.

## 1. Saves you can trust
- Try one restore of a database backup (steps in `server/AGENTS.md`).

## 2. Playing together that survives a phone
- T Cragmoor: the boss after a host change (goes with the vaults).

## 3. Safety net
- Missing tests: signed out remotely; quota full; opening a game from a friend's Join.

## 4. Remove and simplify
- Dead: `retire_old_schema`, stale wording ("signalling", relay 60/s).
- One share/scan path: `net.js` screens into `share.js`; `k.online` stops repeating `cloud`.
- People see two codes: My code (add me) and Invite (join this). The private sign-in code lives in Settings. "Once" invites and the 3-word add-me code go.
- A kit "play together" screen: host, join, lobby, errors, leaving, "you're alone". Kart Rally, Knockabout, Cragmoor and the template use it.
- Split `kit.js` (991 lines) into desktop/mouse, layout, pause menu.
- The Cragmoor extras, as decided below.

## 5. Easy to add a game
- Template: joining works by touch (it says Y; the pad has A and B), shows online errors, opens from `k.launch.world`, uses `k.menu`.
- Context files, by the claude.dev guide (Dec 16, 2026): keep what the code can't tell, with reasons; no file tours; enforce hard rules with tests or settings. Keep a short map for contributors' agents.
  Targets: root 4-5 KB (platform first, fix the "online server is on full-features" line) · games 5 · kit 22 → 7 · Cragmoor 15 → 7 · `docs/online.md` 25 → 4 with the wire contract in `server/API.md` · tests README 18 → 3. A test checks sizes and dead links.

## Owner decisions (2026-12-22: go)
Remove the on-device AI chatbot. Keep all games. Cut Cragmoor's extras (vaults and boss, bees and cooking, two of three
texture packs, most option rows). Add the test gate (done). Keep the old-save import: its migration mechanism is a permanent
feature. Fix all the bugs and do the other recommendations. On sign-in the account's save wins; Remove really keeps
someone out; old save versions last 30 days.
