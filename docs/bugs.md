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

## Shardfront: later steps (not started: build one only when the owner says so)

Step 1 is the game as it is: is commanding, and jumping into a unit, fun? And what do phones make of sixty units (its Crowd test)?
Its new look (WebGPU, models by Blender, nothing paid) waits for the owner's word on looks and speed on a phone and a computer.
The picture shook on the owner's iPhone, so iPhones and iPads draw it with WebGL (`kit/webgpu.js`): waits for the owner's word that it is still now.

2. **A full match**, 10 to 15 minutes: a base with 3 building spots, growing to 5 and 7; supplies from pads in it, power from
   spots taken on the map; heavy tank and rocket squad; a computer opponent that plays by the same rules (easier: it builds
   and upgrades less). Win by destroying the main base. Some 30 units a side, big ones counting as 2 or 3.
3. **Depth:** gunships (squads beat aircraft, aircraft beat vehicles, vehicles beat squads; the right one does 1.5 times the
   damage), two upgrades for each unit, units that grow with their kills, commander's powers on timers (repair, strike,
   reinforcements), crates only a unit you are in can take, more maps (the same turned round, 2 or 3 ways through).
4. **Two players against the computer.** `orders` in `games/shardfront/sim.js` are made to become `asks` (`docs/multiplayer-design.md`).

Always: nothing of any other game's names, designs, sounds, story or maps. A picture of it must look like nobody else's game.
