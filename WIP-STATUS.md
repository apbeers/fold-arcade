# Eco mode (battery saver): status

Branch: worktree-agent-ac1b34707e20d650b (worktree .claude/worktrees/agent-ac1b34707e20d650b). There's one local WIP commit, and nothing is pushed.

## Built (in the WIP commit)
- kit/eco.js (new): a global setting ('off'/'on'/'auto'; Auto uses navigator.getBattery and turns on at 20% or less when not charging, and stays off on iOS). There's a per-game override that ends when Settings changes (a gen counter, like stats). Exposed as k.eco { on, source, fps, quality, onChange, set, refresh }.
- kit/kit.js: 30 fps frame cap (the game still steps 60 times a second), the 3D pixel ratio capped at 1 in eco, the 2D canvas at 2x or less. A paused game is drawn once and then left. Pause menu: "Stats | Eco" on one row, plus a "🔋 Eco: battery saver is on" line. k.loopStats / window.__faLoop and body[data-eco] are there for tests.
- kit/stats.js: the overlay says Eco and updates every 2 s. kit/music.js: setLean drops the reverb, plays 2-note chords and no bell overtones. kit/storage.js: eco defaults.
- index.html: the helper model's download waits while eco is on. kit/updates.js: no update re-check when the page is shown again in eco. settings.html: a Battery saver select with an Auto note, plus a "Download now" button for the helper while eco is on.
- games/cragmoor/eco.js (new): ecoOn(), effOpts() (shadows and shaders off, weather effects Light, distant land Near or less, view Normal or less, villagers quiet; the saved opts are untouched). Used in game.js applyOpts and draw, in weather.js fxLevel, and in talk barks, voice and model (eco uses the game's own lines, not the model).
- sched.js: the `eco` policy on every system (run/slower/summary/off; ecoEvery 2 for frame systems, 4 for host), time added up, owed time delivered when eco goes off, ecoStats, a perf note 'eco on', and limits() capped to the low tier. Every system() call is tagged.
- mobs.js: in eco the far tiers start at 24 blocks with steps x2. sim/tiers.js: farRadius() is 32 in eco. towns/life.js: no daily rounds in eco. towns/work.js: no builders walking; building goes up by credit (the summary). weather/clouds.js: rebuilt every 4 s. render/frame.js: skyFx drawn with fx 0.
- Tests: bots/cragmoor-eco.mjs passes 20/20 (policies declared; slower/off/owed time; looks capped and saved opts kept; crop growth the same; a house fire burns down and out; a town wall rebuilt by summary; model lines). browser/eco.cjs passes 18/18 (Settings select, 30 fps cap with 60 steps/s, menu indicator, per-game override, no idle redraws, stats overlay, Auto low battery, no getBattery).

## Not done / next steps
1. browser/cragmoor-eco.cjs (the CPU measurement) times out: shaders, shadows and 2x on software WebGL take more than 2 minutes. Fix: take fewer frames (3-4 samples), cap the timing, or use the smaller `inner` viewport. Then check the ≥50% assertion.
2. Register cragmoor-eco and eco in run.sh AREA (kit, cragmoor-play, perf) and the tests' README if needed. Run the docs bot (headers, maps), the kit area tests (layout, touch, saves, updates, screens) and cragmoor-play/perf.
3. Bump KIT_VERSION in kit/version.js (kit 53 → 54, or above whatever main has). Document k.eco and k.loopStats in the kit/kit.js header and the kit/AGENTS.md table; add sched eco policy notes to games/cragmoor/AGENTS.md "Performance" and sim/README; add a Guide topic or manual line for Eco.
4. k.quality isn't on main yet. When it lands, have it read k.eco.fps (30) and k.eco.quality (0.4) as its target and ceiling.
5. Merge origin/main, precache, full suite, then push to main and to claude/zen-cerf-tyq4nc, then deploy-wait.

## Known issues / risks
- The pause menu's Stats and Eco now share a row. Tests that look for a "Stats: Off" button by text should still work.
- Eco far creature tiers allow up to 8 steps of dt (0.13 s) for creatures more than 48 blocks away; there's no bot coverage (farTiers is off in Node).
- Real battery savings can't be measured here, only the work done.
