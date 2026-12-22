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

## Next pass: owner's notes (from 2026-12-22, not started; wait for the owner's go)

1. **Computer: get rid of the "your mouse pointer is hidden, press Esc" banner.** Nothing in our code draws it: it's
   the browser's own notice when a game takes the mouse (`requestPointerLock`, `kit/kit.js`), and a page can't switch it
   off. Find out what can be done: take the mouse as rarely as possible (menus in and out may be re-taken quietly if we
   let go of it ourselves rather than by Esc), and compare browsers and the installed app. If it can't go
   completely, tell the owner the choice left: show it once per session, or look around without taking the mouse.
2. **Weather is rain and snow only** (plus clear skies), each from light to heavy.
   - **Rain:** heavy rain gets properly dark and stormy, with lightning and thunder. Today's storm is too mild.
   - **Snow:** from light snowfall to a heavy snowstorm.
   - **Snow settles:** thin layers build up on the ground while it snows. They never replace or destroy what's there:
     grass and flowers poke up through them. It melts away after the storm once
     the sun comes out; in cold places (tundra, high mountains) it stays all the time. Decide in the build: digging,
     depth, what a host shares, and keeping it cheap to draw and small to save (any saved change ships its conversion).
3. **No shiny ground in the rain.** Remove the slight reflection on wet ground (`looks.js` and the ground's shader).
4. **Remove the Guide altogether** (owner: "more complicated than it's worth"), everywhere: the kit's manual pages, search
   and viewer (`kit/manual*.js`, `platform-manual.js`), every game's `manual.js`, Cragmoor's `guide.js` and its Guide tab
   and title entry, the pause menu, home and Settings entries, the T key, its tests, the template and the docs. Keep:
   the Controls page (keys and buttons), Cragmoor's recipes in the Craft tab, and Options > Goals (off by default; the
   live goals list sits in the Guide today, so find it a small home or drop the list). Make sure nothing a player needs
   lived only in the Guide.
