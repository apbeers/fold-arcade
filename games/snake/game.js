// Snake: steer with the d-pad, eat apples, don't hit the walls or yourself.
// A starts. START pauses (the kit's menu). Gold apples appear now and then for bonus points.
//
// The field fills the whole game screen, up to the top edge. The kit picks a height
// between 180 and 480 to fit the screen; ROWS follows it. A game in progress is saved
// automatically and restored on the next launch.

const W = 320;
const CELL = 10;
const COLS = W / CELL;            // 32
let H = 180;
let ROWS = 18;
let FY = 0;                       // field top, in game px

function fit(k) {
  H = k.height;
  ROWS = Math.floor(H / CELL);
  FY = H - ROWS * CELL;
}

const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
const dirName = (d) => Object.keys(DIRS).find((n) => DIRS[n] === d);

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
  s.deathTimer = 0;
}

function interval() {
  return Math.max(0.055, 0.125 - s.eaten * 0.0025);
}

function center(c) { return [c.x * CELL + CELL / 2, FY + c.y * CELL + CELL / 2]; }

function die(k) {
  s.state = 'dying';
  s.deathTimer = 0;
  k.shake(4);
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
    k.fx.burst(...center(next), '#ff5d73');
    k.sound.tone({ freq: 520 + Math.min(s.eaten, 30) * 12, to: 1040, dur: 0.07, vol: 0.12 });
    s.food = freeCell();
    if (!s.bonus && s.eaten % 5 === 0) s.bonus = { ...freeCell(), ttl: 6 };
  } else if (s.bonus && next.x === s.bonus.x && next.y === s.bonus.y) {
    s.score += 50;
    s.grow += 3;
    k.fx.burst(...center(next), '#ffd34d', { n: 24 });
    k.fx.text(...center(next), '+50', '#ffd34d');
    k.sound.play('power');
    s.bonus = null;
  }
}

export default {
  title: 'Snake',
  pad: 'dpad-ab',
  fourWay: true,
  width: W,
  height: 180,
  maxHeight: 480,
  background: '#0a0d12',
  saveVersion: 1,

  init(k) {
    fit(k);
    s = { state: 'title', t: 0, result: null };
    newRound();
  },

  // The screen changed shape (fold, rotate). Keep the game if it still fits.
  resize(k) {
    fit(k);
    const out = (c) => c && c.y >= ROWS;
    if (s.body.some(out) || out(s.food) || out(s.bonus)) {
      newRound();
      s.state = 'title';
      k.save.clear();
    }
  },

  // Only a game being played is worth resuming.
  save() {
    if (s.state !== 'play') return null;
    return {
      body: s.body, dir: dirName(s.dir), grow: s.grow, score: s.score, eaten: s.eaten,
      food: s.food, bonus: s.bonus,
    };
  },

  load(d) {
    // Saved on a taller screen? Only keep it if everything still fits.
    const fits = (c) => !c || (c.x >= 0 && c.x < COLS && c.y >= 0 && c.y < ROWS);
    if (!d.body.every(fits) || !fits(d.food) || !fits(d.bonus) || !DIRS[d.dir]) throw new Error('save does not fit this screen');
    Object.assign(s, { body: d.body, dir: DIRS[d.dir], grow: d.grow, score: d.score, eaten: d.eaten, food: d.food, bonus: d.bonus, queue: [], timer: 0, state: 'play' });
  },

  update(dt, k) {
    const inp = k.input;
    s.t += dt;

    if (s.state === 'title' || s.state === 'over') {
      if (inp.pressed('a')) {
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

    k.ui.hud(ctx, { left: `SCORE ${s.score}`, right: `BEST ${Math.max(k.scores.best, s.score)}` });

    if (s.state === 'title') {
      k.ui.panel(ctx, { title: 'SNAKE', color: '#4cd47f', lines: [`BEST ${k.scores.best}`, ['PRESS A TO START', '#e6e9ef', true]] });
    }
    if (s.state === 'over') {
      const r = s.result || {};
      k.ui.panel(ctx, { title: 'GAME OVER', color: '#4cd47f', lines: [
        [`SCORE ${s.score}`, '#e6e9ef'],
        r.best ? ['NEW BEST!', '#ffd34d'] : r.rank >= 0 ? [`#${r.rank + 1} ON THE BOARD`, '#ffd34d'] : `BEST ${k.scores.best}`,
        ['PRESS A TO PLAY AGAIN', '#e6e9ef', true],
      ] });
    }
  },
};
