// Breakout: move the paddle with the d-pad (or a stick), A launches the ball,
// hold B to move faster, START pauses. Bricks sometimes drop power-ups:
// W wide paddle, M multiball, S slow ball, + extra life.
// The game in progress (bricks, score, lives, level) is saved automatically; it resumes
// with the ball back on the paddle.

// The field is the whole 320 x 225 game screen; the ball can fly up under the status
// bar (the top 40 rows), and the HUD sits just below it.
const W = 320, H = 225;
const COLS = 13, BRICK_W = 22, BRICK_H = 8, GAP = 2;
const FIELD_X = (W - (COLS * (BRICK_W + GAP) - GAP)) / 2;
const PADDLE_H = 5, PADDLE_W = 36, WIDE_W = 58;
const BRICKS_TOP = 59;
const PADDLE_Y = H - 12;
const BALL_R = 2.5;
const MAX_BOUNCE = (60 * Math.PI) / 180;

// '.' empty, 1-5 colored bricks, H takes two hits.
const LEVELS = [
  [
    '1111111111111',
    '2222222222222',
    '3333333333333',
    '4444444444444',
    '5555555555555',
  ],
  [
    '......H......',
    '.....121.....',
    '....23332....',
    '...3444443...',
    '..455555554..',
    '.HHHHHHHHHHH.',
  ],
  [
    '1.2.3.4.5.1.2',
    '.H.H.H.H.H.H.',
    '3.4.5.1.2.3.4',
    '.H.H.H.H.H.H.',
    '5.1.2.3.4.5.1',
  ],
  [
    'HHHHHHHHHHHHH',
    'H55555555555H',
    'H4.........4H',
    'H3..22222..3H',
    'H2.........2H',
    'HHHHHHHHHHHHH',
  ],
];

const COLORS = { 1: '#ff5d73', 2: '#ff9f43', 3: '#ffd34d', 4: '#4cd47f', 5: '#3fa7ff', H: '#a0a8bd' };
const POINTS = { 1: 50, 2: 40, 3: 30, 4: 20, 5: 10, H: 60 };
const POWERS = {
  wide: { label: 'W', says: 'WIDE PADDLE', color: '#3fa7ff' },
  multi: { label: 'M', says: 'MULTIBALL', color: '#4cd47f' },
  slow: { label: 'S', says: 'SLOW BALL', color: '#ffd34d' },
  life: { label: '+', says: 'EXTRA LIFE', color: '#ff5d73' },
};

let s; // all game state; init() rebuilds it

// ---------------------------------------------------------------- setup

function loadLevel(n) {
  const rows = LEVELS[n % LEVELS.length];
  s.bricks = [];
  rows.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      if (ch === '.') return;
      s.bricks.push({
        x: FIELD_X + c * (BRICK_W + GAP),
        y: BRICKS_TOP + r * (BRICK_H + GAP),
        row: r,
        type: ch,
        hits: ch === 'H' ? 2 : 1,
        flash: 0,
      });
    });
  });
  s.level = n;
  s.chain = 0;
  s.drops = [];
  s.wideTimer = 0;
  s.slowTimer = 0;
  serve();
}

// Each level (including repeats of the four layouts) starts a little faster.
function baseSpeed() {
  return Math.min(250, 140 + s.level * 12);
}

function serve() {
  s.balls = [{ x: s.paddle.x, y: PADDLE_Y - BALL_R - 0.5, vx: 0, vy: 0, stuck: true, speed: baseSpeed() }];
  s.state = 'serve';
  s.serveTimer = 0;
}

function newGame(k) {
  s.score = 0;
  s.lives = 3;
  s.result = null;
  s.paddle = { x: W / 2, w: PADDLE_W };
  loadLevel(0);
  k.sound.play('start');
}

// ---------------------------------------------------------------- helpers

// Brick debris falls with gravity.
const burst = (k, x, y, color, n = 10) => k.fx.burst(x, y, color, { n, speed: 80, gravity: 160, life: 0.8, drag: 1 });

function currentSpeed(ball) {
  return ball.speed * (s.slowTimer > 0 ? 0.7 : 1);
}

// angle 0 = straight up, positive = to the right
function launch(ball, angle) {
  const sp = currentSpeed(ball);
  ball.vx = Math.sin(angle) * sp;
  ball.vy = -Math.cos(angle) * sp;
  ball.stuck = false;
}

function setSpeed(ball) {
  const sp = currentSpeed(ball);
  const cur = Math.hypot(ball.vx, ball.vy) || 1;
  ball.vx *= sp / cur;
  ball.vy *= sp / cur;
  // Never let the ball go nearly horizontal: it would take forever to come back.
  if (Math.abs(ball.vy) < sp * 0.25) {
    ball.vy = Math.sign(ball.vy || -1) * sp * 0.25;
    ball.vx = Math.sign(ball.vx || 1) * Math.sqrt(sp * sp - ball.vy * ball.vy);
  }
}

function hitBrick(k, ball, b, prevX, prevY) {
  // Bounce on the axis the ball came in from.
  const fromSide = prevX + BALL_R <= b.x || prevX - BALL_R >= b.x + BRICK_W;
  const fromTopOrBottom = prevY + BALL_R <= b.y || prevY - BALL_R >= b.y + BRICK_H;
  if (fromSide && !fromTopOrBottom) ball.vx = -ball.vx;
  else ball.vy = -ball.vy;

  b.hits--;
  b.flash = 0.12;
  if (b.hits > 0) {
    k.sound.play('hit');
    return;
  }
  const row = b.row;
  s.bricks.splice(s.bricks.indexOf(b), 1);
  s.score += POINTS[b.type];
  burst(k, b.x + BRICK_W / 2, b.y + BRICK_H / 2, COLORS[b.type]);
  // Bricks in a row without the ball touching the paddle make a combo: every fifth pays a bonus.
  s.chain++;
  const pitch = Math.min(s.chain, 12) * 30;
  k.sound.tone({ freq: 880 - row * 80 + pitch, dur: 0.06, vol: 0.12 });
  if (s.chain % 5 === 0) {
    const bonus = s.chain * 10;
    s.score += bonus;
    k.fx.text(b.x + BRICK_W / 2, b.y + BRICK_H + 6, `COMBO ×${s.chain} +${bonus}`, '#ffd34d');
    k.sound.play('coin');
  }
  if (b.type === 'H') k.shake(1.5);
  ball.speed = Math.min(baseSpeed() + 70, ball.speed + 1.5);
  setSpeed(ball);

  if (Math.random() < 0.12) {
    const roll = Math.random();
    const type = roll < 0.1 ? 'life' : roll < 0.4 ? 'wide' : roll < 0.7 ? 'multi' : 'slow';
    s.drops.push({ x: b.x + BRICK_W / 2, y: b.y + BRICK_H / 2, type });
  }
}

function applyPower(k, type) {
  burst(k, s.paddle.x, PADDLE_Y, POWERS[type].color, 14);
  k.fx.text(s.paddle.x, PADDLE_Y - 14, POWERS[type].says, POWERS[type].color);
  k.sound.play('coin');
  if (type === 'wide') s.wideTimer = 12;
  if (type === 'slow') { s.slowTimer = 10; s.balls.forEach((b) => { if (!b.stuck) setSpeed(b); }); }
  if (type === 'life') s.lives = Math.min(9, s.lives + 1);
  if (type === 'multi') {
    const extra = [];
    for (const b of s.balls) {
      if (b.stuck) continue;
      const a = Math.atan2(b.vx, -b.vy);
      for (const d of [-0.45, 0.45]) {
        const nb = { ...b };
        launch(nb, Math.max(-MAX_BOUNCE, Math.min(MAX_BOUNCE, a + d)));
        extra.push(nb);
      }
    }
    s.balls.push(...extra.slice(0, 8));
  }
}

// ---------------------------------------------------------------- simulation

function moveBall(k, ball, dt) {
  // Move in small steps so a fast ball can't pass through a brick.
  const dist = Math.hypot(ball.vx, ball.vy) * dt;
  const steps = Math.max(1, Math.ceil(dist / 2));
  for (let i = 0; i < steps; i++) {
    const px = ball.x, py = ball.y;
    ball.x += (ball.vx * dt) / steps;
    ball.y += (ball.vy * dt) / steps;

    if (ball.x < BALL_R) { ball.x = BALL_R; ball.vx = Math.abs(ball.vx); k.sound.play('bump'); }
    if (ball.x > W - BALL_R) { ball.x = W - BALL_R; ball.vx = -Math.abs(ball.vx); k.sound.play('bump'); }
    if (ball.y < BALL_R) { ball.y = BALL_R; ball.vy = Math.abs(ball.vy); k.sound.play('bump'); }

    // paddle: where it hits sets the angle (edges send it out sharply)
    const pw = s.paddle.w;
    if (ball.vy > 0 && ball.y + BALL_R >= PADDLE_Y && py + BALL_R <= PADDLE_Y + 2 &&
        ball.x >= s.paddle.x - pw / 2 - BALL_R && ball.x <= s.paddle.x + pw / 2 + BALL_R) {
      const rel = Math.max(-1, Math.min(1, (ball.x - s.paddle.x) / (pw / 2)));
      ball.y = PADDLE_Y - BALL_R;
      launch(ball, rel * MAX_BOUNCE);
      s.chain = 0;
      s.squash = 0.12;
      k.sound.tone({ freq: 440, dur: 0.04, type: 'triangle', vol: 0.12 });
      return;
    }

    for (const b of s.bricks) {
      if (ball.x + BALL_R > b.x && ball.x - BALL_R < b.x + BRICK_W && ball.y + BALL_R > b.y && ball.y - BALL_R < b.y + BRICK_H) {
        ball.x = px;
        ball.y = py;
        hitBrick(k, ball, b, px, py);
        return;
      }
    }

    if (ball.y > H + 8) { ball.dead = true; return; }
  }
}

function update(dt, k) {
  const inp = k.input;
  s.t += dt;

  for (const b of s.bricks) b.flash = Math.max(0, b.flash - dt);

  const ptr = inp.pointer();
  if (s.state === 'title' || s.state === 'over') {
    if (inp.pressed('a') || ptr.released) newGame(k);
    return;
  }

  if (s.state === 'clear') {
    s.clearTimer += dt;
    if (s.clearTimer > 1.6) loadLevel(s.level + 1);
    return;
  }

  // timers and paddle
  s.squash = Math.max(0, (s.squash || 0) - dt);
  s.wideTimer = Math.max(0, s.wideTimer - dt);
  const wasSlow = s.slowTimer > 0;
  s.slowTimer = Math.max(0, s.slowTimer - dt);
  if (wasSlow && s.slowTimer === 0) s.balls.forEach((b) => { if (!b.stuck) setSpeed(b); });
  const targetW = s.wideTimer > 0 ? WIDE_W : PADDLE_W;
  s.paddle.w += (targetW - s.paddle.w) * Math.min(1, dt * 10);
  const speed = inp.held('b') ? 340 : 220;
  // a finger held on the game screen pulls the paddle under it
  const pull = ptr.down && !inp.dir().x ? Math.max(-1, Math.min(1, (ptr.x - s.paddle.x) / 12)) : inp.dir().x;
  s.paddle.x += pull * speed * dt;
  s.paddle.x = Math.max(s.paddle.w / 2, Math.min(W - s.paddle.w / 2, s.paddle.x));

  // serve: the ball rides the paddle until A
  if (s.state === 'serve') {
    const b = s.balls[0];
    b.x = s.paddle.x;
    b.y = PADDLE_Y - BALL_R - 0.5;
    s.serveTimer += dt;
    if (inp.pressed('a') || ptr.released) {
      launch(b, Math.random() * 0.6 - 0.3);
      s.state = 'play';
      k.sound.tone({ freq: 520, dur: 0.05, vol: 0.12 });
    }
    return;
  }

  // play
  for (const ball of s.balls) moveBall(k, ball, dt);
  s.balls = s.balls.filter((b) => !b.dead);

  for (const d of s.drops) {
    d.y += 45 * dt;
    if (d.y + 3 >= PADDLE_Y && d.y - 3 <= PADDLE_Y + PADDLE_H && Math.abs(d.x - s.paddle.x) <= s.paddle.w / 2 + 7) {
      d.caught = true;
      applyPower(k, d.type);
    }
  }
  s.drops = s.drops.filter((d) => !d.caught && d.y < H + 8);

  if (!s.bricks.length) {
    s.state = 'clear';
    s.clearTimer = 0;
    s.score += 100 * (s.level + 1);
    k.sound.play('clear');
    k.shake(2);
    k.achieve?.('clear');
    if (s.level + 2 >= 5) k.achieve?.('l5');
    return;
  }

  if (!s.balls.length) {
    s.lives--;
    s.chain = 0;
    k.shake(4);
    k.sound.tone({ freq: 300, to: 80, dur: 0.4, type: 'sawtooth', vol: 0.12 });
    s.wideTimer = 0;
    s.slowTimer = 0;
    s.drops = [];
    if (s.lives <= 0) {
      s.state = 'over';
      s.result = k.scores.submit(s.score, { level: s.level + 1 });
      k.save.clear();
    } else serve();
  }
}

// ---------------------------------------------------------------- drawing

// Gradients are made once per canvas, not every frame.
let grads = null;
function gradients(ctx) {
  if (grads?.ctx === ctx) return grads;
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0f1420');
  bg.addColorStop(1, '#090b10');
  const paddle = (a, b) => {
    const g = ctx.createLinearGradient(0, PADDLE_Y, 0, PADDLE_Y + PADDLE_H);
    g.addColorStop(0, a); g.addColorStop(1, b);
    return g;
  };
  grads = { ctx, bg, normal: paddle('#e6e9ef', '#8a93a8'), wide: paddle('#8fc3ff', '#3fa7ff') };
  return grads;
}
const HEARTS = ['', '♥', '♥♥', '♥♥♥', '♥♥♥♥', '♥♥♥♥♥', '♥♥♥♥♥♥', '♥♥♥♥♥♥♥', '♥♥♥♥♥♥♥♥', '♥♥♥♥♥♥♥♥♥'];

function draw(ctx, k) {
  const gr = gradients(ctx);
  ctx.fillStyle = gr.bg;
  ctx.fillRect(0, 0, W, H);

  // HUD, just below the status bar
  k.ui.hud(ctx, { left: `SCORE ${s.score}`, center: `LEVEL ${s.level + 1}`, right: [HEARTS[Math.max(0, Math.min(9, s.lives))], '#ff5d73'], size: 9, margin: 6 });

  // bricks
  for (const b of s.bricks) {
    ctx.fillStyle = b.flash > 0 ? '#ffffff' : COLORS[b.type];
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, BRICK_W, BRICK_H, 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff30';
    ctx.fillRect(b.x + 2, b.y + 1, BRICK_W - 4, 2);
    if (b.type === 'H' && b.hits === 1) {
      ctx.strokeStyle = '#2a2e3a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(b.x + 6, b.y);
      ctx.lineTo(b.x + 10, b.y + 4);
      ctx.lineTo(b.x + 8, b.y + BRICK_H);
      ctx.moveTo(b.x + 10, b.y + 4);
      ctx.lineTo(b.x + 16, b.y + 3);
      ctx.stroke();
    }
  }

  // power-up capsules
  for (const d of s.drops) {
    const p = POWERS[d.type];
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.roundRect(d.x - 7, d.y - 3.5, 14, 7, 3.5);
    ctx.fill();
    ctx.fillStyle = '#0a0d12';
    ctx.font = 'bold 7px ui-rounded, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.label, d.x, d.y + 0.5);
  }

  // paddle
  if (s.state !== 'title') {
    // the paddle squashes a little as the ball leaves it
    const sq = s.squash > 0 ? s.squash / 0.12 : 0;
    const pw = s.paddle.w + sq * 4, ph = PADDLE_H - sq * 1.5;
    ctx.fillStyle = s.wideTimer > 0 ? gr.wide : gr.normal;
    ctx.beginPath();
    ctx.roundRect(s.paddle.x - pw / 2, PADDLE_Y + (PADDLE_H - ph), pw, ph, 2.5);
    ctx.fill();
  }

  // balls
  for (const b of s.balls) {
    ctx.fillStyle = s.slowTimer > 0 ? '#ffd34d' : '#ffffff';
    ctx.beginPath();
    ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
    ctx.fill();
  }

  // messages
  if (s.state === 'title') {
    k.ui.panel(ctx, { title: 'BREAKOUT', color: '#ff9f43', lines: [`BEST ${k.scores.best}`, ['PRESS A OR TAP TO START', '#e6e9ef', true], ['HOLD B TO MOVE FASTER', '#5d6578']] });
  } else if (s.state === 'serve' && s.serveTimer < 2.5) {
    k.ui.text(ctx, 'PRESS A OR TAP TO LAUNCH', W / 2, PADDLE_Y - 28, { size: 10, color: k.ui.blink() ? '#e6e9ef' : '#e6e9ef80' });
  } else if (s.state === 'clear') {
    k.ui.panel(ctx, { title: `LEVEL ${s.level + 1} CLEAR`, color: '#4cd47f', lines: [[`+${100 * (s.level + 1)} BONUS`, '#ffd34d']] });
  } else if (s.state === 'over') {
    const r = s.result || {};
    k.ui.panel(ctx, { title: 'GAME OVER', color: '#ff5d73', lines: [
      [`SCORE ${s.score}`, '#e6e9ef'],
      r.best ? ['NEW BEST!', '#ffd34d'] : r.rank >= 0 ? [`#${r.rank + 1} ON THE BOARD`, '#ffd34d'] : `BEST ${k.scores.best}`,
      ['PRESS A TO PLAY AGAIN', '#e6e9ef', true],
    ] });
  }
}

export default {
  title: 'Breakout',
  pad: 'dpad-ab',
  keys: { a: { label: 'Launch · start' }, b: { label: 'Fast paddle (hold)' } },   // a computer's key hint names the buttons (their keys stay the kit's)
  background: '#0a0d12',
  noticeRow: 112,      // messages in the open space, not over the level or the bricks
  saveVersion: 1,

  init(k) {
    s = { t: 0, score: 0, lives: 3, result: null };
    s.paddle = { x: W / 2, w: PADDLE_W };
    loadLevel(0);
    s.state = 'title';
  },

  // Save between lives and levels too; on load the ball goes back on the paddle.
  save() {
    if (!['serve', 'play', 'clear'].includes(s.state)) return null;
    const cleared = s.state === 'clear';
    return {
      score: s.score, lives: s.lives, level: cleared ? s.level + 1 : s.level, paddleX: s.paddle.x,
      bricks: cleared ? null : s.bricks.map((b) => [b.x, b.row, b.type, b.hits]),
    };
  },

  continue() { const d = this.save(); return d && { title: `Level ${d.level + 1}`, line: `${d.score.toLocaleString()} points` }; },

  load(d) {
    s.score = d.score;
    s.lives = d.lives;
    s.paddle = { x: d.paddleX, w: PADDLE_W };
    loadLevel(d.level);            // sets up the level and serves
    if (d.bricks) s.bricks = d.bricks.map(([x, row, type, hits]) => ({ x, row, type, hits, flash: 0, y: BRICKS_TOP + row * (BRICK_H + GAP) }));
    if (!s.bricks.length) loadLevel(d.level + 1);
  },

  update,
  draw,
};

// For automated tests only.
export const _debug = {
  get state() { return s; }, LEVELS, PADDLE_Y, W, H,
};
