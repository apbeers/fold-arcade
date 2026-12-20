// Cragmoor Options rows: this world's own settings (saved with the world, not the phone; hidden on the main menu, where no world is open): goal hints (goals.js) and whether fire spreads (fire.js, the host's to change).
// One file of the Options registry (options/README.md): screens.js lists every file's rows by `order`.
import { fireSpreads } from '../fire.js';

export const order = 100;

export function rows(S) {
  return [
    // this world's setting (goals.js), not the phone's: not on the main menu, where no world is open
    ...(S.phase === 'title' ? [] : [{ label: 'Goal hints (Goal: …)', value: S.goalHints ? 'On' : 'Off', change: () => { S.goalHints = !S.goalHints; } }]),
    // this world's setting (fire.js; unset: as its recipe says), the host's to change
    ...(S.phase === 'title' || S.isGuest?.() ? [] : [{ label: 'Fire spreads', value: fireSpreads() ? 'On' : 'Off', change: () => { S.fireSpread = !fireSpreads(); } }]),
  ];
}
