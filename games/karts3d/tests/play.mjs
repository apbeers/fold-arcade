// Kart Rally race bot (the race logic is shared with Kart Rally 3D). You are driven by
// the same AI as the computer karts. Checks: roads never overlap, nothing goes NaN, no
// kart stalls, and you finish three laps on both tracks with the computer karts close behind.
//
//   node games/karts3d/tests/play.mjs

import { loadGame, check, done } from '../../../tools/tests/lib/kit-stub.mjs';

for (const trackNo of [0, 1]) {
  const { game, debug, k, ctl, store, tap } = await loadGame('karts3d');
  store.track = trackNo;
  game.init(k);
  const T = debug.track;
  let minGap = Infinity;
  for (let i = 0; i < T.N; i++) for (let j = i + 25; j < T.N; j++) {
    if (T.N - (j - i) < 25) continue;
    minGap = Math.min(minGap, Math.hypot(T.pts[i][0] - T.pts[j][0], T.pts[i][1] - T.pts[j][1]));
  }
  check(`${T.name}: road never runs into itself`, minGap > 68, `closest ${minGap.toFixed(0)} units, road + kerbs 68`);

  tap('a');
  let frames = 0, nan = false, maxStall = 0;
  const last = new Map(), stall = new Map();
  while (frames < 60 * 240) {
    const s = debug.state, you = s.karts[0];
    const c = debug.aiControl({ ...you, lane: 0, top: 1, baseTop: 1 });
    ctl.held = new Set(c.gas ? ['a'] : c.brake ? ['b'] : []);
    ctl.x = c.steer;
    game.update(1 / 60, k); frames++;
    for (const kt of s.karts) {
      if (!Number.isFinite(kt.x + kt.y)) nan = true;
      if (s.state === 'race' && !kt.done) {
        const n = (last.get(kt) ?? kt.prog) >= kt.prog ? (stall.get(kt) || 0) + 1 : 0;
        stall.set(kt, n); maxStall = Math.max(maxStall, n);
      }
      last.set(kt, kt.prog);
    }
    if (nan || s.state === 'results') break;
  }
  const s = debug.state;
  // Results show 2.5 s after you finish, so slower karts may still be on their last lap.
  check(`${T.name}: you finish and every kart keeps up`, !nan && s.karts[0].done && s.karts.every((kt) => kt.laps.length >= 2),
    s.karts.map((kt) => `${kt.name} ${kt.done ? kt.time.toFixed(1) + 's' : kt.laps.length + ' laps'}`).join(', '));
  check(`${T.name}: no kart stalls`, maxStall < 120, `longest stall ${maxStall} frames`);
}
done();
