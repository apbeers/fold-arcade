// The Jade Dynasty: walled cities in a grid with gate towers over the gates, red-pillared houses under green
// and dark tiled roofs curving up at the corners, pagodas, a palace of courtyards, moon gates in garden walls,
// arched bridges over canals, tea and silk shops, and lantern-hung streets.
import { rng } from '../../noise.js';
import { DIRS } from '../../defs.js';
import { mat, put, fill, clear, piece, foundation, walls, roof, doorway, furnish, doorStep } from '../common.js';
import { building } from '../buildings.js';

// A pagoda: five storeys each a little smaller, each with its own curled roof, a gilded spire.
function pagoda(w, L, C) {
  const { P } = C, r = rng(L.seed | 0), [dx, dz] = DIRS[L.door];
  foundation(w, L, L.y, P, C.colAt, { h: 30, floor: mat('marble'), fix: C.fix });
  const cx = (L.x0 + L.x1) >> 1, cz = (L.z0 + L.z1) >> 1;
  let y = L.y, R = Math.min(L.x1 - L.x0, L.z1 - L.z0) >> 1;
  const PP = { ...P, wall: mat('lacquer'), post: mat('lacquer'), roof: mat('jadetile'), roof2: mat('jadetile') };
  for (let s = 0; s < 5 && R >= 2; s++) {
    const b = { x0: cx - R + 1, z0: cz - R + 1, x1: cx + R - 1, z1: cz + R - 1 };
    const top = walls(w, b, y, PP, r, { floors: 1, fh: 3, frame: 'plain', window: 'screen' });
    if (s === 0) { doorway(w, dz ? cx : (dx > 0 ? b.x1 : b.x0), y, dz ? (dz > 0 ? b.z1 : b.z0) : cz, L.door, PP, { arch: true }); if (C.fix) doorStep(w, dz ? cx : (dx > 0 ? b.x1 : b.x0), y, dz ? (dz > 0 ? b.z1 : b.z0) : cz, L.door, PP); put(w, cx, y + 1, cz, piece('pedestal')); }
    // (with fix: the ladder climbs through the ceiling into the next storey, on a post of its own: the next
    // storey is a block smaller all round, so its wall stands where the old ladder came out)
    // (land 6: none from the top storey, where it climbed into the roof)
    const up = C.fix && R - 1 >= 2 && b.x1 - b.x0 >= 4 && !(C.fix6 && s === 4) ? [b.x0 + 2, b.z0 + 2] : null;
    if (!C.fix) { put(w, b.x0 + 1, y + 1, b.z0 + 1, [mat('ladder')[0], 3]); put(w, b.x0 + 1, y + 2, b.z0 + 1, [mat('ladder')[0], 3]); }
    else if (up) for (let k = y + 1; k <= y + 3; k++) { put(w, up[0] - 1, k, up[1], PP.post); put(w, up[0], k, up[1], [mat('ladder')[0], 3]); }
    roof(w, b, top, 'tiered', PP, r, { over: 1, curl: true });
    fill(w, b.x0 + 1, top, b.z0 + 1, b.x1 - 1, top, b.z1 - 1, mat('darkplanks'));
    if (!C.fix) put(w, b.x0 + 1, top, b.z0 + 1, [mat('ladder')[0], 3]);
    else if (up) put(w, up[0], top, up[1], [mat('ladder')[0], 3]);
    y = top; R -= 1;
  }
  for (let k = 1; k <= 3; k++) put(w, cx, y + k, cz, k === 3 ? mat('giltstone') : mat('jade'));
}
// A palace: a walled courtyard, a hall at the back on a marble terrace, a moon gate in the front wall.
function palace(w, L, C) {
  const { P } = C, r = rng(L.seed | 0), [dx, dz] = DIRS[L.door];
  foundation(w, L, L.y, P, C.colAt, { h: 14, floor: mat('flagstone'), fix: C.fix });
  // the courtyard wall
  for (let x = L.x0; x <= L.x1; x++) for (let z = L.z0; z <= L.z1; z++) if (x === L.x0 || x === L.x1 || z === L.z0 || z === L.z1) { for (let k = 1; k <= 3; k++) put(w, x, L.y + k, z, mat('plaster')); put(w, x, L.y + 4, z, mat('jadetile')); }
  const [ex, ez] = dz ? [(L.x0 + L.x1) >> 1, dz > 0 ? L.z1 : L.z0] : [dx > 0 ? L.x1 : L.x0, (L.z0 + L.z1) >> 1];
  moonGate(w, ex, L.y, ez, L.door);
  // the hall at the back
  const D = 7, hall = dz ? { x0: L.x0 + 2, x1: L.x1 - 2, z0: dz > 0 ? L.z0 + 2 : L.z1 - 2 - D, z1: dz > 0 ? L.z0 + 2 + D : L.z1 - 2 } : { z0: L.z0 + 2, z1: L.z1 - 2, x0: dx > 0 ? L.x0 + 2 : L.x1 - 2 - D, x1: dx > 0 ? L.x0 + 2 + D : L.x1 - 2 };
  fill(w, hall.x0 - 1, L.y + 1, hall.z0 - 1, hall.x1 + 1, L.y + 1, hall.z1 + 1, mat('marble'));
  const HP = { ...P, wall: mat('lacquer'), post: mat('lacquer'), roof: mat('jadetile'), roof2: mat('jadetile'), floor: mat('marble') };
  const top = walls(w, hall, L.y + 1, HP, r, { floors: 1, fh: 5, frame: 'columns', window: 'screen' });
  const [hx, hz] = dz ? [(hall.x0 + hall.x1) >> 1, dz > 0 ? hall.z1 : hall.z0] : [dx > 0 ? hall.x1 : hall.x0, (hall.z0 + hall.z1) >> 1];
  doorway(w, hx, L.y + 1, hz, L.door, HP, { wide: true }); if (C.fix) doorStep(w, hx, L.y + 1, hz, L.door, HP);
  furnish(w, { x0: hall.x0 + 1, z0: hall.z0 + 1, x1: hall.x1 - 1, z1: hall.z1 - 1, y: L.y + 1 }, 'hall', r, { fix: C.fix, door: L.door, doorAt: [hx - dx, hz - dz], rich: true, rug: mat('carpet_red'), light: piece('paperlantern') });
  roof(w, hall, top, 'hip', HP, r, { over: 2, curl: true });
  // the courtyard: a pool, lanterns, two trees
  const mx = (L.x0 + L.x1) >> 1, mz = (L.z0 + L.z1) >> 1;
  for (const [a, b] of [[-3, 0], [3, 0]]) put(w, mx + (dz ? a : 0) + dx * 2, L.y + 1, mz + (dx ? a : 0) + dz * 2, piece('stonelantern'));
}
// A moon gate: a round opening in a wall facing dir.
export function moonGate(w, x, y, z, dir) {
  const [fx, fz] = DIRS[dir], sx = fz ? 1 : 0, sz = fx ? 1 : 0;
  for (let s = -2; s <= 2; s++) for (let k = 1; k <= 4; k++) {
    const d = Math.hypot(s, k - 2.2);
    put(w, x + sx * s, y + k, z + sz * s, d <= 2.2 ? [0, 0] : mat('marble'));
  }
}
// A gate tower over a city gate: a tall hall on the wall, red pillars, a double curled roof.
function gateTower(w, x, y, z, dir, C) {
  const r = rng((x * 31 ^ z * 17) | 0), b = { x0: x - 3, z0: z - 3, x1: x + 3, z1: z + 3 };
  const HP = { ...C.P, wall: mat('lacquer'), post: mat('lacquer'), roof: mat('inktile'), roof2: mat('inktile'), floor: mat('darkplanks') };
  const top = walls(w, b, y, HP, r, { floors: 1, fh: 4, frame: 'columns', window: 'screen' });
  roof(w, b, top, 'tiered', HP, r, { over: 1, curl: true });
  // the upper storey stands on the lower roof: a lacquer drum from its third ring up, then its own roof
  const b2 = { x0: x - 2, z0: z - 2, x1: x + 2, z1: z + 2 };
  for (let k = 3; k <= 4; k++) for (let a = b2.x0; a <= b2.x1; a++) for (let c = b2.z0; c <= b2.z1; c++) {
    const edge = a === b2.x0 || a === b2.x1 || c === b2.z0 || c === b2.z1;
    put(w, a, top + k, c, edge ? ((a === x || c === z) && k === 4 ? mat('paperscreen') : mat('lacquer')) : [0, 0]);
  }
  roof(w, b2, top + 5, 'hip', HP, r, { over: 1, curl: true });
}

export default {
  key: 'dynasty', name: 'Jade Dynasty', about: 'walled grid cities with gate towers, curved green-tiled roofs, pagodas, palace courtyards, moon gates, arched bridges over canals, lantern streets',
  biomes: { prefer: ['meadow', 'river', 'hills', 'blossom', 'bamboo', 'temperate'], avoid: ['glacier', 'dunes'] },
  plan: 'grid', canals: 0.5,
  palette: { wall: 'plaster', wall2: 'ochreplaster', post: 'lacquer', column: 'lacquer', floor: 'darkplanks', ceiling: 'darkplanks', found: 'flagstone', roof: 'jadetile', roof2: 'inktile', trim: 'lacquer', gable: 'plaster',
    road: 'flagstone', street: 'cobbles', lane: 'path', plaza: 'flagstone', plaza2: 'marble', kerb: 'marblebrick', cityWall: 'stonebrick', crenel: 'inktile', bridge: 'marble', rail: 'marble', chimney: 'brick', statue: 'jade', yard: 'flagstone', lampPost: 'lacquer', rug: 'carpet_red', light: 'paperlantern' },
  variants: { snow: { roof: 'inktile' }, desert: { wall: 'mudbrick', roof: 'rooftile' } },
  roofs: { hip: 5, tiered: 2, gable: 2 }, walls: { columns: 2, plain: 3, base: 1 }, window: 'screen', inLight: 'paperlantern', table: 'lowtable', curlRoofs: true,
  centre: { kind: 'palacesquare', name: 'Palace square', feature: 'statue' },
  civic: { village: ['temple'], town: ['temple', 'tavern', 'market', 'hall'], city: ['palace', 'pagoda', 'tavern', 'market', 'hall', 'temple', 'park', 'pagoda'] },
  lots: { palace: [19, 23, 17, 21], pagoda: [9, 11, 9, 11] },
  build: {
    palace, pagoda, temple: pagoda,
    gate: gateTower,
    lamp: (w, x, y, z) => { put(w, x, y + 1, z, mat('lacquer')); put(w, x, y + 2, z, mat('lacquer')); put(w, x, y + 3, z, piece('paperlantern')); },
  },
  trades: ['teamaster', 'silk', 'jeweller', 'potter', 'apothecary', 'scribe', 'lampmaker', 'merchant', 'baker', 'spice', 'tailor'],
  homeTrades: ['farmer', 'fisher', 'weaver', 'scholar', 'gardener', 'cook'],
  hallTrade: 'scholar',
  people: { colors: [4, 9, 8, 6, 10, 0] },
  props: { any: ['lantern', 'pots', 'garden', 'bench', 'flowers'], shop: ['awning', 'stall', 'crate', 'sign'] },
  names: { a: ['Jin', 'Lian', 'Shu', 'Hua', 'Wen', 'Qing', 'Ming', 'Yun', 'Bai', 'Feng', 'Lu', 'Zhen'], b: ['zhou', 'ling', 'yang', 'he', 'shan', 'du', 'an', 'cheng', 'ning', 'xi', 'tai', 'ping'],
    people: ['An', 'Bao', 'Chen', 'Fei', 'Hong', 'Jia', 'Lei', 'Mei', 'Ning', 'Qiao', 'Shen', 'Yue'] },
  ships: { style: 'junk', len: 17, beam: 3, colors: [4, 6], name: 'the junk' },
  wall: { h: 8 }, wear: 0.25, storey: 4,
  story: { places: { palace: 'palace', pagoda: 'pagoda', tavern: 'teahouse', hall: 'examination hall', market: 'silk market' },
    roles: { magistrate: { title: 'Magistrate', at: 'palace', color: 4 }, scholar: { title: 'Scholar', at: 'examination hall', color: 9 }, merchant: { title: 'Silk merchant', at: 'silk market', color: 10 } } },
};
