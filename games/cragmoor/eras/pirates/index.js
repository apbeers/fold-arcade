// Pirates and ships (the Pirate Isles): port towns on the coast with a harbour of piers and ships at anchor
// you can board (captain's cabin, hold, crow's nest), a tavern, a governor's house, a fort with cannons on a
// headland, coves with wrecks, and buried treasure on the islands. Crews are friendly or hostile by the
// recipe (settlements.crews).
import { rng } from '../../noise.js';
import { DIRS } from '../../defs.js';
import { mat, put, fill, clear, piece, foundation, walls, roof, doorway, furnish, doorStep } from '../common.js';
import { building } from '../buildings.js';

// A fort: a low square of stone with a parapet, cannons on every side, a flag tower and a powder store.
function fort(w, L, C) {
  const { P } = C, r = rng(L.seed | 0), [dx, dz] = DIRS[L.door];
  foundation(w, L, L.y, P, C.colAt, { h: 12, floor: mat('stonebrick'), fix: C.fix });
  for (let x = L.x0; x <= L.x1; x++) for (let z = L.z0; z <= L.z1; z++) {
    const edge = x === L.x0 || x === L.x1 || z === L.z0 || z === L.z1;
    if (!edge) continue;
    for (let k = 1; k <= 3; k++) put(w, x, L.y + k, z, mat('stonebrick'));
    put(w, x, L.y + 4, z, (x + z) % 2 ? mat('stonebrick') : [0, 0]);
  }
  // a firing step inside, cannons along it
  for (let x = L.x0 + 1; x <= L.x1 - 1; x++) for (let z = L.z0 + 1; z <= L.z1 - 1; z++) {
    const ring = x === L.x0 + 1 || x === L.x1 - 1 || z === L.z0 + 1 || z === L.z1 - 1;
    if (ring) { put(w, x, L.y + 1, z, mat('stonebrick')); put(w, x, L.y + 2, z, mat('stonebrick')); }
  }
  for (const [x, z, f] of [[(L.x0 + L.x1) >> 1, L.z0 + 1, 0], [(L.x0 + L.x1) >> 1, L.z1 - 1, 2], [L.x0 + 1, (L.z0 + L.z1) >> 1, 3], [L.x1 - 1, (L.z0 + L.z1) >> 1, 1], [L.x0 + 1, L.z0 + 1, 0], [L.x1 - 1, L.z1 - 1, 2]]) put(w, x, L.y + 3, z, piece('cannon', f));
  const [ex, ez] = dz ? [(L.x0 + L.x1) >> 1, dz > 0 ? L.z1 : L.z0] : [dx > 0 ? L.x1 : L.x0, (L.z0 + L.z1) >> 1];
  clear(w, ex, L.y + 1, ez, ex, L.y + 2, ez); clear(w, ex - dx, L.y + 1, ez - dz, ex - dx, L.y + 2, ez - dz);
  put(w, ex - dx, L.y + 3, ez - dz, mat('stonebrick'));
  // the powder store and flag tower in the middle
  const mx = (L.x0 + L.x1) >> 1, mz = (L.z0 + L.z1) >> 1, b = { x0: mx - 2, z0: mz - 2, x1: mx + 2, z1: mz + 2 };
  const top = walls(w, b, L.y, { ...P, wall: mat('stonebrick'), post: mat('stonebrick') }, r, { floors: 1, fh: 4, frame: 'plain', window: 'slit' });
  doorway(w, dz ? mx : (dx > 0 ? b.x1 : b.x0), L.y, dz ? (dz > 0 ? b.z1 : b.z0) : mz, L.door, P, {}); if (C.fix) doorStep(w, dz ? mx : (dx > 0 ? b.x1 : b.x0), L.y, dz ? (dz > 0 ? b.z1 : b.z0) : mz, L.door, P);
  fill(w, b.x0, top, b.z0, b.x1, top, b.z1, mat('stonebrick'));
  furnish(w, { x0: b.x0 + 1, z0: b.z0 + 1, x1: b.x1 - 1, z1: b.z1 - 1, y: L.y }, 'store', r, { fix: C.fix, door: L.door, doorAt: [-9999, -9999] });
  for (let k = 1; k <= 6; k++) put(w, mx, top + k, mz, mat('darklog'));
  for (let k = 0; k < 3; k++) put(w, mx + 1, top + 6 - k, mz, mat(C.crews === 'hostile' ? 'wool_charcoal' : 'wool_red'));
}
// The governor's house: a big two-storey house with a columned porch and a balcony, a garden behind a fence.
function governor(w, L, C) {
  const res = building(w, L, C, { use: 'hall', floors: 2, roof: 'hip', frame: 'columns', window: 'shutter', noWing: false, props: ['lamp', 'garden', 'flowers', 'bench', 'pots'] });
  return res;
}
// A tavern by the water: barrels and crates outside, a sign, a room upstairs.
function tavern(w, L, C) {
  return building(w, L, C, { use: 'tavern', floors: 2, roof: 'gable', frame: 'timber', props: ['lamp', 'sign', 'barrel', 'crate', 'barrel', 'bench'] });
}

export default {
  key: 'pirates', name: 'Pirate Isles', about: 'port towns with harbours and ships at anchor you can board, taverns, a governor’s house, cannon forts on headlands, wrecks, buried treasure',
  biomes: { prefer: ['shore', 'reef', 'coast', 'islands', 'jungle', 'mangrove'], avoid: ['glacier', 'mountains', 'tundra'] },
  plan: 'organic', docks: 2, stilts: true,
  palette: { wall: 'ochreplaster', wall2: 'plaster', post: 'darkplanks', floor: 'pineplanks', ceiling: 'darkplanks', found: 'stonebrick', roof: 'rooftile', roof2: 'rooftile', trim: 'darkplanks', gable: 'pineplanks',
    road: 'cobbles', street: 'sand', lane: 'sand', plaza: 'cobbles', plaza2: 'flagstone', kerb: 'stonebrick', cityWall: 'stonebrick', crenel: 'stonebrick', bridge: 'pineplanks', rail: 'fence', statue: 'stonebrick', yard: 'sand', deck: 'pineplanks', rug: 'carpet_red' },
  variants: { snow: { wall: 'pineplanks', roof: 'slatetile' }, jungle: { roof: 'thatch', wall: 'acaciaplanks' }, temperate: { wall: 'plaster' } },
  roofs: { gable: 4, hip: 2, shed: 1 }, walls: { timber: 2, plain: 3 }, window: 'shutter',
  centre: { kind: 'harbourfront', name: 'Harbour square', feature: 'statue' },
  civic: { village: ['tavern'], town: ['tavern', 'fort', 'hall', 'market', 'store'], city: ['fort', 'tavern', 'hall', 'market', 'tavern', 'store', 'temple', 'fort'] },
  lots: { fort: [13, 15, 13, 15], hall: [11, 13, 11, 13] },
  build: { fort, hall: governor, tavern, centre(w, c, C, s) { put(w, s.x + 3, c.y + 1, s.z, piece('cannon', 1)); put(w, s.x - 3, c.y + 1, s.z, piece('cannon', 3)); } },
  trades: ['quartermaster', 'shipwright', 'brewer', 'merchant', 'sailor', 'smith', 'cartographer', 'tailor', 'spice', 'fisher'],
  homeTrades: ['fisher', 'sailor', 'cook', 'carpenter', 'cartographer'],
  hallTrade: 'quartermaster',
  people: { colors: [4, 2, 9, 0, 3, 6] },
  props: { any: ['barrel', 'crate', 'line', 'barrel', 'pots', 'cart'], shop: ['barrel', 'crate', 'awning', 'sign'] },
  names: { a: ['Rum', 'Skull', 'Gull', 'Salt', 'Black', 'Cutlass', 'Parrot', 'Tide', 'Coral', 'Squall', 'Driftwood', 'Doubloon'], b: [' Cove', ' Bay', ' Harbour', ' Key', ' Reach', ' Landing', ' Point', ' Haven', ' Rock', ' Hollow', ' Strand', ' Sound'],
    people: ['Anne', 'Barnaby', 'Delphine', 'Flint', 'Grace', 'Hob', 'Ishmael', 'Molly', 'Ned', 'Ruby', 'Silas'] },
  boat: 'sloop',
  ships: { style: 'galleon', len: 23, beam: 4, colors: [0, 2], name: 'the galleon', sloops: 2 },
  wall: { h: 5 }, wear: 0.45, storey: 4,
  story: { places: { fort: 'fort', tavern: 'tavern', hall: "governor's house", market: 'market' },
    roles: { captain: { title: 'Captain', at: 'ship', color: 2 }, governor: { title: 'Governor', at: "governor's house", color: 9 }, quartermaster: { title: 'Quartermaster', at: 'tavern', color: 4 } } },
};
