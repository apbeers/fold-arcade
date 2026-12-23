# Bugs and fixes to make

The owner's list of things to fix, collected from playing on the phone. Not yet fixed unless marked.
Fix them in order of the owner's say-so; strike an item off (delete it) in the commit that fixes it.

## Don't lose a world (owner's go 2026-12-23: first, once the faster tests are finished)

There are now real saves: the owner's shared Cragmoor world, played by two people, on their phones and the server. Losing data was
acceptable before; it isn't any more.

What protects it already: the server archives a deleted world with its saves (staff restore it in `/admin/`); a member leaving or
clearing a phone can't delete it; replaced pieces are kept 30 days; Heroku's daily database backup.

What's missing:
1. **Settings → Clear deletes every world you own for everyone in it** (`clearGame`, one plain question). Make it leave shared
   worlds alone and say so; a shared world is deleted only by its own Delete.
2. **Deleting a shared world** asks the same quick question as any other, and says "gone from this phone" when it goes for everyone. Name who
   loses it, and need the world's name typed or a held button.
3. **Nothing is ever deleted, only archived, on the phone as on the server** (owner, 2026-12-23). Delete, Clear, Erase all and a
   world deleted elsewhere all mark the save archived; it leaves the lists and stops loading, its data stays. **Settings →
   Archived saves** lists them (game, name, when) with **Restore**: worlds, games in progress, scores. No time limit. A shared
   world is restored by its owner, for every member. An archive never syncs as an empty save, and works offline. Every game gets it from the
   kit. If a phone runs out of room, an archived save the server also holds may leave the phone, never the only copy.
   Old versions of a save that is still there are tidied on the server as now (newest 5, and 30 days): they aren't saves.
4. **Restore points for a whole world:** one a day kept for two weeks, and one before a version conversion. The server keeps old pieces, not a moment
   of the whole world, so a bad bug or a wrecked house can't be undone as one. Going back makes a restore point first.
5. **Try a restore of a database backup once** (`docs/plan.md`), into a separate database, never over the live one. Heroku's copies sit
   in the same account as the database: look at keeping one elsewhere, encrypted (this repository is public).
6. **A test of the promise:** an old copy of a shared world, two members, goes through every delete, leave, clear, sign-out, version change
   and host swap, and is still whole. Tests and agents never touch the live server's data.

## From playing (owner's go 2026-12-23: third, after the tests)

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

9. **Someone else's world goes under Multiplayer, not Singleplayer** (Cragmoor `title.js`, owner 2026-12-23), so it's plain whose it
   is. Both lists hold them together now, with only a "Sam's world" line to tell.
   - Singleplayer: your own worlds, offline or shared (a shared one keeps its "Shared" mark).
   - Multiplayer: a "Friends' worlds" list, each with its owner's name, who is playing, and Join; then Host a game and Join a
     friend. `isFriends(w)` already tells them apart. Leaving one ("It leaves your worlds") moves there too.
   - Scanning a code or Join on the home screen puts the world there. Continue on the main menu still opens the last world
     played, whoever owns it, and says whose it is.
   - Without the internet the list still shows, saying what can't be opened now: a world must never seem lost. Only the lists
     change, nothing saved.

## Found by the tests (2026-12-21)

5. **Inviting to a brand-new world is slow.** *(Parked by the owner: assume it's fine until it's seen on the live server.)*
   Seen once on a heavily loaded test machine: an invite right after creating a world took 6–12 s. An invite is
   3–4 requests in a row (sign in, register the world, read it, get the code). The old note blamed a single
   request thread; that was wrong (each request already had its own thread). The server's database
   connections were unlimited and are now pooled (`server/fold/pool.py`), which was a likelier cause. Time a real
   invite on the live server before doing anything more.

7. **A whole player is archived too, never deleted** (owner, 2026-12-23). Wherever a profile can be removed, in the app or the admin,
   it's marked archived: signed out everywhere, off friends' lists, its worlds and saves kept. The owner restores it in Django,
   with everything as it was: saves, worlds it owns, memberships, friends, the code to sign in. Say what becomes of a shared world
   whose owner is archived: the others keep playing it. No way of deleting players, worlds or saves stays in the admin.
8. **Django shows the QR codes** (admin; the kit's QR drawing or a small one on the server, no outside service): a world's invite code
   and a player's friend code right on their page. The **private code** works like a password: hidden behind a Show button, each look
   noted (who, whose, when), never in a list, a search, a link or the log. Reset private code beside it, for a lost phone.
9. **Django exports saves:** one file per world, per player (all their games) or per game, in the app's own backup format
   (`kit/backup.js`), so Settings → Restore opens it; whole and with its archived parts marked. Sign-in tokens and codes are never in
   it. And **import**: puts one back as a new version, after a restore point.

## Tests that stay with what they test: plan (owner's go 2026-12-23: second)

Goal: many people work at once, and a change waits only for its own tests, under a minute. **Touching one game never runs the
platform's tests; touching the platform never runs the games' own tests.** Every check still runs, just not every time.

Now: all tests sit in two flat folders, most platform browser tests open a real game (mostly Snake or Cragmoor), and
`tools/tests/map.mjs` lists by hand what each file needs. So a Snake change runs leaving, opening and themes.

1. **Folders say who owns a test.** A game's tests in `games/<id>/tests/`, its test helpers too; the platform's in `kit/tests/`;
   the few that need both (Cragmoor over the internet, old saves of a game) with the game. `tools/tests/` keeps the runner.
   Tests must stay out of the offline file list and the deploy. `npm run new` makes a game its first test.
2. **Games made for testing the platform:** tiny 2D, 3D, saving and online ones, never shown in the arcade, in place of Snake,
   Cragmoor and Karts in the platform's tests. They use every part of `k`, so they are also the kit's contract.
3. **The rule comes from the folder,** and most of `map.mjs` goes: `games/<id>/` runs its own tests and one check that it opens
   and plays; `kit/` runs its own tests on the test games. Within the kit and Cragmoor, a short list by part stays. A test fails if
   a game's tests load another game, or a platform test loads a real one.
4. **The safety net, on GitHub after each push, holding nobody up:** a platform change also opens every real game and runs its
   tests; slow ones (Cragmoor's looks and speed, long two-device ones) run there and nightly, not by default on a person's
   machine (`run.sh --slow` runs them). A failure must reach the owner by itself, naming the push. Quick save and joining checks
   always run first, before a deploy. Real old saves stay checked before a deploy for any change to storage.
5. **Code to match:** shared Kart Rally code is the one place a game uses another's files; both games' tests run for it. Move
   anything else the split finds in the wrong place. No file served to players changes its address unless old versions still work.

Order: 2, then 1 and 3 together, one game first (Snake), then 4. Moves only, no check rewritten in the same commit; count the checks
before and after.

6. **Checks on the structure** (same batch; plain code reading, in seconds):
   - Games stay apart: a game loads only its own files and uses `k`; no other game's files, no inner kit files, no page. The one
     listed exception: Kart Rally 3D uses Kart Rally's race code. Fix Cragmoor first: `together.js` imports `kit/vault-cloud.js` and
     `kit/together.js` directly; offer what it needs through `k`. Decide what plain browser tools a game may use (a canvas, workers).
   - The kit never names a game (none does now).
   - Nothing loads from another site; the help chatbot's model will be the listed exception.
   - Big files: a warning, never a failure.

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
