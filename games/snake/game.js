// Snake: steer with the d-pad, eat apples, don't hit the walls or yourself.
// A starts. START pauses (the kit's menu). Gold apples appear now and then for bonus points.
//
// The field fills the whole 320 x 225 game screen, up to the top edge; the score floats
// over it below the status bar. A game in progress is saved automatically and restored
// on the next launch.

const W = 320, H = 225;
const CELL = 10;
const COLS = W / CELL;            // 32
const ROWS = Math.floor(H / CELL); // 22
const FY = H - ROWS * CELL;       // field top, in game px

const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
const dirName = (d) => Object.keys(DIRS).find((n) => DIRS[n] === d);

let s; // all game state lives here so init() fully resets it

const taken = (x, y) => s.body.some((b) => b.x === x && b.y === y) || (s.bonus && s.bonus.x === x && s.bonus.y === y)
  || (s.food && s.food.x === x && s.food.y === y);

// A random empty cell; when the snake fills most of the field, the first empty one; null when none is left.
function freeCell() {
  for (let tries = 0; tries < 500; tries++) {
    const x = Math.floor(Math.random() * COLS), y = Math.floor(Math.random() * ROWS);
    if (!taken(x, y)) return { x, y };
  }
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (!taken(x, y)) return { x, y };
  return null;
}

// Body colours, light at the head to darker at the tail: made once per length, not every frame.
const shades = new Map();
function shade(i, n) {
  let row = shades.get(n);
  if (!row) {
    row = [];
    for (let j = 0; j < n; j++) {
      const g = 1 - (j / Math.max(1, n - 1)) * 0.45;
      row.push(`rgb(${Math.round(76 * g)}, ${Math.round(212 * g)}, ${Math.round(127 * g)})`);
    }
    shades.set(n, row);
  }
  return row[i];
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
  s.food = null;
  s.food = freeCell();
  s.deathTimer = 0;
  s.pop = 0;
  s.full = false;
}

function interval() {
  return Math.max(0.055, 0.125 - s.eaten * 0.0025);
}

function center(c) { return [c.x * CELL + CELL / 2, FY + c.y * CELL + CELL / 2]; }

function die(k, full = false) {
  s.state = 'dying';
  s.deathTimer = 0;
  s.full = full;
  k.shake(full ? 2 : 4);
  k.sound.play('die');
  s.result = k.scores.submit(s.score, { length: s.body.length });
  k.save.clear();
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
    s.pop = 0.15;
    k.fx.burst(...center(next), '#ff5d73');
    k.sound.tone({ freq: 520 + Math.min(s.eaten, 30) * 12, to: 1040, dur: 0.07, vol: 0.12 });
    s.food = null;
    s.food = freeCell();
    if (!s.food) return die(k, true);   // no room left: the field is full
    if (!s.bonus && s.eaten % 5 === 0) { const c = freeCell(); if (c) s.bonus = { ...c, ttl: 6 }; }
  } else if (s.bonus && next.x === s.bonus.x && next.y === s.bonus.y) {
    s.score += 50;
    s.grow += 3;
    s.pop = 0.25;
    k.shake(1.5);
    k.fx.burst(...center(next), '#ffd34d', { n: 24 });
    k.fx.text(...center(next), '+50', '#ffd34d');
    k.sound.play('power');
    s.bonus = null;
  }
}

let field = null;   // the checkerboard, drawn once
function drawField(g) {
  g.fillStyle = '#0f141c';
  g.fillRect(0, FY, W, H - FY);
  g.fillStyle = '#121925';
  for (let y = 0; y < ROWS; y++) for (let x = (y % 2); x < COLS; x += 2) g.fillRect(x * CELL, FY + y * CELL, CELL, CELL);
}

export default {
  title: 'Snake',
  pad: 'dpad-ab',
  keys: { a: { label: 'Start' } },   // a computer's key hint names the buttons (their keys stay the kit's)
  fourWay: true,
  background: '#0a0d12',
  saveVersion: 1,

  init(k) {
    s = { state: 'title', t: 0, result: null };
    newRound();
  },

  // Only a game being played is worth resuming.
  save() {
    if (s.state !== 'play') return null;
    return {
      body: s.body, dir: dirName(s.dir), grow: s.grow, score: s.score, eaten: s.eaten,
      food: s.food, bonus: s.bonus,
    };
  },

  continue: () => (s.state === 'play' ? { title: `Score ${s.score}` } : null),

  load(d) {
    // Anything off the board means the save is from another version: start fresh.
    const fits = (c) => !c || (c.x >= 0 && c.x < COLS && c.y >= 0 && c.y < ROWS);
    if (!Array.isArray(d.body) || !d.body.length || !d.body.every(fits) || !fits(d.food) || !fits(d.bonus) || !DIRS[d.dir]) throw new Error('save does not fit the board');
    Object.assign(s, { body: d.body, dir: DIRS[d.dir], grow: d.grow, score: d.score, eaten: d.eaten, food: d.food, bonus: d.bonus, queue: [], timer: 0, state: 'play' });
  },

  update(dt, k) {
    const inp = k.input;
    s.t += dt;

    if (s.state === 'title' || s.state === 'over') {
      if (inp.pressed('a') || inp.pointer().released) {   // A or a tap on the game screen
        newRound();
        s.result = null;
        s.state = 'play';
        k.sound.play('start');
      }
      return;
    }

    if (s.state === 'dying') {
      s.deathTimer += dt;
      if (s.deathTimer > 0.9) s.state = 'over';
      return;
    }

    // play
    for (const name of ['up', 'down', 'left', 'right']) {
      if (inp.pressed(name) && s.queue.length < 3) s.queue.push(DIRS[name]);
    }
    // Holding a direction (or a stick) keeps steering even without a fresh press.
    if (!s.queue.length) {
      for (const name of ['up', 'down', 'left', 'right']) {
        if (inp.held(name) && DIRS[name] !== s.dir) { s.queue.push(DIRS[name]); break; }
      }
    }

    if (s.bonus) {
      const was = s.bonus.ttl;
      s.bonus.ttl -= dt;
      if (was > 1.5 && s.bonus.ttl <= 1.5) k.sound.tone({ freq: 660, to: 440, dur: 0.08, type: 'triangle', vol: 0.06 });   // about to go
      if (s.bonus.ttl <= 0) s.bonus = null;
    }
    s.pop = Math.max(0, s.pop - dt);

    s.timer += dt;
    const step = interval();
    while (s.timer >= step && s.state === 'play') { s.timer -= step; tick(k); }
  },

  draw(ctx, k) {
    // field: the checkerboard is drawn once into a picture, then copied each frame
    if (!field) {
      field = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(W, H) : null;
      if (!field) drawField(ctx);
      else drawField(field.getContext('2d'));
    }
    if (field) {
      const smooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = false;   // crisp squares when scaled up to the screen
      ctx.drawImage(field, 0, 0);
      ctx.imageSmoothingEnabled = smooth;
    }

    // food
    const pulse = 1 + Math.sin(s.t * 8) * 0.08;
    const [fx, fy] = s.food ? center(s.food) : [-20, -20];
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
    for (let i = 0; i < n; i++) {
      if (s.state === 'dying' && i < dyingCut) continue;
      const b = s.body[i];
      ctx.fillStyle = s.state === 'over' ? '#3a4a3f' : s.pop > 0 && i === 0 ? '#b8ffd0' : shade(i, n);
      const inset = i === 0 ? (s.pop > 0 ? -0.5 : 0.5) : 1;
      ctx.beginPath();
      ctx.roundRect(b.x * CELL + inset, FY + b.y * CELL + inset, CELL - inset * 2, CELL - inset * 2, i === 0 ? 3 : 2);
      ctx.fill();
    }
    if (s.state !== 'over' && !(s.state === 'dying' && dyingCut > 0)) {
      const [hx, hy] = center(s.body[0]);
      const d = s.dir;
      ctx.fillStyle = '#0a0d12';
      const ex = d.y !== 0 ? 2 : 0, ey = d.x !== 0 ? 2 : 0;
      ctx.fillRect(hx + d.x * 2 - ex - 1, hy + d.y * 2 - ey - 1, 2, 2);
      ctx.fillRect(hx + d.x * 2 + ex - 1, hy + d.y * 2 + ey - 1, 2, 2);
    }

    k.ui.hud(ctx, { left: `SCORE ${s.score}`, right: `BEST ${Math.max(k.scores.best, s.score)}` });

    if (s.state === 'title') {
      k.ui.panel(ctx, { title: 'SNAKE', color: '#4cd47f', lines: [`BEST ${k.scores.best}`, ['PRESS A OR TAP TO START', '#e6e9ef', true], ['D-PAD TO STEER · GOLD APPLES +50', '#5d6578']] });
    }
    if (s.state === 'over') {
      const r = s.result || {};
      k.ui.panel(ctx, { title: s.full ? 'FIELD FULL!' : 'GAME OVER', color: s.full ? '#ffd34d' : '#4cd47f', lines: [
        [`SCORE ${s.score}  ·  LENGTH ${s.body.length}`, '#e6e9ef'],
        r.best ? ['NEW BEST!', '#ffd34d'] : r.rank >= 0 ? [`#${r.rank + 1} ON THE BOARD`, '#ffd34d'] : `BEST ${k.scores.best}`,
        ['PRESS A TO PLAY AGAIN', '#e6e9ef', true],
      ] });
    }
  },
};

// For automated tests only.
export const _debug = {
  get state() { return s; }, DIRS, COLS, ROWS, interval: () => interval(),
};
