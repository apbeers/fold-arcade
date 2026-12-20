// Samurai (the Blossom Shogunate): towns climbing hillsides in terraces, dark timber and paper-screen houses
// under curved tiled roofs, a castle keep of stacked roofs on a sloping stone base, lacquered gateways on the
// way in, tea houses, a training hall, blossom courtyards with stone lanterns, and rice paddies on the steps.
import { rng } from '../../noise.js';
import { DIRS } from '../../defs.js';
import { mat, put, fill, clear, piece, foundation, walls, roof, doorway, furnish, doorStep } from '../common.js';
import { building } from '../buildings.js';

// The castle keep: a battered stone base, then three storeys each smaller, each under its own curled roof.
function keep(w, L, C) {
  const { P } = C, r = rng(L.seed | 0), [dx, dz] = DIRS[L.door];
  foundation(w, L, L.y, P, C.colAt, { h: 26, floor: mat('stonebrick'), fix: C.fix });
  const base = 4;
  for (let k = 1; k <= base; k++) {
    const i = k >> 1;
    for (let x = L.x0 + i; x <= L.x1 - i; x++) for (let z = L.z0 + i; z <= L.z1 - i; z++) if (x === L.x0 + i || x === L.x1 - i || z === L.z0 + i || z === L.z1 - i || k === base) put(w, x, L.y + k, z, k === base ? mat('stonebrick') : mat('granite'));
  }
  let y = L.y + base, b = { x0: L.x0 + 2, z0: L.z0 + 2, x1: L.x1 - 2, z1: L.z1 - 2 };
  // the way up into the base: a passage and a ladder
  const [ex, ez] = dz ? [(L.x0 + L.x1) >> 1, dz > 0 ? L.z1 : L.z0] : [dx > 0 ? L.x1 : L.x0, (L.z0 + L.z1) >> 1];
  for (let t = 0; t < 4; t++) clear(w, ex - dx * t, L.y + 1, ez - dz * t, ex - dx * t, L.y + 2, ez - dz * t);
  doorway(w, ex - dx * 2, L.y, ez - dz * 2, L.door, P, {}); if (C.fix) doorStep(w, ex - dx * 2, L.y, ez - dz * 2, L.door, P);
  for (let k = 1; k <= base; k++) put(w, ex - dx * 4, L.y + k, ez - dz * 4, [mat('ladder')[0], (L.door + 2) & 3]);
  // (land 6: a pillar behind it; the base is hollow, and the ladder leaned on nothing)
  if (C.fix6) for (let k = 1; k < base; k++) put(w, ex - dx * 5, L.y + k, ez - dz * 5, mat('granite'));
  clear(w, ex - dx * 4, y, ez - dz * 4, ex - dx * 4, y, ez - dz * 4);
  const KP = { ...P, wall: mat('plaster'), post: mat('darkplanks'), roof: mat('inktile'), roof2: mat('inktile'), floor: mat('darkplanks') };
  let came = C.fix ? [ex - dx * 4, ez - dz * 4] : null;       // where the last ladder came up
  for (let s = 0; s < 3 && b.x1 - b.x0 >= 4 && b.z1 - b.z0 >= 4; s++) {
    // (with fix: the ladder stands on a post inside the next storey's footprint and climbs into it, with
    // nothing put round its foot; the top storey has none, under the roof)
    const last = s === 2 || b.x1 - b.x0 - 4 < 4 || b.z1 - b.z0 - 4 < 4;
    const lad = C.fix ? (last ? null : [b.x0 + 3, b.z0 + 3]) : [b.x0 + 1, b.z0 + 1];
    const top = walls(w, b, y, KP, r, { floors: 1, fh: 4, frame: 'banded', window: 'slit' });
    // (land 6: a way out onto the roof below, on the door's side; it could only be looked at)
    let out = null;
    if (C.fix6 && s > 0) {
      out = dz ? [(b.x0 + b.x1) >> 1, dz > 0 ? b.z1 : b.z0] : [dx > 0 ? b.x1 : b.x0, (b.z0 + b.z1) >> 1];
      clear(w, out[0], y + 1, out[1], out[0], y + 2, out[1]);
    }
    // (with fix: the ladder first, so the furniture keeps off it, and nothing round where the last one came up)
    if (C.fix && lad) for (let k = y + 1; k < top; k++) { put(w, lad[0] - 1, k, lad[1], KP.post); put(w, lad[0], k, lad[1], [mat('ladder')[0], 3]); }
    const keep = C.fix ? (came || lad || [-9999, -9999]) : [-9999, -9999];
    if (s === 0) furnish(w, { x0: b.x0 + 1, z0: b.z0 + 1, x1: b.x1 - 1, z1: b.z1 - 1, y }, 'barracks', r, { fix: C.fix, door: L.door, doorAt: keep });
    else furnish(w, { x0: b.x0 + 1, z0: b.z0 + 1, x1: b.x1 - 1, z1: b.z1 - 1, y }, s === 2 ? 'hall' : 'store', r, { fix: C.fix, door: L.door, doorAt: keep, rich: true, rug: mat('tatami') });
    if (!C.fix) for (let k = y + 1; k < top; k++) put(w, lad[0], k, lad[1], [mat('ladder')[0], 3]);
    if (out) clear(w, out[0] - dx, y + 1, out[1] - dz, out[0] - dx, y + 2, out[1] - dz);   // nothing in front of it
    came = lad;
    roof(w, b, top, s === 2 ? 'hip' : 'tiered', KP, r, { over: 2, curl: true, tip: s === 2 ? mat('giltstone') : null });
    y = top; b = { x0: b.x0 + 2, z0: b.z0 + 2, x1: b.x1 - 2, z1: b.z1 - 2 };
    clear(w, b.x0 + 1, y, b.z0 + 1, b.x1 - 1, y + 1, b.z1 - 1);
    fill(w, b.x0, y, b.z0, b.x1, y, b.z1, KP.floor);
    if (C.fix && lad) put(w, lad[0], y, lad[1], [mat('ladder')[0], 3]);
  }
}
// A lacquered gateway: two posts, two cross beams, the top one curving up at its ends.
export function gateway(w, x, y, z, dir, span = 3) {
  const [fx, fz] = DIRS[dir], sx = fz ? 1 : 0, sz = fx ? 1 : 0, L = mat('lacquer'), I = mat('inktile');
  for (const s of [-span, span]) for (let k = 1; k <= 5; k++) put(w, x + sx * s, y + k, z + sz * s, L);
  for (let s = -span - 1; s <= span + 1; s++) put(w, x + sx * s, y + 4, z + sz * s, L);
  for (let s = -span - 2; s <= span + 2; s++) put(w, x + sx * s, y + 6 + (Math.abs(s) === span + 2 ? 1 : 0), z + sz * s, I);
  for (let s = -span - 1; s <= span + 1; s++) put(w, x + sx * s, y + 6, z + sz * s, L);
}
// A tea house: a low house on a stone step, paper walls, a wide curled roof, low tables and a garden.
function teahouse(w, L, C) {
  const res = building(w, L, C, { use: 'tavern', floors: 1, roof: 'hip', frame: 'timber', window: 'screen', props: ['lantern', 'garden', 'flowers', 'bench'] });
  return res;
}
// A training hall: one long room with a polished floor, racks of weapons, banners.
function dojo(w, L, C) {
  return building(w, L, C, { use: 'barracks', floors: 1, roof: 'gable', frame: 'timber', window: 'screen', noWing: true, props: ['lantern', 'bench'] });
}
// A blossom courtyard: gravel raked round stones, blossom trees, a pond, stone lanterns.
function courtyard(w, L, C) {
  const r = rng(L.seed | 0);
  foundation(w, L, L.y, C.P, C.colAt, { h: 10, floor: mat('gravel'), fix: C.fix });
  const cx = (L.x0 + L.x1) >> 1, cz = (L.z0 + L.z1) >> 1;
  fill(w, cx - 1, L.y, cz - 2, cx + 1, L.y, cz + 1, mat('water'));
  put(w, cx, L.y, cz, mat('lilypad'));
  for (const [x, z] of [[L.x0 + 1, L.z0 + 1], [L.x1 - 1, L.z1 - 1], [L.x0 + 1, L.z1 - 1], [L.x1 - 1, L.z0 + 1]]) put(w, x, L.y + 1, z, piece('stonelantern'));
  for (let i = 0; i < 3; i++) {
    const x = L.x0 + 2 + Math.floor(r() * (L.x1 - L.x0 - 3)), z = L.z0 + 2 + Math.floor(r() * (L.z1 - L.z0 - 3));
    if (Math.abs(x - cx) < 3 && Math.abs(z - cz) < 3) continue;
    for (let k = 1; k <= 3; k++) put(w, x, L.y + k, z, mat('cherrylog'));
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let k = 3; k <= 4; k++) if (Math.abs(a) + Math.abs(b) < (k === 3 ? 4 : 2) && w.get(x + a, L.y + k, z + b) === 0) put(w, x + a, L.y + k, z + b, mat('cherryleaves'));
    put(w, x + 1, L.y, z, mat('petals'));
  }
  put(w, L.x0 + 2, L.y + 1, cz, mat('mossrubble'));
}
// Rice paddies: shallow water in banked squares, a path between.
function paddy(w, L, C) {
  foundation(w, L, L.y, C.P, C.colAt, { h: 6, floor: mat('mud'), fix: C.fix });
  for (let x = L.x0; x <= L.x1; x++) for (let z = L.z0; z <= L.z1; z++) {
    const bank = x === L.x0 || x === L.x1 || z === L.z0 || z === L.z1 || (x - L.x0) % 5 === 0;
    put(w, x, L.y, z, bank ? mat('turf') : mat('water'));
    if (!bank && (x + z) % 2 === 0) put(w, x, L.y + 1, z, mat('cane'));
  }
}

export default {
  key: 'samurai', name: 'Blossom Shogunate', about: 'terraced hill towns, curved tiled roofs, a castle keep on a stone base, gateways, tea houses, dojos, blossom courtyards, rice paddies',
  biomes: { prefer: ['blossom', 'birch', 'hills', 'forest', 'mountains', 'temperate'], avoid: ['desert', 'dunes', 'badlands', 'saltflats'] },
  plan: 'terraced',
  palette: { wall: 'paperscreen', wall2: 'plaster', post: 'darkplanks', column: 'lacquer', floor: 'tatami', ceiling: 'darkplanks', found: 'granite', roof: 'inktile', roof2: 'inktile', trim: 'darkplanks', gable: 'plaster',
    road: 'gravel', street: 'gravel', lane: 'path', plaza: 'gravel', plaza2: 'flagstone', kerb: 'granite', cityWall: 'plaster', crenel: 'inktile', bridge: 'lacquer', rail: 'lacquer', chimney: 'granite', statue: 'granite', yard: 'gravel', lampPost: 'granite', rug: 'tatami', window: 'paperscreen' },
  variants: { snow: { wall: 'plaster' }, desert: { wall: 'plaster', roof: 'rooftile' } },
  roofs: { hip: 4, tiered: 2, gable: 2 }, walls: { timber: 4, plain: 1 }, window: 'screen', chimney: false, inLight: 'paperlantern', table: 'lowtable', curlRoofs: true,
  centre: { kind: 'shrineyard', name: 'Shrine yard', feature: 'shrine' },
  civic: { village: ['park', 'farm'], town: ['tavern', 'hall', 'park', 'farm', 'market'], city: ['keep', 'tavern', 'hall', 'park', 'tavern', 'market', 'farm', 'temple'] },
  lots: { keep: [15, 17, 15, 17], park: [9, 11, 9, 11], farm: [11, 13, 9, 11] },
  build: {
    keep, tavern: teahouse, hall: dojo, park: courtyard, farm: paddy,
    lamp: (w, x, y, z) => put(w, x, y + 1, z, piece('stonelantern')),
    centre(w, c, C, s) {
      const [dx, dz] = DIRS[C.site?.plan?.centre?.door ?? 2];
      gateway(w, s.x + dx * 4, c.y, s.z + dz * 4, dz ? 0 : 1, 2);
      for (const [a, b] of [[-3, -3], [3, 3], [-3, 3], [3, -3]]) put(w, s.x + a, c.y + 1, s.z + b, piece('stonelantern'));
    },
  },
  trades: ['teamaster', 'silk', 'potter', 'armourer', 'fletcher', 'carpenter', 'baker', 'merchant', 'apothecary', 'scribe'],
  homeTrades: ['farmer', 'fisher', 'carpenter', 'potter', 'weaver', 'gardener'],
  hallTrade: 'guard',
  people: { colors: [2, 9, 4, 0, 10, 8] },
  props: { any: ['lantern', 'garden', 'pots', 'bench', 'woodpile'], shop: ['crate', 'stall', 'lantern'] },
  names: { a: ['Aki', 'Haru', 'Kiri', 'Mizu', 'Taka', 'Yori', 'Sena', 'Hoshi', 'Kumo', 'Natsu', 'Tsuru', 'Uki'], b: ['mura', 'zawa', 'hara', 'oka', 'yama', 'kawa', 'tani', 'shima', 'no', 'ji', 'saka', 'ura'],
    people: ['Aiko', 'Daisen', 'Emi', 'Goro', 'Hana', 'Isamu', 'Kaede', 'Masaru', 'Nao', 'Rin', 'Sora', 'Toma'] },
  ships: { style: 'junk', len: 13, beam: 2, colors: [0, 2], name: 'the river boat' },
  wall: { h: 6 }, wear: 0.3, storey: 4,
  story: { places: { keep: 'castle', hall: 'dojo', tavern: 'teahouse', park: 'blossom court', temple: 'shrine' },
    roles: { daimyo: { title: 'Lord of the castle', at: 'castle', color: 10 }, sensei: { title: 'Sword teacher', at: 'dojo', color: 2 }, teamaster: { title: 'Tea master', at: 'teahouse', color: 7 } } },
};
