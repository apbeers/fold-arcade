# Bugs and fixes to make

The owner's list of things to fix, collected from playing on the phone. Not yet fixed unless marked.
Fix them in order of the owner's say-so; strike an item off (delete it) in the commit that fixes it.

## Found by the tests (2026-12-21)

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
