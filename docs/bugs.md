# Bugs and fixes to make

The owner's list of things to fix, collected from playing on the phone. Not yet fixed unless marked.
Fix them in order of the owner's say-so; strike an item off (delete it) in the commit that fixes it.

## Collected 2026-12-21 (owner's phone screenshots, outer screen)

1. **Menus sit off-centre and small.** Cragmoor's menus (main menu, Select World) are pushed left to dodge the
   phone's status pill. Centre them; it's fine if they go slightly behind the pill. Make them bigger and easier
   to read everywhere, and on a computer they should feel big.
2. **Goals off by default.**
3. **Pause menu (kit, every game):**
   - Add **Share world**, which shows the world's QR code (the invite card from the online plan).
   - Remove **Adjust split**; make it a platform setting in Settings instead.
   - Remove **New game**; starting a new game stays on each game's own main screen.
   - Add a line showing **last saved on this phone** and **last synced online**, each with a green or red dot
     for whether it's working.
4. **Ask (the chatbot):**
   - Use the whole screen.
   - Remove the top bar with the model name and status: it wastes space.
   - Make the text box look like a modern chat app: a rounded box with the send arrow inside it.
   - The red ✕ hides behind the phone's status pill and can't be tapped: keep every control clear of it, and
     let the player swipe the chat away to close it.
   - Make the Guide (manual) and Ask a core platform feature, so every game gets them automatically.
   - Give Ask platform knowledge too: how cloud saves work, multiplayer and joining games, saves, player
     codes, settings, and everything else about the arcade itself.

## Found by the tests (2026-12-21)

5. **One-pixel sparkles through solid ground.** Where the mesher's joined faces meet other faces' corners part
   way along an edge, hairline gaps let single pixels of sky or cave show through. Rare, but real. Fix it in
   Cragmoor's mesher (e.g. split joined faces at those corners) and keep the cave-culling picture test strict.
