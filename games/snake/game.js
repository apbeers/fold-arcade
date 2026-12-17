// Snake: steer with the d-pad, eat apples, don't hit the walls or yourself.
// A = start / restart, START = pause. Gold apples appear now and then for bonus points.

// The field fills the whole game screen, up to the top edge. The kit picks a height
// between 180 and 240 to fit the screen; ROWS follows it. The score floats on top of
// the field, just below the phone's status bar (k.insetTop).
const W = 320;
const CELL = 10;
const COLS = W / CELL;            // 32
let H = 180;
let ROWS = 18;
let FY = 0;                       // field top, in game px
let HUDY = 10;                    // score line

function fit(k) {
  H = k.height;
  ROWS = Math.floor(H / CELL);
  FY = H - ROWS * CELL;
  HUDY = Math.max(FY, k.insetTop) + 9;
}

const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

let s; // all game state lives here so init() fully resets it

function freeCell() {
  for (let tries = 0; tries < 500; tries++) {
    const c = { x: Math.floor(Math.random() * COLS), y: Math.floor(Math.random() * ROWS) };
    if (!s.body.some((b) => b.x === c.x && b.y === c.y) && !(s.bonus && s.bonus.x === c.x && s.bonus.y === c.y)) return c;
  }
  return { x: 0, y: 0 };
}

function newRound() {
  const y = Math.floor(ROWS / 2);
  s.body = [{ x: 8, y }, { x: 7, y }, { x: 6, y }, { x: 5, y }];
  s.dir = DIRS.right;
  s.queue = [];
  s.grow = 0;
  s.score = 0;
  s.eaten = 0;
  s.timer = 0;
  s.bonus = null;
  s.food = freeCell();
  s.particles = [];
  s.deathTimer = 0;
}

function interval() {
  return Math.max(0.055, 0.125 - s.eaten * 0.0025);
}

function burst(cx, cy, color, n = 12) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 30 + Math.random() * 70;
    s.particles.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + Math.random() * 0.3, color });
  }
}

function center(c) { return [c.x * CELL + CELL / 2, FY + c.y * CELL + CELL / 2]; }

function die(k) {
  s.state = 'dying';
  s.deathTimer = 0;
  k.shake(4);
  k.sound.noise({ dur: 0.4, vol: 0.25 });
  k.sound.tone({ freq: 220, to: 55, dur: 0.5, type: 'sawtooth', vol: 0.12 });
  if (s.score > s.best) { s.best = s.score; s.newBest = true; k.store.set('best', s.best); }
}

function tick(k) {
  // Apply one queued turn per move; ignore reversing into yourself.
  while (s.queue.length) {
    const d = s.queue.shift();
    if (d.x !== -s.dir.x || d.y !== -s.dir.y) { if (d !== s.dir) { s.dir = d; break; } }
  }
  const head = s.body[0];
  const next = { x: head.x + s.dir.x, y: head.y + s.dir.y };

  if (next.x < 0 || next.y < 0 || next.x >= COLS || next.y >= ROWS) return die(k);
  // The tail moves out of the way this tick unless we're growing.
  const bodyToCheck = s.grow > 0 ? s.body : s.body.slice(0, -1);
  if (bodyToCheck.some((b) => b.x === next.x && b.y === next.y)) return die(k);

  s.body.unshift(next);
  if (s.grow > 0) s.grow--; else s.body.pop();

  if (next.x === s.food.x && next.y === s.food.y) {
    s.score += 10;
    s.eaten++;
    s.grow += 1;
    burst(...center(next), '#ff5d73');
    k.sound.tone({ freq: 520 + Math.min(s.eaten, 30) * 12, to: 1040, dur: 0.07, vol: 0.12 });
    s.food = freeCell();
    if (!s.bonus && s.eaten % 5 === 0) s.bonus = { ...freeCell(), ttl: 6 };
  } else if (s.bonus && next.x === s.bonus.x && next.y === s.bonus.y) {
    s.score += 50;
    s.grow += 3;
    burst(...center(next), '#ffd34d', 24);
    k.sound.tone({ freq: 660, dur: 0.06, vol: 0.12 });
    k.sound.tone({ freq: 990, dur: 0.06, vol: 0.12, delay: 0.06 });
    k.sound.tone({ freq: 1320, dur: 0.1, vol: 0.12, delay: 0.12 });
    s.bonus = null;
  }
}

export default {
  title: 'Snake',
  pad: 'dpad-ab',
  fourWay: true,
  width: W,
  height: 180,
  maxHeight: 240,
  background: '#0a0d12',

  init(k) {
    fit(k);
    s = { state: 'title', best: k.store.get('best', 0), newBest: false, t: 0 };
    newRound();
  },

  // The screen changed shape (fold, rotate). Keep the game if it still fits.
  resize(k) {
    fit(k);
    const out = (c) => c && c.y >= ROWS;
    if (s.body.some(out) || out(s.food) || out(s.bonus)) {
      const keep = s.state;
      newRound();
      if (keep !== 'title') s.state = 'title';
    }
  },

  update(dt, k) {
    const inp = k.input;
    s.t += dt;

    for (const p of s.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; p.life -= dt; }
    s.particles = s.particles.filter((p) => p.life > 0);

    if (s.state === 'title' || s.state === 'over') {
      if (inp.pressed('a') || inp.pressed('start')) {
        newRound();
        s.newBest = false;
        s.state = 'play';
        k.sound.tone({ freq: 440, to: 880, dur: 0.12, vol: 0.12 });
      }
      return;
    }

    if (s.state === 'paused') {
      if (inp.pressed('start') || inp.pressed('a')) s.state = 'play';
      return;
    }

    if (s.state === 'dying') {
      s.deathTimer += dt;
      if (s.deathTimer > 0.9) s.state = 'over';
      return;
    }

    // play
    if (inp.pressed('start')) { s.state = 'paused'; return; }
    for (const name of ['up', 'down', 'left', 'right']) {
      if (inp.pressed(name) && s.queue.length < 3) s.queue.push(DIRS[name]);
    }
    // Holding a direction (or a stick) keeps steering even without a fresh press.
    if (!s.queue.length) {
      for (const name of ['up', 'down', 'left', 'right']) {
        if (inp.held(name) && DIRS[name] !== s.dir) { s.queue.push(DIRS[name]); break; }
      }
    }

    if (s.bonus) { s.bonus.ttl -= dt; if (s.bonus.ttl <= 0) s.bonus = null; }

    s.timer += dt;
    const step = interval();
    while (s.timer >= step && s.state === 'play') { s.timer -= step; tick(k); }
  },

  draw(ctx, k) {
    // field
    ctx.fillStyle = '#0f141c';
    ctx.fillRect(0, FY, W, H - FY);
    ctx.fillStyle = '#121925';
    for (let y = 0; y < ROWS; y++) for (let x = (y % 2); x < COLS; x += 2) ctx.fillRect(x * CELL, FY + y * CELL, CELL, CELL);

    // food
    const pulse = 1 + Math.sin(s.t * 8) * 0.08;
    const [fx, fy] = center(s.food);
    ctx.fillStyle = '#ff5d73';
    ctx.beginPath(); ctx.arc(fx, fy, 4 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7ddc6b';
    ctx.fillRect(fx, fy - 6, 2, 3);
    if (s.bonus && (s.bonus.ttl > 1.5 || Math.floor(s.t * 10) % 2)) {
      const [bx, by] = center(s.bonus);
      ctx.fillStyle = '#ffd34d';
      ctx.beginPath(); ctx.arc(bx, by, 4.5 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff6';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // snake (fades segment by segment while dying)
    const dyingCut = s.state === 'dying' ? Math.floor(s.deathTimer * 30) : 0;
    const n = s.body.length;
    s.body.forEach((b, i) => {
      if (s.state === 'dying' && i < dyingCut) return;
      const g = 1 - (i / Math.max(1, n - 1)) * 0.45;
      ctx.fillStyle = s.state === 'over' ? '#3a4a3f' : `rgb(${Math.round(76 * g)}, ${Math.round(212 * g)}, ${Math.round(127 * g)})`;
      const inset = i === 0 ? 0.5 : 1;
      ctx.beginPath();
      ctx.roundRect(b.x * CELL + inset, FY + b.y * CELL + inset, CELL - inset * 2, CELL - inset * 2, i === 0 ? 3 : 2);
      ctx.fill();
    });
    if (s.state !== 'over' && !(s.state === 'dying' && dyingCut > 0)) {
      const [hx, hy] = center(s.body[0]);
      const d = s.dir;
      ctx.fillStyle = '#0a0d12';
      const ex = d.y !== 0 ? 2 : 0, ey = d.x !== 0 ? 2 : 0;
      ctx.fillRect(hx + d.x * 2 - ex - 1, hy + d.y * 2 - ey - 1, 2, 2);
      ctx.fillRect(hx + d.x * 2 + ex - 1, hy + d.y * 2 + ey - 1, 2, 2);
    }

    // particles
    for (const p of s.particles) {
      ctx.globalAlpha = Math.max(0, p.life * 2);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
    }
    ctx.globalAlpha = 1;

    // HUD, floating over the field below the status bar
    ctx.font = 'bold 11px ui-rounded, system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 3;
    ctx.fillStyle = '#e6e9ef';
    ctx.textAlign = 'left';
    ctx.fillText(`SCORE ${s.score}`, 8, HUDY);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#8a93a8';
    ctx.fillText(`BEST ${Math.max(s.best, s.score)}`, W - 8, HUDY);
    ctx.shadowBlur = 0;

    // overlays
    const blink = Math.floor(s.t * 2) % 2 === 0;
    const panel = (title, lines) => {
      ctx.fillStyle = '#000a';
      ctx.fillRect(0, HUDY + 9, W, H - HUDY - 9);
      // Centre the panel in the space below the score line.
      const mid = (HUDY + 9 + H) / 2;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#4cd47f';
      ctx.font = 'bold 28px ui-rounded, system-ui, sans-serif';
      ctx.fillText(title, W / 2, mid - 28);
      ctx.font = 'bold 11px ui-rounded, system-ui, sans-serif';
      lines.forEach(([text, color, flash], i) => {
        if (flash && !blink) return;
        ctx.fillStyle = color;
        ctx.fillText(text, W / 2, mid + 4 + i * 18);
      });
    };
    if (s.state === 'title') panel('SNAKE', [[`BEST ${s.best}`, '#8a93a8'], ['PRESS A TO START', '#e6e9ef', true]]);
    if (s.state === 'paused') panel('PAUSED', [['PRESS START TO RESUME', '#e6e9ef', true]]);
    if (s.state === 'over') {
      panel('GAME OVER', [
        [`SCORE ${s.score}`, '#e6e9ef'],
        [s.newBest ? 'NEW BEST!' : `BEST ${s.best}`, s.newBest ? '#ffd34d' : '#8a93a8'],
        ['PRESS A TO PLAY AGAIN', '#e6e9ef', true],
      ]);
    }
  },
};
