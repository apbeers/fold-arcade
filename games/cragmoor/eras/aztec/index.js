// Aztec (the Sun Temple lakes): cities on lakes and marsh, canals for streets and causeways over the water,
// flat-roofed houses of plaster and red stone, a great stepped temple-pyramid with two shrines on top, a ball
// court with stone rings, carved stone heads, floating gardens and a market of awnings.
import { rng } from '../../noise.js';
import { DIRS } from '../../defs.js';
import { mat, put, fill, clear, piece, foundation, walls, roof, doorway, furnish } from '../common.js';

// The temple-pyramid: square terraces stepping in, a stair up the front, two shrines on top.
function pyramid(w, L, C) {
  const r = rng(L.seed | 0), [dx, dz] = DIRS[L.door];
  foundation(w, L, L.y, C.P, C.colAt, { h: 30, floor: mat('flagstone'), fix: C.fix });
  const cx = (L.x0 + L.x1) >> 1, cz = (L.z0 + L.z1) >> 1, h = Math.min(L.x1 - L.x0, L.z1 - L.z0) >> 1;
  let y = L.y, s = h;
  for (let t = 0; s > 3; t++) {
    for (let k = 1; k <= 3; k++) for (let x = cx - s; x <= cx + s; x++) for (let z = cz - s; z <= cz + s; z++) {
      const edge = x === cx - s || x === cx + s || z === cz - s || z === cz + s;
      put(w, x, y + k, z, edge && k === 2 ? mat('relief') : edge && k === 3 ? mat('ochreplaster') : mat('stonebrick'));
    }
    y += 3; s -= C.fix ? 3 : 2;
  }
  // the stair: from the front edge up the middle. With fix the terraces step in 3 for each 3 up, so the stair
  // cut into the face rises one block a step, which you can climb (before, some steps were two blocks high).
  if (C.fix) {
    for (let i = 1; i <= y - L.y; i++) for (const o of [-1, 0, 1]) {
      const p = h + 1 - i, x = cx + dx * p + (dz ? o : 0), z = cz + dz * p + (dx ? o : 0), yy = L.y + i;
      put(w, x, yy, z, mat('stoneslab:1')); clear(w, x, yy + 1, z, x, yy + 3, z);
    }
  } else for (let t = 0; t <= h; t++) for (const o of [-1, 0, 1]) {
    const x = cx + dx * (h - t) + (dz ? o : 0), z = cz + dz * (h - t) + (dx ? o : 0), yy = L.y + Math.min(y - L.y, Math.round(t * 1.5));
    if (yy > L.y) { put(w, x, yy, z, mat('stoneslab:1')); clear(w, x, yy + 1, z, x, yy + 3, z); }
  }
  // two shrines on top, red and blue
  for (const [o, c] of [[-2, 'wool_red'], [2, 'wool_blue']]) {
    const sx = cx + (dz ? o : 0), sz = cz + (dx ? o : 0), b = { x0: sx - 1, z0: sz - 1, x1: sx + 1, z1: sz + 1 };
    for (let k = 1; k <= 3; k++) for (let x = b.x0; x <= b.x1; x++) for (let z = b.z0; z <= b.z1; z++) if (x !== sx || z !== sz) put(w, x, y + k, z, k === 3 ? mat(c) : mat('ochreplaster'));
    clear(w, sx + dx, y + 1, sz + dz, sx + dx, y + 2, sz + dz);
    put(w, sx, y + 1, sz, piece('brazier'));
    for (let x = b.x0; x <= b.x1; x++) for (let z = b.z0; z <= b.z1; z++) put(w, x, y + 4, z, (x + z) % 2 ? mat(c) : mat('relief'));
  }
  void r;
}
// A carved head: a great round stone face on the ground.
export function carvedHead(w, x, y, z, dir) {
  const [fx, fz] = DIRS[dir], sx = fz ? 1 : 0, sz = fx ? 1 : 0;
  for (let k = 1; k <= 4; k++) for (let s = -1; s <= 1; s++) for (let a = -1; a <= 1; a++) if (!(k === 4 && Math.abs(s) + Math.abs(a) > 1)) put(w, x + fx * a + sx * s, y + k, z + fz * a + sz * s, a === 1 && k === 3 && s !== 0 ? mat('obsidian') : a === 1 && k === 2 && s === 0 ? mat('relief') : mat('basalt'));
}
// The ball court: a long sunken floor between two sloped walls, a stone ring high on each.
function ballcourt(w, L, C) {
  foundation(w, L, L.y, C.P, C.colAt, { h: 10, floor: mat('flagstone'), fix: C.fix });
  const alongX = L.x1 - L.x0 >= L.z1 - L.z0, mid = alongX ? (L.x0 + L.x1) >> 1 : (L.z0 + L.z1) >> 1;
  for (let x = L.x0; x <= L.x1; x++) for (let z = L.z0; z <= L.z1; z++) {
    const side = alongX ? Math.min(z - L.z0, L.z1 - z) : Math.min(x - L.x0, L.x1 - x);
    if (side > 2) continue;
    for (let k = 1; k <= 4 - side; k++) put(w, x, L.y + k, z, k === 4 - side ? mat('ochreplaster') : mat('stonebrick'));
    if (side === 2 && (alongX ? x : z) === mid) { put(w, x, L.y + 3, z, mat('relief')); put(w, x, L.y + 4, z, mat('relief')); }
  }
}
// A floating garden: a raft of planted soil in the water, willow posts at its corners.
function chinampa(w, L, C) {
  for (let x = L.x0; x <= L.x1; x++) for (let z = L.z0; z <= L.z1; z++) {
    const g = C.colAt(x, z), edge = x === L.x0 || x === L.x1 || z === L.z0 || z === L.z1;
    if (!w.touches(x, z, x, z)) continue;
    const y = Math.max(L.y, g.h);
    put(w, x, y, z, edge ? mat('turf') : mat('farmland'));
    for (let yy = g.h + 1; yy < y; yy++) put(w, x, yy, z, mat('dirt'));
    if (!edge) put(w, x, y + 1, z, (x + z) % 3 ? mat('grain3') : mat('root3'));
    if ((x === L.x0 || x === L.x1) && (z === L.z0 || z === L.z1)) for (let k = 1; k <= 4; k++) put(w, x, y + k, z, k === 4 ? mat('acacialeaves') : mat('acacialog'));
  }
}

export default {
  key: 'aztec', name: 'Sun Temple', about: 'lake cities with canals and causeways, stepped temple-pyramids with shrines, ball courts, carved heads, floating gardens, markets',
  biomes: { prefer: ['jungle', 'swamp', 'lake', 'savanna', 'jungle'], avoid: ['snow', 'glacier', 'tundra', 'icespikes'] },
  plan: 'canal', stilts: true, causeways: true,
  palette: { wall: 'plaster', wall2: 'ochreplaster', post: 'stonebrick', column: 'relief', floor: 'flagstone', found: 'stonebrick', roof: 'thatch', flat: 'plaster', trim: 'relief', gable: 'ochreplaster',
    road: 'flagstone', street: 'flagstone', lane: 'path', plaza: 'flagstone', plaza2: 'relief', kerb: 'stonebrick', cityWall: 'stonebrick', crenel: 'ochreplaster', bridge: 'acaciaplanks', rail: 'acacialog', statue: 'basalt', yard: 'path', lampPost: 'stonebrick', rug: 'carpet_orange' },
  variants: { desert: { wall: 'sandstone', wall2: 'ochreplaster' }, snow: { roof: 'stoneslab' } },
  roofs: { flat: 5, terrace: 2, gable: 1 }, walls: { plain: 3, banded: 2 }, window: 'open', chimney: false, openDoors: true,
  centre: { kind: 'templeplaza', name: 'Temple plaza', feature: 'head' },
  civic: { village: ['farm'], town: ['market', 'temple', 'farm', 'ballcourt'], city: ['temple', 'market', 'ballcourt', 'hall', 'farm', 'temple', 'farm', 'market'] },
  lots: { temple: [17, 19, 17, 19], ballcourt: [15, 19, 7, 9], farm: [7, 9, 7, 9] },
  build: {
    temple: pyramid, ballcourt, farm: chinampa,
    lamp: (w, x, y, z) => { put(w, x, y + 1, z, mat('stonebrick')); put(w, x, y + 2, z, piece('brazier')); },
    centre(w, c, C, s) { carvedHead(w, s.x, c.y, s.z, 2); for (const [a, b] of [[-4, 0], [4, 0]]) { put(w, s.x + a, c.y + 1, s.z + b, mat('stonebrick')); put(w, s.x + a, c.y + 2, s.z + b, piece('brazier')); } },
  },
  trades: ['merchant', 'potter', 'weaver', 'jeweller', 'spice', 'gardener', 'butcher', 'fletcher', 'apothecary', 'fisher'],
  homeTrades: ['farmer', 'fisher', 'gardener', 'potter', 'weaver'],
  hallTrade: 'priest',
  people: { colors: [0, 7, 5, 4, 8, 6] },
  props: { any: ['pots', 'garden', 'amphora', 'flowers', 'hay'], shop: ['awning', 'stall', 'pots'] },
  names: { a: ['Tla', 'Xo', 'Ize', 'Coa', 'Mix', 'Teo', 'Chal', 'Tez', 'Aca', 'Ocel', 'Quil', 'Ya'], b: ['tlan', 'pan', 'co', 'tepec', 'huac', 'milco', 'pilco', 'ixco', 'tla', 'yotl', 'chan', 'apa'],
    people: ['Atzi', 'Citlal', 'Ehca', 'Itzel', 'Maxtla', 'Nenetl', 'Ollin', 'Teyo', 'Tochtli', 'Xilo', 'Yaotl', 'Zyanya'] },
  ships: { style: 'reed', len: 9, beam: 1, colors: [0, 5], name: 'the canoe' },
  wall: { h: 5 }, wear: 0.4, storey: 4,
  story: { places: { temple: 'pyramid', ballcourt: 'ball court', market: 'market', farm: 'floating garden', hall: 'house of eagles' },
    roles: { speaker: { title: 'Great Speaker', at: 'templeplaza', color: 6 }, sunpriest: { title: 'Priest of the Sun', at: 'pyramid', color: 4 }, ballplayer: { title: 'Ball player', at: 'ball court', color: 7 } } },
};
