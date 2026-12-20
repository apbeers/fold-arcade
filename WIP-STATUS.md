# VR headsets (WebXR): status

Branch: worktree-agent-a017250f2ced06399 (worktree .claude/worktrees/agent-a017250f2ced06399). Local only, NOT pushed.
origin/main is merged in (as of about 14:25). The last commit is "WIP: VR headsets (...)".

## Done (in the branch)
- kit/xr.js (k.xr):
  - Enter VR on the game page and in the pause menu, only where immersive-vr exists.
  - Every game plays on a floating screen ("theater"); the laser pointer taps the screen and the kit menu.
  - Controllers are mapped as a Bluetooth controller; the menu button / left stick click is START.
  - Snap or smooth turn, vignette, seated/standing, hand.
  - VR quality Auto/Low/Medium/High/Same (default Auto: foveation steps only on measured late frames, after
    2 slow seconds; a fixed level is never changed and shows a notice when badly late).
  - k.quality adapter: guarded and speculative, because kit/quality.js was not on main yet.
  - Settings → VR section. KIT_VERSION is kit 54.
- Cragmoor immersive (games/cragmoor/vr.js):
  - The camera is in the rig; you walk where your head faces; the hand ray aims; the right trigger mines and
    the left trigger uses/places.
  - The HUD floats low; menus show on a nearer screen.
  - Shaders mode is off while in VR (restored after).
  - CULL_LAYER changed to 4, because layers 1/2 are the XR eyes.
- Kart Rally 3D gets theater mode only.
- Cragmoor Options rows (VR quality, turning) and a Guide topic "VR headsets".
- Tests:
  - bots/cragmoor-vr.mjs: 11/11 pass.
  - browser/xr.cjs (IWER emulator, tools/tests/vendor): 22/22 pass.
  - browser/cragmoor-xr.cjs: passes up to entering VR; the break/place part passed in an earlier run, but
    recent runs crawl (5–15 s per frame) under machine load of 30–50.
  - Registered in run.sh (kit, cragmoor-ui, cragmoor-play). The docs bot passes.

## Not done / next steps
1. Re-run browser/cragmoor-xr.cjs on a quieter machine.
2. Run tools/tests/run.sh --area kit and --area cragmoor-ui, then the full suite.
3. Merge origin/main and run node tools/precache.mjs. If kit/quality.js has landed, map the VR quality onto
   its real API (xr.js qualityStart/qualityEnd).
4. Push to main and claude/zen-cerf-tyq4nc, then run deploy-wait.

## Known issues / gaps (need a real headset)
- Not tried on a real headset: the Quest menu button, Vision Pro transient-pointer, real frame timing and
  foveation, comfort tuning, HUD sizes.
- DOM screens (Manual, Ask, online dialogs) exit VR.
- The held item is not shown in the hand in VR. Hand tracking only does pinch = A / tap.
- Room-scale walking has simple collision only.
