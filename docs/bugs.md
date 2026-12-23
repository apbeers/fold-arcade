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

## Tests that fail now and then on a busy machine (cause not found yet)

Each passes alone. Seen 2026-12-23; the first two in "After a push" for 9c899e3 (issue #4).

- `games/cragmoor/tests/play.cjs`, "touching the game screen": the tap on the Options tab did nothing, the bag stayed open.
- `games/cragmoor/tests/slow/looks.cjs`, wet ground: the picture changed less than the check asks (0.37 mean).
- `kit/tests/scan-join.cjs`: after "Race friends" is tapped, "Invite a friend" never shows. A lost tap would be a real
  bug for a player too. A page slowed 14 times (12 tries) didn't do it. Ten copies at once lost no tap, but there "its
  download was shown on the way" failed every time: the download was over before the test looked.

## Faster tests: more machines (on hold: the owner decides; the rest is done)

Goal: the full suite in under 2 minutes, start to finish, on GitHub's free machines. Every check stays, and so does every
time limit that protects a player.

On GitHub, 2026-12-23 (run 51235083029; before: 51123073329). GitHub's machines differ, so a run can take half as long again.

| | Files | Total work | Start to finish |
|---|---|---|---|
| Bots | 76 (was 67) | 405 s (was 887) | 67 s (was 163) |
| Browser | 43 (was 33) | 894 s (was 1051) | 454 s (was 532) |

The browser part is what's left: at two files at a time, about 4 machines for it would come to 2 minutes, plus setup.

- **Split the full run over more GitHub machines** (`tests.yml`, now 2), balanced by measured times (`tools/tests/times.txt`);
  every file runs exactly once, checked. Trim each machine's setup. The deploy gate uses the same split when it has a lot
  to run.

Not now: a trial week for new tests before they can block a deploy (Riot does; here it would leave a fix unprotected);
combining small Cragmoor bots into one world (saves about 2 s each, but one failure causes others, and small changes
run more); paid GPU machines; an iPhone simulator (come back to it if iPhone-only bugs keep turning up unexplained).
