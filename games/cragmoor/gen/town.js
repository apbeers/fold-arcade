// Land 4: laying out a settlement of an era (eras/): a village, a town or a city, planned whole once per
// region (gen/settlements.js; sites.js caches it) and built a chunk at a time (gen/build.js).
//
// The plan, in world coordinates:
//   roads   [{ a: [x, z], b: [x, z], w, kind: 'main' | 'street' | 'lane' | 'canal' | 'causeway' }]
//   centre  { kind, name, x0, z0, x1, z1, y }          the square, forum, plaza, ... (the era's)
//   lots    [{ kind, x0, z0, x1, z1, y, door, trade, prof, color, floors, n }]   buildings, by kind:
//           house, shop, workshop, tavern, temple, hall, tower, store, bath, park, farm, pen, and the era's own
//   wall    { round, x, z, r | x0, z0, x1, z1, h, gates: [[x, z, dir]], towers: [[x, z]] } or null
//   docks   [{ x0, z0, x1, z1, y, dir, ship: { x, z, dir, len, style } | null }]
//   lamps   [[x, z]] · spots [{ kind, name, x, y, z, r }] (places a story can send you to)
// and the classic village fields the rest of the game reads (houses with prof, door and color; parts).
// Everything comes from the region's own rng, so the plan is the same on every phone.

import { rng, hash2 } from '../noise.js';
import { CHUNK, SEA, HEIGHT, DIRS } from '../defs.js';
import { col } from '../sites.js';
import { TRADES } from '../eras/trades.js';
import { groundOf } from '../eras/common.js';

const SIZES = { village: [18, 26], town: [32, 42], city: [46, 60] };
const dirOf = (dx, dz) => (Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? 1 : 3) : dz > 0 ? 2 : 0);

export function planSettlement(seed, key, x, z, here, E, size, G, salt) {
  const r = rng((seed ^ Math.imul(x, 7919) ^ Math.imul(z, 104729) ^ salt) | 0);
  const [lo, hi] = SIZES[size];
  let R = Math.round(Math.min(60, (lo + r() * (hi - lo)) * (size === 'village' ? 1 : G.citySize)));
  // huge and colossal towns and cities (citySize over 2, only in recipes that ask: worlds made before keep theirs)
  const mega = size !== 'village' && G.citySize > 2;
  if (mega) R = Math.round(Math.min(size === 'city' ? 110 : 80, (size === 'city' ? 60 : 50) + (G.citySize - 2) * (size === 'city' ? 25 : 15)));
  const grow = mega ? (R / 60) ** 2 : 1;          // (more streets and lots for the ground)
  const style = E.plan || 'organic';
  // an occupancy grid round the middle: 0 free, 1 road, 2 building, 3 centre, 4 wall
  const M = R + 14, N = M * 2 + 1, occ = new Uint8Array(N * N);
  const gi = (X, Z) => { const i = X - x + M, j = Z - z + M; return i < 0 || j < 0 || i >= N || j >= N ? -1 : i + j * N; };
  const mark = (x0, z0, x1, z1, v) => { for (let X = x0; X <= x1; X++) for (let Z = z0; Z <= z1; Z++) { const i = gi(X, Z); if (i >= 0 && (v > occ[i] || v === 0)) occ[i] = v; } };
  const freeBox = (x0, z0, x1, z1) => { for (let X = x0; X <= x1; X++) for (let Z = z0; Z <= z1; Z++) { const i = gi(X, Z); if (i < 0 || occ[i]) return false; } return true; };
  const round = style === 'radial' || style === 'organic' || style === 'terraced';
  const within = (X, Z, pad = 0) => (round ? Math.hypot(X - x, Z - z) <= R - pad : Math.max(Math.abs(X - x), Math.abs(Z - z)) <= R - pad);
  const roads = [], lots = [], lamps = [], spots = [];
  const wide = size === 'city' ? 5 : size === 'town' ? 4 : 3;
  const addRoad = (a, b, w, kind) => {
    roads.push({ a, b, w, kind });
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])), h = w >> 1;
    for (let t = 0; t <= n; t++) { const X = Math.round(a[0] + (b[0] - a[0]) * t / n), Z = Math.round(a[1] + (b[1] - a[1]) * t / n); mark(X - h, Z - h, X + h, Z + h, 1); }
  };
  // ---- the centre
  const cs = size === 'city' ? 8 + Math.floor(r() * 3) : size === 'town' ? 6 + Math.floor(r() * 2) : 3 + Math.floor(r() * 2);
  const centre = { kind: E.centre?.kind || 'square', name: E.centre?.name || 'Square', x0: x - cs, z0: z - cs, x1: x + cs, z1: z + cs, y: here.h, feature: E.centre?.feature || 'well' };
  // ---- roads, in the era's way of laying out a town
  const spokes = [], later = [];
  if (style === 'grid' || style === 'canal') {
    const sp = size === 'village' ? 99 : 14 + Math.floor(r() * 5);
    addRoad([x - R, z], [x + R, z], wide, 'main'); addRoad([x, z - R], [x, z + R], wide, 'main');
    spokes.push([1, 0], [-1, 0], [0, 1], [0, -1]);
    // (the cross streets come after the big civic buildings have their ground: see below)
    for (let o = sp; o < R - 6; o += sp) for (const s of [-1, 1]) {
      const canal = style === 'canal' && (o / sp) % 2 === 1;
      later.push([[x - R + 4, z + o * s], [x + R - 4, z + o * s], canal ? 5 : 3, canal ? 'canal' : 'street']);
      later.push([[x + o * s, z - R + 4], [x + o * s, z + R - 4], 3, 'street']);
    }
  } else if (style === 'radial') {
    // a cross of main streets to the gates, a ring street round the middle, short streets out from the ring
    addRoad([x - R, z], [x + R, z], wide, 'main'); addRoad([x, z - R], [x, z + R], wide, 'main');
    spokes.push([1, 0], [-1, 0], [0, 1], [0, -1]);
    const rr = Math.round(R * (size === 'village' ? 0.7 : 0.55));
    addRoad([x - rr, z - rr], [x + rr, z - rr], 3, 'street'); addRoad([x + rr, z - rr], [x + rr, z + rr], 3, 'street');
    addRoad([x + rr, z + rr], [x - rr, z + rr], 3, 'street'); addRoad([x - rr, z + rr], [x - rr, z - rr], 3, 'street');
    if (mega) { const r2 = Math.round(R * 0.85); addRoad([x - r2, z - r2], [x + r2, z - r2], 3, 'street'); addRoad([x + r2, z - r2], [x + r2, z + r2], 3, 'street'); addRoad([x + r2, z + r2], [x - r2, z + r2], 3, 'street'); addRoad([x - r2, z + r2], [x - r2, z - r2], 3, 'street'); }
    if (size !== 'village') for (const [ax, az, ox, oz] of [[1, 0, 0, 1], [-1, 0, 0, -1], [0, 1, -1, 0], [0, -1, 1, 0]]) {
      const o = Math.round(rr * (0.4 + r() * 0.3));
      addRoad([x + ax * rr + ox * o, z + az * rr + oz * o], [x + ax * (R - 3) + ox * o, z + az * (R - 3) + oz * o], 3, 'lane');
    }
  } else {
    // organic and terraced: a main street along one axis with a jog in it, side streets off it (each with
    // its own jog), and back lanes: crooked, but square to the blocks the houses are made of
    const ax = r() < 0.5, A = (u, v) => (ax ? [x + u, z + v] : [x + v, z + u]);
    const jog = Math.round((r() - 0.5) * 8), jt = Math.round((r() - 0.5) * R * 0.6);
    addRoad(A(-R, 0), A(jt, 0), wide, 'main'); addRoad(A(jt, 0), A(jt, jog), wide, 'main'); addRoad(A(jt, jog), A(R, jog), wide, 'main');
    spokes.push(ax ? [1, 0] : [0, 1], ax ? [-1, 0] : [0, -1]);
    const nb = Math.round((size === 'city' ? 7 : size === 'town' ? 5 : 2) * Math.sqrt(grow));
    const used = [];
    for (let i = 0; i < nb; i++) {
      let u = Math.round((r() * 2 - 1) * R * 0.75);
      if (used.some((q) => Math.abs(q - u) < 9)) continue;
      used.push(u);
      const side = r() < 0.5 ? 1 : -1, v0 = u > jt ? jog : 0, len = Math.round(R * (0.45 + r() * 0.5)), j2 = Math.round((r() - 0.5) * 6), mid = Math.round(len * (0.4 + r() * 0.3));
      const kind = i < 2 && size !== 'village' ? 'street' : 'lane', wv = kind === 'street' ? 3 : 3;
      addRoad(A(u, v0), A(u, v0 + side * mid), wv, kind); addRoad(A(u, v0 + side * mid), A(u + j2, v0 + side * mid), wv, kind); addRoad(A(u + j2, v0 + side * mid), A(u + j2, v0 + side * len), wv, kind);
      if (i < 2) spokes.push(ax ? [0, side] : [side, 0]);
    }
    // a back lane parallel to the main street in towns and cities, joining the side streets
    if (size !== 'village') for (const side of [-1, 1]) {
      const v = side * Math.round(R * (0.35 + r() * 0.15)), u0 = -Math.round(R * 0.6), u1 = Math.round(R * 0.6);
      addRoad(A(u0, v), A(u1, v), 3, 'lane');
      // joined to the main street at its far end, whether or not a side street crosses it
      const ue = r() < 0.5 ? u0 : u1;
      addRoad(A(ue, ue > jt ? jog : 0), A(ue, v), 3, 'lane');
    }
  }
  mark(centre.x0, centre.z0, centre.x1, centre.z1, 3);
  // ---- lots along the roads: civic buildings first (nearest the centre), then shops, homes, workshops
  const trades = (E.trades || ['farmer', 'smith', 'cook']).filter((t) => TRADES[t]);
  const civic = (size === 'city' ? E.civic?.city : size === 'town' ? E.civic?.town : E.civic?.village) || [];
  const want = [...civic];
  let shopN = 0, homeN = 0, wantFails = 0, wantSkips = 0;
  const slope0 = style === 'terraced' ? 9 : 6;
  // (civic buildings stand on raised foundations, so they may take steeper ground than homes)
  const civicSet = new Set(civic);
  const tryLot = (X, Z, dir, kind, wd, dp, maxBack = 3) => {
    const slope = civicSet.has(kind) ? slope0 + 6 : slope0;
    // a lot of wd x dp with its door side `dir` facing the road at (X, Z)
    const [fx, fz] = DIRS[dir], sx = fz ? 1 : 0, sz = fx ? 1 : 0;
    const half = wd >> 1;
    // set back from the road (a crooked road's corner, a yard in front)
    let b = null, back = 1;
    for (; back <= maxBack && !b; back++) {
      const ax = X - fx * back - sx * half, az = Z - fz * back - sz * half, bx = ax + sx * (wd - 1) - fx * (dp - 1), bz = az + sz * (wd - 1) - fz * (dp - 1);
      const c = { x0: Math.min(ax, bx), z0: Math.min(az, bz), x1: Math.max(ax, bx), z1: Math.max(az, bz) };
      if (!within(c.x0, c.z0, 2) || !within(c.x1, c.z1, 2) || !within(c.x0, c.z1, 2) || !within(c.x1, c.z0, 2)) break;
      if (freeBox(c.x0 - 1, c.z0 - 1, c.x1 + 1, c.z1 + 1)) b = c;
    }
    if (!b) return null;
    back--;
    const g = groundOf((x2, z2) => col(seed, x2, z2), b);
    if (g.wet > (E.stilts ? 3 : 0) || g.hi - g.lo > slope) return null;
    const front = col(seed, X, Z), y = front.h >= front.wl ? front.h : front.wl;
    if (Math.abs(y - g.y) > slope || y <= SEA - 1 || y > HEIGHT - 30) return null;
    // (land 7: no building perched high over the ground under it, or dug deep into a hillside)
    if ((G?.v ?? 4) >= 7 && (g.hi - y > 7 || y - g.lo > 9)) return null;
    mark(b.x0, b.z0, b.x1, b.z1, 2);
    // (land 7: the way from its door to the road kept clear: another lot was put in a door's yard before)
    if ((G?.v ?? 4) >= 7) for (let k = 1; k <= back; k++) { const cx = X - fx * (back - k), cz = Z - fz * (back - k); mark(cx - sx, cz - sz, cx + sx, cz + sz, 1); }
    return { kind, ...b, y, door: dir, doorAt: [X - fx * back, Z - fz * back], n: lots.length };
  };
  const SIZE = { house: [5, 9, 6, 9], shop: [5, 8, 7, 9], workshop: [7, 10, 7, 10], tavern: [8, 11, 8, 11], temple: [9, 15, 11, 17], hall: [9, 13, 13, 17], bath: [9, 13, 9, 13], tower: [5, 7, 5, 7], store: [6, 9, 6, 9], park: [9, 13, 9, 13], farm: [7, 9, 7, 9], pen: [6, 8, 6, 8], market: [9, 13, 9, 11] };
  const sizeOf = (kind) => { const s = E.lots?.[kind] || SIZE[kind] || SIZE.house; return [s[0] + Math.floor(r() * (s[1] - s[0] + 1)), s[2] + Math.floor(r() * (s[3] - s[2] + 1))]; };
  // the centre's sides first: the biggest civic buildings face the square
  for (let d = 0; d < 4 && want.length; d++) {
    const [fx, fz] = DIRS[d];
    const X = x + fx * (cs + 1), Z = z + fz * (cs + 1);
    const kind = want[0], [wd, dp] = sizeOf(kind);
    // beside the main road if one leaves the square this way
    for (const off of [0, Math.round(cs * 0.6) + (wd >> 1) + 2, -(Math.round(cs * 0.6) + (wd >> 1) + 2)]) {
      const L = tryLot(X + (fz ? off : 0), Z + (fx ? off : 0), (d + 2) & 3, kind, wd, dp);
      if (L) { lots.push(L); want.shift(); break; }
    }
  }
  // the big civic buildings still wanted (a grid's temples and arenas): along the main streets, before the
  // cross streets cut the ground into blocks too small for them
  if (later.length) for (const kind of [...want]) {
    const [wd, dp] = sizeOf(kind);
    let L = null;
    for (const rd of roads.filter((q) => q.kind === 'main')) {
      const len = Math.hypot(rd.b[0] - rd.a[0], rd.b[1] - rd.a[1]), ux = (rd.b[0] - rd.a[0]) / len, uz = (rd.b[1] - rd.a[1]) / len, h = (rd.w >> 1) + 1;
      for (let t = 4; t < len - 4 && !L; t += 3) for (const side of [-1, 1]) {
        const nx = -uz * side, nz = ux * side, X = Math.round(rd.a[0] + ux * t + nx * h), Z = Math.round(rd.a[1] + uz * t + nz * h);
        if ((L = tryLot(X, Z, dirOf(-nx, -nz), kind, wd, dp))) break;
      }
      if (L) break;
    }
    if (L) { lots.push(L); want.splice(want.indexOf(kind), 1); }
  }
  // the cross streets, only where nothing stands, and only the stretches joined to a street
  for (const [a, b, w, kind] of later) {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])), h = w >> 1;
    let run = null, joined = false;
    const end = () => { if (run && joined && run[1] - run[0] >= 4) addRoad([Math.round(a[0] + (b[0] - a[0]) * run[0] / n), Math.round(a[1] + (b[1] - a[1]) * run[0] / n)], [Math.round(a[0] + (b[0] - a[0]) * run[1] / n), Math.round(a[1] + (b[1] - a[1]) * run[1] / n)], w, kind); run = null; joined = false; };
    for (let t = 0; t <= n; t++) {
      const X = Math.round(a[0] + (b[0] - a[0]) * t / n), Z = Math.round(a[1] + (b[1] - a[1]) * t / n);
      let blocked = false;
      for (let i = -h - 1; i <= h + 1 && !blocked; i++) for (let j = -h - 1; j <= h + 1 && !blocked; j++) { const k = gi(X + i, Z + j); if (k >= 0 && occ[k] >= 2) blocked = true; }
      if (blocked) { end(); continue; }
      const k = gi(X, Z);
      if (k >= 0 && occ[k] === 1) joined = true;
      run = run ? [run[0], t] : [t, t];
    }
    end();
  }
  // then along every road, both sides
  const order = roads.map((rd, i) => [rd, i]).sort((A, Bb) => (A[0].kind === 'main' ? 0 : 1) - (Bb[0].kind === 'main' ? 0 : 1));
  for (const [rd] of order) {
    if (rd.kind === 'canal') continue;
    const len = Math.hypot(rd.b[0] - rd.a[0], rd.b[1] - rd.a[1]), ux = (rd.b[0] - rd.a[0]) / len, uz = (rd.b[1] - rd.a[1]) / len;
    const h = (rd.w >> 1) + 1;
    for (let t = 3; t < len - 2; t += 2 + Math.floor(r() * 3)) {
      for (const side of [-1, 1]) {
        if (r() < (size === 'village' ? 0.2 : 0.08)) continue;
        const nx = -uz * side, nz = ux * side;
        const X = Math.round(rd.a[0] + ux * t + nx * h), Z = Math.round(rd.a[1] + uz * t + nz * h);
        const dir = dirOf(-nx, -nz);                   // the lot faces back toward the road
        const dc = Math.hypot(X - x, Z - z) / R;
        let plain = rd.kind === 'main' && dc < 0.75 && size !== 'village' ? (r() < 0.75 ? 'shop' : 'house') : dc > 0.8 && size !== 'city' && r() < 0.35 ? (r() < 0.6 ? 'farm' : 'pen') : r() < 0.12 ? 'workshop' : 'house';
        if (size === 'village' && plain === 'shop') plain = 'house';
        // beside a crooked road, a square lot sits further back to clear it
        const slant = Math.min(Math.abs(ux), Math.abs(uz));
        let L = null, wd = 0;
        // a civic building if one is still wanted, else (it doesn't fit here) an ordinary one; each as drawn,
        // else a smaller one, else slid a little along the road
        for (const kind of want.length ? [want[0], plain] : [plain]) {
          const [w0, dp] = sizeOf(kind);
          wd = w0;
          for (const [a, b2, sl] of [[w0, dp, 0], [Math.max(5, w0 - 2), Math.max(5, dp - 2), 0], [Math.max(5, w0 - 2), Math.max(5, dp - 2), 2], [Math.max(5, w0 - 2), Math.max(5, dp - 2), -2]]) {
            L = tryLot(X + Math.round(ux * sl), Z + Math.round(uz * sl), dir, kind, a, b2, 3 + Math.ceil(slant * (a >> 1) * 1.6));
            if (L) break;
          }
          if (L) break;
          if (want.length && kind === want[0] && ++wantFails > 10) { want.push(want.shift()); wantFails = 0; if (++wantSkips > want.length * 2) want.length = 0; }
        }
        if (!L) continue;
        if (want.length && L.kind === want[0]) { want.shift(); wantFails = 0; }
        lots.push(L);
        t += wd - 1;
      }
    }
  }
  // ---- infill: every free spot beside a road that's still empty gets a lot facing it (crooked roads leave
  // gaps the pass above can't reach)
  const cap = Math.round((size === 'city' ? 110 : size === 'town' ? 48 : 14) * grow);
  for (let j = -R; j <= R && lots.length < cap; j += 2) for (let i = -R; i <= R && lots.length < cap; i += 2) {
    const X = x + i, Z = z + j, k = gi(X, Z);
    if (k < 0 || occ[k] || !within(X, Z, 3)) continue;
    for (let d = 0; d < 4; d++) {
      const [fx, fz] = DIRS[d], n = gi(X + fx, Z + fz);
      if (n < 0 || occ[n] !== 1) continue;
      const dc = Math.hypot(X - x, Z - z) / R;
      const plain = size !== 'village' && dc < 0.6 && r() < 0.6 ? 'shop' : dc > 0.8 && size !== 'city' && r() < 0.3 ? (r() < 0.6 ? 'farm' : 'pen') : r() < 0.12 ? 'workshop' : 'house';
      let L = null;
      for (const kind of want.length ? [want[0], plain] : [plain]) {
        const [wd, dp] = sizeOf(kind);
        for (const [a, b2] of [[wd, dp], [Math.max(5, wd - 2), Math.max(5, dp - 2)]]) if ((L = tryLot(X + fx, Z + fz, d, kind, a, b2, 3 + (a >> 1)))) break;
        if (L) break;
      }
      if (L) { if (want.length && L.kind === want[0]) want.shift(); lots.push(L); break; }
    }
  }
  // ---- a town or city keeps shops: the houses nearest the middle become shops until it has enough
  const minShops = Math.round((size === 'city' ? 6 : size === 'town' ? 3 : 0) * Math.sqrt(grow));
  let shops = lots.filter((L) => L.kind === 'shop').length;
  if (shops < minShops) for (const L of lots.filter((q) => q.kind === 'house').sort((a, b) => Math.hypot((a.x0 + a.x1) / 2 - x, (a.z0 + a.z1) / 2 - z) - Math.hypot((b.x0 + b.x1) / 2 - x, (b.z0 + b.z1) / 2 - z))) {
    if (shops >= minShops) break;
    L.kind = 'shop'; shops++;
  }
  // ---- who lives and works where
  const colors = E.people?.colors || [0, 3, 4, 6, 9, 11];
  const homeTrades = E.homeTrades || ['farmer', 'shepherd', 'fisher', 'cook', 'cartographer', 'smith'];
  for (const L of lots) {
    L.seed = Math.floor(r() * 2 ** 30);
    L.color = colors[Math.floor(r() * colors.length)];
    L.age = r();
    if (L.kind === 'shop') L.trade = trades[shopN++ % trades.length];
    else if (L.kind === 'workshop') L.trade = ['smith', 'carpenter', 'mason', 'potter', 'weaver'].filter((t) => trades.includes(t) || TRADES[t])[Math.floor(r() * 3)] || 'smith';
    else if (L.kind === 'tavern') L.trade = 'brewer';
    else if (L.kind === 'temple') L.trade = 'priest';
    else if (L.kind === 'hall') L.trade = E.hallTrade || 'scribe';
    else if (L.kind === 'tower') L.trade = 'guard';
    else if (L.kind === 'house') L.trade = homeTrades[homeN++ % homeTrades.length];
    L.prof = L.trade || null;
    L.floors = L.kind === 'house' ? (size === 'city' ? 1 + Math.floor(r() * 3) : size === 'town' ? 1 + Math.floor(r() * 2) : 1 + (r() < 0.2 ? 1 : 0)) : L.kind === 'shop' ? 1 + (size === 'village' ? 0 : Math.floor(r() * 2)) : 1;
    if (E.floors) L.floors = Math.min(L.floors, E.floors);
  }
  // ---- walls and gates
  let wall = null;
  const walled = size !== 'village' && G.walls > 0 && (size === 'city' ? hash2(seed + 411, x, z) < 0.5 + 0.5 * G.walls : hash2(seed + 411, x, z) < 0.35 * G.walls);
  if (walled && E.wall !== false) {
    const wr = R + 3;
    wall = round ? { round: true, x, z, r: wr } : { round: false, x0: x - wr, z0: z - wr, x1: x + wr, z1: z + wr };
    wall.h = (E.wall?.h || 6) + (size === 'city' ? 2 : 0) + (mega ? 3 : 0);
    wall.gates = spokes.map(([dx, dz]) => { const m = Math.max(Math.abs(dx), Math.abs(dz)) || 1, k = round ? wr : wr / m; return [Math.round(x + dx * k), Math.round(z + dz * k), dirOf(dx, dz)]; });
    wall.towers = [];
    if (round) { const n = Math.round((size === 'city' ? 10 : 6) * Math.sqrt(grow)); for (let i = 0; i < n; i++) { const a = i * Math.PI * 2 / n + 0.3; wall.towers.push([Math.round(x + Math.cos(a) * wr), Math.round(z + Math.sin(a) * wr)]); } }
    else for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) wall.towers.push([x + a * wr, z + b * wr]);
  }
  // ---- lamps along the main streets
  for (const rd of roads) {
    if (rd.kind === 'canal' || (rd.kind === 'lane' && size !== 'village')) continue;
    const len = Math.hypot(rd.b[0] - rd.a[0], rd.b[1] - rd.a[1]), ux = (rd.b[0] - rd.a[0]) / len, uz = (rd.b[1] - rd.a[1]) / len, h = (rd.w >> 1) + 1;
    for (let t = 5; t < len; t += size === 'village' ? 10 : 8) {
      const X = Math.round(rd.a[0] + ux * t - uz * h), Z = Math.round(rd.a[1] + uz * t + ux * h), i = gi(X, Z);
      if (i >= 0 && !occ[i] && within(X, Z, 1)) { lamps.push([X, Z]); occ[i] = 2; }
    }
  }
  // ---- a harbour: a pier out into the nearest water, and a ship at anchor
  const docks = [];
  if (G.ports > 0 && E.docks !== false) {
    let best = null;
    for (let i = 0; i < 16 && !best; i++) {
      const a = i * Math.PI / 8, dx = Math.cos(a), dz = Math.sin(a);
      for (let d = Math.round(R * 0.5); d < R + 18; d += 2) {
        const X = Math.round(x + dx * d), Z = Math.round(z + dz * d), c = col(seed, X, Z);
        if (c.h < c.wl - 2) { best = { X, Z, dx, dz, d, wl: c.wl }; break; }
      }
    }
    if (best && (size !== 'village' || r() < 0.6)) {
      const dir = dirOf(best.dx, best.dz), [fx, fz] = DIRS[dir], sx = fz ? 1 : 0, sz = fx ? 1 : 0;
      const L = 10 + Math.floor(r() * 6), y = best.wl + 1;
      const sx0 = best.X - fx * 3, sz0 = best.Z - fz * 3;
      const ex = sx0 + fx * L, ez = sz0 + fz * L;
      const dock = { x0: Math.min(sx0, ex) - sx, z0: Math.min(sz0, ez) - sz, x1: Math.max(sx0, ex) + sx, z1: Math.max(sz0, ez) + sz, y, dir, ship: null };
      const shipping = E.ships && (size !== 'village' || r() < 0.5) && G.ports > 0;
      if (shipping) {
        const len = E.ships.len || 19, off = (E.ships.beam || 3) + 3;
        dock.ship = { x: ex - sx * off - fx * Math.round(len / 3), z: ez - sz * off - fz * Math.round(len / 3), y: best.wl, dir: (dir + 2) & 3, len, style: E.ships.style || 'galleon', colors: E.ships.colors || [0, 4] };
        // (land 6: the ship lies in open water clear of the houses, on either side of the pier, or there's
        // none; it could lie across the shore, through the houses there)
        if ((G?.v ?? 4) >= 6) {
          const beam = E.ships.beam || 3, fits = (X, Z) => afloat(seed, X, Z, (dir + 2) & 3, len, beam, best.wl, lots);
          const other = { x: ex + sx * off - fx * Math.round(len / 3), z: ez + sz * off - fz * Math.round(len / 3) };
          if (!fits(dock.ship.x, dock.ship.z)) dock.ship = fits(other.x, other.z) ? { ...dock.ship, ...other } : null;
        }
      }
      docks.push(dock);
      // the road down to it from the middle
      const ex2 = best.X - fx * 3, ez2 = best.Z - fz * 3;
      if (fz) { addRoad([x, z], [ex2, z], 3, 'lane'); addRoad([ex2, z], [ex2, ez2], 3, 'lane'); } else { addRoad([x, z], [x, ez2], 3, 'lane'); addRoad([x, ez2], [ex2, ez2], 3, 'lane'); }
      if (dock.ship) spots.push({ kind: 'ship', name: E.ships.name || 'the ship', x: dock.ship.x, y: y + 1, z: dock.ship.z, r: 8 });
      spots.push({ kind: 'harbour', name: 'harbour', x: ex, y, z: ez, r: 8 });
    }
  }
  return { R, style, roads, centre, lots, wall, docks, lamps, spots, size };
}
// Land 6: does a ship (centre X, Z, pointing dir, len long, beam wide each side) lie on water deep enough at
// level wl, clear of every lot?
function afloat(seed, X, Z, dir, len, beam, wl, lots) {
  const [fx, fz] = DIRS[dir], half = len >> 1, b = beam + 1;
  const x0 = X - Math.abs(fx) * half - Math.abs(fz) * b, x1 = X + Math.abs(fx) * half + Math.abs(fz) * b;
  const z0 = Z - Math.abs(fz) * half - Math.abs(fx) * b, z1 = Z + Math.abs(fz) * half + Math.abs(fx) * b;
  if (lots.some((L) => L.x1 >= x0 - 1 && L.x0 <= x1 + 1 && L.z1 >= z0 - 1 && L.z0 <= z1 + 1)) return false;
  for (let a = -half; a <= half; a += 2) for (const s of [-b, 0, b]) {
    const c = col(seed, X + fx * a - fz * s, Z + fz * a + fx * s);
    if (c.h >= wl - 1 || c.wl !== wl) return false;
  }
  return true;
}
void CHUNK;
