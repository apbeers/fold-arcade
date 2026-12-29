# Fold Arcade: start here (for coding agents)

A platform for small web games, installed as a home-screen app. It is made for a folding phone, the iPhone Duo, held
like a handheld console: the game on the top half, a touch controller on the bottom half. Any phone held upright
works, and a computer. Live at https://andrewbeers.me/fold-arcade/; every push to `main` that passes its tests goes live.

**The platform comes first.** `kit/` gives every game its screen, controller, saves, menus, sound, offline play and
playing together. The games prove it works. When a game needs something the kit lacks, ask what the kit is missing.

The people asking for changes are usually not programmers. They say what they want to play; you build it, test it,
and explain the result in plain words. `CONTRIBUTING.md` is their side of this.

## Read before you change

| You are changing | Read |
|---|---|
| A game, or making one (`npm run new -- <id> "<Title>"`) | `games/AGENTS.md`, then `kit/AGENTS.md` for what a game gets |
| Cragmoor, the block world | `games/cragmoor/AGENTS.md` |
| The kit, home, Settings, saves, offline play | `kit/AGENTS.md`; `docs/saves.md` before touching anything saved or downloaded |
| Playing together | `docs/multiplayer.md`; `docs/multiplayer-design.md` to make a game good at it; `docs/online.md` for what is under it |
| The server (Django on Heroku; on `main`, live) | `server/AGENTS.md`; `server/API.md` is its contract with the phones |
| Screens and phones | `docs/devices.md` |
| Something that doesn't work | `docs/common-bugs.md`: symptoms, their usual cause, code that solves it |
| Tests, deploys, going back to an older version | `docs/testing.md` |

`docs/bugs.md` is the owner's list of things to fix.

## Who decides

The repository's owner (apbeers) is the architect. The kit, saving, offline play and updates, multiplayer, the
deploy and these rules are theirs, because a mistake there breaks every game or loses players' saves. Working for
anyone else: build inside a game's own folder with the kit as it is. A small, documented option added to the kit is
fine. If the request needs more than that, or would break another game or a save, stop and explain that it's the
owner's to decide. A friend's work on their own game goes live the same way as the owner's.

**Direction (owner):** Cragmoor stays simple and polished: a solid core loop, quality, ease of use, performance.
Not a long feature list. A much bigger version (stories, eras, talking villagers) sits on the branch
`full-features`. Never merge that branch: its features were cut on purpose. Bring over single fixes that fit.

## Rules, and why

- **Saves survive every update.** Phones are often several versions behind, and a lost world can't be made again. Any
  change to what is saved ships with its conversion, and nothing deletes or overwrites a player's only copy (`docs/saves.md`).
- **Offline first.** People play on planes. After the first launch online everything runs from the phone: nothing
  loads from another site, and no game waits for the network to start or play. Only playing together needs it.
- **Old versions stay open on phones for days,** so the server must keep answering them sensibly.
- **Games are isolated:** a game uses its own folder and the `k` object, never the page or another game's files, so a
  change to one can't break another.
- **What two games need goes in the kit,** so it is fixed once. Multiplayer always does.
- **No build step, no packages.** The files are served as they are, so anyone's agent can change them and see it.
- **Outside work is welcome:** people may bring in art, models, sounds, music, fonts and code from elsewhere, as files in
  the game's folder. Not things a company owns and guards (Disney, Nintendo, Warhammer: their names, characters, logos,
  art, music): the site and this repo are public. Say in the commit where a thing came from.
- **Never weaken or skip a test to get green.** A test that fails now and then is a bug: fix its cause.
- **Never commit `files.json` or `games/games.js`, or edit `KIT_VERSION`:** the deploy, the test runner and the test server make them.

## Working

1. `tools/tests/run.sh --changed` while you work: it picks the tests your change needs. New behaviour gets a check.
2. Commit with a message that says what changed for the player. Push to `main`, then `tools/deploy-wait.sh`:
   that is what "put it live" means, and work left on a branch reaches nobody.
3. Tell the person what changed, what to try on the phone, and what you couldn't test (real phones, cameras, two devices).

Keep these files short: what the code can't say, with the reason. Details go in the header of the file they are
about. `tools/tests/checks/docs.mjs` checks their size and their links.
