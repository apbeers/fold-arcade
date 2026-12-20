# Graphics looks (Part A), Auto quality (k.quality), fog fix, wind sway: status

Worktree: /home/user/fold-arcade/.claude/worktrees/agent-ab54cb8f04de48af0. Local commits only; NOTHING IS PUSHED.
- 3010a6e  the looks, k.quality and Cragmoor's Graphics setting, the two flaky test fixes
- 2c573df  merge of origin/main (run.sh conflict resolved, README trimmed to its 24 KB budget)
- 204df07  options changed at a low graphics level are still saved
- 2946829  WIP: fog bank fix and wind sway (with tests)

## Done (in the commits, not live)
- Looks (Shaders on only; Shaders off is pixel-identical, checked): coloured block light (lamp colour carried in
  the tile's spare bits, so vertices stay 22 bytes), glow, water (depth colour, shore foam, caustics, mirror at the
  nearest lake), valley mist at dawn, sun rays, night sky (turning stars, moon phases, Milky Way, aurora), wet
  ground and puddles, fireflies and dust, colour grade, grass tufts. Files: render/lamps.js, looks.js, motes.js,
  grass.js, plus mesh.js, materials.js, sky.js, frame.js and post.js.
- kit/quality.js (`k.quality`), KIT_VERSION is kit 54. API: define(levels, {start, onChange}), setMode('auto' | index
  | name), setTarget(hz | null), hold(on), level, current, target, info(), work(ms), frame(ms, now). The kit feeds it
  every frame of play. Browser tests set window.__FA_QUALITY_STILL__ (lib/browser.cjs; `quality: true` turns it off).
- Cragmoor: Options → Graphics (Auto/Low/Medium/High/Ultra), games/cragmoor/quality.js (a 9-level ladder, plus two
  more on a computer). It replaces dynres.js, which is deleted. The level shows in the stats overlay and the
  Performance report.
- Flaky fixes: the skies rain check's wind is now fixed; the creatures in the perf stress scene are fire-proof.
- Fog bug (WIP commit): low cloud boxes (y < 100) are now a separate see-through "banks" mesh. They fade at the
  bottom, near the camera and when far off, take the fog colour, are lifted over the ground on load, and never
  sit on whole-block heights. Weather fog, banks, mist and the weather's grade fade out underground (R.skyOpen,
  from the eye's sky light). Test browser/cragmoor-fog.cjs: 9/9.
- Wind (WIP commit): swayFor(w) in render/looks.js. Sway speed rises at most 1.3×; swing and lean downwind grow.
  It runs on its own clock (uSway), so the phase no longer jumps. Grass tufts use the same. Bot checks are in
  cragmoor-looks.mjs (28/28).

## Test state
- Full suite on 204df07: everything passed (some only alone) except browser/cragmoor-looks.cjs, 2 checks: "Light
  draws fewer" and "grade". Both were fixed in the WIP commit (bigger lawn; grade at sun time 0.47) but NOT re-run.
- The looks test now draws only when it takes a picture (R.render stubbed), so it should run much faster. Its
  time is not measured yet (README says each file should finish in under 2 min).
- Not run since the fog/sway changes: cragmoor-skies, cragmoor-textures, browser/cragmoor, cragmoor-perf.cjs.
  The last perf.cjs run had all checks passing until the browser crashed late (out of memory on the machine).

## Next steps
1. Run browser/cragmoor-looks.cjs, cragmoor-fog.cjs, cragmoor-skies.cjs, cragmoor-perf.cjs, cragmoor-textures.cjs
   and browser/cragmoor.cjs, plus bots quality, cragmoor-looks, docs and files. Fix anything that fails.
2. Look at shot-sway-storm (the shot command failed once; rerun tools/cragmoor-shot.cjs).
3. Bench after: `node tools/cragmoor-renderbench.cjs after` and `SHADERS=1 ... aftersh`, then `--diff before after`
   (the before files are in tools/tests/out/bench-before*). Shaders off should match, apart from fog banks in fog.
4. Merge origin/main, run the full suite, push to main and claude/zen-cerf-tyq4nc, then run deploy-wait.
   The coordinator wanted k.quality pushed early, so it may be worth pushing first.

## Known issues / gaps
- No screen-space reflections: the mirror is planar, at the nearest water level. Lit windows are approximate.
  Lamp colours are limited to an 11×11 grid.
- Main-thread costs measure at about 0.1 ms on the timer (coarse). The GPU cost is not measured.
- The flicker check in the fog test compares against clear weather (noisy). The geometric checks (banks lifted,
  separate mesh) are the firmer guarantee.
