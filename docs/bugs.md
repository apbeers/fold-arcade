# Bugs and fixes to make

The owner's list of things to fix, collected from playing on the phone. Not yet fixed unless marked.
Fix them in order of the owner's say-so; strike an item off (delete it) in the commit that fixes it.

## Found by the tests (2026-12-21)

2. **One-pixel sparkles through solid ground.** Where the mesher's joined faces meet other faces' corners part
   way along an edge, hairline gaps let single pixels of sky or cave show through. Rare, but real. Fix it in
   Cragmoor's mesher (e.g. split joined faces at those corners) and keep the cave-culling picture test strict.
3. **A tap may stay "held down" after the pause menu closes (unconfirmed).** In the Cragmoor browser test, taps
   on the game screen right after closing the pause menu seemed to leave the finger pressed. Check on a real
   phone; if real, release every touch when a menu closes.
4. **Menus not on the new frame yet.** Mud Monster's garage, Kart Rally's menus and Cragmoor's bag and craft
   screens still use the old `k.ui.fitMenu`. Move them onto `k.menu` so every menu looks and works the same.
5. **Inviting to a brand-new world is slow.** *(Parked by the owner: assume it's fine until it's seen on the live server.)* Making an invite right after creating a world can take 6–12 s
   on a busy server while the world's land is still uploading. Cause: the server answers one request at a
   time (Django runs plain views on a single thread under uvicorn), so the invite's 3–4 requests in a row
   (sign in, register the world, read it, get the code) queue behind whatever else is being saved. Uploads
   are small (only changed chunks, about 5–11 KB each, up to 200 per request), so the 6–12 s was measured on
   a heavily loaded test machine; time it on the live server first. Fix: let short requests (worlds,
   invites, friends) answer alongside uploads (async views or a few threads) and do the invite in one request.
6. **Esc on Cragmoor's main menu can go back instead of pausing.** After the game jumps back to its title
   (as the test helper `toTitle()` does), the main menu's page can sit twice on the menu's stack, so the first
   Esc "goes back" to the same main menu instead of opening the pause menu; a second Esc pauses. Seen in
   `browser/cragmoor.cjs`, which waits for each Esc's change to get past it. Check whether a player can reach it
   (Save and quit, a world that can't open); if so, don't push the main menu when it's already on top.

## Next batch: owner's to-do list (collected 2026-12-21, not started)

7. **Scan a QR code from a picture.** Next to the camera and the type-a-code box, add a way to pick an image
   (photo library or files) and read the QR code in it, since people often send screenshots of codes. Works on
   phones and computers, offline (decode on the device with the kit's QR reader).
8. **Friends strip always shows on the home screen.** Today it hides while no friend is online. Show it from
   the start: with no friends it says "No friends yet" and suggests the My QR code and Scan buttons at the top
   to add them, and that anyone you play with is added automatically. With friends but none online, say so
   there too. Settings keeps the full list.
9. **The server answers database requests on several threads.** Saves, invites, joining and friends currently
   take turns on one thread, so one big save can briefly hold up someone else's request. Let them run side by
   side (a small thread pool, plus database connections that match), keep the single process (live presence
   and sockets depend on it), and add a test that a slow request doesn't block a quick one.
10. **Share and Scan screens get cut off on the Duo.** On the iPhone Duo's top half, "My QR code" (and its
    invite card below the player card) runs off the bottom, and the Scan camera view is tight. Let these
    screens grow over the controller half so the whole thing shows, scrolling only if it still doesn't fit.
    Games' own menus stay on the top half. Same problem on Kart Rally's "Race with me" code screen (seen
    7:52 on the Duo): the QR picture sits on top of the "Scan this with the arcade…" text and the code words,
    and Copy / Done are squeezed under them. Lay it out in a column with room for each part, and use the
    kit's frame like the other share screens.
11. **Every pop-up's close ✕ goes in the top-left corner.** The iPhone Duo's status pill covers the top
    right (it hid the Scan screen's text and would hide a ✕ there). Put the ✕ top-left on every kit pop-up
    (Share, Scan, Ask, guide, menus) and keep titles clear of the right-hand corner.
12. **Hide "Play on two phones" (local multiplayer) unless switched on.** Add a Settings toggle, off by
    default, for showing the two-phone local link in the games' menus; with it off, nothing mentions it.
    Online play and invites are separate and unchanged.
13. **Online and save status on the arcade home screen.** Show the same saved / synced / offline dot the games
    show (from `vault.status()`), up top beside the friends strip and the My QR code and Scan buttons, so you
    can tell at a glance whether you're online and your saves are safe. Tapping it says what it means (Saved
    on this device, Synced, Offline: will sync later).
14. **Stats only in platform Settings.** Take "Stats: On/Off" out of the pause menu (kit/kit.js `pausePage`).
    Platform Settings stays the one place to turn the stats overlay on and off (and its per-game override
    there); F3 on a computer can stay as a keyboard shortcut.
15. **Games style their own pause menu and menus; the kit keeps how they work.** Today kit/frame.css gives
    every menu one look. Split it: the kit keeps the mechanics (pages, items, controller / keyboard / touch
    handling, back and close, the ✕, text boxes, safe areas and sizing, all in kit/menu.js and frame.js) and the
    look becomes a theme a game can set (colours, panel shape, fonts, button style, background, sounds),
    given once through the `k` object. Games that set nothing keep today's look as the default theme.
    Cragmoor and Kart Rally get their own themes as the first two examples; no game has to look like another.
    Doesn't touch the menu rules: still the same tests drive every menu the same way.
16. **Your player's name box has a cut-off send arrow; make it a Save button with a "Saved" pill.** In
    Settings → Your player the name box's ↑ send button is clipped at the right edge (seen on the Duo). Replace
    it with a clear **Save** button that always fits. Pressing it saves the name and shows a small "Saved" pill
    at the top, like the "Downloaded again" one. The same for any other box in Settings that saves a value.
17. **The top pill pop-up is one reusable kit piece.** The small centred pill at the top ("Saved", "Downloaded
    again", "Sam joined", "You're offline") is `kit/notice.js` today. Make sure it is the only way anything
    shows such a message on any page (game, home screen, Settings), that games reach it through `k.notice`,
    and that its look can be themed with the menus (item 15). Move any one-off pills and toasts that other
    pages draw on their own onto it, and document it in `kit/AGENTS.md`.
18. **Remove the fog and haze weather.** The owner doesn't like it. Take out the valley mist that lies in low
    ground at dawn (`mist` in `games/cragmoor/looks.js`, with its shader and its row in the graphics levels),
    and the grey fog that thickens in rain (the fog-near/far change in the weather and render code). Keep the
    plain distance fade that hides where the far land ends, since that isn't weather, but make it clear and
    constant (same in every weather, never flashing at ground level). Check the fog test and the looks tests
    still make sense, and say in the Guide if it mentions mist or fog.
19. **Block-breaking cracks should be one crack that grows.** Today each of the 8 stages is drawn as new,
    different random lines (`crack0`…`crack7` in `games/cragmoor/textures.js`, each starting its random lines
    over with the same seed but more of them), so the cracks jump around from stage to stage. Make it one
    crack: draw a single crack pattern once (a small start at the centre, branching outward), and let each stage
    show more of that same pattern, so each stage contains the one before it and the crack only spreads. Small
    first marks, long branches by the last stage, and the block breaking at the end. Same look in every texture
    pack. Add a test that stage n's pixels are all still there in stage n+1.
20. **Remove the "distant land" big-block tiles; show real blocks as far as possible, then fog.** The owner
    doesn't like how far land is drawn as bigger groups of blocks (`games/cragmoor/farland.js`,
    `farsample.js`, `farworker.js`, the `render.js` hooks, the "Distant land" row in Options, `farLand` in the
    auto-graphics ladder in `quality.js`, and the Guide text). Take it all out. Draw ordinary detailed blocks
    out to the view distance and let the fog hide the edge, as the plain game does. Spend what that frees on
    a longer "View distance" where the phone can keep 60 fps (the auto-graphics step lowers it when it can't).
    Saves are untouched (this is drawing only). Check the speed tests and the fog test still pass, and that
    nothing else still imports the far-land files before deleting them.
21. **Saves made before the storage change (2026-12-21) don't show up.** *(Parked by the owner: the one known old save had only about 5 minutes of play. Revisit before real players have old saves.)* The new storage layer
    (`kit/vault.js`) keeps things under new names (localStorage `fa:*`, database `fold-arcade-vault`) and the
    old code that read the old names (localStorage `fold-arcade.*`, database `fold-arcade`; `kit/saves.js`,
    `kit/db.js`) was deleted with no step that carries old data over. Anyone who played Cragmoor (or any game)
    before that commit, the owner's wife included, opens the arcade to nothing: no worlds, scores, settings or
    favourites. Their data is still on the phone under the old names, untouched, until "reset everything" in
    Settings (`clearAll` in vault.js) deletes it. Fix: on first start, if old data exists and hasn't been
    imported, copy it into the new layout (the game's JSON save and its `saveVersion`, each world's chunks
    and `meta` and format record, scores, stats, settings, favourites), run the game's save migrations, keep the
    old copies until the import is checked (and don't let "reset" remove un-imported ones silently), then
    mark it imported. Never touches the cloud first. Add a test that seeds a pre-vault phone (from the old
    key shapes at d966487) and checks every world opens.
