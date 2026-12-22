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

5. **A new look for the arcade and the controller, in the spirit of claude.dev and anthropic.com, as a swappable theme.**
   Owner: "how it does menus and hoverovers... the color scheme and fonts, I like all of that... make themes something
   where the CSS is centralized so we could switch themes out."
   - **What those sites do** (looked at 2026-12-22, phone and computer): warm paper background `#faf9f5`, near-black ink
     `#141413`, quiet greys between (`#f5f4ed`, `#e8e6dc`, `#b0aea5`, `#73726c`, `#3d3d3a`), one clay accent
     (`#d97757`, pressed `#c6613f`), and small touches of olive, sky, fig and cactus. A mono face for labels, tabs and
     numbers (small, uppercase), a clean sans for reading, a serif for big statements. Lists are rows split by hairlines,
     not cards; small pixel icons; solid ink buttons, or light pills with a hairline border; no glow or heavy shadow.
     Hover: a row fills and its arrow slides in, a button gains a thin ring, text goes from grey to ink; 0.1-0.2 s,
     ease-out. Claude.dev shows its keyboard shortcuts as `[S] SEARCH`. Dark sections use the same greys reversed.
   - **Ours, not theirs:** no logos, mascot, artwork or their fonts (Anthropic Sans/Serif/Mono aren't ours to use). Pick
     openly licensed faces with the same feel, in the offline files, keeping the download small.
   - **One place for style:** one theme file of named values (colours, fonts, sizes, corners, lines, motion) that home,
     Settings, share and scan, pause menus, notices and the controller all read; no colours anywhere else (152
     different ones today, across the kit's css and the pages; the controller too, `kit/pad.js`). A theme is a file, chosen in Settings, light and dark; a test
     fails on a stray colour. Fold today's `THEME_VARS` (`kit/frame.js`) into it so a game can still dress its menus.
   - **Controller:** same palette: flat paper or ink body, hairline edges, clay for the main button, clear pressed state.
     Sizes, places and feel don't change. Light or dark with the theme.
   - **Scope (owner): the platform and the controller only.** Home, Settings, share and scan, friends, the platform's
     own menus and notices, and the controller. Games keep their own styling: their art, screens, and a game's own
     `menuTheme` always win over the platform theme, and switching themes never changes them.
   - Show the owner screenshots (home, Settings, pause menu, controller; phone and computer) before it goes live.
   - **Two themes from the start:** today's look is kept as a theme of its own beside the new one, with a theme switcher
     in Settings that changes everything at once (home, Settings, menus, controller) with no reload. A third theme should
     be one new file and one line in a list. The choice follows the player to their other devices.
     Decided by the owner: the new look is the default, and it follows the device's light or dark setting by itself,
     controller included. Today's look is called "Classic". Games without a `menuTheme` (Snake, Breakout, Strumline)
     take the platform theme in their pause menu.
6. **Settings: long sections fold up.** Sections with many rows (saved games, controls and the like) become collapsible:
   closed they show the title and a one-line summary ("12 saves, 4 MB"), and the page remembers which are open. Something
   that needs attention (a save put aside, signed out) shows on the closed row. One shared piece in the kit, usable by
   menus too, whose look and motion come from the theme, so it changes with the switcher.

## Never stuck: plan (owner's report 2026-12-22, not started; wait for the owner's go)

Reported on an iPhone Duo (installed app) and a computer. C = seen in the code, S = suspected, needs reproducing.

A. **Black screen on opening a game**, mostly after the phone slept with the app open. C: `play.html` stays black until the
   game has started, and starting waits, with no time limit and nothing on screen, on the game's files (`sw.js` cache
   reads), `migrate()`, `claimWriter()` and `openSaves()` (`kit/kit.js` `open`). The black-screen rescue
   (`kit/loop.js` `watchResume`) only covers a game already running. S: after sleep, iOS leaves the phone's storage
   not answering, so one of those waits never ends.
   Plan: draw at once (game name, a quiet "Opening…"); a limit on every step; on a storage step, a fresh connection,
   then one automatic reload, then a plain message with Try again and Home. The home page checks storage when it wakes
   and reloads itself if it's dead, before the player taps a game. Never start a game over an unread save.
B. **"Opening <world>…" for ever** (host left on the phone, second player left on the computer, phone goes back in).
   C: only the main read has a limit; `adopting`, `fresh(id, 60000)` and `stashWorld()` (`cragmoor/worlds.js`) can
   wait a minute or for ever, with no Cancel, and every later tap returns the same stuck attempt (`switching`).
   Plan: one clear set of states for being in a world (menu, opening, joining, playing, leaving), one place that
   changes them, for the kit and Cragmoor; a limit and Cancel (B) on every waiting state; leaving always ends the
   room and lets go of the host's hold within seconds; a new try replaces an old one.
C. **Private code stuck on "One moment…"** (code on the laptop, scanned by the phone). C: `signIn` -> `switchTo`
   (`kit/vault-cloud.js`) then rewrites the phone's storage records with no limit, and the card has no timeout or error.
   S: same dead storage as A, or a slow upload. Plan: show steps, a limit, a plain error with Try again; safe to
   close or repeat half way; it finishes at next launch if interrupted.
D. **Tests that would have caught these:** storage that stops answering at each step; sleep and wake on home, on a
   game's title and mid-game; the exact leave/leave/rejoin story on two players; sign-in by scan with slow and dead
   storage. Each must end in playing or a message within 15 s. Log each start's steps and times to the debug log, so
   the next report says where it stopped.
E. **Anyone in a world can invite.** Today server and menus allow only the owner (`owned_world` in `invite`,
   `server/worlds/views.py`; `kit/share.js`; `cragmoor/title.js` `canShare`). Any member gets the same Invite code.
   Still the owner's alone: New code, removing players, play while I'm away. Someone the owner removed can't come back on
   another member's invite.
F. **Grass that can't be broken (Cragmoor).** C, two causes: the little tufts from the graphics extras (`tufts.js`) are
   decoration, not blocks, but look the same; and real grass can't be aimed at while you stand in it (`boxHit` in
   `world.js` skips a box you're inside). Plan: only real, breakable grass: drop the decorative tufts, grow a bit more
   real grass in new land, and let the aim hit grass you stand in without blocking the block behind it for building.
G. **Crafting shows how many you have.** "You have 12" beside the item being made, counting the bar and the bag.
H. **"My code" comes back, on the home screen only** (owner, 2026-12-22; changes the earlier "friends only by playing").
   - **Home:** a My code button shows a QR and a typed code that only adds a friend: scan it, both are friends at once,
     an "Added <name>" pill on both phones, no question, nothing joined. It works for reading by camera, picture or typing.
   - **In a game:** Invite stays the only code; it joins the game, and adds each other as friends when the player's
     "add people I play with" setting is on (the default). Off: they play together and nobody is added.
   - The two must look different and say what they do ("Add me as a friend" / "Join my game"). The private sign-in code
     stays in Settings, marked never to share, and never looks like either.
   - Someone you removed comes back if you show them your code after that; keep a New code button. One friend code per
     player, not the old three-word code with its polling. The home header must still fit narrow phones (dot, My code,
     Scan, Settings). The empty friends strip points to My code and Scan.

Order (owner): the agent finishes the list it's on first; then this plan.
