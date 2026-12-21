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

## Next batch: owner's to-do list (collected 2026-12-21, not started)

6. **Scanning a friend code adds them straight away.** Drop the "Add <name> as a friend?" confirm card. When a
   friend code is scanned (camera, picture, typed words or link) the friend is added at once and a "Added
   <name>" pill says so (the kit's top pill, `k.notice`). Keep the quick messages for the odd cases ("You're
   already friends", "That's your own code", "That code isn't active any more"). Only friend codes skip the
   confirm: scanning a private sign-in code keeps its strong warning card, and invites keep theirs. The server's
   `peek` call is then only needed to learn the name; adding and peeking can be one request.

7. **Cragmoor "Select World" menu is cramped on the closed Duo** (screenshot 2026-12-21, outer screen). The
   "Create New World" button text is cut off at both ends (should wrap, shrink or shorten to "New World"); the
   world's name and detail line are cut to "Amber Re…" and "Survival · …" (the "…" menu button takes too much of
   the row: give the text the room, or put the world's name on two lines); "Select World" wraps onto two lines
   in the title; and the box is narrow with empty space around it (it could use more of the screen's width).
   Check every Cragmoor menu page at the closed-Duo size, not only this one, and add a test that no menu text or
   button label is clipped at that size.
