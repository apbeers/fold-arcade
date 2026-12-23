# Bugs and fixes to make

The owner's list of things to fix, collected from playing on the phone. Not yet fixed unless marked.
Fix them in order of the owner's say-so; strike an item off (delete it) in the commit that fixes it.

## From playing (owner, 2026-12-23: not started; don't build until told)

1. **Play sound even when the phone is on silent** (owner's decision 2026-12-23; `kit/sound.js`, all games). Most people keep the
   ringer on silent, and the app has its own sound setting. Ask iOS for "playback" instead of "ambient" (`navigator.audioSession`).
   The catch: "playback" stops the player's own music or podcast. So ask for it only while sound is on; with it off, stay "ambient"
   and start nothing, so their music carries on. Check it on the owner's phone, both ways.
   In the same file: iOS can leave the sound "interrupted" after a call, a lock or a trip Home, and `unlock()` and `resume()`
   only restart it from "suspended" (read in the code, not seen). Restart from any state but running or closed.
2. **Rivet Raid needs a joystick.** It uses the `dpad-abxy` pad; the kit has `stick-abxy` (Knockabout uses it), which also adds
   shoulder buttons Rivet doesn't use. `sim.bitsFrom` already turns a stick into directions. Check that aiming diagonally,
   crouching and A + down (drop through) don't trigger by accident when running, and that two phones still match.

3. **Iron ore drops nothing when mined with a stone pickaxe** (Cragmoor; owner's screenshot). `defs.js` gives `ironore` tier 3, so it
   needs a copper pickaxe, but the "Smelt iron" goal says a stone one works. Make it tier 2, like copper ore, with a bot that
   checks each ore against the pickaxe the goals and guide name. Also: breaking a block with too weak a tool destroys it
   without a word. Say which pickaxe it needs ("Needs an iron pickaxe"), as sunstone still will.

4. **Footsteps on stone sound like clicks; rain is a bit loud** (Cragmoor). In `sounds.js` stone is a 25 ms hiss at 5000 Hz plus
   a 1500 to 900 Hz tick. Make it a softer, lower scuff or thud, still told apart from wood and gravel; digging and
   placing stone use the same sound, so listen to those too. Turn rain down slightly, about a fifth (`weather.js`, `W.rain.set`).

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
