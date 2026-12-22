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
   the browser's own notice when a game takes the mouse (`requestPointerLock`, `kit/desktop.js`), and a page can't switch it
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
3. **Bug: friends face backwards in shared Cragmoor worlds** (off by 180 degrees). Seen by the owner: two players facing
   each other, one sees the other's back. Cause, read in the code: a player's yaw points along (-sin, -cos)
   (`player.js`), creatures are drawn facing (+sin, +cos) (`mobs.js`, `render.js`), and a friend's yaw is drawn as a
   creature's without the half turn (`together.js`). Turn it where it's received, not where it's sent, so phones on
   different versions agree. Check what else reads a friend's yaw (held item, riding, map). Test: two pages face each
   other and each sees the other's face.
   (The slight gloss on wet ground stays as it is: the owner changed their mind.)
4. **Remove the Guide altogether** (owner: "more complicated than it's worth"), everywhere: the kit's manual pages, search
   and viewer (`kit/manual*.js`, `platform-manual.js`), every game's `manual.js`, Cragmoor's `guide.js` and its Guide tab
   and title entry, the pause menu, home and Settings entries, the T key, its tests, the template and the docs. Keep:
   the Controls page (keys and buttons), Cragmoor's recipes in the Craft tab, and Options > Goals (off by default; the
   live goals list sits in the Guide today, so find it a small home or drop the list). Make sure nothing a player needs
   lived only in the Guide.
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
7. **Footsteps by material (Cragmoor).** A small set, not a sound per block: grass (and leaves, crops), dirt, sand and
   gravel, stone and brick, wood, snow, wool, and splashing through shallow water. Landing, sprinting and sneaking use the
   same set, louder or softer; a little random pitch so it never drills. Snow layers (note 2) sound like snow. Breaking
   and placing should match the material too. Reuse what `sounds.js` already tells apart; friends' and animals' steps
   nearby can use the same set, quietly, if it stays cheap.
