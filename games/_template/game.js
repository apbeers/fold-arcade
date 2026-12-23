// __TITLE__: starter game. Collect the gold dots with the d-pad or stick; touch a red one and it's game over.
// It shows what most games need: menus (k.menu), HUD, high scores, an achievement, sound, particles, saving with
// a conversion for older saves, and playing with friends (`together`: the kit has the lobby, the game only says
// what is sent). For one player, delete the online part at the bottom. The full game API: kit/kit.js.

// Every game is 320 x 225 game pixels: the top half of the iPhone Duo's inner screen.
// The top 40 rows (k.insetTop) are under the status bar: draw there, but keep text below.
const W = 320, H = 225;
let s;         // ALL game state lives here, so init resets everything

function spawn(k, kind) {
  const at = () => ({ x: k.util.randInt(12, W - 12), y: k.util.randInt(k.insetTop + 24, H - 12), kind });
  let d = at();
  while (kind === 'red' && k.util.dist(d.x, d.y, s.x, s.y) < 40) d = at();   // never on top of you
  return d;
}
function play(k) {
  Object.assign(s, { state: 'play', score: 0, gold: 0, x: W / 2, y: H / 2 });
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

// A dot was touched. Online only the host decides, so everyone sees the same dots.
function touch(k, d) {
  if (d.kind === 'red') {
    k.sound.play('die');
    k.shake(4);
    if (s.room) { s.score = Math.max(0, s.score - 10); Object.assign(d, spawn(k, 'red')); return; }   // (together: it only costs points)
    s.state = 'over';
    k.menu.show(overMenu(k, k.scores.submit(s.score).best));
    k.save.clear();
    return;
  }
  s.score += 10;
  if (++s.gold >= 10) k.achieve('gold10');       // listed in games/games.js
  k.fx.burst(d.x, d.y, '#ffd34d');
  k.fx.text(d.x, d.y - 6, '+10', '#ffd34d');
  k.sound.play('coin');
  Object.assign(d, spawn(k, 'gold'));
  if (s.gold % 5 === 0) s.dots.push(spawn(k, 'red'));
}

export default {
  title: '__TITLE__',
  pad: 'dpad-ab',        // 'dpad-ab' | 'dpad-abxy' | 'dpad' | 'stick-ab' | 'dual-stick'
  background: '#0a0d12',

  init(k) {
    s = { state: 'title', x: W / 2, y: H / 2, score: 0, gold: 0, dots: [], room: null, friends: {}, sendT: 0 };
    k.menu.show(titleMenu(k));
  },
  inMenu: () => s.state !== 'play',

  // Plain data to resume later, or null when there's nothing to resume.
  save() {
    return s.state === 'play' && !s.room ? { x: s.x, y: s.y, score: s.score, gold: s.gold, dots: s.dots } : null;
  },
  // What Continue on the home screen says of it; leave it out for a game with nothing to go back to.
  continue: () => (s.state === 'play' && !s.room ? { title: `Score ${s.score}`, line: `${s.gold} gold dots` } : null),
  load(d, k) {
    if (!Array.isArray(d.dots)) throw new Error('not a save');   // the kit keeps it aside and starts fresh
    Object.assign(s, d, { state: 'play' });
    k.menu.close();
  },
  // When what save() returns changes: a higher version, and how to make the new from the last one. Keep them all.
  saveVersion: 2,
  saveMigrations: { 2: (d) => ({ ...d, gold: Math.floor(d.score / 10) }) },   // version 1 didn't count the gold

  update(dt, k) {
    if (s.room) online(k, dt);
    if (s.state !== 'play') return;
    const { x, y } = k.input.dir();
    s.x = k.util.clamp(s.x + x * 120 * dt, 8, W - 8);
    s.y = k.util.clamp(s.y + y * 120 * dt, 8, H - 8);
    const hit = s.dots.findIndex((d) => k.util.dist(s.x, s.y, d.x, d.y) <= 10);
    if (hit < 0) return;
    if (s.room && !s.room.isHost) s.room.send('got', hit, 0); else touch(k, s.dots[hit]);
  },

  draw(ctx, k) {
    for (const d of s.dots) {
      ctx.fillStyle = d.kind === 'red' ? '#ff5d73' : '#ffd34d';
      ctx.beginPath(); ctx.arc(d.x, d.y, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#9fc3ff';
    for (const f of Object.values(s.friends)) ctx.fillRect(f.x - 5, f.y - 5, 10, 10);
    ctx.fillStyle = '#3fa7ff';
    ctx.fillRect(s.x - 6, s.y - 6, 12, 12);
    if (s.state === 'play') k.ui.hud(ctx, { left: `SCORE ${s.score}`, right: `BEST ${Math.max(k.scores.best, s.score)}` });
  },

  // ---------------------------------------------------------------- with friends (kit/together.js)
  // One phone hosts: it runs the dots. Everyone sends where they are; if the host leaves, another carries on.
  together: {
    what: 'game', max: 4,
    join(k, room) { s.room = room; },
    start(k) { play(k); k.together.play(); },
    handOver: () => ({ dots: s.dots, score: s.score, gold: s.gold }),
  },
};

function online(k, dt) {
  const r = s.room;
  for (const { type, data, from } of r.poll()) {
    if (type === 'p') s.friends[from] = data;                                 // where a friend is
    else if (type === 'leave') delete s.friends[from];
    else if (type === 'dots' && !r.isHost) {                                  // the host's game: we're in it too
      if (s.state !== 'play') { play(k); k.together.play(); }
      Object.assign(s, data);
    } else if (type === 'host' && data.snapshot) Object.assign(s, data.snapshot);   // we host now, from where the last host was
    else if (type === 'got' && r.isHost && s.dots[data]) touch(k, s.dots[data]);
  }
  if (s.state !== 'play' || (s.sendT -= dt) > 0) return;
  s.sendT = 0.1;                                                              // 10 times a second
  r.send('p', { x: Math.round(s.x), y: Math.round(s.y) }, undefined, { live: true });
  if (r.isHost) r.send('dots', { dots: s.dots, score: s.score, gold: s.gold });
}

// The game's state for its tests (tools/tests/lib/games.mjs reads the screen from it).
export const _debug = { get state() { return s; } };
