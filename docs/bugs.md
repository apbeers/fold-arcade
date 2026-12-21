# Bugs and fixes to make

The owner's list of things to fix, collected from playing on the phone. Not yet fixed unless marked.
Fix them in order of the owner's say-so; strike an item off (delete it) in the commit that fixes it.

## Collected 2026-12-21 (owner's phone screenshots, outer screen)

1. **Pause menu: Share world** (the rest of this item is done): add **Share world**, which shows the world's
   QR code (the invite card from the online plan). The spot is marked `SHARE WORLD` in `kit/kit.js`.

## Found by the tests (2026-12-21)

2. **One-pixel sparkles through solid ground.** Where the mesher's joined faces meet other faces' corners part
   way along an edge, hairline gaps let single pixels of sky or cave show through. Rare, but real. Fix it in
   Cragmoor's mesher (e.g. split joined faces at those corners) and keep the cave-culling picture test strict.
3. **A tap may stay "held down" after the pause menu closes (unconfirmed).** In the Cragmoor browser test, taps
   on the game screen right after closing the pause menu seemed to leave the finger pressed. Check on a real
   phone; if real, release every touch when a menu closes.
4. **Menus not on the new frame yet.** Mud Monster's garage, Kart Rally's menus and Cragmoor's bag and craft
   screens still use the old `k.ui.fitMenu`. Move them onto `k.menu` so every menu looks and works the same.
