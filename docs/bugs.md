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

## Faster tests: more machines (on hold: the owner decides; the rest is done)

Goal: the full suite in under 2 minutes, start to finish, on GitHub's free machines. Every check stays, and so does every
time limit that protects a player.

NUMBERS

- **Split the full run over more GitHub machines** (`tests.yml`, now 2), balanced by measured times (`tools/tests/times.txt`);
  every file runs exactly once, checked. Trim each machine's setup. The deploy gate uses the same split when it has a lot
  to run.

Not now: a trial week for new tests before they can block a deploy (Riot does; here it would leave a fix unprotected);
combining small Cragmoor bots into one world (saves about 2 s each, but one failure causes others, and small changes
run more); paid GPU machines; an iPhone simulator (come back to it if iPhone-only bugs keep turning up unexplained).
