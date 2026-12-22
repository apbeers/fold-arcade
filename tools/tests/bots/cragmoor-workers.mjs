// Cragmoor's world workers (world.js Pool): one that breaks, never loads or stops answering doesn't leave the
// player waiting for ground that never comes ("Exploring the world…").
//
//   node tools/tests/bots/cragmoor-workers.mjs

import { check, done } from '../lib/kit-stub.mjs';

let kind = () => 'good', made = 0;
globalThis.Worker = class {
  constructor() { this.kind = kind(made++); if (this.kind === 'broken') setTimeout(() => this.onerror?.({ message: 'did not load' }), 5); }
  postMessage(m) { if (this.kind === 'good') setTimeout(() => !this.dead && this.onmessage({ data: { job: m.job, blocks: new Uint8Array(1), op: m.op } }), 1); }
  terminate() { this.dead = true; }
};
const { Pool } = await import('../../../games/cragmoor/world.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// asks for n chunks as the world does (a lost one is asked for again), a step every few ms
async function chunks(n) {
  made = 0;
  const p = new Pool(3), got = new Set();
  const ask = (i) => p.run({ op: 'gen', seed: 5, cx: i, cz: 0 }, [], (r) => (r.lost ? ask(i) : r.blocks && got.add(i)));
  for (let i = 0; i < n; i++) ask(i);
  for (let s = 0; s < 600 && got.size < n; s++) { p.tick(0.1); await wait(1); }
  return { p, got: got.size };
}
let r = await chunks(12);
check('workers that work: every chunk comes, none replaced', r.got === 12 && made === 3);
kind = (i) => (i === 1 ? 'broken' : 'good');
r = await chunks(12);
check('one breaks: replaced, every chunk comes', r.got === 12 && made === 4, `${r.got}, ${made} workers`);
kind = (i) => (i === 0 ? 'silent' : 'good');
r = await chunks(12);
check('one stops answering: replaced, every chunk comes', r.got === 12 && made === 4, `${r.got}, ${made} workers`);
for (const bad of ['broken', 'silent']) {
  kind = () => bad;
  r = await chunks(6);
  check(`none works (${bad}): made here instead, and no more are started`, r.got === 6 && !!r.p.inline && made <= 5, `${r.got}, ${made} workers`);
}
done();
