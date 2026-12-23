# Bugs and fixes to make

The owner's list of things to fix, collected from playing on the phone. Not yet fixed unless marked.
Fix them in order of the owner's say-so; strike an item off (delete it) in the commit that fixes it.

## From playing (owner, 2026-12-23: not started; don't build until told)

1. **No sound in the installed app on the iPhone Duo;** fine on a computer. Kit-wide (`kit/sound.js`). Three suspects, none proven:
   - `kit/loop.js` starts the sound on `pointerdown`. By the web's rules a finger counts as a user's action only when it lifts
     (`pointerup`, `touchend`), while a mouse press counts at once: that fits "works on a computer". Unlock on the lift as well.
   - `unlock()` asks iOS for the "ambient" kind of sound, which the phone's silent mode mutes (on purpose, since the first
     kit). Ask the owner whether silent mode was on. If so, the choice is theirs: keep it, or play even on silent.
   - iOS can leave the sound "interrupted" after a call, a lock or a trip Home. `unlock()` and `resume()` only restart it from
     "suspended", so it would stay silent. Restart from any state but running or closed, on a later touch too.
   Log the sound's state to the debug log so a real phone can show which it is.
2. **Rivet Raid needs a joystick.** It uses the `dpad-abxy` pad; the kit has `stick-abxy` (Knockabout uses it), which also adds
   shoulder buttons Rivet doesn't use. `sim.bitsFrom` already turns a stick into directions. Check that aiming diagonally,
   crouching and A + down (drop through) don't trigger by accident when running, and that two phones still match.

3. **Iron ore drops nothing when mined with a stone pickaxe** (Cragmoor; owner's screenshot). `defs.js` gives `ironore` tier 3, so it
   needs a copper pickaxe, but the "Smelt iron" goal says a stone one works. Make it tier 2, like copper ore, with a bot that
   checks each ore against the pickaxe the goals and guide name. Also: breaking a block with too weak a tool destroys it
   without a word. Say which pickaxe it needs ("Needs an iron pickaxe"), as sunstone still will.

## Found by the tests (2026-12-21)

5. **Inviting to a brand-new world is slow.** *(Parked by the owner: assume it's fine until it's seen on the live server.)*
   Seen once on a heavily loaded test machine: an invite right after creating a world took 6–12 s. An invite is
   3–4 requests in a row (sign in, register the world, read it, get the code). The old note blamed a single
   request thread; that was wrong (each request already had its own thread). The server's database
   connections were unlimited and are now pooled (`server/fold/pool.py`), which was a likelier cause. Time a real
   invite on the live server before doing anything more.

## Faster tests (owner's go 2026-12-22 for the basics; 1 and 2 are done; step 5, more machines, waits for the owner)

Goal: the full suite in under 2 minutes, start to finish, on GitHub's free machines. Every check stays, and so does every
time limit that protects a player.

Measured on GitHub (full run 51123073329): browser 33 files, 1051 s of work, 532 s two at a time on one machine; bots 67
files, 887 s of work, 163 s. Longest: layout-folds 120, cragmoor-looks 119, cragmoor-textures 79, cragmoor 76,
cragmoor-together 73, together 71; bots cragmoor-online 71, kit-vault-sync 62, cragmoor-permode 60, cragmoor-modes 57.
Cragmoor is 589 s of the bots' work and 488 s of the browser's.

In order, measuring after each:
3. **Move rules out of the browser** (Sea of Thieves: about 90% small, fast tests). Go through the browser files: a check of a
   game rule or sum becomes a bot; what only a browser shows stays (taps, layout, pictures, storage, two pages). Drop the
   browser's check only once the bot fails for the same bug.
4. **The other long files:** no file over about 45 s. First look for real waits a fake clock could replace, and pages opened
   again and again; split by subject only what's left. The looks tests already share one world: their time is drawing pictures.
5. (On hold) **Split the full run over 8 to 10 GitHub machines** (`tests.yml`, now 2), balanced by measured times; every file runs
   exactly once, checked. Trim each machine's setup. The deploy gate uses the same split when it has a lot to run.
6. **Quickest checks first,** here and on GitHub: a broken change fails in seconds. The slow ones still all run when the quick
   ones pass.
7. **Full runs happen on GitHub,** not on an agent's 4-CPU machine, where too many at once made tests fail and run again
   (2026-12-22). There, at most two heavy browser files at a time.

Not now: a trial week for new tests before they can block a deploy (Riot does; here it would leave a fix unprotected);
combining small Cragmoor bots into one world (saves about 2 s each, but one failure causes others, and small changes
run more); paid GPU machines; an iPhone simulator (come back to it if iPhone-only bugs keep turning up unexplained).
