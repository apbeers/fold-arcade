# Bugs and fixes to make

The owner's list of things to fix, collected from playing on the phone. Not yet fixed unless marked.
Fix them in order of the owner's say-so; strike an item off (delete it) in the commit that fixes it.

## From playing (owner's go 2026-12-23; numbers kept as they were)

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
