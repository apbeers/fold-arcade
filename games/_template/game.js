// __TITLE__: starter game. Collect the gold dots with the d-pad or stick; touch a red one
// and it's game over. Shows every kit feature a new game usually needs:
// title / game-over screens, HUD, score table, particles, sound presets and save/resume, and online
// play with friends (k.online: B on the title hosts a game and shows its code, Y joins one; the host's
// phone runs the dots, everyone sends where they are; if the host leaves, another phone carries on).
// Delete the online parts if the game is for one player. See kit/kit.js for the full game API.

// Every game is 320 x 225 game pixels: the top half of the iPhone Duo's inner screen.
// The top 40 rows (k.insetTop) are under the status bar: draw there, but keep text below.
const W = 320, H = 225;
let s;         // ALL game state lives here, so New game (init) resets everything

function spawn(k, kind) {
  const at = () => ({ x: k.util.randInt(12, W - 12), y: k.util.randInt(k.insetTop + 24, H - 12), kind });
  let d = at();
  while (kind === 'red' && k.util.dist(d.x, d.y, s.x, s.y) < 40) d = at();   // never on top of you
  return d;
}

export default {
  title: '__TITLE__',
  pad: 'dpad-ab',        // 'dpad-ab' | 'dpad-abxy' | 'dpad' | 'stick-ab' | 'dual-stick'
  background: '#0a0d12',
  saveVersion: 1,        // bump when save() data changes shape
  chat: true,            // online: the kit's chat over the game (quick messages, mute)

  init(k) {
    s?.room?.leave();
    s = { state: 'title', x: W / 2, y: H / 2, score: 0, dots: [], result: null, room: null, others: {}, sendT: 0 };
  },

  // Optional: plain data to resume later, or null when there's nothing to resume.
  save() {
    return s.state === 'play' && !s.room ? { x: s.x, y: s.y, score: s.score, dots: s.dots } : null;
  },

  // Optional: restore what save() returned. Throw if it doesn't fit; the kit starts fresh.
  load(d) {
    Object.assign(s, d, { state: 'play' });
  },

  update(dt, k) {
    const { input, util } = k;
    if (s.room) online(k, dt);
    if (s.state === 'title' && k.online?.available && input.pressed('b')) goOnline(k, null);
    if (s.state === 'title' && k.online?.available && input.pressed('y')) k.online.askCode().then((code) => code && goOnline(k, code));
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
      if (s.room && !s.room.isHost) { s.room.send('got', s.dots.indexOf(d), 0); continue; }   // the host decides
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
    ctx.fillStyle = '#9fc3ff';
    for (const o of Object.values(s.others)) ctx.fillRect(o.x - 5, o.y - 5, 10, 10);   // friends, online
    ctx.fillStyle = '#3fa7ff';
    ctx.fillRect(s.x - 6, s.y - 6, 12, 12);

    k.ui.hud(ctx, { left: `SCORE ${s.score}`, right: `BEST ${Math.max(k.scores.best, s.score)}` });
    if (s.state === 'title') {
      k.ui.panel(ctx, { title: '__TITLE__', color: '#3fa7ff', lines: [`BEST ${k.scores.best}`, ['PRESS A TO START', '#e6e9ef', true],
        ...(k.online?.available ? ['B PLAY ONLINE · Y JOIN WITH A CODE'] : [])] });
    } else if (s.state === 'over') {
      k.ui.panel(ctx, { title: 'GAME OVER', color: '#ff5d73', lines: [
        [`SCORE ${s.score}`, '#e6e9ef'],
        s.result?.best ? ['NEW BEST!', '#ffd34d'] : `BEST ${k.scores.best}`,
        ['PRESS A TO PLAY AGAIN', '#e6e9ef', true],
      ] });
    }
  },
};

// ---------------------------------------------------------------- online play (k.online)
// Host: a room with a code to share (B). Join: someone's code (Y). Either way the room tells us who hosts.
async function goOnline(k, code) {
  try {
    const w = code ? await k.online.join(code) : await k.online.create({ name: '__TITLE__', max: 4 });
    s.room = k.online.enter(w.id, { handOver: () => ({ dots: s.dots, score: s.score }) });
    await s.room.ready;
    if (!code) k.online.invite(w.id).then((inv) => k.online.showInvite(inv.code, { link: inv.link }));
    Object.assign(s, { state: 'play', score: 0, x: W / 2, y: H / 2, dots: [spawn(k, 'gold'), spawn(k, 'gold'), spawn(k, 'red')] });
  } catch (e) { s.room?.leave(); s.room = null; }
}
function online(k, dt) {
  const r = s.room;
  for (const { type, data, from } of r.poll()) {
    if (type === 'p') s.others[from] = data;                                  // where a friend is
    else if (type === 'leave') delete s.others[from];
    else if (type === 'dots' && !r.isHost) Object.assign(s, data);            // the host's dots and score
    else if (type === 'host' && data.snapshot) Object.assign(s, data.snapshot);   // we host now, from the last host's
    else if (type === 'got' && r.isHost && s.dots[data]) {                    // a friend touched a dot
      if (s.dots[data].kind === 'gold') { s.score += 10; Object.assign(s.dots[data], spawn(k, 'gold')); }
    } else if (type === 'end') { s.room = null; s.others = {}; s.state = 'title'; return; }
  }
  if ((s.sendT -= dt) > 0) return;
  s.sendT = 0.1;                                                              // 10 times a second
  r.send('p', { x: Math.round(s.x), y: Math.round(s.y) });
  if (r.isHost) r.send('dots', { dots: s.dots, score: s.score });
}

// The game's state for its tests (tools/tests/lib/games.mjs reads the screen from it).
export const _debug = { get state() { return s; } };
