// Cragmoor's light, as the game's rules read it (world.light: where monsters come, crops, footsteps): a world nobody
// draws (the bots: no onMesh) works it out only when it's read, and gives at every block exactly what the meshes of
// a drawn world give, as the ground changes: a roof, a torch, a hole to the sky, across a chunk's edge.
// And a mesh can be made of every block there is, whatever its state.
//
//   node tools/tests/bots/cragmoor-light.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { World } from '../../../games/cragmoor/world.js';
import { meshChunk } from '../../../games/cragmoor/mesh.js';
import { startGame, run } from '../lib/cragmoor.mjs';
import { B, BLOCKS, CHUNK, HEIGHT } from '../../../games/cragmoor/defs.js';

{
  let meshes = 0;
  const drawn = new World({ seed: 12345, radius: 1, onMesh: () => { meshes++; } }), plain = new World({ seed: 12345, radius: 1 });
  const both = (fn) => { for (const w of [drawn, plain]) fn(w); };
  const tick = () => both((w) => { for (let i = 0; i < 3; i++) w.update(8, 8); });
  // every block of the lit chunks and of the ones past them (not lit: open sky)
  const same = () => {
    let n = 0, dark = 0, lit = 0, bad = null;
    for (let x = -32; x < 48; x++) for (let z = -32; z < 48; z++) for (let y = 0; y < HEIGHT; y += 1 + (x & 1)) {
      const a = drawn.light(x, y, z), b = plain.light(x, y, z); n++;
      if (a.sky < 8) dark++; if (a.blk > 6) lit++;
      if (a.sky !== b.sky || a.blk !== b.blk) bad ||= `${x},${y},${z}: ${a.sky}/${a.blk} drawn, ${b.sky}/${b.blk} not`;
    }
    return { bad, n, dark, lit };
  };
  tick();
  const idle = [...plain.chunks.values()].every((c) => !c.light);
  const s0 = same();
  check(`a world nobody draws has the same light as a drawn one (${s0.n} blocks, ${s0.dark} dark)`, !s0.bad && meshes > 0 && s0.dark > 5000, s0.bad || '');
  check('…and works none out until it’s read', idle && [...plain.chunks.values()].some((c) => c.light));

  // a house across a chunk's edge: dark inside
  const y0 = Math.max(...[12, 16, 20].flatMap((x) => [5, 9].map((z) => plain.surface(x, z)))) + 1;
  both((w) => { for (let x = 10; x <= 21; x++) for (let z = 3; z <= 12; z++) for (let h = 0; h <= 4; h++) w.set(x, y0 + h, z, x === 10 || x === 21 || z === 3 || z === 12 || h === 0 || h === 4 ? B.stone : 0); });
  tick();
  const s1 = same();
  check('…after building a closed room: dark inside, on both', !s1.bad && plain.light(15, y0 + 1, 8).sky === 0, s1.bad || JSON.stringify(plain.light(15, y0 + 1, 8)));
  both((w) => w.set(15, y0 + 1, 8, B.torch)); tick();
  const s2 = same();
  check('…a torch in it lights it, past the chunk’s edge too', !s2.bad && plain.light(16, y0 + 1, 8).blk > 10 && plain.light(18, y0 + 2, 8).blk > 7, s2.bad || '');
  both((w) => { w.set(15, y0 + 1, 8, 0); w.set(16, y0 + 4, 8, 0); }); tick();
  const s3 = same();
  check('…the torch gone and a hole in the roof: daylight', !s3.bad && plain.light(16, y0 + 1, 8).sky === 15 && plain.light(16, y0 + 1, 8).blk === 0, s3.bad || '');
}
{
  // every block, in every state (a torch, lever or button: on the floor or one of four walls)
  const bad = [];
  for (let m = 0; m < 16; m++) {
    const c = new Uint8Array(CHUNK * CHUNK * HEIGHT), meta = c.slice();
    BLOCKS.forEach((d, id) => { if (!d) return; const i = (id & 7) * 2 + (id >> 3 & 7) * 2 * CHUNK + (20 + (id >> 6) * 3) * CHUNK * CHUNK; c[i] = id; meta[i] = id === B.torch ? m % 5 : id === B.lever || id === B.button ? (m & 8) | (m & 7) % 5 : m; c[i - CHUNK * CHUNK] = B.stone; });
    const r = meshChunk(Array.from({ length: 9 }, () => c.slice()), meta);
    if (!r.solid.index.length || !r.water.index.length || [r.solid, r.water].some((q) => q.index.some((v) => v >= q.pos.length / 3))) bad.push(m);
  }
  check('a mesh can be made of every block, in every state', !bad.length, bad.join());
}
{
  // in play, at noon: monsters come in the dark under a great roof, and none where torches light it
  const g = await startGame(), d = g.debug, w = d.world, P = d.S.player, x0 = Math.floor(P.x), z0 = Math.floor(P.z), y0 = P.y | 0;
  const monsters = () => {
    let n = 0;
    for (let i = 0; i < 20; i++) { d.S.mobs.length = 0; P.hp = 20; run(g, 1); n += d.S.mobs.filter((m) => ['shambler', 'skitter', 'spitter'].includes(m.type)).length; }
    return n;
  };
  d.setTime(0.25); d.S.timeLock = true;
  const open = monsters();
  for (let x = -47; x <= 47; x++) for (let z = -47; z <= 47; z++) w.set(x0 + x, y0 + 21, z0 + z, B.stone, 0, { quiet: true });
  const roofed = monsters();
  for (let x = -48; x <= 48; x += 6) for (let z = -48; z <= 48; z += 6) w.set(x0 + x, y0, z0 + z, B.torch, 0, { quiet: true });
  const torches = monsters();
  check('by day monsters come only in the dark: none in the open, some under a great roof, none once torches light it', !open && roofed > 3 && !torches, `${open}, ${roofed}, ${torches}`);
}
done();
