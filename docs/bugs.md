# Bugs and fixes to make

The owner's list of things to fix, collected from playing on the phone. Not yet fixed unless marked.
Fix them in order of the owner's say-so; strike an item off (delete it) in the commit that fixes it.

## Found by the tests (2026-12-21)

2. **One-pixel sparkles through solid ground.** Where the mesher's joined faces meet other faces' corners part
   way along an edge, hairline gaps let single pixels of sky or cave show through. Rare, but real. Fix it in
   Cragmoor's mesher (e.g. split joined faces at those corners) and keep the cave-culling picture test strict.
4. **Menus not on the new frame yet.** Mud Monster's garage, Kart Rally's menus and Cragmoor's bag and craft
   screens still use the old `k.ui.fitMenu`. Move them onto `k.menu` so every menu looks and works the same.
5. **Inviting to a brand-new world is slow.** *(Parked by the owner: assume it's fine until it's seen on the live server.)* Making an invite right after creating a world can take 6–12 s
   on a busy server while the world's land is still uploading. Cause: the server answers one request at a
   time (Django runs plain views on a single thread under uvicorn), so the invite's 3–4 requests in a row
   (sign in, register the world, read it, get the code) queue behind whatever else is being saved. Uploads
   are small (only changed chunks, about 5–11 KB each, up to 200 per request), so the 6–12 s was measured on
   a heavily loaded test machine; time it on the live server first. Fix: let short requests (worlds,
   invites, friends) answer alongside uploads (async views or a few threads) and do the invite in one request.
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
12. **Hide "Play on two phones" (local multiplayer) unless switched on.** Add a Settings toggle, off by
    default, for showing the two-phone local link in the games' menus; with it off, nothing mentions it.
    Online play and invites are separate and unchanged.
13. **Online and save status on the arcade home screen.** Show the same saved / synced / offline dot the games
    show (from `vault.status()`), up top beside the friends strip and the My QR code and Scan buttons, so you
    can tell at a glance whether you're online and your saves are safe. Tapping it says what it means (Saved
    on this device, Synced, Offline: will sync later).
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
