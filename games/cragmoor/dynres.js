// Dynamic resolution: when frames keep coming slower than about 50 a second, the 3D view draws at a little
// less than the screen's sharpness (the kit's k.renderScale) until they're back at 60, then sharpens again.
// Subtle on phones (never under 80% of the screen's pixels across), further on a computer (to 60%), and
// never sharper than the player's own Resolution (Options, on a computer: Auto follows this, a number
// fixes it). Changes at most every 3 seconds, one step at a time, so it never flickers.

const STEP = 0.1, WAIT = 3000, WINDOW = 90;
let scale = 1, slow = 0, quick = 0, n = 0, changed = 0;

// each drawn frame's length in ms (game.js countFrame)
export function noteFrameMs(ms, now, desktop) {
  n++; if (ms > 20) slow++; else if (ms < 17.5) quick++;
  if (n < WINDOW) return;
  const floor = desktop ? 0.6 : 0.8;
  if (now - changed > WAIT) {
    if (slow > WINDOW * 0.6 && scale > floor) { scale = Math.max(floor, +(scale - STEP).toFixed(2)); changed = now; }
    else if (quick > WINDOW * 0.9 && scale < 1) { scale = Math.min(1, +(scale + STEP).toFixed(2)); changed = now; }
  }
  n = slow = quick = 0;
}
// the 3D view's scale: the player's setting ('auto' or a number on a computer; phones always auto)
export function renderScale(opt) {
  return opt === 'auto' || opt == null ? scale : Math.min(1, +opt || 1);
}
export const dynScale = () => scale;
export const resetDynres = () => { scale = 1; slow = quick = n = 0; };
