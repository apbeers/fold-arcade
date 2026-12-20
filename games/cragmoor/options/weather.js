// Cragmoor Options rows: whether the weather affects you (weather/body.js: cold, wet, heat, gusts, lightning): as
// your mode says (Survival on, Peaceful off), always or never. Your own, saved with you, in any world.
// One file of the Options registry (options/README.md): screens.js lists every file's rows by `order`.
import { skiesOf } from '../weather/sky.js';

export const order = 510;

export function rows(S) {
  if (S.phase === 'title' || S.creative || !skiesOf(S.recipe).weatherMatters) return [];
  const v = S.weatherBody, auto = S.peaceful ? 'Off' : 'On';
  return [{ label: 'Weather on you', value: v == null ? `Auto (${auto})` : v ? 'On' : 'Off', change: (d) => {
    const all = [null, true, false], i = all.indexOf(v ?? null);
    S.weatherBody = all[(i + (d < 0 ? 2 : 1)) % 3];
  } }];
}
