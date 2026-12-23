// Snake bot: a simple player that heads for the apple and avoids walls and its own body.
// Checks: each apple is worth exactly its points and grows the snake, it speeds up, the wall ends the game, game over
// submits the score and A starts again, a save resumes, a broken save is refused, and a
// completely full field ends the game cleanly instead of hanging.
//
//   node games/snake/tests/play.mjs

import { loadGame, check, done } from '../../../tools/tests/lib/kit-stub.mjs';

function withScores(k) {
  const submitted = [];
  k.scores = { best: 0, submit: (score) => { submitted.push(score); return { rank: 0, best: true }; } };
  k.achieve = () => {};
  return submitted;
}

// One step of the bot: pick the safe direction that gets closest to the apple.
function steer(debug, ctl) {
  const s = debug.state, head = s.body[0], goal = s.bonus || s.food;
  const blocked = (x, y) => x < 0 || y < 0 || x >= debug.COLS || y >= debug.ROWS || s.body.slice(0, -1).some((b) => b.x === x && b.y === y);
  let best = null, bestD = Infinity;
  for (const [name, d] of Object.entries(debug.DIRS)) {
    if (d.x === -s.dir.x && d.y === -s.dir.y) continue;
    const x = head.x + d.x, y = head.y + d.y;
    if (blocked(x, y)) continue;
    const dist = goal ? Math.abs(goal.x - x) + Math.abs(goal.y - y) : 0;
    if (dist < bestD) { bestD = dist; best = name; }
  }
  ctl.held = new Set(best ? [best] : []);
}

// Play with the bot
{
  const { game, debug, k, ctl, tap } = await loadGame('snake');
  const submitted = withScores(k);
  game.init(k);
  check('starts on the title screen', debug.state.state === 'title');
  tap('a');
  check('A starts the game', debug.state.state === 'play');
  const slow = debug.interval();
  let frames = 0, apples = 0, golds = 0;
  const wrong = [];
  // one step of play, noting what each thing eaten did to the score and the length still to grow
  const step = () => {
    steer(debug, ctl);
    const { score, eaten, bonus } = debug.state, size = debug.state.body.length + debug.state.grow;
    game.update(1 / 60, k); frames++;
    const now = debug.state, gold = !!bonus && !now.bonus && now.body[0].x === bonus.x && now.body[0].y === bonus.y;
    const got = [now.score - score, now.body.length + now.grow - size], want = now.eaten > eaten ? [10, 1] : gold ? [50, 3] : [0, 0];
    if (now.eaten > eaten) apples++; else if (gold) golds++;
    if (String(got) !== String(want)) wrong.push(`${gold ? 'gold' : now.eaten > eaten ? 'apple' : 'nothing'}: ${got}, not ${want}`);
  };
  while (debug.state.state === 'play' && frames < 60 * 120) step();
  const s = debug.state;
  check('an apple is 10 points and one longer, a gold one 50 and three longer, nothing else counts', apples > 5 && golds > 0 && !wrong.length, `${apples} apples, ${golds} gold; ${wrong.slice(0, 3).join('; ') || 'all right'}`);
  check('the bot eats apples and scores', s.score >= 100 && s.body.length > 10, `score ${s.score}, length ${s.body.length}, eaten ${s.eaten}`);
  check('it speeds up as it eats', debug.interval() < slow, `${slow.toFixed(3)}s → ${debug.interval().toFixed(3)}s a move`);
  // play on until it dies (it eventually traps itself), then the game-over flow
  while (s.state === 'play' && frames < 60 * 600) step();
  for (let i = 0; i < 90; i++) game.update(1 / 60, k);
  check('the game ends and the score goes on the board', s.state === 'over' && submitted.length === 1 && submitted[0] === s.score, `${s.state}, submitted ${submitted}`);
  tap('a');
  check('A plays again from a fresh snake', debug.state.state === 'play' && debug.state.score === 0 && debug.state.body.length === 4);
}

// The wall ends the game
{
  const { game, debug, k, ctl, tap } = await loadGame('snake');
  withScores(k);
  game.init(k); tap('a');
  ctl.held = new Set();
  let frames = 0;
  while (debug.state.state === 'play' && frames < 60 * 20) { game.update(1 / 60, k); frames++; }
  check('running straight into the wall ends the game', debug.state.state === 'dying' && debug.state.body[0].x === debug.COLS - 1);
}

// Saves
{
  const { game, debug, k, tap } = await loadGame('snake');
  withScores(k);
  game.init(k); tap('a');
  for (let i = 0; i < 30; i++) game.update(1 / 60, k);
  const saved = JSON.parse(JSON.stringify(game.save(k)));
  const again = await loadGame('snake');
  withScores(again.k);
  again.game.init(again.k);
  again.game.load(saved, again.k);
  check('a save resumes the same snake', again.debug.state.state === 'play' && JSON.stringify(again.debug.state.body) === JSON.stringify(debug.state.body));
  let threw = false;
  try { again.game.init(again.k); again.game.load({ ...saved, body: [] }, again.k); } catch { threw = true; }
  check('a save with no snake is refused', threw);
  check('the title screen saves nothing', (game.init(k), game.save(k)) === null);
}

// A full field: the last apple has nowhere to go
{
  const { game, debug, k, tap } = await loadGame('snake');
  withScores(k);
  game.init(k); tap('a');
  const s = debug.state;
  // a snake filling every cell but one, in rows, its head next to the apple in that last cell
  const cells = [];
  for (let y = 0; y < debug.ROWS; y++) {
    const row = [];
    for (let x = 0; x < debug.COLS; x++) row.push({ x, y });
    if (y % 2) row.reverse();
    cells.push(...row);
  }
  const free = cells.splice(cells.length - 1, 1);   // the last cell of the path
  s.body = cells.reverse();                          // head at the end of the path
  s.food = free[0]; s.bonus = null; s.grow = 1;
  s.dir = debug.DIRS[free[0].x > s.body[0].x ? 'right' : 'left'];
  let frames = 0;
  while (s.state === 'play' && frames < 60) { game.update(1 / 60, k); frames++; }
  check('a full field ends the game cleanly', s.state === 'dying' && s.full === true, `${s.state}, full ${s.full}`);
}

// A tap on the game screen starts a game too
{
  const { game, debug, k, ctl } = await loadGame('snake');
  withScores(k);
  game.init(k);
  ctl.ptr = { x: 160, y: 120, down: false, pressed: false, released: true };
  game.update(1 / 60, k);
  check('a tap on the game screen starts the game', debug.state.state === 'play');
}

done();

