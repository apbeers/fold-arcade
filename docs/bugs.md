# Bugs and fixes to make

The owner's list of things to fix, collected from playing on the phone. Not yet fixed unless marked.
Fix them in order of the owner's say-so; strike an item off (delete it) in the commit that fixes it.

## Found by the tests (2026-12-21)

5. **Inviting to a brand-new world is slow.** *(Parked by the owner: assume it's fine until it's seen on the live server.)*
   Seen once on a heavily loaded test machine: an invite right after creating a world took 6–12 s. An invite is
   3–4 requests in a row (sign in, register the world, read it, get the code). The old note blamed a single
   request thread; that was wrong (each request already had its own thread). The server's database
   connections were unlimited and are now pooled (`server/fold/pool.py`), which was a likelier cause. Time a real
   invite on the live server before doing anything more.

## Faster tests: plan (owner, 2026-12-22: not started; don't build until the owner says go)

Goal: the full suite in under 2 minutes, start to finish, on GitHub's free machines. Every check stays, and so does every
time limit that protects a player.

Measured on GitHub (full run 51123073329): browser 33 files, 1051 s of work, 532 s two at a time on one machine; bots 67
files, 887 s of work, 163 s. Longest: layout-folds 120, cragmoor-looks 119, cragmoor-textures 79, cragmoor 76,
cragmoor-together 73, together 71; bots cragmoor-online 71, kit-vault-sync 62, cragmoor-permode 60, cragmoor-modes 57.
Cragmoor is 589 s of the bots' work and 488 s of the browser's.

In order, measuring after each:
1. **Bots skip the drawing work.** Starting Cragmoor with a new world costs about 1.9 s here, more on GitHub with several at once
   (cragmoor-sheep: 2.2 of 2.7 s). In cragmoor-modes, meshing and light for drawing took at least a third of the time.
   Leave it out unless a bot checks meshes or light (mesh, looks, perf...); game rules that read light must still get it.
2. **Make the world once, give each test a fresh copy** (`startGame` in `lib/cragmoor.mjs`). A copy must never carry
   anything over from another test.
3. **The other long files:** no file over about 45 s. First look for real waits a fake clock could replace, and pages opened
   again and again; split by subject only what's left. The looks tests already share one world: their time is drawing pictures.
4. **Split the full run over 8 to 10 GitHub machines** (`tests.yml`, now 2), balanced by measured times; every file runs
   exactly once, checked. Trim each machine's setup. The deploy gate uses the same split when it has a lot to run.
5. **Full runs happen on GitHub,** not on an agent's 4-CPU machine, where too many at once made tests fail and run again
   (2026-12-22). There, at most two heavy browser files at a time.

Not now: combining small Cragmoor bots into one world (saves about 2 s each, but one failure causes others, and small changes
run more); paid GPU machines; an iPhone simulator (come back to it if iPhone-only bugs keep turning up unexplained).
