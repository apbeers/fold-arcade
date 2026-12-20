// Roman: straight paved streets on a grid, a forum with a colonnade and a statue, column temples on podiums,
// houses round an open atrium with a pool, tall plastered tenements, baths, an arena and arches of an
// aqueduct striding over the roofs.
import { rng } from '../../noise.js';
import { DIRS } from '../../defs.js';
import { mat, put, fill, clear, piece, foundation, walls, roof, doorway, furnish, AIR, doorStep } from '../common.js';
import { building } from '../buildings.js';
import { feature } from '../../gen/build.js';

// A temple on a podium: steps up the front, a row of columns, a pediment roof of tiles, the god's statue.
function temple(w, L, C) {
  const { P } = C, r = rng(L.seed | 0), [dx, dz] = DIRS[L.door];
  foundation(w, L, L.y, P, C.colAt, { h: 18, floor: mat('marble'), fix: C.fix });
  const b = { x0: L.x0 + 1, z0: L.z0 + 1, x1: L.x1 - 1, z1: L.z1 - 1 }, py = L.y + 2;
  fill(w, b.x0, L.y + 1, b.z0, b.x1, py, b.z1, mat('marblebrick'));
  // steps up the front
  for (let k = 0; k < 3; k++) for (let s = (dz ? b.x0 : b.z0); s <= (dz ? b.x1 : b.z1); s++) {
    const x = dz ? s : (dx > 0 ? b.x1 - k : b.x0 + k), z = dz ? (dz > 0 ? b.z1 - k : b.z0 + k) : s;
    for (let yy = py - k + 1; yy <= py; yy++) put(w, x, yy, z, AIR);
    put(w, x, py - k, z, mat('marble'));
  }
  // the cella (a room) at the back, columns all round
  const front = 3, cel = { x0: b.x0 + (dx < 0 ? front : 1), z0: b.z0 + (dz < 0 ? front : 1), x1: b.x1 - (dx > 0 ? front : 1), z1: b.z1 - (dz > 0 ? front : 1) };
  const TP = { ...P, wall: mat('marblebrick'), post: mat('column'), column: mat('column'), trim: mat('marble'), floor: mat('marble') };
  for (let x = b.x0; x <= b.x1; x++) for (let z = b.z0; z <= b.z1; z++) if ((x === b.x0 || x === b.x1 || z === b.z0 || z === b.z1) && (x + z) % 2 === 0) for (let k = 1; k <= 6; k++) put(w, x, py + k, z, mat('column'));
  const top = walls(w, cel, py, TP, r, { floors: 1, fh: 6, frame: 'plain', window: 'open', every: 99 });
  fill(w, b.x0, top - 1 + 1, b.z0, b.x1, top - 1 + 1, b.z1, mat('marble'));
  roof(w, b, top + 1, 'gable', { ...P, roof: mat('rooftile'), gable: mat('marble') }, r, { axis: dz ? 'z' : 'x', over: 0 });
  const [ex, ez] = dz ? [(cel.x0 + cel.x1) >> 1, dz > 0 ? cel.z1 : cel.z0] : [dx > 0 ? cel.x1 : cel.x0, (cel.z0 + cel.z1) >> 1];
  doorway(w, ex, py, ez, L.door, TP, { wide: true, arch: true }); if (C.fix) doorStep(w, ex, py, ez, L.door, TP);
  furnish(w, { x0: cel.x0 + 1, z0: cel.z0 + 1, x1: cel.x1 - 1, z1: cel.z1 - 1, y: py }, 'temple', r, { fix: C.fix, door: L.door, doorAt: [ex - dx, ez - dz], aisle: mat('carpet_red'), templeLight: piece('brazier'), offering: piece('amphora'), altar: piece('pedestal') });
}
// A house round an atrium: rooms round an open middle with a pool, red tiles sloping in.
function domus(w, L, C) {
  if (L.floors > 2 || (L.x1 - L.x0) < 8 || (L.z1 - L.z0) < 8) return building(w, L, C, { use: 'home', floors: Math.max(2, L.floors), roof: 'hip' });   // a tenement (insula)
  const res = building(w, L, C, { use: 'home', floors: 1, roof: 'hip', noWing: true, full: true });
  if (C.ruined) return res;
  const b = res.body, mx = (b.x0 + b.x1) >> 1, mz = (b.z0 + b.z1) >> 1;
  // open the middle to the sky, a pool under it, columns at its corners
  for (let x = mx - 1; x <= mx + 1; x++) for (let z = mz - 1; z <= mz + 1; z++) { clear(w, x, L.y + 1, z, x, res.top + 6, z); put(w, x, L.y, z, mat('water')); }
  for (const [a, c] of [[mx - 2, mz - 2], [mx + 2, mz - 2], [mx - 2, mz + 2], [mx + 2, mz + 2]]) for (let k = 1; k < res.top - L.y; k++) put(w, a, L.y + k, c, mat('column'));
  return res;
}
// An arena: an oval of tiered seats round a sand floor, arched outside.
function arena(w, L, C) {
  const { P } = C, cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2, ax = (L.x1 - L.x0) / 2, az = (L.z1 - L.z0) / 2;
  foundation(w, L, L.y, P, C.colAt, { h: 14, floor: mat('sand'), fix: C.fix });
  for (let x = L.x0; x <= L.x1; x++) for (let z = L.z0; z <= L.z1; z++) {
    const d = Math.hypot((x - cx) / ax, (z - cz) / az);
    if (d > 1) continue;
    if (d > 0.93) { for (let k = 1; k <= 8; k++) put(w, x, L.y + k, z, k % 4 === 2 && (x + z) % 3 === 0 ? AIR : mat('marblebrick')); continue; }
    if (d > 0.6) { const tier = Math.floor((d - 0.6) / 0.33 * 6); for (let k = 1; k <= tier + 1; k++) put(w, x, L.y + k, z, k === tier + 1 ? mat('stoneslab') : mat('marblebrick')); }
  }
}
// Arches of an aqueduct along the lot's length, a channel of water on top.
function aqueduct(w, L, C) {
  const alongX = L.x1 - L.x0 >= L.z1 - L.z0, H = 9;
  foundation(w, L, L.y, C.P, C.colAt, { h: H + 3, floor: C.P.yard, fix: C.fix });
  const mid = alongX ? (L.z0 + L.z1) >> 1 : (L.x0 + L.x1) >> 1;
  for (let t = alongX ? L.x0 : L.z0; t <= (alongX ? L.x1 : L.z1); t++) for (let o = -1; o <= 1; o++) {
    const x = alongX ? t : mid + o, z = alongX ? mid + o : t, a = (t - (alongX ? L.x0 : L.z0)) % 4;
    for (let k = 1; k <= H; k++) { const arch = a !== 0 && k < H - 2 - (a === 2 ? 0 : 1); put(w, x, L.y + k, z, arch ? AIR : mat('marblebrick')); }
    put(w, x, L.y + H + 1, z, o === 0 ? mat('water') : mat('marblebrick'));
  }
}

export default {
  key: 'roman', name: 'Roman', about: 'a grid of paved streets, a forum, column temples, atrium houses, baths, an arena, aqueducts',
  biomes: { prefer: ['meadow', 'savanna', 'flowers', 'shore', 'desert', 'badlands'], avoid: ['glacier', 'icespikes', 'swamp'] },
  plan: 'grid',
  palette: { wall: 'plaster', wall2: 'ochreplaster', post: 'brick', column: 'column', floor: 'flagstone', ceiling: 'darkplanks', found: 'marblebrick', roof: 'rooftile', roof2: 'rooftile', trim: 'brick', gable: 'plaster',
    road: 'flagstone', street: 'flagstone', lane: 'cobbles', plaza: 'marble', plaza2: 'marblebrick', kerb: 'marblebrick', cityWall: 'brick', crenel: 'brick', bridge: 'marblebrick', rail: 'marblebrick', chimney: 'brick', statue: 'marble', yard: 'flagstone', light: 'lantern', lampPost: 'column', rug: 'carpet_red' },
  variants: { desert: { wall: 'sandstone', wall2: 'ochreplaster', post: 'sandstone' }, snow: { roof: 'slatetile', roof2: 'slatetile' } },
  roofs: { hip: 4, gable: 3, flat: 1 }, walls: { banded: 3, plain: 2, base: 1 }, window: 'shutter',
  centre: { kind: 'forum', name: 'Forum', feature: 'statue' },
  civic: { village: ['temple'], town: ['temple', 'bath', 'tavern', 'market', 'hall'], city: ['temple', 'hall', 'arena', 'bath', 'temple', 'market', 'aqueduct', 'tavern', 'park', 'aqueduct'] },
  lots: { temple: [9, 11, 13, 15], arena: [21, 25, 17, 21], bath: [9, 11, 9, 11], aqueduct: [3, 3, 17, 25], hall: [11, 13, 13, 15] },
  build: {
    temple, house: domus, arena, aqueduct,
    centre(w, c, C, s) {
      feature(w, 'statue', s.x, c.y, s.z, C);
      // a colonnade round the forum
      for (let x = c.x0; x <= c.x1; x++) for (let z = c.z0; z <= c.z1; z++) if ((x === c.x0 + 1 || x === c.x1 - 1 || z === c.z0 + 1 || z === c.z1 - 1) && (x + z) % 3 === 0 && Math.abs(x - s.x) > 2 && Math.abs(z - s.z) > 2) for (let k = 1; k <= 4; k++) put(w, x, c.y + k, z, mat('column'));
    },
  },
  trades: ['baker', 'butcher', 'potter', 'merchant', 'jeweller', 'smith', 'apothecary', 'mason', 'spice', 'glassblower', 'tailor'],
  homeTrades: ['farmer', 'cook', 'potter', 'mason', 'merchant', 'scribe'],
  hallTrade: 'scribe',
  people: { colors: [0, 4, 0, 10, 6, 1] },
  props: { any: ['amphora', 'flowers', 'pots', 'barrel', 'bench', 'garden'], shop: ['amphora', 'crate', 'stall'] },
  names: { a: ['Aur', 'Val', 'Cas', 'Lucr', 'Ost', 'Ner', 'Sev', 'Tib', 'Corv', 'Fabr', 'Marc', 'Vel'], b: ['ium', 'ona', 'entum', 'alis', 'ia', 'ensis', 'ara', 'una', 'ica', 'orum', 'anum', 'etum'],
    people: ['Aulus', 'Cassia', 'Decimus', 'Flavia', 'Gaius', 'Julia', 'Livia', 'Marcus', 'Octavia', 'Quintus', 'Sabina', 'Titus'] },
  ships: { style: 'galleon', len: 21, beam: 3, colors: [0, 4], name: 'the trireme' },
  wall: { h: 7 }, wear: 0.35, storey: 4,
  story: { places: { temple: 'temple', hall: 'basilica', arena: 'arena', bath: 'baths', market: 'market', aqueduct: 'aqueduct' },
    roles: { senator: { title: 'Senator', at: 'forum', color: 0 }, centurion: { title: 'Centurion', at: 'basilica', color: 4 }, augur: { title: 'Augur', at: 'temple', color: 10 } } },
};
