// Norse: steadings of longhouses under turf roofs round a mead hall, rune stones at the crossings, a
// palisade of logs, and harbours where longships with striped sails are drawn up.
import { rng } from '../../noise.js';
import { DIRS } from '../../defs.js';
import { mat, put, fill, piece, foundation, walls, roof, doorway, furnish, props, wear, ruin, doorStep } from '../common.js';

// A longhouse: long and low, log posts, plank walls, a turf roof down nearly to the ground, a hearth down the
// middle, benches and beds along the walls. big: the mead hall (taller, carved gable posts, long tables).
function longhouse(w, L, C, big = false) {
  const { P } = C, r = rng(L.seed | 0), [dx, dz] = DIRS[L.door];
  foundation(w, L, L.y, P, C.colAt, { h: 12, floor: P.yard, fix: C.fix });
  // long across the lot, the door in a long side
  const b = { x0: L.x0 + (dz ? 0 : 1), z0: L.z0 + (dz ? 1 : 0), x1: L.x1 - (dz ? 0 : 1), z1: L.z1 - (dz ? 1 : 0) };
  fill(w, b.x0, L.y, b.z0, b.x1, L.y, b.z1, P.floor);
  const fh = big ? 5 : 3;
  const top = walls(w, b, L.y, P, r, { floors: 1, fh, frame: 'timber', window: big ? 'shutter' : 'open', every: 4 });
  roof(w, b, top - 1, 'turf', P, r, { axis: dz ? 'x' : 'z', over: 1, snow: C.snow, holes: C.ruined ? 0.4 : 0 });
  const [ex, ez] = dz ? [(b.x0 + b.x1) >> 1, dz > 0 ? b.z1 : b.z0] : [dx > 0 ? b.x1 : b.x0, (b.z0 + b.z1) >> 1];
  doorway(w, ex, L.y, ez, L.door, P, { wide: big }); if (C.fix) doorStep(w, ex, L.y, ez, L.door, P);
  // carved posts at the gable ends, reaching up past the ridge
  for (const [gx, gz] of dz ? [[b.x0, (b.z0 + b.z1) >> 1], [b.x1, (b.z0 + b.z1) >> 1]] : [[(b.x0 + b.x1) >> 1, b.z0], [(b.x0 + b.x1) >> 1, b.z1]]) {
    const span = dz ? b.z1 - b.z0 : b.x1 - b.x0;
    for (let k = 0; k <= (span >> 1) + 2; k++) put(w, gx, top - 1 + k, gz, mat('darklog'));
  }
  if (C.ruined) { ruin(w, b, L.y, top + 4, r, P); return; }
  // the long hearth down the middle
  const mx = (b.x0 + b.x1) >> 1, mz = (b.z0 + b.z1) >> 1, len = dz ? b.x1 - b.x0 : b.z1 - b.z0;
  for (let t = -Math.floor(len / 4); t <= Math.floor(len / 4); t++) { const x = dz ? mx + t : mx, z = dz ? mz : mz + t; put(w, x, L.y, z, mat('cobbles')); if (t === 0) put(w, x, L.y + 1, z, mat('campfire')); }
  furnish(w, { x0: b.x0 + 1, z0: b.z0 + 1, x1: b.x1 - 1, z1: b.z1 - 1, y: L.y }, big ? 'hall' : 'home', r, { fix: C.fix, door: L.door, doorAt: [ex - dx, ez - dz], bed: L.color, light: piece('brazier'), hallLight: piece('brazier'), seat: 'stool', family: true });
  props(w, b, ['woodpile', 'barrel', 'line', 'hay', 'cart'].slice(0, 1 + Math.round(C.detail * 2)), r, { door: L.door, y: L.y, P, fix: C.fix, colAt: C.colAt });
  wear(w, b, L.y, top, 0.5 * L.age, r);
}
// A rune stone: a standing slab carved with a coil (relief), on the crossing of two ways.
function runestone(w, x, y, z) {
  put(w, x, y + 1, z, mat('relief')); put(w, x, y + 2, z, mat('relief')); put(w, x, y + 3, z, mat('relief'));
  put(w, x + 1, y + 1, z, mat('stone')); put(w, x - 1, y + 1, z, piece('brazier'));
}

export default {
  key: 'norse', name: 'Norse', about: 'longhouses under turf roofs, a mead hall, rune stones, longships in the harbour',
  biomes: { prefer: ['taiga', 'tundra', 'snowy', 'stonyshore', 'shore', 'highlands', 'coast', 'snow'], avoid: ['desert', 'dunes', 'jungle', 'savanna', 'badlands'] },
  plan: 'organic',
  palette: { wall: 'darkplanks', post: 'darklog', beam: 'darklog', floor: 'pineplanks', found: 'stone', roof: 'darkplanks', gable: 'darkplanks', road: 'gravel', street: 'path', lane: 'path', plaza: 'gravel', plaza2: 'cobbles', kerb: 'stone',
    cityWall: 'pinelog', crenel: 'pinelog', bridge: 'pineplanks', rail: 'pinelog', chimney: 'stone', light: 'lantern', lampPost: 'pinelog' },
  variants: { snow: { wall: 'pineplanks', floor: 'pineplanks' }, desert: { roof: 'thatch', found: 'sandstone' } },
  roofs: { turf: 4, gable: 1 }, walls: { timber: 3, plain: 1 }, window: 'open', chimney: false,
  centre: { kind: 'thingstead', name: 'Thingstead', feature: 'firepit' },
  civic: { village: ['hall'], town: ['hall', 'store', 'workshop'], city: ['hall', 'hall', 'store', 'temple', 'workshop', 'market'] },
  lots: { house: [6, 7, 11, 15], hall: [9, 11, 17, 21] },
  build: { house: (w, L, C) => longhouse(w, L, C), hall: (w, L, C) => longhouse(w, L, C, true), lamp: (w, x, y, z, C) => ((x + z) % 3 === 0 ? runestone(w, x, y, z) : (put(w, x, y + 1, z, C.P.lampPost), put(w, x, y + 2, z, mat('lantern')))) },
  trades: ['smith', 'fisher', 'shipwright', 'butcher', 'weaver', 'fletcher', 'merchant', 'armourer'],
  homeTrades: ['fisher', 'shepherd', 'farmer', 'smith', 'shipwright'],
  hallTrade: 'brewer',
  people: { colors: [3, 9, 4, 1, 8, 2] },
  props: { any: ['woodpile', 'barrel', 'line', 'hay', 'cart'], shop: ['barrel', 'crate', 'woodpile'] },
  names: { a: ['Rav', 'Ulf', 'Skar', 'Thor', 'Frey', 'Hjal', 'Sig', 'Bjorn', 'Eir', 'Grim', 'Haf', 'Kol'], b: ['vik', 'heim', 'fjord', 'stad', 'nes', 'by', 'dal', 'holm', 'vang', 'gard', 'sund', 'berg'],
    people: ['Asa', 'Bodvar', 'Dagny', 'Eyvind', 'Freya', 'Gunnar', 'Halla', 'Ingrid', 'Orm', 'Ragna', 'Sten', 'Thyra'] },
  ships: { style: 'longship', len: 19, beam: 2, colors: [4, 0], name: 'the longship' },
  wall: { h: 5 }, wallTop: null, wear: 0.5, storey: 4,
  story: { places: { hall: 'meadhall', temple: 'grove', store: 'boathouse' },
    roles: { jarl: { title: 'Jarl', at: 'meadhall', color: 4 }, skald: { title: 'Skald', at: 'meadhall', color: 8 }, seer: { title: 'Seer', at: 'thingstead', color: 10 } } },
};
