// Cragmoor's block-breaking cracks (games/cragmoor/textures.js): one crack that grows. Each of the 8 stages
// holds every pixel of the stage before it (the crack only spreads, nothing jumps about), starting small at the
// centre and branching outward, the same pattern in Classic (16 px) and Detailed (32 px) tiles.
// (browser/cragmoor-textures.cjs checks the same on the painted packs.)
//
//   node tools/tests/bots/cragmoor-cracks.mjs

const { check, done } = await import('../lib/kit-stub.mjs');
const { crackPixels, crackTile } = await import('../../../games/cragmoor/textures.js');

const key = (p) => p[0] + ',' + p[1];
const stages = [0, 1, 2, 3, 4, 5, 6, 7].map(crackPixels);
check('stage 0 is a small mark at the centre', stages[0].length >= 2 && stages[0].length <= 6 && stages[0].every(([x, y]) => Math.abs(x - 8) <= 2 && Math.abs(y - 8) <= 2), JSON.stringify(stages[0]));
check('every stage keeps all the pixels of the one before', stages.every((s, i) => i === 0 || stages[i - 1].every((p) => s.some((q) => key(q) === key(p)))));
check('each stage adds to the crack', stages.every((s, i) => i === 0 || s.length > stages[i - 1].length), stages.map((s) => s.length).join());
check('by the last stage the crack has reached well out from the centre', stages[7].some(([x, y]) => Math.hypot(x - 8, y - 8) >= 6));
check('the same pixels every time (nothing random per call)', JSON.stringify(crackPixels(4)) === JSON.stringify(crackPixels(4)));
for (const n of [16, 32]) {
  const tiles = [...Array(8).keys()].map((s) => crackTile(s, n)), on = (d) => { const set = new Set(); for (let i = 0; i < n * n; i++) if (d[i * 4 + 3] > 0) set.add(i); return set; };
  const sets = tiles.map(on);
  check(`${n}-pixel tiles: each stage keeps the pixels of the one before`, sets.every((s, i) => i === 0 || [...sets[i - 1]].every((p) => s.has(p))) && sets.every((s, i) => i === 0 || s.size > sets[i - 1].size), sets.map((s) => s.size).join());
}
done();
