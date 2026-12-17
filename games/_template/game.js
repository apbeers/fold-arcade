// __TITLE__: starter game. Move the square with the d-pad or stick; A makes a sound.
// See kit/kit.js for the full game API.

const W = 320;
let H = 180;   // the kit may make the screen taller, up to maxHeight: read k.height
let s;

export default {
  title: '__TITLE__',
  pad: 'dpad-ab',        // 'dpad-ab' | 'dpad-abxy' | 'dpad' | 'stick-ab' | 'dual-stick'
  width: W,
  height: 180,
  maxHeight: 240,        // optional: let the kit grow the game to fill the screen
  background: '#0a0d12',

  init(k) {
    H = k.height;
    s = { x: W / 2, y: H / 2, flash: 0 };
  },

  // Optional: the screen changed shape (fold, rotate). k.height may be different.
  resize(k) {
    H = k.height;
  },

  update(dt, k) {
    const { x, y } = k.input.dir();
    s.x = Math.max(8, Math.min(W - 8, s.x + x * 120 * dt));
    s.y = Math.max(8, Math.min(H - 8, s.y + y * 120 * dt));
    if (k.input.pressed('a')) { s.flash = 0.2; k.sound.tone({ freq: 660, to: 990, dur: 0.08 }); }
    s.flash = Math.max(0, s.flash - dt);
  },

  draw(ctx, k) {
    ctx.fillStyle = s.flash ? '#ffd34d' : '#3fa7ff';
    ctx.fillRect(s.x - 8, s.y - 8, 16, 16);
    ctx.fillStyle = '#8a93a8';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    // k.insetTop: rows hidden under the phone's status bar. Keep text below it.
    ctx.fillText('__TITLE__', W / 2, k.insetTop + 14);
  },
};
