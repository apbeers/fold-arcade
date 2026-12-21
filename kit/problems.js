// Things that went wrong for the player (a world that wouldn't open, storage that stopped answering),
// kept on the phone so Settings → Copy report (diagnostics.js) can show them. Games add one with
// k.problem(text); the last 20 are kept, on this phone only ('platform/device/problems', vault.js).

import { vault, PLATFORM } from './vault.js';

export function problemLog() {
  try { const l = vault.get(PLATFORM, 'device', 'problems', []); return Array.isArray(l) ? l : []; } catch { return []; }
}
export function noteProblem(game, text) {
  try {
    const l = [{ at: new Date().toISOString(), game, text: String(text).slice(0, 300) }, ...problemLog()].slice(0, 20);
    vault.set(PLATFORM, 'device', 'problems', l);
  } catch { /* no storage */ }
}
