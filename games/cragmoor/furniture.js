// Cragmoor: furniture and decorations, as small box models. Pure data (only collect.js imported), read by defs.js
// (blocks, items, recipes), mesh.js (the chunk mesh, in the worker) and render.js (little models of
// them to hold, drop and show off). decor.js does what they do in play: sitting, paintings, displays.
//
// Furniture shares five block ids (made when block ids were scarce; defs.js has room now). A decor block's meta byte holds
// the piece and the way it faces:
//
//   meta = kind << 2 | facing         facing: DIRS index the front looks toward (0 north, 1 east,
//                                     2 south, 3 west); kind: 0..63, the index in DECOR[block]
//
//   116 decor    furniture you bump into (chairs, tables, shelves, pots...)
//   117 decorlit furniture that shines like a torch (lamps, lanterns)
//   118 decorsoft furniture you walk through (rugs, curtains, a wall clock)
//   119 painting a picture frame on a wall: kind is the painting shown (PAINTINGS)
//   120 display  item frames, display stands and pedestals: what's on show is in S.chests (one slot)
//   123 case     the museum's glass case (CASE_KIND; museum.js), what's on show in S.chests too
//
// Curios (collect.js) are pieces too, at kind CURIO_SLOT + their number in their block's list.
//
// A piece is drawn facing south (its front toward +z, its back on z = 0) and turned to face the
// player who placed it. Parts are boxes in sixteenths of a block: { b: [x0, y0, z0, x1, y1, z1],
// t: tile or { top, side, bottom, front }, fit: the faces ('front', 'top') the tile is stretched
// across instead of laid by position, cross: a crossed plant (two see-through planes) }.
// wall: hangs on the wall behind it; seat: how high you sit (in blocks).

import { CURIOS } from './collect.js';

export const DECOR_BLOCKS = { decor: 116, decorlit: 117, decorsoft: 118, painting: 119, display: 120 };

const box = (x0, y0, z0, x1, y1, z1, t, o = {}) => ({ b: [x0, y0, z0, x1, y1, z1], t, ...o });
const legs = (a, b, h, t, w = 2) => [box(a, 0, a, a + w, h, a + w, t), box(b - w, 0, a, b, h, a + w, t), box(a, 0, b - w, a + w, h, b, t), box(b - w, 0, b - w, b, h, b, t)];
const PINE = 'pineplanks', ASH = 'ashplanks';
const pot = () => [box(5, 0, 5, 11, 5, 11, 'terracotta'), box(4, 5, 4, 12, 7, 12, { side: 'terracotta', top: 'dirt', bottom: 'terracotta' })];
const frame = (x0, y0, x1, y1, d, t) => [box(x0, y0, 0, x1, y0 + 1, d, t), box(x0, y1 - 1, 0, x1, y1, d, t), box(x0, y0 + 1, 0, x0 + 1, y1 - 1, d, t), box(x1 - 1, y0 + 1, 0, x1, y1 - 1, d, t)];

// Every piece: key (its item's key), name, block, its parts, and what it is.
export const KINDS = [
  { key: 'chair', name: 'Chair', block: 'decor', seat: 0.69, parts: [
    ...legs(2, 14, 8, PINE), box(2, 8, 2, 14, 10, 14, PINE), box(3, 10, 3, 13, 11, 13, 'wool_red'),
    box(2, 10, 2, 4, 19, 4, PINE), box(12, 10, 2, 14, 19, 4, PINE), box(4, 16, 2.5, 12, 19, 3.5, PINE), box(4, 12, 2.5, 12, 14, 3.5, PINE)] },
  { key: 'table', name: 'Table', block: 'decor', parts: [box(0, 13, 0, 16, 16, 16, ASH), ...legs(1, 15, 13, PINE)] },
  { key: 'shelf', name: 'Wall Shelf', block: 'decor', wall: true, parts: [
    box(0, 7, 0, 16, 8.5, 7, ASH), box(2, 3, 0, 3, 7, 6, PINE), box(13, 3, 0, 14, 7, 6, PINE),
    box(2, 8.5, 1, 3.5, 14, 6, 'wool_red'), box(3.5, 8.5, 1, 5, 13, 6, 'wool_blue'), box(5, 8.5, 1, 6, 14.5, 6, 'wool_green'), box(6, 8.5, 1.5, 7.5, 12.5, 5.5, 'wool_yellow'),
    box(10, 8.5, 2, 14, 12, 5.5, { side: 'terracotta', top: 'dirt', bottom: 'terracotta' }), box(10.5, 12, 3, 13.5, 13.5, 5, 'ashleaves')] },
  { key: 'bookshelf', name: 'Bookshelf', block: 'decor', parts: [box(0, 0, 0, 16, 16, 16, { side: PINE, top: PINE, bottom: PINE, front: 'books' }, { fit: ['front'] })] },
  { key: 'sofa', name: 'Sofa', block: 'decor', seat: 0.55, parts: [
    box(1, 0, 2, 3, 2, 4, PINE), box(13, 0, 2, 15, 2, 4, PINE), box(1, 0, 12, 3, 2, 14, PINE), box(13, 0, 12, 15, 2, 14, PINE),
    box(0, 2, 1, 16, 7, 15, 'wool_teal'), box(0, 7, 1, 16, 15, 5, 'wool_teal'), box(0, 7, 5, 2.5, 11, 15, 'wool_teal'), box(13.5, 7, 5, 16, 11, 15, 'wool_teal'),
    box(2.5, 7, 5, 8, 8.5, 14.5, 'wool_pink'), box(8, 7, 5, 13.5, 8.5, 14.5, 'wool_pink')] },
  { key: 'stool', name: 'Stool', block: 'decor', seat: 0.62, parts: [box(4, 8, 4, 12, 10, 12, ASH), ...legs(4, 12, 8, PINE, 1.5)] },
  { key: 'cupboard', name: 'Cupboard', block: 'decor', parts: [
    box(1, 0, 1, 15, 15, 15, { side: ASH, top: ASH, bottom: ASH, front: 'cupboard' }, { fit: ['front'] }), box(0, 15, 0, 16, 16, 16, PINE)] },
  { key: 'gardenbench', name: 'Garden Bench', block: 'decor', seat: 0.56, parts: [
    box(0, 7, 4, 16, 9, 13, ASH), box(1, 0, 5, 3, 7, 12, PINE), box(13, 0, 5, 15, 7, 12, PINE),
    box(1, 9, 3, 3, 16, 4.5, PINE), box(13, 9, 3, 15, 16, 4.5, PINE), box(0, 11, 3.2, 16, 15, 4.2, ASH)] },
  { key: 'flowerbox', name: 'Flower Box', block: 'decor', parts: [
    box(0, 0, 4, 16, 6, 12, { side: PINE, top: 'dirt', bottom: PINE }),
    box(0.5, 6, 5, 6, 13, 11, 'redbloom', { cross: true }), box(5.5, 6, 5, 10.5, 14, 11, 'goldbloom', { cross: true }), box(10, 6, 5, 15.5, 13, 11, 'frostbell', { cross: true })] },
  { key: 'vase', name: 'Flower Vase', block: 'decor', parts: [
    box(5.5, 0, 5.5, 10.5, 6, 10.5, 'vase'), box(6.5, 6, 6.5, 9.5, 8, 9.5, 'vase'), box(3, 7, 3, 13, 16, 13, 'goldbloom', { cross: true })] },
  { key: 'potfern', name: 'Potted Fern', block: 'decor', parts: [...pot(), box(1, 6, 1, 15, 17, 15, 'fern', { cross: true })] },
  { key: 'potbloom', name: 'Potted Ember Bloom', block: 'decor', parts: [...pot(), box(3, 6, 3, 13, 16, 13, 'redbloom', { cross: true })] },
  { key: 'potcactus', name: 'Potted Spineplant', block: 'decor', parts: [...pot(), box(6, 7, 6, 10, 15, 10, { side: 'cactus', top: 'cactus_top', bottom: 'cactus' }), box(10, 9, 7, 12, 10.5, 9, 'cactus'), box(11, 10.5, 7, 12.5, 13, 9, 'cactus')] },
  { key: 'lamp', name: 'Lamp', block: 'decorlit', parts: [
    box(5, 0, 5, 11, 1, 11, PINE), box(7.5, 1, 7.5, 8.5, 9, 8.5, PINE), box(4, 9, 4, 12, 15, 12, { side: 'lampshade', top: 'lampshade', bottom: 'torch_top' })] },
  { key: 'paperlantern', name: 'Paper Lantern', block: 'decorlit', parts: [
    box(5, 0, 5, 11, 1, 11, PINE), box(4, 1, 4, 12, 12, 12, { side: 'paperlantern', top: 'paperlantern', bottom: 'paperlantern' }), box(5, 12, 5, 11, 13, 11, PINE), box(7, 13, 7, 9, 15, 9, PINE)] },
  { key: 'rug', name: 'Woven Rug', block: 'decorsoft', parts: [box(0, 0, 0, 16, 1, 16, 'rug', { fit: ['top'] })] },
  { key: 'curtains', name: 'Curtains', block: 'decorsoft', wall: true, parts: [
    box(0, 14, 1, 16, 15, 2, PINE), box(0, 0.5, 1.5, 5, 14, 3.5, 'curtain'), box(11, 0.5, 1.5, 16, 14, 3.5, 'curtain'), box(0, 11.5, 2, 16, 14, 4, 'curtain')] },
  { key: 'clock', name: 'Wall Clock', block: 'decorsoft', wall: true, parts: [
    box(3, 3, 0, 13, 13, 1.5, { side: PINE, top: PINE, bottom: PINE, front: 'clockface' }, { fit: ['front'] }), ...frame(2.5, 2.5, 13.5, 13.5, 2, PINE)] },
  { key: 'painting', name: 'Painting', block: 'painting', wall: true, parts: [
    box(1, 1, 0, 15, 15, 1, { side: PINE, top: PINE, bottom: PINE, front: 'painting0' }, { fit: ['front'], picture: true }), ...frame(0, 0, 16, 16, 2, 'gilt')] },
  { key: 'itemframe', name: 'Item Frame', block: 'display', wall: true, shows: { x: 8, y: 8, z: 1.6, flat: true }, parts: [
    box(2, 2, 0, 14, 14, 1, { side: 'gilt', top: 'gilt', bottom: 'gilt', front: 'framecloth' }, { fit: ['front'] }), ...frame(1.5, 1.5, 14.5, 14.5, 1.6, PINE)] },
  { key: 'stand', name: 'Display Stand', block: 'display', shows: { x: 8, y: 7, z: 8 }, parts: [
    box(4, 0, 4, 12, 1, 12, PINE), box(7, 1, 7, 9, 6, 9, PINE), box(3, 6, 3, 13, 7, 13, { side: PINE, top: 'wool_red', bottom: PINE })] },
  { key: 'pedestal', name: 'Pedestal', block: 'display', shows: { x: 8, y: 14, z: 8 }, parts: [
    box(1, 0, 1, 15, 2, 15, 'stonebrick'), box(3, 2, 3, 13, 12, 13, { side: 'stoneslab', top: 'stoneslab_top', bottom: 'stoneslab_top' }), box(2, 12, 2, 14, 14, 14, { side: 'stoneslab_top', top: 'stoneslab_top', bottom: 'stoneslab_top' })] },
  // the eras' pieces (eras/: towns, cities, ships), items 4112 up (defs.js)
  { key: 'crate', name: 'Crate', block: 'decor', parts: [box(1, 0, 1, 15, 13, 15, 'oldplanks'), box(0.5, 0, 0.5, 15.5, 2, 15.5, 'darkplanks'), box(0.5, 11, 0.5, 15.5, 13, 15.5, 'darkplanks')] },
  { key: 'amphora', name: 'Amphora', block: 'decor', parts: [
    box(6, 0, 6, 10, 2, 10, 'terracotta'), box(4, 2, 4, 12, 10, 12, 'terracotta'), box(5.5, 10, 5.5, 10.5, 13, 10.5, 'terracotta'), box(5, 13, 5, 11, 14.5, 11, 'terracotta'), box(3, 8, 7.5, 4, 12, 8.5, 'terracotta'), box(12, 8, 7.5, 13, 12, 8.5, 'terracotta')] },
  { key: 'cannon', name: 'Cannon', block: 'decor', parts: [
    box(2, 0, 3, 14, 3, 13, 'darkplanks'), box(1, 0, 2, 3, 5, 5, 'darkplanks'), box(13, 0, 2, 15, 5, 5, 'darkplanks'), box(1, 0, 11, 3, 5, 14, 'darkplanks'), box(13, 0, 11, 15, 5, 14, 'darkplanks'),
    box(5, 3, 1, 11, 9, 16, 'basalt'), box(6, 4, 0, 10, 8, 1, 'obsidian')] },
  { key: 'lowtable', name: 'Low Table', block: 'decor', parts: [box(1, 5, 1, 15, 7, 15, 'darkplanks'), ...legs(1, 15, 5, 'lacquer')] },
  { key: 'stonelantern', name: 'Stone Lantern', block: 'decorlit', parts: [
    box(4, 0, 4, 12, 2, 12, 'stoneslab_top'), box(6.5, 2, 6.5, 9.5, 7, 9.5, 'stoneslab_top'), box(4.5, 7, 4.5, 11.5, 11, 11.5, { side: 'paperlantern', top: 'stoneslab_top', bottom: 'stoneslab_top' }), box(3, 11, 3, 13, 13, 13, 'stoneslab_top'), box(6, 13, 6, 10, 15, 10, 'stoneslab_top')] },
  { key: 'brazier', name: 'Brazier', block: 'decorlit', parts: [
    ...legs(4, 12, 6, 'basalt', 1.5), box(3, 6, 3, 13, 10, 13, { side: 'basalt', top: 'magma', bottom: 'basalt' })] },
  { key: 'banner', name: 'Banner', block: 'decorsoft', wall: true, parts: [
    box(1, 15, 0, 15, 16, 2, 'darkplanks'), box(3, 1, 1, 13, 15, 1.6, { side: 'wool_red', top: 'wool_red', bottom: 'wool_red', front: 'wool_red' }), box(6, 6, 1.6, 10, 10, 1.8, 'gilt')] },
];
// The pieces of each decor block, in meta order (kind = meta >> 2). Only ever add to the end of a list.
export const DECOR = {};
for (const k of KINDS) { (DECOR[DECOR_BLOCKS[k.block]] ||= []).push(k); k.blockId = DECOR_BLOCKS[k.block]; k.index = DECOR[k.blockId].length - 1; }
// Curios (collect.js: the collection book's rewards, the travelling seller's rare pieces) sit at fixed places
// in their block's list, from CURIO_SLOT on (curio i at CURIO_SLOT + i), so new KINDS above never move them.
// Keep every block's KINDS below CURIO_SLOT.
export const CURIO_SLOT = 32;
CURIOS.forEach((c, i) => { c.blockId = DECOR_BLOCKS[c.block]; c.index = CURIO_SLOT + i; c.curio = i; DECOR[c.blockId][c.index] = c; });
if (KINDS.some((k) => k.index >= CURIO_SLOT)) throw new Error('too many furniture kinds for one block');

// The museum's glass case (block 123, museum.js): a plinth with a glass box; what it shows is in S.chests.
export const CASE_BLOCK = 123;
// A stone plinth with a red cushion, a glass box on it and a gilt frame (open to look down into).
export const CASE_KIND = { key: 'museumcase', name: 'Museum Case', block: 'case', shows: { x: 8, y: 6.5, z: 8 }, parts: [
  box(1, 0, 1, 15, 6, 15, { side: 'stonebrick', top: 'stoneslab_top', bottom: 'stonebrick' }), box(2, 6, 2, 14, 6.5, 14, 'wool_red'),
  box(2, 6.5, 2, 14, 14, 14, 'caseglass'),
  ...[[1.5, 1.5], [13.5, 1.5], [1.5, 13.5], [13.5, 13.5]].map(([x, z]) => box(x, 6, z, x + 1, 14.5, z + 1, 'gilt')),
  box(2.5, 14, 1.5, 13.5, 14.5, 2.5, 'gilt'), box(2.5, 14, 13.5, 13.5, 14.5, 14.5, 'gilt'),
  box(1.5, 14, 2.5, 2.5, 14.5, 13.5, 'gilt'), box(13.5, 14, 2.5, 14.5, 14.5, 13.5, 'gilt')] };
DECOR[CASE_BLOCK] = [CASE_KIND];
CASE_KIND.blockId = CASE_BLOCK; CASE_KIND.index = 0;

// Paintings: original pictures painted in code (textures.js), each a tile 'painting<n>'. A painting's
// meta kind is its number. Only ever add to the end.
export const PAINTINGS = [
  'Moor at Sunset', 'The Lighthouse', 'Sheep in Clover', 'Mountain Lake', 'Bowl of Crabapples', 'Ripples',
  'Woven Stripes', 'Night over the Crags', 'Ashwood in Autumn', 'Sail at Noon', 'Sun Blooms', 'Village at Dusk',
  'The Cragmaw', 'The Falls', 'Dunes', 'Patchwork', 'Frost Pines', 'Ginger Cat', 'Toadstool Grove', 'After the Rain',
];

export const decorKind = (id, meta) => (id === DECOR_BLOCKS.painting ? DECOR[id][0] : DECOR[id]?.[(meta >> 2) % DECOR[id].length]);
// Is this the museum's case (or any decor-shaped block with things on show)?
export const showsThings = (id) => id === DECOR_BLOCKS.display || id === 123;
export const isDecor = (id) => id >= 116 && id <= 120;

// Turn a canonical box (front facing south, +z) to face `facing` (DIRS index), in block units.
export function turnBox(b, facing) {
  let [x0, y0, z0, x1, y1, z1] = b;
  const steps = ((facing - 2) % 4 + 4) % 4;      // quarter turns: south -> west -> north -> east
  for (let s = 0; s < steps; s++) [x0, z0, x1, z1] = [1 - z1, x0, 1 - z0, x1];
  return [x0, y0, z0, x1, y1, z1];
}
// A point in the cell, turned the same way.
export function turnPoint(x, z, facing) {
  const steps = ((facing - 2) % 4 + 4) % 4;
  for (let s = 0; s < steps; s++) [x, z] = [1 - z, x];
  return [x, z];
}

// The outline, hit and collision box of a piece: all its parts, inside the cell.
const boundsCache = new Map();
export function decorBounds(id, meta) {
  const key = id * 256 + meta;
  if (boundsCache.has(key)) return boundsCache.get(key);
  const k = decorKind(id, meta);
  let out = [[0, 0, 0, 1, 1, 1]];
  if (k) {
    const lo = [1, 1, 1], hi = [0, 0, 0];
    for (const p of k.parts) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p.b[a] / 16); hi[a] = Math.max(hi[a], p.b[a + 3] / 16); }
    for (let a = 0; a < 3; a++) { lo[a] = Math.max(0, lo[a]); hi[a] = Math.min(1, hi[a]); }
    out = [turnBox([...lo, ...hi], meta & 3)];
  }
  boundsCache.set(key, out);
  return out;
}
