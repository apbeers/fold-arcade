// Medieval: walled market towns of timber-framed houses on stone ground floors under slate and thatch, a
// cathedral with a spire, a guildhall, mills turning in the fields, and a castle keep in the cities.
import { rng } from '../../noise.js';
import { DIRS } from '../../defs.js';
import { mat, put, fill, clear, piece, foundation, walls, roof, doorway, furnish, AIR, doorStep } from '../common.js';
import { building } from '../buildings.js';

// A cathedral: a long nave of stone with tall windows, an aisle to the altar, a tower with a spire over the door.
function cathedral(w, L, C) {
  const { P } = C, r = rng(L.seed | 0), [dx, dz] = DIRS[L.door];
  foundation(w, L, L.y, P, C.colAt, { h: 26, floor: P.plaza || P.found, fix: C.fix });
  const b = { x0: L.x0 + 1, z0: L.z0 + 1, x1: L.x1 - 1, z1: L.z1 - 1 };
  fill(w, b.x0, L.y, b.z0, b.x1, L.y, b.z1, mat('stonebrick'));
  const top = walls(w, b, L.y, { ...P, wall: mat('stonebrick'), post: mat('stonebrick'), trim: mat('stonebrick') }, r, { floors: 1, fh: 9, frame: 'banded', window: 'glass', every: 2 });
  roof(w, b, top, 'gable', { ...P, roof: mat('slatetile'), gable: mat('stonebrick') }, r, { axis: dz ? 'z' : 'x', snow: C.snow });
  const [ex, ez] = dz ? [(b.x0 + b.x1) >> 1, dz > 0 ? b.z1 : b.z0] : [dx > 0 ? b.x1 : b.x0, (b.z0 + b.z1) >> 1];
  doorway(w, ex, L.y, ez, L.door, P, { wide: true, arch: true }); if (C.fix) doorStep(w, ex, L.y, ez, L.door, P);
  furnish(w, { x0: b.x0 + 1, z0: b.z0 + 1, x1: b.x1 - 1, z1: b.z1 - 1, y: L.y }, 'temple', r, { fix: C.fix, door: L.door, doorAt: [ex - dx, ez - dz], aisle: [mat('carpet_red')[0], 0], templeLight: mat('lantern'), offering: piece('vase') });
  // pews in rows each side of the aisle
  for (let t = 3; t < Math.max(b.x1 - b.x0, b.z1 - b.z0) - 3; t += 2) for (const s of [-2, -3, 2, 3]) {
    const x = dz ? ex + s : ex - dx * t, z = dz ? ez - dz * t : ez + s;
    if (w.get(x, L.y + 1, z) === 0) put(w, x, L.y + 1, z, piece('gardenbench', L.door));
  }
  // the tower over the door, with a spire and a bell
  const tx = ex - dx * 2, tz = ez - dz * 2, H = top + 6;
  for (let yy = top; yy <= H; yy++) for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) { const edge = Math.abs(a) === 2 || Math.abs(c) === 2; put(w, tx + a, yy, tz + c, edge ? (yy === H - 2 && !a !== !c && (a === 0 || c === 0) ? AIR : mat('stonebrick')) : AIR); }
  for (let a = -1; a <= 1; a++) put(w, tx + a, H - 1, tz, mat('darkplanks'));   // the beam the bell hangs from
  put(w, tx, H - 2, tz, mat('bell'));
  if (C.fix6) put(w, tx, H - 3, tz, mat('darklog'));   // (land 6: a post under the bell, which hung in the air)
  // (land 6: a way up into the tower, a ladder on a stone pillar from the nave through the ceiling; the
  // tower's floor was shut off)
  if (C.fix6) {
    const sx = dz ? 1 : 0, sz = dx ? 1 : 0, lx = tx - dx + sx, lz = tz - dz + sz;
    for (let yy = L.y + 1; yy < top; yy++) put(w, lx - dx, yy, lz - dz, mat('stonebrick'));
    for (let yy = L.y + 1; yy <= top + 1; yy++) put(w, lx, yy, lz, [mat('ladder')[0], (L.door + 2) & 3]);
  }
  roof(w, { x0: tx - 2, z0: tz - 2, x1: tx + 2, z1: tz + 2 }, H + 1, 'cone', { ...P, roof: mat('slatetile') }, r, { tip: mat('giltstone') });
}
// A castle keep: a square tower of stone with corner turrets, a hall, rooms above, battlements.
function keep(w, L, C) {
  const { P } = C, r = rng(L.seed | 0), [dx, dz] = DIRS[L.door];
  foundation(w, L, L.y, P, C.colAt, { h: 26, floor: mat('cobbles'), fix: C.fix });
  const cx = (L.x0 + L.x1) >> 1, cz = (L.z0 + L.z1) >> 1, h = Math.min(L.x1 - L.x0, L.z1 - L.z0) >> 1;
  const b = { x0: cx - h + 2, z0: cz - h + 2, x1: cx + h - 2, z1: cz + h - 2 };
  const SP = { ...P, wall: mat('stonebrick'), post: mat('stonebrick'), floor: mat('darkplanks'), trim: mat('stonebrick') };
  // (land 6: the ladder beside the corner turret, which leans it on its stone; in the corner, the turret filled it in)
  const top = walls(w, b, L.y, SP, r, { floors: 3, fh: 5, frame: 'banded', window: 'slit', ladder: C.fix6 ? [b.x0 + 2, b.z0 + 1, 3] : [b.x0 + 1, b.z0 + 1, 3] });
  roof(w, b, top, 'flat', SP, r, { crenel: true, parapetM: mat('stonebrick') });
  for (const [a, c] of [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]]) {
    for (let yy = L.y + 1; yy <= top + 3; yy++) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) put(w, a + i, yy, c + j, mat('stonebrick'));
    roof(w, { x0: a - 1, z0: c - 1, x1: a + 1, z1: c + 1 }, top + 4, 'cone', { ...P, roof: mat('slatetile') }, r, { over: 0 });
  }
  const [ex, ez] = dz ? [cx, dz > 0 ? b.z1 : b.z0] : [dx > 0 ? b.x1 : b.x0, cz];
  doorway(w, ex, L.y, ez, L.door, P, { wide: true, arch: true }); if (C.fix) doorStep(w, ex, L.y, ez, L.door, P);
  furnish(w, { x0: b.x0 + 2, z0: b.z0 + 2, x1: b.x1 - 2, z1: b.z1 - 2, y: L.y }, 'hall', r, { fix: C.fix, door: L.door, doorAt: [ex - dx, ez - dz] });
  furnish(w, { x0: b.x0 + 2, z0: b.z0 + 2, x1: b.x1 - 2, z1: b.z1 - 2, y: L.y + 5 }, 'barracks', r, { fix: C.fix, door: L.door });
  furnish(w, { x0: b.x0 + 2, z0: b.z0 + 2, x1: b.x1 - 2, z1: b.z1 - 2, y: L.y + 10 }, 'library', r, { fix: C.fix, door: L.door });
  // banners each side of the door
  for (const s of [-2, 2]) put(w, ex + (dz ? s : 0) + dx, L.y + 4, ez + (dx ? s : 0) + dz, piece('banner', L.door));
}
// A windmill: a round stone tower, a cap, four sails turned to the wind; sacks of grain inside.
function mill(w, L, C) {
  const { P } = C, r = rng(L.seed | 0), [dx, dz] = DIRS[L.door];
  foundation(w, L, L.y, P, C.colAt, { h: 18, floor: P.yard, fix: C.fix });
  const cx = (L.x0 + L.x1) >> 1, cz = (L.z0 + L.z1) >> 1, H = 9;
  for (let yy = L.y + 1; yy <= L.y + H; yy++) for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) {
    const d = Math.hypot(a, c); if (d > 2.5) continue;
    put(w, cx + a, yy, cz + c, d > 1.5 ? ((yy - L.y) % 4 === 2 && (a === 0 || c === 0) ? mat('glass') : mat('stonebrick')) : AIR);
  }
  roof(w, { x0: cx - 2, z0: cz - 2, x1: cx + 2, z1: cz + 2 }, L.y + H + 1, 'cone', { ...P, roof: mat('thatch') }, r, { over: 0 });
  doorway(w, cx + dx * 2, L.y, cz + dz * 2, L.door, P); if (C.fix) doorStep(w, cx + dx * 2, L.y, cz + dz * 2, L.door, P);
  put(w, cx, L.y + 1, cz, mat('hay')); put(w, cx - dz, L.y + 1, cz - dx, mat('hay'));
  // the sails on the side away from the door, in a cross
  const hx = cx - dx * 3, hz = cz - dz * 3, hy = L.y + H - 1, sx = dz ? 1 : 0, sz = dx ? 1 : 0;
  put(w, cx - dx * 3, hy, cz - dz * 3, mat('darklog'));
  for (let k = 1; k <= 5; k++) for (const [u, v] of [[k, 0], [-k, 0], [0, k], [0, -k]]) {
    put(w, hx + sx * u, hy + v, hz + sz * u, mat('darkplanks'));
    if (k >= 2) put(w, hx + sx * (u + (v ? 1 : 0)), hy + v + (u ? 1 : 0) * Math.sign(u), hz + sz * (u + (v ? 1 : 0)), mat('wool_white'));
  }
}

export default {
  key: 'medieval', name: 'Medieval', about: 'walled market towns, timber-framed houses, cathedrals, mills and castle keeps',
  biomes: { prefer: ['meadow', 'forest', 'flowers', 'birch', 'moor', 'highlands'], avoid: ['jungle', 'mangrove'] },
  plan: 'radial',
  palette: { wall: 'timberframe', wall2: 'plaster', post: 'darklog', beam: 'darklog', floor: 'darkplanks', found: 'cobbles', roof: 'slatetile', roof2: 'slatetile', gable: 'timberframe',
    road: 'cobbles', street: 'cobbles', lane: 'path', plaza: 'cobbles', plaza2: 'flagstone', kerb: 'stonebrick', cityWall: 'stonebrick', bridge: 'stonebrick', rail: 'stonebrick', chimney: 'stonebrick', statue: 'stonebrick' },
  variants: {
    desert: { wall: 'sandstone', wall2: 'ochreplaster', roof: 'rooftile', roof2: 'rooftile', found: 'sandstone', road: 'sandstone', plaza: 'sandstone', cityWall: 'sandstone' },
    snow: { wall: 'darkplanks', wall2: 'timberframe', roof: 'darkplanks', roof2: 'darkplanks' },
    coast: { wall2: 'plaster', roof: 'thatch' },
  },
  roofs: { gable: 6, hip: 2 }, walls: { timber: 4, base: 3, plain: 1 }, window: 'glass', storey: 4,
  centre: { kind: 'marketsquare', name: 'Market square', feature: 'well' },
  civic: { village: ['mill'], town: ['temple', 'tavern', 'hall', 'market', 'mill'], city: ['temple', 'keep', 'hall', 'tavern', 'market', 'tavern', 'park', 'mill'] },
  lots: { temple: [11, 13, 17, 21], keep: [15, 17, 15, 17], mill: [7, 7, 7, 7], hall: [9, 11, 13, 15] },
  build: { temple: cathedral, keep, mill },
  trades: ['baker', 'butcher', 'smith', 'weaver', 'carpenter', 'mason', 'merchant', 'apothecary', 'fletcher', 'tailor', 'cartographer'],
  homeTrades: ['farmer', 'shepherd', 'cook', 'smith', 'weaver', 'carpenter'],
  hallTrade: 'scribe',
  people: { colors: [3, 4, 7, 9, 1, 2, 10] },
  props: { any: ['barrel', 'woodpile', 'cart', 'line', 'hay', 'flowers', 'garden', 'well'], shop: ['barrel', 'crate', 'cart'] },
  names: { a: ['Ash', 'Thorn', 'Wolf', 'Cold', 'King', 'Stone', 'Red', 'Black', 'Bell', 'Hart', 'Raven', 'Lark'], b: ['bury', 'chester', 'ford', 'ham', 'wick', 'minster', 'stow', 'cross', 'gate', 'by', 'mere', 'well'],
    people: ['Aldo', 'Beatrix', 'Cuthred', 'Elga', 'Godric', 'Hilde', 'Isolde', 'Leofric', 'Matilde', 'Osric', 'Rowena', 'Wulf'] },
  ships: { style: 'galleon', len: 19, beam: 3, colors: [0, 4], name: 'the merchant cog' },
  wall: { h: 7 }, wear: 0.5,
  story: { places: { temple: 'cathedral', keep: 'keep', hall: 'guildhall', tavern: 'tavern', market: 'market', mill: 'mill' },
    roles: { knight: { title: 'Knight', at: 'keep', color: 9 }, abbot: { title: 'Abbot', at: 'cathedral', color: 3 }, guildmaster: { title: 'Guildmaster', at: 'guildhall', color: 10 } } },
};
