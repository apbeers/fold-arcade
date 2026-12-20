// Cragmoor: the trees (and other tall growing things) of the lands (land 2, gen.js), shared with saplings
// growing (farm.js). Pure: each builder writes through put(x, y, z, id, leafy), where leafy means "only
// into air or plants" (leaves and vines never replace ground or a build). r: a random 0..1 source.
//
//   TREES[kind](put, x, y, z, r, sea, o)   y: the first block above the ground; o.joined (land 6): no part only
//                                          touching the rest at a corner
//
// Kinds: ash, pine, spruce (taiga), birch, dark, giantdark (2 x 2 trunk), cherry, jungle, giantjungle,
// acacia, swamp, mangrove (roots standing in shallow water), toadstool, icespike. The old ash and pine of
// land 1 stay in gen.js, unchanged.

import { B, WOODS } from './defs.js';

const W = Object.fromEntries(WOODS.map((w) => [w.key, w]));

// A rough ball (squashed by sy) of leaves.
function blob(put, cx, cy, cz, rad, sy, leaf, r, ragged = 0.35) {
  const ry = rad * sy;
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let z = Math.floor(cz - rad); z <= Math.ceil(cz + rad); z++) for (let x = Math.floor(cx - rad); x <= Math.ceil(cx + rad); x++) {
    const d = Math.hypot(x - cx, (y - cy) / sy, z - cz);
    if (d > rad + (r() - 0.5) * ragged * 2) continue;
    put(x, y, z, leaf, true);
  }
}
// A flat disc of leaves (acacia tops, flat crowns).
function disc(put, cx, y, cz, rad, leaf, r, ragged = 0.4) {
  const R = Math.ceil(rad);
  for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) if (Math.hypot(dx, dz) <= rad + (r() - 0.5) * ragged * 2) put(cx + dx, y, cz + dz, leaf, true);
}
function trunk(put, x, y, z, h, log) { for (let i = 0; i < h; i++) put(x, y + i, z, log, false); }
// Vines hanging from the leaves round the edge of a crown, 1-len long.
function vines(put, cx, y, cz, rad, len, r, n = 10) {
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, x = Math.round(cx + Math.cos(a) * rad), z = Math.round(cz + Math.sin(a) * rad);
    const l = 1 + Math.floor(r() * len);
    for (let k = 0; k < l; k++) put(x, y - k, z, B.vine, true);
  }
}

export const TREES = {
  ash(put, x, y, z, r) {
    const h = 4 + Math.floor(r() * 3), top = y + h;
    for (let dy = -2; dy <= 1; dy++) {
      const rad = dy >= 0 ? 1.5 : 2.5;
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (Math.hypot(dx, dz) <= rad + (r() - 0.5) * 0.4) put(x + dx, top + dy, z + dz, B.ashleaves, true);
    }
    trunk(put, x, y, z, h, B.ashlog);
  },
  pine(put, x, y, z, r) { spruce(put, x, y, z, 6 + Math.floor(r() * 3), 0.45); },
  spruce(put, x, y, z, r) { spruce(put, x, y, z, 9 + Math.floor(r() * 6), 0.38); },
  birch(put, x, y, z, r) {
    const h = 6 + Math.floor(r() * 3), top = y + h, w = W.birch;
    for (let dy = -3; dy <= 1; dy++) {
      const rad = dy === 1 ? 1 : dy === 0 ? 1.6 : 2.2;
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (Math.hypot(dx, dz) <= rad + (r() - 0.5) * 0.5) put(x + dx, top + dy, z + dz, w.leaves, true);
    }
    trunk(put, x, y, z, h, w.log);
  },
  dark(put, x, y, z, r) {
    const h = 5 + Math.floor(r() * 2), w = W.dark;
    disc(put, x, y + h - 1, z, 3.2, w.leaves, r);
    disc(put, x, y + h, z, 2.6, w.leaves, r);
    disc(put, x, y + h + 1, z, 1.5, w.leaves, r);
    trunk(put, x, y, z, h, w.log);
  },
  giantdark(put, x, y, z, r) {
    const h = 9 + Math.floor(r() * 5), w = W.dark;
    // roots spreading at the foot, a 2 x 2 trunk, and a broad dark crown with a branch or two under it
    for (const [dx, dz] of [[-1, 0], [2, 1], [0, 2], [1, -1]]) if (r() < 0.7) trunk(put, x + dx, y, z + dz, 1 + Math.floor(r() * 2), w.log);
    for (let dz = 0; dz < 2; dz++) for (let dx = 0; dx < 2; dx++) trunk(put, x + dx, y, z + dz, h, w.log);
    for (let b = 0; b < 2; b++) {
      const a = r() * Math.PI * 2, bx = Math.round(Math.cos(a) * 3), bz = Math.round(Math.sin(a) * 3), by = y + h - 4 + b;
      put(x + Math.sign(bx), by, z + Math.sign(bz), w.log, false);
      put(x + bx, by + 1, z + bz, w.log, false);
      blob(put, x + bx, by + 2, z + bz, 2.2, 0.6, w.leaves, r);
    }
    blob(put, x + 0.5, y + h, z + 0.5, 4.6, 0.45, w.leaves, r);
    blob(put, x + 0.5, y + h + 2, z + 0.5, 3, 0.5, w.leaves, r);
  },
  cherry(put, x, y, z, r, sea, o = {}) {
    const h = 4 + Math.floor(r() * 2), w = W.cherry;
    // a short trunk that forks into two or three arms, each with a wide pink crown
    trunk(put, x, y, z, h, w.log);
    // (o.joined, land 6: the trunk reaches the fork, so every arm joins it; the arms stood a corner off its top)
    if (o.joined) put(x, y + h, z, w.log, false);
    const arms = 2 + (r() < 0.4 ? 1 : 0), a0 = r() * Math.PI * 2;
    for (let i = 0; i < arms; i++) {
      const a = a0 + (i / arms) * Math.PI * 2, dx = Math.round(Math.cos(a) * 2), dz = Math.round(Math.sin(a) * 2);
      put(x + Math.sign(dx), y + h, z + Math.sign(dz), w.log, false);
      put(x + dx, y + h + 1, z + dz, w.log, false);
      blob(put, x + dx, y + h + 2, z + dz, 2.6 + r() * 0.6, 0.55, w.leaves, r);
    }
    blob(put, x, y + h + 2, z, 2.2, 0.6, w.leaves, r);
  },
  jungle(put, x, y, z, r) {
    const h = 9 + Math.floor(r() * 6);
    trunk(put, x, y, z, h, B.ashlog);
    blob(put, x, y + h, z, 3.2, 0.55, B.ashleaves, r);
    if (r() < 0.6) { const s = r() < 0.5 ? 1 : -1; blob(put, x + s * 2, y + Math.floor(h * 0.6), z, 1.6, 0.6, B.ashleaves, r); put(x + s, y + Math.floor(h * 0.6), z, B.ashlog, false); }
    vines(put, x, y + h - 1, z, 3, 5, r, 9);
  },
  giantjungle(put, x, y, z, r) {
    const h = 15 + Math.floor(r() * 8);
    for (let dz = 0; dz < 2; dz++) for (let dx = 0; dx < 2; dx++) trunk(put, x + dx, y, z + dz, h, B.ashlog);
    for (const [dx, dz] of [[-1, 0], [2, 1], [1, 2], [0, -1]]) trunk(put, x + dx, y, z + dz, 1 + Math.floor(r() * 3), B.ashlog);   // buttress roots
    blob(put, x + 0.5, y + h, z + 0.5, 5, 0.45, B.ashleaves, r);
    blob(put, x + 0.5, y + h + 2, z + 0.5, 3, 0.5, B.ashleaves, r);
    for (let b = 0; b < 3; b++) {
      const a = r() * Math.PI * 2, by = y + Math.floor(h * (0.45 + r() * 0.3));
      const bx = Math.round(Math.cos(a) * 3), bz = Math.round(Math.sin(a) * 3);
      put(x + (bx > 0 ? 2 : -1), by, z + (bz > 0 ? 2 : -1), B.ashlog, false);
      blob(put, x + bx, by + 1, z + bz, 2, 0.6, B.ashleaves, r);
    }
    vines(put, x + 0.5, y + h - 1, z + 0.5, 5, 8, r, 18);
  },
  acacia(put, x, y, z, r) {
    const w = W.acacia, up = 3 + Math.floor(r() * 2), lean = 2 + Math.floor(r() * 2);
    const d = Math.floor(r() * 4), [ux, uz] = [[1, 0], [0, 1], [-1, 0], [0, -1]][d];
    trunk(put, x, y, z, up, w.log);
    let tx = x, tz = z, ty = y + up;
    for (let i = 0; i < lean; i++) { tx += ux; tz += uz; put(tx, ty, tz, w.log, false); ty++; }
    put(tx, ty, tz, w.log, false);
    disc(put, tx, ty + 1, tz, 3.6, w.leaves, r, 0.3);
    disc(put, tx, ty + 2, tz, 2.2, w.leaves, r, 0.3);
    if (r() < 0.6) {
      // a second, lower branch the other way with a small flat top of its own
      let bx = x, bz = z, by = y + up - 1;
      for (let i = 0; i < 2; i++) { bx -= ux; bz -= uz; by++; put(bx, by, bz, w.log, false); }
      disc(put, bx, by + 1, bz, 2.4, w.leaves, r, 0.3);
    }
  },
  swamp(put, x, y, z, r) {
    const h = 5 + Math.floor(r() * 2);
    trunk(put, x, y, z, h, B.ashlog);
    disc(put, x, y + h - 1, z, 3.4, B.ashleaves, r);
    disc(put, x, y + h, z, 2.4, B.ashleaves, r);
    put(x, y + h + 1, z, B.ashleaves, true);
    vines(put, x, y + h - 2, z, 3, 4, r, 12);
  },
  mangrove(put, x, y, z, r, water = y) {
    // roots arch down from the trunk into the water or mud; the trunk starts a little above the water
    const w = W.mangrove, base = Math.max(y, water) + 2, h = 4 + Math.floor(r() * 3);
    for (const [dx, dz] of [[-2, -1], [2, 1], [1, -2], [-1, 2], [2, -2], [-2, 2]]) {
      if (r() < 0.25) continue;
      const mx = Math.sign(dx), mz = Math.sign(dz);
      put(x + mx, base - 1, z + mz, w.log, false);
      for (let yy = base - 2; yy >= y - 1; yy--) put(x + dx, yy, z + dz, w.log, false);
      put(x + dx, base - 1, z + dz, w.log, false);
    }
    trunk(put, x, base - 1, z, h + 1, w.log);
    blob(put, x, base + h, z, 3, 0.55, w.leaves, r);
    vines(put, x, base + h - 2, z, 3, 2, r, 4);
  },
  toadstool(put, x, y, z, r, sea, o = {}) {
    const h = 4 + Math.floor(r() * 3);
    // (o.joined, land 6: the stem reaches the cap; it stopped a block short and the cap hung in the air)
    for (let i = 0; i < h + (o.joined ? 1 : 0); i++) put(x, y + i, z, B.mushstem, false);
    const rad = 2 + (r() < 0.5 ? 1 : 0);
    for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
      const d = Math.hypot(dx, dz);
      if (d > rad + 0.3) continue;
      put(x + dx, y + h + (d < rad - 0.8 ? 1 : 0), z + dz, B.mushcap, true);
      if (d >= rad - 0.3) put(x + dx, y + h - 1, z + dz, B.mushcap, true);
    }
  },
  shrub(put, x, y, z, r) {
    put(x, y, z, B.ashlog, false);
    blob(put, x, y + 1, z, 1.6 + r() * 0.5, 0.7, B.ashleaves, r);
  },
  tor(put, x, y, z, r) {
    // a granite tor on the moor: a few stacked blocks of weathered granite, cracked into pillars
    const n = 2 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const px = x + Math.floor(r() * 3) - 1, pz = z + Math.floor(r() * 3) - 1, h = 2 + Math.floor(r() * 4);
      for (let k = -2; k < h; k++) put(px, y + k, pz, B.granite, false);
      if (r() < 0.5) put(px + (r() < 0.5 ? 1 : -1), y, pz, B.granite, false);
    }
  },
  icespike(put, x, y, z, r) {
    const tall = r() < 0.12, h = tall ? 18 + Math.floor(r() * 12) : 5 + Math.floor(r() * 9);
    const rad = tall ? 2.2 : 1 + r() * 0.8;
    for (let i = -2; i < h; i++) {
      const rr = Math.max(0, rad * (1 - Math.max(0, i) / h));
      const R = Math.ceil(rr);
      for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) if (Math.hypot(dx, dz) <= rr + 0.2) put(x + dx, y + i, z + dz, B.packedice, false);
    }
  },
};

function spruce(put, x, y, z, h, taper) {
  for (let j = 2; j <= h + 1; j++) {
    const rad = j > h ? 0 : Math.max(0, Math.round((h + 1 - j) * taper) - ((j & 1) ? 0 : 1));
    for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) if (Math.abs(dx) + Math.abs(dz) <= rad + 0.5) put(x + dx, y + j, z + dz, B.pineleaves, true);
  }
  put(x, y + h + 1, z, B.pineleaves, true);
  trunk(put, x, y, z, h, B.pinelog);
}

// What each new sapling grows into (farm.js).
export const SAPLING_TREE = { [W.birch.sapling]: 'birch', [W.dark.sapling]: 'dark', [W.acacia.sapling]: 'acacia', [W.cherry.sapling]: 'cherry', [W.mangrove.sapling]: 'mangrove' };
// How far a kind's leaves reach from its trunk (gen.js looks that far into the next chunks).
export const TREE_REACH = 7;
