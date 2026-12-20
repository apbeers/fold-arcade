// Community: the building pieces of our own, added to what a town's builders can put up (towns/plans.js KINDS and
// PLANS): a lighthouse, a town hall, a statue on its plinth, a harbour pier, a fishing hut, a garden, a lamp
// post and a ruined tower; and the era's own tavern, temple and library (land 4 and later: built by the era's
// builders, else a plain hall). Towns' shared projects (projects.js) and adding to the world from the chat
// (addplan.js) build from these and the living towns' own (house, farm, pen, well, tower, wall, bridge, stall).
// Like every plan, a piece reads the ground where it stands (w.get) and is only ever recorded, never written:
// the builders or the placing (addplace.js) put each block up, and only where there's air, a plant or bare ground.

import { B, DIRS, BED0, HEIGHT } from '../defs.js';
import { isSoft } from '../sim/jobs.js';
import { KINDS, PLANS } from '../towns/plans.js';

Object.assign(KINDS, {
  lighthouse: { name: 'a lighthouse', size: [7, 7], wood: 10, stone: 90, coins: 14 },
  hall: { name: 'a town hall', size: [11, 9], wood: 60, stone: 40, coins: 16, era: 'hall' },
  statue: { name: 'a statue', size: [5, 5], wood: 0, stone: 30, coins: 8 },
  harbour: { name: 'a harbour', size: [3, 16], wood: 50, stone: 0, coins: 10 },
  hut: { name: 'a hut', size: [5, 5], wood: 24, stone: 0, coins: 4 },
  garden: { name: 'a garden', size: [7, 7], wood: 8, stone: 0, coins: 3 },
  lamp: { name: 'a lamp post', size: [1, 1], wood: 2, stone: 0, coins: 1 },
  ruin: { name: 'a ruined tower', size: [5, 5], wood: 0, stone: 30, coins: 4 },
  tavern: { name: 'a tavern', size: [9, 9], wood: 50, stone: 20, coins: 12, era: 'tavern' },
  temple: { name: 'a temple', size: [11, 11], wood: 20, stone: 70, coins: 16, era: 'temple' },
  library: { name: 'a library', size: [9, 9], wood: 50, stone: 20, coins: 12, era: 'library' },
  added: { name: 'an addition', size: [1, 1], wood: 0, stone: 0, coins: 0 },       // (what you asked for in the chat: addplace.js)
});

const firm = (id) => id > 0 && !isSoft(id) && id !== B.water;
// level ground under a box (dirt down to firm ground), clear plants above, an optional top
function level(w, x0, z0, x1, z1, y, top) {
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    for (let k = y - 1; k > y - 6; k--) { if (firm(w.get(x, k, z))) break; w.set(x, k, z, B.dirt); }
    if (top) w.set(x, y, z, top);
    for (let k = y + 1; k <= y + 6; k++) { const id = w.get(x, k, z); if (id > 0 && isSoft(id)) w.set(x, k, z, 0); }
  }
}
const mid = (L) => [(L.x0 + L.x1) >> 1, (L.z0 + L.z1) >> 1];
function door(w, x, y, z, face) { w.set(x, y + 1, z, B.doorlo, face & 3); w.set(x, y + 2, z, B.doorhi, face & 3); }
const doorAt = (L) => { const [cx, cz] = mid(L), [dx, dz] = DIRS[L.door & 3]; return [dx ? (dx > 0 ? L.x1 : L.x0) : cx, dz ? (dz > 0 ? L.z1 : L.z0) : cz]; };

// a box room: floor, walls `h` high, a door, a roof of slabs
function room(w, L, h, wall, floor, roof) {
  const y = L.y, [ddx, ddz] = doorAt(L);
  level(w, L.x0, L.z0, L.x1, L.z1, y, floor);
  for (let x = L.x0; x <= L.x1; x++) for (let z = L.z0; z <= L.z1; z++) {
    const edge = x === L.x0 || x === L.x1 || z === L.z0 || z === L.z1;
    for (let k = 1; k <= h; k++) w.set(x, y + k, z, edge ? wall : 0);
    w.set(x, y + h + 1, z, roof);
  }
  door(w, ddx, y, ddz, L.door);
  const [cx, cz] = mid(L);
  for (const [a, b] of [[L.x0, cz], [L.x1, cz], [cx, L.z0], [cx, L.z1]]) if (a !== ddx || b !== ddz) w.set(a, y + 2, b, B.glass);
}

PLANS.lighthouse = (w, L) => {
  const [cx, cz] = mid(L), y = L.y;
  level(w, L.x0, L.z0, L.x1, L.z1, y, B.stonebrick);
  const H = 15;
  for (let k = 1; k <= H; k++) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
    const r = Math.max(Math.abs(a), Math.abs(b)), corner = Math.abs(a) === 2 && Math.abs(b) === 2;
    if (corner) continue;
    w.set(cx + a, y + k, cz + b, r === 2 ? (Math.floor(k / 3) % 2 ? B.plaster || B.stonebrick : B.stonebrick) : 0);
  }
  for (let k = 1; k <= H; k++) w.set(cx, y + k, cz - 1, B.ladder, 0);
  const [dx, dz] = DIRS[L.door & 3];
  door(w, cx + dx * 2, y, cz + dz * 2, L.door);
  // the lamp room: glass round a lampstone, a cap of slabs
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
    if (Math.abs(a) === 2 && Math.abs(b) === 2) continue;
    w.set(cx + a, y + H + 1, cz + b, B.stonebrick);
    const edge = Math.abs(a) === 2 || Math.abs(b) === 2;
    for (let k = 2; k <= 3; k++) w.set(cx + a, y + H + k, cz + b, edge ? B.glass : 0);
    w.set(cx + a, y + H + 4, cz + b, B.stoneslab);
  }
  w.set(cx, y + H + 1, cz - 1, 0);
  w.set(cx, y + H + 2, cz + 1, B.glowcap, 1);
  w.set(cx, y + H + 5, cz, B.lantern);
};
PLANS.hall = (w, L) => {
  room(w, L, 5, B.ashplanks, B.flagstone || B.stonebrick, B.plankslab);
  for (const [x, z] of [[L.x0, L.z0], [L.x1, L.z0], [L.x0, L.z1], [L.x1, L.z1]]) for (let k = 1; k <= 5; k++) w.set(x, L.y + k, z, B.ashlog);
  const [cx, cz] = mid(L);
  w.set(cx, L.y + 1, cz, B.workbench); w.set(cx - 2, L.y + 1, cz, B.barrel); w.set(cx + 2, L.y + 1, cz, B.chest);
  w.set(cx, L.y + 5, cz, B.lantern);
};
PLANS.tavern = PLANS.temple = PLANS.library = PLANS.hall;
PLANS.statue = (w, L) => {
  const [x, z] = mid(L), y = L.y;
  level(w, L.x0, L.z0, L.x1, L.z1, y, B.flagstone || B.stonebrick);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) w.set(x + a, y + 1, z + b, B.stonebrick);
  const S = B.marble || B.stone;
  for (let k = 2; k <= 4; k++) w.set(x, y + k, z, S);
  w.set(x - 1, y + 4, z, S); w.set(x + 1, y + 4, z, S); w.set(x, y + 5, z, S);
  for (const [a, b] of [[-2, -2], [2, 2], [-2, 2], [2, -2]]) w.set(x + a, y + 1, z + b, B.torch, 0);
};
// a pier along its lot (L: 3 wide, long the way it faces, L.door) from the bank out over the water, posts down to the bed, lanterns at the end
PLANS.harbour = (w, L) => {
  const [dx, dz] = DIRS[L.door & 3], sx = dz ? 1 : 0, sz = dx ? 1 : 0;
  const [mx, mz] = mid(L), y = L.y;
  const cx = dx > 0 ? L.x0 : dx < 0 ? L.x1 : mx, cz = dz > 0 ? L.z0 : dz < 0 ? L.z1 : mz;     // from the bank end out
  const n = Math.max(4, dx ? L.x1 - L.x0 + 1 : L.z1 - L.z0 + 1);
  for (let i = 0; i < n; i++) for (let s = -1; s <= 1; s++) {
    const x = cx + dx * i + sx * s, z = cz + dz * i + sz * s;
    w.set(x, y, z, B.ashplanks);
    for (let k = 1; k <= 3; k++) { const id = w.get(x, y + k, z); if (id > 0 && isSoft(id)) w.set(x, y + k, z, 0); }
    if (s && i % 3 === 0) for (let k = y - 1; k > y - 12; k--) { if (firm(w.get(x, k, z))) break; w.set(x, k, z, B.ashlog); }
    if (s && i % 5 === 4) { w.set(x, y + 1, z, B.fence); w.set(x, y + 2, z, B.lantern); }
  }
  w.set(cx + dx * (n - 1), y + 1, cz + dz * (n - 1), B.barrel);
};
PLANS.hut = (w, L) => {
  room(w, L, 3, B.ashplanks, B.ashplanks, B.thatch);
  const [cx, cz] = mid(L);
  w.set(cx - 1, L.y + 1, cz - 1, BED0 + 9);
  w.set(cx + 1, L.y + 1, cz - 1, B.barrel);
  w.set(cx, L.y + 3, cz, B.lantern);
};
PLANS.garden = (w, L) => {
  level(w, L.x0, L.z0, L.x1, L.z1, L.y, B.turf);
  const [cx, cz] = mid(L), flowers = [B.redbloom, B.goldbloom].filter((v) => v > 0);
  for (let x = L.x0; x <= L.x1; x++) for (let z = L.z0; z <= L.z1; z++) {
    const edge = x === L.x0 || x === L.x1 || z === L.z0 || z === L.z1;
    if (edge) { w.set(x, L.y + 1, z, B.fence); continue; }
    if (x === cx || z === cz) { w.set(x, L.y, z, B.path); continue; }
    w.set(x, L.y + 1, z, flowers[(x + z) & 1] || 0);
  }
  const [gx, gz] = doorAt(L);
  w.set(gx, L.y + 1, gz, B.gate, L.door === 0 || L.door === 2 ? 0 : 1);
  w.set(cx, L.y + 1, cz, B.fence); w.set(cx, L.y + 2, cz, B.lantern);
};
PLANS.lamp = (w, L) => { for (let k = 1; k <= 3; k++) w.set(L.x0, L.y + k, L.z0, B.fence); w.set(L.x0, L.y + 4, L.z0, B.lantern); };
// a ruined watchtower: broken walls of stone and mossy rubble, highest at the back, an open top
PLANS.ruin = (w, L) => {
  const y = L.y, seed = (L.x0 * 92821 + L.z0 * 68917) | 0;
  const hv = (x, z, k) => { let h = Math.imul(x ^ seed, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(k, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  level(w, L.x0, L.z0, L.x1, L.z1, y, null);
  for (let x = L.x0; x <= L.x1; x++) for (let z = L.z0; z <= L.z1; z++) {
    const edge = x === L.x0 || x === L.x1 || z === L.z0 || z === L.z1;
    if (!edge) continue;
    const top = 3 + Math.floor(hv(x, z, 0) * 7);
    for (let k = 1; k <= top && y + k < HEIGHT - 1; k++) { if (k > 2 && hv(x, z, k) < 0.18) break; w.set(x, y + k, z, hv(x, z, k + 9) < 0.35 ? B.mossrubble || B.rubble : B.stonebrick); }
  }
  const [cx, cz] = mid(L);
  w.set(cx, y + 1, cz, B.mossrubble || B.rubble);
};
