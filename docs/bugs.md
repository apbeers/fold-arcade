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
