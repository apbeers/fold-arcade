# Plan: platform first (2026-12-22, approved, in progress)

From a review of the whole codebase at aaa537c. The product is the platform: saves, cloud saves, offline copies,
multiplayer, friends, and context that lets anyone's agent add a game. The games are proofs of concept.
R = reproduced by running the code, T = traced in the code only (reproduce it first, then fix).
Delete each item when it ships; delete this file when it's empty.

## 1. Saves you can trust
- Try one restore of a database backup (steps in `server/AGENTS.md`).

## 5. Easy to add a game
- Context files, by the claude.dev guide (Dec 16, 2026): keep what the code can't tell, with reasons; no file tours; enforce hard rules with tests or settings. Keep a short map for contributors' agents.
  Targets: root 4-5 KB (platform first, fix the "online server is on full-features" line) · games 5 · kit 22 → 7 · Cragmoor 15 → 7 · `docs/online.md` 25 → 4 with the wire contract in `server/API.md` · tests README 18 → 3. A test checks sizes and dead links.

## Owner decisions (2026-12-22: go)
Remove the on-device AI chatbot. Keep all games. Cragmoor stays cut down to its core (done). Add the test gate (done). Keep the old-save import: its migration mechanism is a permanent
feature. Fix all the bugs and do the other recommendations. On sign-in the account's save wins; Remove really keeps
someone out; old save versions last 30 days.
