# Several agents at once

The project is built so several coding agents can work at the same time, each on its own part, without
waiting for each other. This page is how.

## Each agent in its own worktree

- Every agent works in its own git worktree (its own folder and branch, e.g. `.claude/worktrees/<name>`),
  never in another agent's. Nothing is shared but the git history and the machine.
- Never use a bare `git stash` (the stash list is shared by every worktree); commit work in progress instead.
- Stop only processes you started, by their pid (never `pkill -f`): other agents' servers and browsers run
  on the same machine.

## Which parts are independent

Two agents can work at once without touching the same files when they're in different rows:

| Part | Where |
|---|---|
| One game (not Cragmoor) | `games/<id>/` |
| Cragmoor: world generation | `games/cragmoor/gen/` and the generator files (`gen/AGENTS.md`) |
| Cragmoor: eras (one per agent) | `games/cragmoor/eras/<key>/` |
| Cragmoor: recipes and the world maker | `games/cragmoor/recipe/`, `maker/`, `recipes/` |
| Cragmoor: stories | `games/cragmoor/stories/` |
| Cragmoor: creatures | `games/cragmoor/mobs/` and the creature files (`mobs/README.md`) |
| Cragmoor: the 3D view | `games/cragmoor/render/` and the drawing files (`render/AGENTS.md`) |
| Cragmoor: menus, HUD, controls | `games/cragmoor/title/`, `screens.js`, `options/`, `guide/` |
| Cragmoor: one feature (weather, fire, fishing…) | its own file |
| The kit | `kit/` (one agent at a time: every game depends on it) |
| The online server | `server/` |

A new feature that touches several parts adds files to their registries (Guide topics, recipe sections,
creatures, Options rows: a file each) rather than editing shared lists, so two features rarely collide.

## Files everyone touches, and how to merge them

| File | On a merge conflict |
|---|---|
| `files.json`, any registry `index.js`, generated file maps in `AGENTS.md` | take either side, run `node tools/precache.mjs` |
| `kit/version.js` (`KIT_VERSION`) | the higher number plus one |
| `tools/tests/out/times.txt` | either side (it's only the test order) |
| A save version (`F.save` / `saveVersion` and its conversion step) | the second to push renumbers its step to come after the first's; both steps stay |
| `games/games.js` (achievements) | keep both lines |

## Land versions (Cragmoor)

Old land output never changes. A change to what world generation makes goes behind a **new land version**;
land 5 is live, so the next is **6**. Only one new land is open at a time: the first agent to need it adds
land 6 (and pins land 5's hashes first); another agent changing generation before land 6 ships puts its change
into that same land 6 (merge first, then add to it). Once land 6 is pushed and live it is pinned too, and the
next change opens land 7.

## Tests: run locally, take turns for the big run

- Every agent runs its own tests in its own worktree, on its own local server (each run starts one on a free
  port). Nothing waits on GitHub: the deploy workflow only builds and publishes.
- While working, run the area you changed: `tools/tests/run.sh --area <area>` (`--area list` shows them).
  Small runs (3 files or fewer) never wait.
- Before pushing, run the whole suite once: `tools/tests/run.sh`. Big runs take turns through a lock
  (`/tmp/fold-arcade-suite.lock`) so they don't all load the machine at once; a waiting run says so. Inside a
  run, how many files run at once follows the CPUs other work leaves free.
- A file that fails is run again alone at the end: "failed under load, passed alone" is a check that depends
  on the machine's speed. Fix the check (wait for the condition, not a fixed time), never loosen what it checks.

## Pushing

1. Commit in your worktree.
2. `git fetch origin main && git merge --no-edit origin/main` (never rebase shared history, never force).
3. Resolve conflicts (above), run `node tools/precache.mjs`, then the whole suite.
4. `git push origin HEAD:main`; if it's rejected (someone pushed meanwhile), go back to step 2.
5. `tools/deploy-wait.sh` waits for the deploy.
