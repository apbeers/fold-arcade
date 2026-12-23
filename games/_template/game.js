// __TITLE__: starter game. Collect the gold dots with the d-pad or stick; touch a red one and it's game over.
// It shows what most games need: menus (k.menu), HUD, high scores, an achievement, sound, particles, saving, and playing
// with friends (`together`: the game only says what is shared). For one player, delete `together`, 'Play a friend' and
// every k.together line, and call touch() and touched() yourself. The full game API: kit/kit.js.

// Every game is 320 x 225 game pixels: the top half of the iPhone Duo's inner screen.
// The top 40 rows (k.insetTop) are under the status bar: draw there, but keep text below.
const W = 320, H = 225;
let s;         // ALL game state lives here, so init resets everything
let asked;     // the last dot touched, asked for already

function spawn(k, kind) {
  const at = () => ({ x: k.util.randInt(12, W - 12), y: k.util.randInt(k.insetTop + 24, H - 12), kind });
  let d = at();
  while (kind === 'red' && k.util.dist(d.x, d.y, s.x, s.y) < 40) d = at();   // never on top of you
  return d;
}
function play(k, was) {        // was: where you were last time, in a game with friends that goes on
  Object.assign(s, { state: 'play', score: 0, gold: 0, x: was?.x ?? W / 2, y: was?.y ?? H / 2 });
  s.dots = [spawn(k, 'gold'), spawn(k, 'gold'), spawn(k, 'red')];
  k.menu.close();
  k.sound.play('start');
}
// Menus are plain data: the kit draws them, and runs them by touch, keys and controller.
const titleMenu = (k) => ({
  title: '__TITLE__', back: null, text: `Best: ${k.scores.best}`, items: [
    { label: 'Play', main: true, pick: () => play(k) },
    ...(k.together?.available ? [{ label: 'Play a friend', pick: () => k.together.open() }] : []),
  ],
});
const overMenu = (k, best) => ({
  title: 'Game over', back: null, text: [`Score: ${s.score}`, best ? 'New best!' : `Best: ${k.scores.best}`], items: [
    { label: 'Play again', main: true, pick: () => play(k) },
    { label: 'Title', pick: () => { s.state = 'title'; k.menu.show(titleMenu(k)); } },
  ],
});

// A dot was touched. Playing together this is done on one phone, the host's, so everyone has the same dots and score.
function touch(k, dot) {
  const i = s.dots.findIndex((d) => d.x === dot.x && d.y === dot.y);
  if (i < 0) return;                             // someone got it first
  k.together.tell(null, 'touched', dot);         // everyone sees and hears it
  s.dots[i] = spawn(k, dot.kind);
  if (dot.kind === 'gold') {
    s.score += 10;
    if (++s.gold >= 10) k.achieve('gold10');     // listed in about.json
    if (s.gold % 5 === 0) s.dots.push(spawn(k, 'red'));
  } else if (k.together.on) s.score = Math.max(0, s.score - 10);    // (together it only costs points)
  else {
    s.state = 'over';
    k.menu.show(overMenu(k, k.scores.submit(s.score).best));
    k.save.clear();
  }
}
function touched(k, { x, y, kind }) {
  if (kind === 'red') { k.sound.play('die'); k.shake(4); return; }
  k.fx.burst(x, y, '#ffd34d');
  k.fx.text(x, y - 6, '+10', '#ffd34d');
  k.sound.play('coin');
}

export default {
  title: '__TITLE__',
  pad: 'dpad-ab',        // 'dpad-ab' | 'dpad-abxy' | 'dpad' | 'stick-ab' | 'dual-stick'
  padLabels: { a: 'OK' },  // what the buttons do in your game, written under them
  noticeRow: 62,           // messages start below the score line
  background: '#0a0d12',

  init(k) {
    s = { state: 'title', x: W / 2, y: H / 2, score: 0, gold: 0, dots: [] };
    k.menu.show(titleMenu(k));
  },
  inMenu: () => s.state !== 'play',

  // Plain data to resume later, or null when there's nothing to resume.
  save(k) {
    return s.state === 'play' && !k.together.on ? { x: s.x, y: s.y, score: s.score, gold: s.gold, dots: s.dots } : null;
  },
  // What Continue on the home screen says of it; leave it out for a game with nothing to go back to.
  continue: (k) => (s.state === 'play' && !k.together.on ? { title: `Score ${s.score}`, line: `${s.gold} gold dots` } : null),
  load(d, k) {
    if (!Array.isArray(d.dots)) throw new Error('not a save');   // the kit keeps it aside and starts fresh
    Object.assign(s, d, { state: 'play' });
    k.menu.close();
  },
  // Once it is live and what save() returns changes: 2, and how to make the new from the last one. Keep them all:
  //   saveMigrations: { 2: (d) => ({ ...d, lives: 3 }) },
  saveVersion: 1,

  update(dt, k) {
    if (s.state !== 'play') return;
    const { x, y } = k.input.dir();
    s.x = k.util.clamp(s.x + x * 120 * dt, 8, W - 8);
    s.y = k.util.clamp(s.y + y * 120 * dt, 8, H - 8);
    const dot = s.dots.find((d) => k.util.dist(s.x, s.y, d.x, d.y) <= 10);
    if (dot && dot !== asked) k.together.ask('touch', asked = dot);      // (once each; alone too: see `together` below)
  },

  draw(ctx, k) {
    for (const d of s.dots) {
      ctx.fillStyle = d.kind === 'red' ? '#ff5d73' : '#ffd34d';
      ctx.beginPath(); ctx.arc(d.x, d.y, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#9fc3ff';
    for (const { state } of k.together.others()) if (state) ctx.fillRect(state.x - 6, state.y - 6, 12, 12);
    ctx.fillStyle = '#3fa7ff';
    ctx.fillRect(s.x - 6, s.y - 6, 12, 12);
    if (s.state === 'play') k.ui.hud(ctx, { left: `SCORE ${s.score}`, right: `BEST ${Math.max(k.scores.best, s.score)}` });
  },

  // ---------------------------------------------------------------- with friends (kit/shared.js)
  // Say what is yours, what is everyone's and what a player may ask; the kit has the lobby, sends it all, and moves
  // the game to another phone if the host leaves. There are no messages to write.
  together: {
    what: 'game', max: 4,
    keep: true,                                                     // it goes on another day; leave it out for a quick round
    start: play,                                                    // everyone's game begins
    me: () => ({ x: s.x, y: s.y }),                                 // about you: the others see you move
    shared: () => ({ dots: s.dots, score: s.score, gold: s.gold }), // everyone's: kept on the host's phone
    take(k, d) { Object.assign(s, d); },                            // …and put in the others' games
    asks: { touch },                                                // what a player asks of it: done on the host's phone
    news: { touched },                                              // what is told: here, to everyone
  },
};

// The game's state for its tests (tools/tests/lib/games.mjs reads the screen from it).
export const _debug = { get state() { return s; } };
