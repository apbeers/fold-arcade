// Menus: 2D, a title on the canvas and then its own menu (k.menu) with a setting, a page and a confirm box, in the
// arcade's own look (no menuTheme). Holds a guitar-style controller, plays music, keeps its settings in k.store.
let s, opts;

const LEVELS = ['Easy', 'Medium', 'Hard'];
const page = (k) => () => ({
  title: 'Menus', back: () => { k.menu.close(); s.screen = 'title'; }, items: [
    { label: 'Play', main: true, pick: () => { s.screen = 'play'; s.score = 0; k.menu.close(); k.music.play({ mood: 'day' }); k.achieve('clear'); } },
    { label: 'Level', value: LEVELS[opts.diff], change: (d) => { opts.diff = (opts.diff + d + 3) % 3; k.store.set('opts', opts); } },
    { label: 'How to play', pick: () => k.menu.push({ title: 'How to play', text: ['Hold a button.', 'Let go again.'], items: [] }) },
    { label: 'Scan a friend’s code', pick: () => k.scan() },
    { label: 'Forget the score', danger: true, pick: () => k.menu.confirm({ title: 'Forget it?', text: 'The score starts again.', yes: 'Forget', danger: true, go: () => { s.score = 0; } }) },
  ],
});

export default {
  title: 'Menus',
  pad: 'frets',
  background: '#171310',
  music: true,

  init(k) {
    opts = { diff: 0, ...k.store.get('opts', {}) };
    s = { screen: 'title', score: 0, opts };
    k.music.set({ mood: 'title' });
  },
  inMenu: () => s.screen !== 'play',
  // B on a computer's Esc: out of the game's own play, back to its menu
  escape: () => (s.screen === 'play' && s.score > 9000 ? 'b' : false),

  update(dt, k) {
    if (s.screen === 'title') { if (k.input.pressed('a') || k.input.pressed('start')) { s.screen = 'menu'; k.menu.show(page(k)); } return; }
    if (s.screen !== 'play') return;
    if (k.input.held('a')) s.score += 1;
    if (k.input.pressed('b')) { k.scores.submit(s.score); k.music.stop(); s.screen = 'menu'; k.menu.show(page(k)); }
  },

  draw(ctx, k) {
    ctx.fillStyle = '#ff9f43';
    ctx.fillRect(40, 150, Math.min(240, 4 + (s.score % 240)), 12);
    if (s.screen === 'title') k.ui.panel(ctx, { title: 'MENUS', color: '#ff9f43', lines: [['PRESS A', '#e6e9ef', true]] });
    else if (s.screen === 'play') k.ui.hud(ctx, { left: `${LEVELS[opts.diff]}`, right: `${s.score}` });
  },
};

export const _debug = { get s() { return s; } };
