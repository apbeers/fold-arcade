// Dots: 2D, one player. A starts; the stick or holding A moves; dots score. What a small game uses: input, HUD,
// score, sounds, effects, a save with a conversion.
const W = 320, H = 225;
let s;

const spot = (k) => ({ x: k.util.randInt(20, W - 20), y: k.util.randInt(k.insetTop + 24, H - 12) });
function start(k) {
  Object.assign(s, { state: 'play', x: 20, y: 120, score: 0, dots: [spot(k), spot(k), spot(k)] });
  k.sound.play('start');
}

export default {
  title: 'Dots',
  pad: 'dpad-ab',
  keys: { a: { label: 'Start' } },
  background: '#0a0d12',
  fourWay: true,
  noticeRow: 62,

  init() { s = { state: 'title', x: 20, y: 120, score: 0, dots: [], saves: 0 }; },
  save() { return s.state === 'play' ? { x: s.x, y: s.y, score: s.score, dots: s.dots } : null; },
  continue: () => (s.state === 'play' ? { title: `Score ${s.score}`, line: `${s.dots.length} dots` } : null),
  load(d, k, { opening } = {}) {
    if (!Array.isArray(d.dots)) throw new Error('not a save');
    Object.assign(s, d, { state: 'play', opening: !!opening });
  },
  saveVersion: 2,
  saveMigrations: { 2: (d) => ({ ...d, dots: d.dots || [] }) },

  update(dt, k) {
    const inp = k.input;
    if (k.paused) s.pausedSteps = (s.pausedSteps || 0) + 1;       // (alone the game waits: this stays 0)
    if (s.state !== 'play') { if (inp.pressed('a') || inp.pointer().released) start(k); return; }
    const { x, y } = inp.dir();
    s.x = k.util.clamp(s.x + (x || (inp.held('a') ? 1 : 0)) * 120 * dt + (inp.pressed('a') ? 4 : 0), 8, W - 8);
    s.y = k.util.clamp(s.y + y * 120 * dt, k.insetTop, H - 8);
    for (const d of s.dots) {
      if (k.util.dist(s.x, s.y, d.x, d.y) > 12) continue;
      s.score += 10;
      Object.assign(d, spot(k));
      k.fx.burst(d.x, d.y, '#ffd34d'); k.fx.text(d.x, d.y, '+10', '#ffd34d'); k.shake(1); k.sound.play('coin');
    }
    if (inp.pressed('b')) { k.scores.submit(s.score); k.save.clear(); s.state = 'title'; }
  },

  draw(ctx, k) {
    ctx.fillStyle = '#ffd34d';
    const dot = k.picture('dot', 6, 6, (g) => { g.fillStyle = '#ffd34d'; g.fillRect(0, 0, 6, 6); });
    for (const d of s.dots) ctx.drawImage(dot, d.x - 3, d.y - 3, 6, 6);
    ctx.fillStyle = '#4cd47f';
    ctx.fillRect(s.x - 6, s.y - 6, 12, 12);
    if (s.state === 'play') k.ui.hud(ctx, { left: `SCORE ${s.score}`, right: `BEST ${Math.max(k.scores.best, s.score)}` });
    else k.ui.panel(ctx, { title: 'DOTS', color: '#4cd47f', lines: [`BEST ${k.scores.best}`, ['PRESS A OR TAP TO START', '#e6e9ef', true]] });
  },
};

export const _debug = { get state() { return s; } };
