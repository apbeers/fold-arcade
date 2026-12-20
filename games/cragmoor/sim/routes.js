// Walking routes for creatures that know where they're going (villagers going home or back to the square,
// pets going home or to where they were told to stay). They walk straight at their goal, as they always
// have; one that stops getting closer for a moment (a wall, a house's corner, a fence between) asks the
// simulation worker for a route (sim/jobs.js route: A* over the blocks, through doors, up steps) and follows
// its turning points. The answer comes a few ms later (at once in Node, so bots stay deterministic); until
// then, and when there's no way, it goes on as before and asks again later. Routes aren't saved or sent.

const STUCK = 1.5;        // seconds without getting closer before asking for a route
const RETRY = 8;          // seconds before asking again after no route (or one it couldn't follow)
const MOVED = 3;          // a goal that moved this far wants a new route
const LOST = 6;           // seconds on one leg of a route before giving it up

export function dropRoute(m) { m.route = null; m.routeBest = null; m.routeT = 0; }

// The way to steer toward `goal` ({ x, z, y?, near }) gd away: [dx, dz] along a route, or null for straight on.
export function routeStep(world, m, goal, gd, dt) {
  if (!world?.sim) return null;
  const g = m.routeGoal;
  if (!g || Math.hypot(g[0] - goal.x, g[1] - goal.z) > MOVED) { m.routeGoal = [goal.x, goal.z]; dropRoute(m); }
  const r = m.route;
  if (r) {
    let w = r.pts[r.i];
    while (w && Math.hypot(w[0] - m.x, w[2] - m.z) < 0.45 && Math.abs(w[1] - m.y) < 1.2) { w = r.pts[++r.i]; r.t = 0; }
    if (!w) { dropRoute(m); return null; }
    if ((r.t += dt) > LOST) { dropRoute(m); m.routeNo = RETRY; return null; }
    const dx = w[0] - m.x, dz = w[2] - m.z, d = Math.hypot(dx, dz) || 1;
    return [dx / d, dz / d];
  }
  if (m.routeNo > 0) { m.routeNo -= dt; return null; }
  if (m.routeAsk) return null;
  if (m.routeBest == null || gd < m.routeBest - 0.25) { m.routeBest = gd; m.routeT = 0; return null; }
  if ((m.routeT += dt) < STUCK) return null;
  m.routeAsk = true; m.routeT = 0; m.routeBest = null;
  const to = [goal.x, goal.y ?? null, goal.z];
  world.sim.run('route', { from: [m.x, m.y + 0.1, m.z], to, near: Math.max(0.6, goal.near) }, (pts) => {
    m.routeAsk = false;
    if (pts?.length) { m.route = { pts, i: 0, t: 0 }; m.routes = (m.routes || 0) + 1; } else m.routeNo = RETRY;
  });
  return null;
}
