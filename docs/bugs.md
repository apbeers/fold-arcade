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

5. **Bring back the help chatbot ("Ask")** (owner, 2026-12-23; removed on 2026-12-22 in 2096ccb). The first, simple one: a question
   about the game, answered on the phone, offline, by Qwen2.5 0.5B from the guide's best-matching topics. Nothing else from the
   later versions (no world making, no talking villagers).
   - Take `helper.js`, `helper-worker.js`, `chat.js` and `vendor/web-llm` from `2096ccb^`. The mechanism goes in the kit; a game
     hands it its guide. Only Cragmoor has one now (`guide.js`), so only Cragmoor shows Ask.
   - **Where (owner):** the players' chat button stays at the bottom right of the game screen (`talk.js`), with a "?" button
     next to it that opens Ask. The "?" also shows when playing alone. Neither may cover the hotbar on a narrow screen (closed
     Duo, plain phones). On a computer the mouse is captured while playing, so give Ask a key and a line in the pause menu.
   - `retired.js` may clear the old model from phones: stop that, or it deletes the new download at every launch.
   - Without the model (not downloaded, no WebGPU, no memory) the matching guide topics are the answer.
   - **The game's own little pictures for items and buttons,** always, not emojis (owner), in answers and in the Guide: items and
     blocks from Cragmoor's icon sheet (`textures.js`), buttons drawn like the ones on the controller, keys on a computer. Put in
     by code beside the name, from the item list, plurals too; not left to the model, which is too small to do it every time.
     The guide's text stays plain for the model. The kit does the swapping; a game hands it its names and pictures.
   - The model needs about 950 MB of graphics memory beside a 3D game. Check on the owner's phone that the game isn't closed by
     iOS; let go of the model when the chat closes.
   - Fix the guide where it's wrong first (iron, item 3): the helper repeats it.
   - Ask the owner: download the 290 MB by itself, or at the first tap on Ask (recommended).

6. **"I'm here" button: help players find each other** (Cragmoor, owner 2026-12-23; play is casual, so make it easy). One tap and
   everyone else in the world gets an arrow toward that player, with their name and distance, and a short sound. It stays at the
   edge of the screen while they're out of view, sits over them once in view, and goes after about a minute, on arrival, or at a tap.
   Follows them as they move; says up or down when they're far above or below. The button shows only with others in the world,
   beside the chat button, with a key on a computer. Each phone already knows where the others are (`S.others`), so only the
   "I'm here" message is new.
   The same tap also raises a **tall beam of light** over that player, for as long as the arrow lasts: seen from far off, through
   the distance fog, day and night, and following them. One cheap see-through shape per beam, no real light, so it costs phones
   nothing. From a cave it starts above the ground over them. The player who tapped sees a faint one, so they know it worked.
   **Tapping the button again turns it off** (owner): arrow and beam go for everyone at once. The button looks lit while it's on.
   **Names over players' heads** go in too: small, readable at any size, hidden behind walls, gone
   far off (the arrow does that job). Never over yourself.
   Later, not in this batch (the owner likes it): go to a friend from the players list.

7. **Drop items by touch, to give them to others** (Cragmoor, owner 2026-12-23). Only a computer can now (Q one, Ctrl+Q the stack:
   `dropHeld` in `desktop.js`, which already works for guests). Move that out of `desktop.js` and add:
   - Touch: drag an item out of the bag's window and let go. A stack goes whole; a taken half goes as a half. (A plain tap
     outside still closes the bag.)
   - In the bag, a Drop button for the picked slot, for real controllers and anyone who doesn't find the drag.
   It lands ahead of you, and whoever walks over it gets it; the dropper can't pick it straight back up. Say it in the Guide.
   Check with two players both ways (host to guest, guest to host): nothing lost or doubled, tool wear kept.

8. **Friends on the arcade's home screen: show all of them** (`kit/home-people.js`, owner 2026-12-23). Only those online show now.
   Every friend gets a row with a **green dot online, red dot offline** (and the word, for people who can't tell the colours).
   Online ones first, those you can join at the top. In a game you can join: the game's name (and world) and **Join**; "Ask to join"
   stays where the owner of the world has to say yes. In a game you can't join: its name, no button (it says Play now). Someone who
   hides when they're online looks offline. The server already sends the whole list. With many friends the list must not push the
   games off a small screen: scroll inside, or show a few and "Show all".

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
