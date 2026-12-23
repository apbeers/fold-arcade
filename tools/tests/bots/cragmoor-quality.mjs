// Cragmoor's ladder of graphics levels (games/cragmoor/quality.js) on the kit's Auto (kit/quality.js): the levels only ever
// lower the player's options, its presets sit on the ladder, and in play the Graphics option drives it.
//
//   node tools/tests/bots/cragmoor-quality.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { startGame, run } from '../lib/cragmoor.mjs';
import { ladder, FULL, PRESET } from '../../../games/cragmoor/quality.js';

// ---- Cragmoor's ladder
{
  const L = ladder(false), D = ladder(true);
  check('Cragmoor: a ladder of levels, best first, the computer\'s longer (sharpness to 60%)', L.length >= 8 && D.length === L.length + 2 && D[D.length - 1].scale === 0.6);
  check('…phones never under 80% sharpness', L.every((s) => (s.scale ?? 1) >= 0.8));
  const at = (s) => ({ ...FULL, ...s });
  const full = at(L[0]);
  check('the top level draws everything', full.looks === 'full' && full.shaders && full.shadows && full.scale === 1);
  let mono = true;
  for (let i = 1; i < D.length; i++) { const a = at(D[i - 1]), b = at(D[i]); if (b.view > a.view || (b.shaders && !a.shaders) || (b.shadows && !a.shadows) || b.scale > a.scale || (b.looks === 'full' && a.looks !== 'full')) mono = false; }
  check('each level is no better than the one above it', mono);
  check('…and draws something less', D.every((s, i) => !i || JSON.stringify(at(s)) !== JSON.stringify(at(D[i - 1]))));
  check('presets Low, Medium, High, Ultra sit on the ladder, in order', PRESET.ultra === 0 && PRESET.ultra < PRESET.high && PRESET.high < PRESET.medium && PRESET.medium < PRESET.low && PRESET.low < L.length);
  const low = at(L[PRESET.low]), medium = at(L[PRESET.medium]);
  check('Low turns Shaders off and brings the view nearer; Medium keeps Shaders, without shadows', !low.shaders && !low.shadows && low.view < full.view && medium.shaders && !medium.shadows && medium.view === full.view);
}
// ---- Cragmoor in play: the Graphics option drives k.quality, and what is drawn follows the level
{
  const g = await startGame({ land: 'real' }), d = g.debug, k = g.k;
  g.step = (secs) => run(g, secs / 60);
  check('the running game defines its ladder on k.quality', k.quality.levels.length >= 8, k.quality.levels.length);
  k.graphics.set('low'); g.step(3);
  check('Options → Graphics Low: the fixed level in use', k.quality.level === PRESET.low && !k.quality.auto, JSON.stringify(k.quality.info()));
  check('…and what is drawn follows it: a nearer view, no Shaders', d.world.radius === 4 && !d.inEffect().shaders && k.renderScale === 0.8, JSON.stringify(d.inEffect()));
  k.graphics.set('auto'); g.step(3);
  check('Options → Graphics Auto: Auto again', k.quality.auto && d.world.radius === FULL.view && d.inEffect().shaders);
}

done();
