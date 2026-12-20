// Egyptian (the River Kings): towns of mud brick and sandstone along the river, flat roofs with terraces,
// palm groves, an obelisk in the square, temples behind a great gateway with painted columns, a pyramid
// with a gilded cap and a hidden chamber, the Sun Warden (a reclining guardian of our own design) watching
// the way in, and reed boats at the landing.
import { rng } from '../../noise.js';
import { DIRS } from '../../defs.js';
import { mat, put, fill, clear, piece, foundation, walls, roof, doorway, furnish, AIR, doorStep } from '../common.js';
import { feature } from '../../gen/build.js';

// A pyramid: smooth sandstone faces stepping in, a gilded cap, a passage from the door to a burial chamber.
function pyramid(w, L, C) {
  const r = rng(L.seed | 0), [dx, dz] = DIRS[L.door];
  foundation(w, L, L.y, C.P, C.colAt, { h: 4, floor: mat('sandstone'), fix: C.fix });
  const cx = (L.x0 + L.x1) >> 1, cz = (L.z0 + L.z1) >> 1, h = Math.min(L.x1 - L.x0, L.z1 - L.z0) >> 1;
  for (let k = 0; k <= h; k++) {
    const s = h - k;
    if (!w.touches(cx - s, cz - s, cx + s, cz + s)) continue;
    fill(w, cx - s, L.y + 1 + k, cz - s, cx + s, L.y + 1 + k, cz + s, s === 0 ? mat('giltstone') : k < 2 ? mat('sandstone') : mat('sandstone'));
  }
  // the chamber and the passage to it
  clear(w, cx - 2, L.y + 1, cz - 2, cx + 2, L.y + 4, cz + 2);
  fill(w, cx - 2, L.y + 1, cz - 2, cx + 2, L.y + 1, cz - 2, mat('glyphstone'));
  for (let t = 0; t <= h; t++) clear(w, cx + dx * t, L.y + 1, cz + dz * t, cx + dx * t, L.y + 2, cz + dz * t);
  put(w, cx, L.y + 1, cz, mat('chest')); put(w, cx - 2, L.y + 2, cz, piece('brazier')); put(w, cx + 2, L.y + 2, cz, piece('brazier'));
  for (const [a, b] of [[-2, -2], [2, 2]]) put(w, cx + a, L.y + 1, cz + b, piece('amphora'));
  void r;
}
// The Sun Warden: a reclining guardian of stone with a tall striped headdress and a gilded brow.
export function warden(w, x, y, z, dir) {
  const [fx, fz] = DIRS[dir], sx = fz ? 1 : 0, sz = fx ? 1 : 0, at = (a, s, k, m) => put(w, x + fx * a + sx * s, y + k, z + fz * a + sz * s, mat(m));
  for (let a = -4; a <= 2; a++) for (let s = -1; s <= 1; s++) { at(a, s, 1, 'sandstone'); if (a > -4) at(a, s, 2, 'sandstone'); }
  for (let a = 3; a <= 5; a++) for (const s of [-1, 1]) at(a, s, 1, 'sandstone');      // its paws
  for (let k = 3; k <= 5; k++) for (let s = -1; s <= 1; s++) at(1, s, k, k === 5 && s === 0 ? 'giltstone' : s === 0 ? 'sandstone' : 'glyphstone');
  at(2, 0, 4, 'sandstone'); at(1, 0, 6, 'giltstone');
}
// A temple: a gateway of two tapering towers, painted columns down a hall, the sanctuary at the back.
function temple(w, L, C) {
  const { P } = C, r = rng(L.seed | 0), [dx, dz] = DIRS[L.door];
  foundation(w, L, L.y, P, C.colAt, { h: 14, floor: mat('sandstone'), fix: C.fix });
  const b = { x0: L.x0 + 1, z0: L.z0 + 1, x1: L.x1 - 1, z1: L.z1 - 1 };
  const TP = { ...P, wall: mat('sandstone'), post: mat('sandstone'), column: mat('glyphstone'), trim: mat('glyphstone'), floor: mat('sandstone') };
  const top = walls(w, b, L.y, TP, r, { floors: 1, fh: 7, frame: 'banded', window: 'slit' });
  roof(w, b, top, 'flat', TP, r, { parapetM: mat('glyphstone') });
  // painted columns inside, two rows
  const alongX = !dz;
  for (let t = (alongX ? b.x0 : b.z0) + 2; t <= (alongX ? b.x1 : b.z1) - 2; t += 2) for (const o of [-2, 2]) {
    const x = alongX ? t : ((b.x0 + b.x1) >> 1) + o, z = alongX ? ((b.z0 + b.z1) >> 1) + o : t;
    for (let k = 1; k <= 6; k++) put(w, x, L.y + k, z, mat('glyphstone'));
  }
  const [ex, ez] = dz ? [(b.x0 + b.x1) >> 1, dz > 0 ? b.z1 : b.z0] : [dx > 0 ? b.x1 : b.x0, (b.z0 + b.z1) >> 1];
  doorway(w, ex, L.y, ez, L.door, TP, { wide: true, arch: true }); if (C.fix) doorStep(w, ex, L.y, ez, L.door, TP);
  // the gateway's towers each side of the door, taller than the walls
  for (const s of [-3, 3]) for (let k = 1; k <= 10; k++) for (let a = -1; a <= 1; a++) for (let c = 0; c <= 1; c++) {
    const narrow = k > 7 && (Math.abs(a) === 1);
    if (narrow) continue;
    put(w, ex + (dz ? s + a : -dx * c), L.y + k, ez + (dz ? -dz * c : s + a), k === 10 ? mat('giltstone') : mat('sandstone'));
  }
  furnish(w, { x0: b.x0 + 1, z0: b.z0 + 1, x1: b.x1 - 1, z1: b.z1 - 1, y: L.y }, 'temple', r, { fix: C.fix, door: L.door, doorAt: [ex - dx, ez - dz], aisle: mat('carpet_blue'), templeLight: piece('brazier'), offering: piece('amphora') });
  // the Sun Warden on the way in
  const gx = ex + dx * 3 + (dz ? 4 : 0), gz = ez + dz * 3 + (dx ? 4 : 0);
  if (L.x1 - L.x0 > 12) warden(w, gx, L.y, gz, L.door);
}
// A grove of date palms with a pool (a park).
function grove(w, L, C) {
  const r = rng(L.seed | 0);
  foundation(w, L, L.y, C.P, C.colAt, { h: 10, floor: mat('turf'), fix: C.fix });
  const cx = (L.x0 + L.x1) >> 1, cz = (L.z0 + L.z1) >> 1;
  fill(w, cx - 1, L.y, cz - 1, cx + 1, L.y, cz + 1, mat('water'));
  for (let i = 0; i < 6; i++) {
    const x = L.x0 + 1 + Math.floor(r() * (L.x1 - L.x0 - 1)), z = L.z0 + 1 + Math.floor(r() * (L.z1 - L.z0 - 1)), H = 4 + Math.floor(r() * 3);
    if (Math.abs(x - cx) < 2 && Math.abs(z - cz) < 2) continue;
    for (let k = 1; k <= H; k++) put(w, x, L.y + k, z, mat('acacialog'));
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) put(w, x + a, L.y + H + (Math.abs(a + b) > 1 ? -1 : 0), z + b, mat('acacialeaves'));
    put(w, x, L.y + H + 1, z, mat('ashleaves'));
  }
}

export default {
  key: 'egyptian', name: 'River Kings', about: 'mud-brick river towns, palm groves, obelisks, painted temples, pyramids, reed boats',
  biomes: { prefer: ['desert', 'dunes', 'savanna', 'saltflats', 'desert'], avoid: ['snow', 'glacier', 'taiga', 'tundra'] },
  plan: 'grid',
  palette: { wall: 'mudbrick', wall2: 'plaster', post: 'sandstone', column: 'glyphstone', floor: 'sandstone', found: 'sandstone', roof: 'sandstone', flat: 'mudbrick', trim: 'glyphstone', gable: 'mudbrick',
    road: 'sandstone', street: 'sand', lane: 'sand', plaza: 'sandstone', plaza2: 'giltstone', kerb: 'sandstone', cityWall: 'mudbrick', crenel: 'mudbrick', bridge: 'sandstone', rail: 'sandstone', chimney: 'mudbrick', obelisk: 'sandstone', yard: 'sand', lampPost: 'sandstone', rug: 'carpet_blue' },
  variants: { snow: { wall: 'sandstone' }, jungle: { roof: 'thatch' } },
  roofs: { flat: 4, terrace: 3 }, walls: { plain: 3, banded: 2 }, window: 'open', chimney: false, openDoors: true,
  centre: { kind: 'obelisksquare', name: 'Square of the Obelisk', feature: 'obelisk' },
  civic: { village: ['park'], town: ['temple', 'park', 'market', 'pyramid'], city: ['temple', 'pyramid', 'hall', 'park', 'market', 'temple', 'park'] },
  lots: { temple: [13, 15, 15, 19], pyramid: [17, 21, 17, 21], park: [9, 11, 9, 11] },
  build: { pyramid, temple, park: grove, lamp: (w, x, y, z) => { put(w, x, y + 1, z, mat('sandstone')); put(w, x, y + 2, z, piece('brazier')); } },
  trades: ['baker', 'potter', 'weaver', 'jeweller', 'merchant', 'scribe', 'apothecary', 'spice', 'mason', 'fisher'],
  homeTrades: ['farmer', 'fisher', 'potter', 'weaver', 'baker', 'mason'],
  hallTrade: 'scribe',
  people: { colors: [0, 0, 6, 9, 8, 1] },
  props: { any: ['amphora', 'pots', 'garden', 'hay', 'flowers'], shop: ['amphora', 'stall', 'crate'] },
  names: { a: ['Khe', 'Amu', 'Sen', 'Ta', 'Mer', 'Neb', 'Ptah', 'Ra', 'Set', 'Hor', 'Isu', 'Wen'], b: ['nut', 'ket', 'mose', 'hotep', 'amun', 'sut', 'ren', 'tep', 'neferu', 'opet', 'abu', 'is'],
    people: ['Ahmes', 'Bakt', 'Henut', 'Ipi', 'Kawit', 'Meryt', 'Nakht', 'Paser', 'Renni', 'Senu', 'Tiye', 'Wosret'] },
  ships: { style: 'reed', len: 13, beam: 2, colors: [0, 6], name: 'the reed boat' },
  wall: { h: 6 }, wear: 0.3, storey: 4,
  story: { places: { temple: 'temple', pyramid: 'pyramid', park: 'palmgrove', hall: 'house of records', market: 'market' },
    roles: { pharaoh: { title: 'River King', at: 'temple', color: 6 }, priestess: { title: 'Priestess', at: 'temple', color: 0 }, scribe: { title: 'Scribe', at: 'house of records', color: 9 } } },
};
