// Breakout bot: the paddle follows the ball. Checks: it clears levels (the Clean Sweep and
// level achievements), bricks score and combos pay, the ball never escapes the field or
// goes nearly flat, a missed ball costs a life, game over submits the score, and saves resume
// the level with the ball on the paddle.
//
//   node games/breakout/tests/play.mjs

import { loadGame, check, done } from '../../../tools/tests/lib/kit-stub.mjs';

function hooks(k) {
  const got = new Set(), submitted = [];
  k.scores = { best: 0, submit: (score) => { submitted.push(score); return { rank: 0, best: true }; } };
  k.achieve = (id) => got.add(id);
  return { got, submitted };
}

// Move the paddle under the lowest ball that is coming down (or the nearest one).
function follow(debug, ctl) {
  const s = debug.state;
  let target = null;
  for (const b of s.balls) if (!target || (b.vy > 0 && b.y > target.y) || target.vy <= 0) target = b;
  const x = target ? target.x + ((s.t * 7) % 1 - 0.5) * s.paddle.w * 0.6 : debug.W / 2;   // hit with different parts of the paddle
  const dx = x - s.paddle.x;
  ctl.x = Math.abs(dx) < 2 ? 0 : Math.sign(dx);
  ctl.held = new Set(Math.abs(dx) > 30 ? ['b'] : []);
}

{
  const { game, debug, k, ctl, tap } = await loadGame('breakout');
  const { got, submitted } = hooks(k);
  game.init(k);
  check('starts on the title screen', debug.state.state === 'title');
  tap('a');
  check('A starts a game with the ball on the paddle', debug.state.state === 'serve' && debug.state.balls[0].stuck);
  let frames = 0, escaped = false, flat = false, maxChain = 0, lvl = 0;
  const startLives = debug.state.lives;
  while (frames < 60 * 60 * 8 && debug.state.level < 2) {
    const s = debug.state;
    follow(debug, ctl);
    if (s.state === 'serve') { ctl.pressed = new Set(['a']); }
    game.update(1 / 60, k); frames++;
    ctl.pressed = new Set();
    for (const b of s.balls) {
      if (b.x < 0 || b.x > debug.W || b.y < 0) escaped = true;
      if (!b.stuck && Math.abs(b.vy) < 1e-6) flat = true;
    }
    maxChain = Math.max(maxChain, s.chain || 0);
    lvl = Math.max(lvl, s.level);
    if (s.state === 'over') break;
  }
  const s = debug.state;
  check('the bot clears the first level', lvl >= 1 && got.has('clear'), `level ${s.level + 1}, score ${s.score}, ${Math.round(frames / 60)}s, lives ${s.lives}`);
  check('the ball never leaves the field through a wall or the top', !escaped);
  check('the ball never goes flat', !flat);
  check('bricks in a row make a combo', maxChain >= 5, `longest chain ${maxChain}`);

  // save mid-level and resume
  const saved = JSON.parse(JSON.stringify(game.save(k)));
  const again = await loadGame('breakout');
  hooks(again.k);
  again.game.init(again.k);
  again.game.load(saved, again.k);
  const a = again.debug.state;
  check('a save resumes the level, score and bricks, ball on the paddle', a.state === 'serve' && a.level === s.level && a.score === s.score
    && a.bricks.length === s.bricks.length && a.balls[0].stuck, `${a.state} level ${a.level} bricks ${a.bricks.length}/${s.bricks.length}`);

  // now stand still: every ball is missed until game over
  ctl.x = 0; ctl.held = new Set();
  let lostLife = false;
  const lives = s.lives;
  for (let i = 0; i < 60 * 120 && s.state !== 'over'; i++) {
    if (s.state === 'serve') {
      ctl.pressed = new Set(['a']);
      // stand far from the ball so it can't come back
      s.paddle.x = 20;
    }
    game.update(1 / 60, k);
    ctl.pressed = new Set();
    if (s.lives < lives) lostLife = true;
  }
  check('a missed ball costs a life', lostLife || startLives > s.lives);
  check('losing the last life ends the game and submits the score', s.state === 'over' && submitted.length === 1 && submitted[0] === s.score, `${s.state}, ${submitted}`);
  check('the game over screen saves nothing', game.save(k) === null);
}

// Reaching level 5 unlocks Deep Wall
{
  const { game, debug, k, tap } = await loadGame('breakout');
  const { got } = hooks(k);
  game.init(k); tap('a');
  const s = debug.state;
  s.level = 3; s.bricks = []; s.state = 'play';
  s.balls[0].stuck = false; s.balls[0].vy = -100;
  game.update(1 / 60, k);
  for (let i = 0; i < 120; i++) game.update(1 / 60, k);
  check('clearing level 4 unlocks Deep Wall and starts level 5', got.has('l5') && s.level === 4 && s.state === 'serve', `level ${s.level + 1}, ${s.state}`);
}

// By touch: a tap starts, a held finger pulls the paddle, lifting it launches
{
  const { game, debug, k, ctl } = await loadGame('breakout');
  hooks(k);
  game.init(k);
  ctl.ptr = { x: 100, y: 150, down: false, pressed: false, released: true }; game.update(1 / 60, k);
  check('touch: a tap starts a game', debug.state.state === 'serve');
  ctl.ptr = { x: 60, y: 150, down: true, pressed: false, released: false };
  for (let i = 0; i < 60; i++) game.update(1 / 60, k);
  check('touch: a held finger pulls the paddle under it', Math.abs(debug.state.paddle.x - 60) < 4 && debug.state.state === 'serve', `paddle at ${debug.state.paddle.x.toFixed(1)}`);
  ctl.ptr = { x: 60, y: 150, down: false, pressed: false, released: true }; game.update(1 / 60, k);
  check('touch: lifting the finger launches the ball', debug.state.state === 'play' && !debug.state.balls[0].stuck);
}

done();

