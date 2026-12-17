// __TITLE__: starter game. Collect the gold dots with the d-pad or stick; touch a red one
// and it's game over. Shows every kit feature a new game usually needs:
// title / game-over screens, HUD, score table, particles, sound presets and save/resume.
// See kit/kit.js for the full game API.

const W = 320;
let H = 180;   // the kit may make the screen taller, up to maxHeight: read k.height
let s;         // ALL game state lives here, so New game (init) resets everything

function spawn(k, kind) {
  return { x: k.util.randInt(12, W - 12), y: k.util.randInt(k.insetTop + 24, H - 12), kind };
}

export default {
  title: '__TITLE__',
  pad: 'dpad-ab',        // 'dpad-ab' | 'dpad-abxy' | 'dpad' | 'stick-ab' | 'dual-stick'
  width: W,
  height: 180,
  maxHeight: 400,        // optional: let the kit grow the game to fill the screen
  background: '#0a0d12',
  saveVersion: 1,        // bump when save() data changes shape

  init(k) {
    H = k.height;
    s = { state: 'title', x: W / 2, y: H / 2, score: 0, dots: [], result: null };
  },

  // Optional: the screen changed shape (fold, rotate). k.height may be different.
  resize(k) {
    H = k.height;
    s.y = Math.min(s.y, H - 8);
  },

  // Optional: plain data to resume later, or null when there's nothing to resume.
  save() {
    return s.state === 'play' ? { x: s.x, y: s.y, score: s.score, dots: s.dots } : null;
  },

  // Optional: restore what save() returned. Throw if it doesn't fit; the kit starts fresh.
  load(d) {
    Object.assign(s, d, { state: 'play' });
    s.y = Math.min(s.y, H - 8);
  },

  update(dt, k) {
    const { input, util } = k;
    if (s.state !== 'play') {
      if (input.pressed('a')) {
        Object.assign(s, { state: 'play', score: 0, result: null, x: W / 2, y: H / 2 });
        s.dots = [spawn(k, 'gold'), spawn(k, 'gold'), spawn(k, 'red')];
        k.sound.play('start');
      }
      return;
    }
    const { x, y } = input.dir();
    s.x = util.clamp(s.x + x * 120 * dt, 8, W - 8);
    s.y = util.clamp(s.y + y * 120 * dt, 8, H - 8);
    for (const d of s.dots) {
      if (util.dist(s.x, s.y, d.x, d.y) > 10) continue;
      if (d.kind === 'red') {
        s.state = 'over';
        s.result = k.scores.submit(s.score);
        k.save.clear();
        k.sound.play('die');
        k.shake(4);
        return;
      }
      s.score += 10;
      k.fx.burst(d.x, d.y, '#ffd34d');
      k.fx.text(d.x, d.y - 6, '+10', '#ffd34d');
      k.sound.play('coin');
      Object.assign(d, spawn(k, 'gold'));
      if (s.score % 50 === 0) s.dots.push(spawn(k, 'red'));
    }
  },

  draw(ctx, k) {
    for (const d of s.dots) {
      ctx.fillStyle = d.kind === 'red' ? '#ff5d73' : '#ffd34d';
      ctx.beginPath(); ctx.arc(d.x, d.y, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#3fa7ff';
    ctx.fillRect(s.x - 6, s.y - 6, 12, 12);

    k.ui.hud(ctx, { left: `SCORE ${s.score}`, right: `BEST ${Math.max(k.scores.best, s.score)}` });
    if (s.state === 'title') {
      k.ui.panel(ctx, { title: '__TITLE__', color: '#3fa7ff', lines: [`BEST ${k.scores.best}`, ['PRESS A TO START', '#e6e9ef', true]] });
    } else if (s.state === 'over') {
      k.ui.panel(ctx, { title: 'GAME OVER', color: '#ff5d73', lines: [
        [`SCORE ${s.score}`, '#e6e9ef'],
        s.result?.best ? ['NEW BEST!', '#ffd34d'] : `BEST ${k.scores.best}`,
        ['PRESS A TO PLAY AGAIN', '#e6e9ef', true],
      ] });
    }
  },
};
