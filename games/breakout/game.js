// Breakout: move the paddle with the d-pad (or a stick), A launches the ball,
// hold B to move faster, START pauses. Bricks sometimes drop power-ups:
// W wide paddle, M multiball, S slow ball, + extra life.

// The field runs to the top edge of the screen. The kit picks a height between 180
// and 240 to fit; the HUD floats just below the phone's status bar (k.insetTop).
const W = 320;
const COLS = 13, BRICK_W = 22, BRICK_H = 8, GAP = 2;
const FIELD_X = (W - (COLS * (BRICK_W + GAP) - GAP)) / 2;
const PADDLE_H = 5, PADDLE_W = 36, WIDE_W = 58;
let H = 180;
let HUDY = 7;              // HUD text line
let BRICKS_TOP = 26;
let PADDLE_Y = 168;

function fit(k) {
  H = k.height;
  PADDLE_Y = H - 12;
  // Bricks start below the HUD, but always leave at least 80 px of room under the
  // tallest layout (6 rows); on a short screen the HUD moves up under the status bar.
  BRICKS_TOP = Math.max(14, Math.min(k.insetTop + 19, PADDLE_Y - 80 - 60));
  HUDY = BRICKS_TOP - 12;
}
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
  wide: { label: 'W', color: '#3fa7ff' },
  multi: { label: 'M', color: '#4cd47f' },
  slow: { label: 'S', color: '#ffd34d' },
  life: { label: '+', color: '#ff5d73' },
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
  s.newBest = false;
  s.paddle = { x: W / 2, w: PADDLE_W };
  loadLevel(0);
  k.sound.tone({ freq: 440, to: 880, dur: 0.12, vol: 0.12 });
}

// ---------------------------------------------------------------- helpers

function burst(x, y, color, n = 10) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 20 + Math.random() * 80;
    s.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, life: 0.4 + Math.random() * 0.4, color });
  }
}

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
    k.sound.tone({ freq: 300, dur: 0.05, type: 'triangle', vol: 0.15 });
    return;
  }
  const row = b.row;
  s.bricks.splice(s.bricks.indexOf(b), 1);
  s.score += POINTS[b.type];
  burst(b.x + BRICK_W / 2, b.y + BRICK_H / 2, COLORS[b.type]);
  k.sound.tone({ freq: 880 - row * 80, dur: 0.06, vol: 0.12 });
  ball.speed = Math.min(baseSpeed() + 70, ball.speed + 1.5);
  setSpeed(ball);

  if (Math.random() < 0.12) {
    const roll = Math.random();
    const type = roll < 0.1 ? 'life' : roll < 0.4 ? 'wide' : roll < 0.7 ? 'multi' : 'slow';
    s.drops.push({ x: b.x + BRICK_W / 2, y: b.y + BRICK_H / 2, type });
  }
}

function applyPower(k, type) {
  burst(s.paddle.x, PADDLE_Y, POWERS[type].color, 14);
  k.sound.tone({ freq: 660, dur: 0.06, vol: 0.12 });
  k.sound.tone({ freq: 990, dur: 0.08, vol: 0.12, delay: 0.06 });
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

    if (ball.x < BALL_R) { ball.x = BALL_R; ball.vx = Math.abs(ball.vx); k.sound.tone({ freq: 220, dur: 0.03, vol: 0.06 }); }
    if (ball.x > W - BALL_R) { ball.x = W - BALL_R; ball.vx = -Math.abs(ball.vx); k.sound.tone({ freq: 220, dur: 0.03, vol: 0.06 }); }
    if (ball.y < BALL_R) { ball.y = BALL_R; ball.vy = Math.abs(ball.vy); k.sound.tone({ freq: 220, dur: 0.03, vol: 0.06 }); }

    // paddle: where it hits sets the angle (edges send it out sharply)
    const pw = s.paddle.w;
    if (ball.vy > 0 && ball.y + BALL_R >= PADDLE_Y && py + BALL_R <= PADDLE_Y + 2 &&
        ball.x >= s.paddle.x - pw / 2 - BALL_R && ball.x <= s.paddle.x + pw / 2 + BALL_R) {
      const rel = Math.max(-1, Math.min(1, (ball.x - s.paddle.x) / (pw / 2)));
      ball.y = PADDLE_Y - BALL_R;
      launch(ball, rel * MAX_BOUNCE);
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

  for (const p of s.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt; p.life -= dt; }
  s.particles = s.particles.filter((p) => p.life > 0);
  for (const b of s.bricks) b.flash = Math.max(0, b.flash - dt);

  if (s.state === 'title' || s.state === 'over') {
    if (inp.pressed('a') || inp.pressed('start')) newGame(k);
    return;
  }
  if (s.state === 'paused') {
    if (inp.pressed('start') || inp.pressed('a')) s.state = s.resumeTo;
    return;
  }
  if (inp.pressed('start')) { s.resumeTo = s.state; s.state = 'paused'; return; }

  if (s.state === 'clear') {
    s.clearTimer += dt;
    if (s.clearTimer > 1.6) loadLevel(s.level + 1);
    return;
  }

  // timers and paddle
  s.wideTimer = Math.max(0, s.wideTimer - dt);
  const wasSlow = s.slowTimer > 0;
  s.slowTimer = Math.max(0, s.slowTimer - dt);
  if (wasSlow && s.slowTimer === 0) s.balls.forEach((b) => { if (!b.stuck) setSpeed(b); });
  const targetW = s.wideTimer > 0 ? WIDE_W : PADDLE_W;
  s.paddle.w += (targetW - s.paddle.w) * Math.min(1, dt * 10);
  const speed = inp.held('b') ? 340 : 220;
  s.paddle.x += inp.dir().x * speed * dt;
  s.paddle.x = Math.max(s.paddle.w / 2, Math.min(W - s.paddle.w / 2, s.paddle.x));

  // serve: the ball rides the paddle until A
  if (s.state === 'serve') {
    const b = s.balls[0];
    b.x = s.paddle.x;
    b.y = PADDLE_Y - BALL_R - 0.5;
    s.serveTimer += dt;
    if (inp.pressed('a')) {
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
    [0, 0.08, 0.16, 0.24].forEach((delay, i) => k.sound.tone({ freq: 523 * Math.pow(1.26, i), dur: 0.12, vol: 0.12, delay }));
    return;
  }

  if (!s.balls.length) {
    s.lives--;
    k.shake(4);
    k.sound.tone({ freq: 300, to: 80, dur: 0.4, type: 'sawtooth', vol: 0.12 });
    s.wideTimer = 0;
    s.slowTimer = 0;
    s.drops = [];
    if (s.lives <= 0) {
      s.state = 'over';
      if (s.score > s.best) { s.best = s.score; s.newBest = true; k.store.set('best', s.best); }
    } else serve();
  }
}

// ---------------------------------------------------------------- drawing

function draw(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0f1420');
  g.addColorStop(1, '#090b10');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // HUD, just below the status bar
  ctx.font = 'bold 9px ui-rounded, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e6e9ef';
  ctx.fillText(`SCORE ${s.score}`, 6, HUDY);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8a93a8';
  ctx.fillText(`LEVEL ${s.level + 1}`, W / 2, HUDY);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ff5d73';
  ctx.fillText('♥'.repeat(Math.max(0, s.lives)), W - 6, HUDY);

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
    const pw = s.paddle.w;
    const pg = ctx.createLinearGradient(0, PADDLE_Y, 0, PADDLE_Y + PADDLE_H);
    pg.addColorStop(0, s.wideTimer > 0 ? '#8fc3ff' : '#e6e9ef');
    pg.addColorStop(1, s.wideTimer > 0 ? '#3fa7ff' : '#8a93a8');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.roundRect(s.paddle.x - pw / 2, PADDLE_Y, pw, PADDLE_H, 2.5);
    ctx.fill();
  }

  // balls
  for (const b of s.balls) {
    ctx.fillStyle = s.slowTimer > 0 ? '#ffd34d' : '#ffffff';
    ctx.beginPath();
    ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
    ctx.fill();
  }

  // particles
  for (const p of s.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
  }
  ctx.globalAlpha = 1;

  // messages
  const blink = Math.floor(s.t * 2) % 2 === 0;
  const panel = (title, color, lines) => {
    ctx.fillStyle = '#000000b0';
    ctx.fillRect(0, HUDY + 7, W, H - HUDY - 7);
    const mid = (HUDY + 7 + H) / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    ctx.font = 'bold 26px ui-rounded, system-ui, sans-serif';
    ctx.fillText(title, W / 2, mid - 26);
    ctx.font = 'bold 10px ui-rounded, system-ui, sans-serif';
    lines.forEach(([text, c, flash], i) => {
      if (flash && !blink) return;
      ctx.fillStyle = c;
      ctx.fillText(text, W / 2, mid + 4 + i * 16);
    });
  };
  if (s.state === 'title') {
    panel('BREAKOUT', '#ff9f43', [[`BEST ${s.best}`, '#8a93a8'], ['PRESS A TO START', '#e6e9ef', true], ['HOLD B TO MOVE FASTER', '#5d6578']]);
  } else if (s.state === 'serve' && s.serveTimer < 2.5) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 10px ui-rounded, system-ui, sans-serif';
    ctx.fillStyle = blink ? '#e6e9ef' : '#e6e9ef80';
    ctx.fillText('PRESS A TO LAUNCH', W / 2, PADDLE_Y - 28);
  } else if (s.state === 'paused') {
    panel('PAUSED', '#e6e9ef', [['PRESS START TO RESUME', '#e6e9ef', true]]);
  } else if (s.state === 'clear') {
    panel(`LEVEL ${s.level + 1} CLEAR`, '#4cd47f', [[`+${100 * (s.level + 1)} BONUS`, '#ffd34d']]);
  } else if (s.state === 'over') {
    panel('GAME OVER', '#ff5d73', [
      [`SCORE ${s.score}`, '#e6e9ef'],
      [s.newBest ? 'NEW BEST!' : `BEST ${s.best}`, s.newBest ? '#ffd34d' : '#8a93a8'],
      ['PRESS A TO PLAY AGAIN', '#e6e9ef', true],
    ]);
  }
}

export default {
  title: 'Breakout',
  pad: 'dpad-ab',
  width: W,
  height: 180,
  maxHeight: 240,
  background: '#0a0d12',

  init(k) {
    fit(k);
    s = { best: k.store.get('best', 0), t: 0, particles: [], score: 0, lives: 3, newBest: false };
    s.paddle = { x: W / 2, w: PADDLE_W };
    loadLevel(0);
    s.state = 'title';
  },

  // The screen changed shape: move the bricks and paddle row, keep the game going.
  resize(k) {
    fit(k);
    for (const b of s.bricks) b.y = BRICKS_TOP + b.row * (BRICK_H + GAP);
    for (const b of s.balls) {
      if (b.stuck) b.y = PADDLE_Y - BALL_R - 0.5;
      else b.y = Math.min(b.y, PADDLE_Y - 20);
    }
  },

  update,
  draw: (ctx) => draw(ctx),
};
