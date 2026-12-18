// Rivet Raid: the three missions. Each is built from code into a tile grid (16 px tiles)
// plus a list of spawns that appear as the camera reaches them. Built again on load, so
// nothing here is saved: only the game state in game.js is.
//
// Tiles: 0 air, 1 ground, 2 one-way platform (stand on it, jump up through it, down+A to
// drop), 3 metal (solid), 4 hazard liquid (water, slag: deadly).

export const TILE = 16;
export const ROWS = 28;                 // every level is 28 tiles (448 px) tall
export const T = { AIR: 0, GROUND: 1, PLAT: 2, METAL: 3, HAZARD: 4 };

function builder(cols) {
  const tiles = new Uint8Array(cols * ROWS);
  const spawns = [];
  const set = (c, r, t) => { if (c >= 0 && c < cols && r >= 0 && r < ROWS) tiles[r * cols + c] = t; };
  const b = {
    cols, tiles, spawns,
    // solid ground from `row` down, for columns c0..c1
    ground(c0, c1, row) { for (let c = c0; c <= c1; c++) for (let r = 0; r < ROWS; r++) set(c, r, r >= row ? T.GROUND : T.AIR); },
    // a gap with deadly liquid at the bottom
    pit(c0, c1, level = 24) { for (let c = c0; c <= c1; c++) for (let r = 0; r < ROWS; r++) set(c, r, r >= level ? T.HAZARD : T.AIR); },
    // a solid metal block (wrecks, walls, buildings)
    block(c0, c1, r0, r1) { for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) set(c, r, T.METAL); },
    plat(c0, c1, row) { for (let c = c0; c <= c1; c++) set(c, row, T.PLAT); },
    // something to spawn when the camera gets near column c
    at(c, type, o = {}) { spawns.push({ x: c * TILE + 8, type, ...o }); },
  };
  return b;
}

// ---------------------------------------------------------------- 1: Rustwater Shore
function shore() {
  const b = builder(204);
  b.ground(0, 30, 22);
  b.at(10, 'crate', { drop: 'G' });
  b.at(16, 'crate');
  b.at(21, 'rifle'); b.at(25, 'pris', { drop: 'H' }); b.at(28, 'rifle');
  b.pit(31, 33);
  b.ground(34, 60, 22);
  b.block(42, 48, 19, 21);                        // a beached hull
  b.plat(40, 41, 20);
  b.at(45, 'turret', { row: 19 });
  b.at(38, 'rifle'); b.at(52, 'grenadier'); b.at(57, 'shield');
  b.ground(61, 82, 21);
  b.plat(66, 72, 17);
  b.at(69, 'crate', { row: 17, drop: 'S' });
  b.at(64, 'rifle'); b.at(72, 'rifle'); b.at(76, 'jet'); b.at(79, 'barrel');
  b.ground(83, 100, 21);
  b.at(86, 'mech');
  b.at(90, 'rifle'); b.at(93, 'rifle'); b.at(95, 'pris', { drop: 'R' }); b.at(98, 'grenadier');
  b.pit(101, 103);
  b.ground(104, 130, 22);
  b.at(109, 'barrel'); b.at(111, 'barrel');
  b.at(114, 'shield'); b.at(117, 'rifle'); b.at(124, 'tank');
  b.ground(131, 136, 21); b.ground(137, 142, 20); b.ground(143, 150, 19);
  b.at(138, 'jet'); b.at(141, 'jet'); b.at(146, 'grenadier'); b.at(149, 'pris', { drop: 'F' });
  b.ground(151, 155, 20); b.ground(156, 176, 22);
  b.block(160, 162, 19, 21);
  b.at(161, 'turret', { row: 19 });
  b.at(158, 'rifle'); b.at(166, 'rifle'); b.at(169, 'shield'); b.at(172, 'crate', { drop: 'G' });
  b.ground(177, 203, 22);
  b.block(202, 203, 0, 21);
  b.at(181, 'boss', { kind: 'dredger' });
  return { ...b, name: 'Rustwater Shore', arena: 182 * TILE, theme: 'shore', start: [3 * TILE, 21 * TILE] };
}

// ---------------------------------------------------------------- 2: Smelter Heights
function smelter() {
  const b = builder(214);
  b.ground(0, 24, 22);
  b.at(8, 'crate', { drop: 'H' });
  b.at(14, 'rifle'); b.at(18, 'shield'); b.at(22, 'grenadier');
  b.pit(25, 27);
  b.ground(28, 50, 22);
  b.block(34, 37, 19, 21); b.block(44, 47, 19, 21);
  b.at(36, 'turret', { row: 19 }); b.at(46, 'rifle', { row: 19 });
  b.at(40, 'pris', { drop: 'S' }); b.at(49, 'jet');
  // the climb: scaffolding up the side of a furnace tower
  b.ground(51, 90, 22);
  b.plat(52, 55, 19); b.plat(56, 59, 16); b.plat(60, 63, 13);   // a staircase of catwalks
  b.block(64, 90, 10, 21);                        // the tower roof is a walkway
  b.at(54, 'rifle', { row: 19 }); b.at(58, 'grenadier', { row: 16 }); b.at(55, 'jet'); b.at(62, 'jet');
  b.at(70, 'rifle', { row: 10 }); b.at(74, 'crate', { row: 10, drop: 'R' }); b.at(78, 'shield', { row: 10 });
  b.at(82, 'turret', { row: 10 }); b.at(86, 'pris', { row: 10, drop: 'G' }); b.at(88, 'jet');
  b.plat(91, 96, 13); b.plat(98, 103, 16);
  b.at(94, 'rifle', { row: 13 });
  b.ground(91, 104, 22);
  b.pit(105, 107, 23);
  b.ground(108, 140, 22);
  b.at(112, 'mech');
  b.at(118, 'barrel'); b.at(121, 'rifle'); b.at(124, 'rifle'); b.at(130, 'tank'); b.at(134, 'jet');
  b.ground(141, 160, 21);
  b.plat(144, 150, 17);
  b.at(147, 'crate', { row: 17, drop: 'F' }); b.at(152, 'shield'); b.at(155, 'grenadier'); b.at(158, 'pris', { drop: 'H' });
  b.pit(161, 163, 23);
  b.ground(164, 186, 22);
  b.block(170, 171, 19, 21);
  b.at(170, 'turret', { row: 19 }); b.at(176, 'rifle'); b.at(179, 'rifle'); b.at(182, 'crate', { drop: 'G' });
  b.ground(187, 213, 22);
  b.block(212, 213, 0, 21);
  b.at(191, 'boss', { kind: 'skyhook' });
  return { ...b, name: 'Smelter Heights', arena: 192 * TILE, theme: 'smelter', start: [3 * TILE, 21 * TILE] };
}

// ---------------------------------------------------------------- 3: Brass Citadel
function citadel() {
  const b = builder(234);
  b.ground(0, 30, 22);
  b.at(9, 'crate', { drop: 'S' }); b.at(14, 'rifle'); b.at(17, 'rifle'); b.at(21, 'shield'); b.at(26, 'jet');
  b.ground(31, 60, 22); b.block(31, 33, 19, 21);
  b.at(32, 'turret', { row: 19 });
  b.plat(36, 42, 18); b.plat(44, 50, 15);
  b.at(39, 'grenadier', { row: 18 }); b.at(47, 'rifle', { row: 15 }); b.at(43, 'pris', { drop: 'H' });
  b.at(54, 'tank'); b.at(58, 'jet');
  b.pit(61, 63);
  b.ground(64, 100, 22);
  b.at(67, 'mech');
  b.block(74, 76, 19, 21); b.block(86, 88, 19, 21);
  b.at(75, 'turret', { row: 19 }); b.at(87, 'turret', { row: 19 });
  b.at(79, 'shield'); b.at(82, 'shield'); b.at(84, 'barrel'); b.at(91, 'rifle'); b.at(94, 'grenadier'); b.at(97, 'jet');
  // the wall: up the ramparts and along the top
  b.ground(101, 150, 22);
  b.plat(101, 104, 19); b.plat(105, 108, 16); b.plat(109, 112, 13);   // up the ramparts
  b.block(113, 140, 11, 21);
  b.at(103, 'rifle', { row: 19 }); b.at(107, 'grenadier', { row: 16 }); b.at(111, 'pris', { row: 13, drop: 'R' });
  b.at(118, 'rifle', { row: 11 }); b.at(122, 'shield', { row: 11 }); b.at(126, 'turret', { row: 11 });
  b.at(130, 'jet'); b.at(133, 'rifle', { row: 11 }); b.at(137, 'crate', { row: 11, drop: 'G' });
  b.plat(141, 146, 15); b.plat(147, 150, 18);
  b.ground(151, 180, 22);
  b.at(153, 'tank'); b.at(157, 'barrel'); b.at(160, 'rifle'); b.at(163, 'rifle'); b.at(166, 'pris', { drop: 'F' });
  b.at(170, 'jet'); b.at(172, 'jet'); b.at(176, 'tank');
  b.pit(181, 183);
  b.ground(184, 233, 22);
  b.at(187, 'shield'); b.at(190, 'grenadier'); b.at(194, 'crate', { drop: 'H' }); b.at(198, 'crate', { drop: 'G' });
  b.block(232, 233, 0, 21);
  b.at(211, 'boss', { kind: 'overseer' });
  return { ...b, name: 'Brass Citadel', arena: 212 * TILE, theme: 'citadel', start: [3 * TILE, 21 * TILE] };
}

const BUILDERS = [shore, smelter, citadel];
export const LEVEL_COUNT = BUILDERS.length;

export function buildLevel(i) {
  const L = BUILDERS[i]();
  L.spawns.sort((a, b) => a.x - b.x);
  L.w = L.cols; L.h = ROWS;
  L.pxW = L.cols * TILE; L.pxH = ROWS * TILE;
  return L;
}
