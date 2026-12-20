// Cragmoor's bug-hunting sweep (tools/tests/sweep/README.md). Generates worlds headlessly for every built-in
// recipe and every era and looks for the mistakes generators make; writes tools/tests/out/sweep-report.md and
// tools/tests/out/sweep-spots.json (the flagged spots, for shots.cjs to photograph).
//
//   node tools/tests/sweep/run.mjs                    every recipe and every era, land 4, a small sample
//   node tools/tests/sweep/run.mjs --era roman        one era (several: --era roman,norse)
//   node tools/tests/sweep/run.mjs --recipe pirates   one built-in recipe
//   node tools/tests/sweep/run.mjs --giants           the giant builds (worlds 'giants-1', large, and 'giants-3', colossal)
//   node tools/tests/sweep/run.mjs --land 3           land 3 (the default and the land presets)
//   node tools/tests/sweep/run.mjs --deep             more places per world, further out, two seeds
//   node tools/tests/sweep/run.mjs --seed 5150        another seed
//   node tools/tests/sweep/run.mjs --report <file>    the report written there instead (runs side by side)
//   node tools/tests/sweep/run.mjs --play             also run the villagers and creatures a while (play.mjs)
//   node tools/tests/sweep/run.mjs --only floating,no-entrance   report only these kinds
//   node tools/tests/sweep/run.mjs --fix              land 4's worlds with the newest builders (eras/common.js FIXED_LAND)
//   node tools/tests/sweep/run.mjs --realms           the deep realms (land 5): The Underhalls and the default world, every kind
//   node tools/tests/sweep/run.mjs --land 5           land 5 (every new world: land 4's eras with the deep realms)
//   node tools/tests/sweep/run.mjs --dungeons         the eras' dungeons (land 7): three of each era's

import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { sweepWorld, RECIPE_KEYS, ERA_KEYS } from './lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d = null) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const deep = !!opt('deep'), land = Number(opt('land', args.includes('--realms') ? 5 : args.includes('--dungeons') ? 7 : 4)), play = !!opt('play'), fix = !!opt('fix');
const seeds = opt('seed') ? String(opt('seed')).split(',').map(Number) : deep ? [9001, 5150] : [9001];
const only = opt('only') ? new Set(String(opt('only')).split(',')) : null;
const LAND3 = ['default', 'wild', 'bustling', 'islands', 'mountains', 'compact'];
let jobs = [];
if (opt('era')) jobs = String(opt('era')).split(',').map((era) => ({ era }));
if (opt('recipe')) jobs.push(...String(opt('recipe')).split(',').map((recipe) => ({ recipe })));
if (args.includes('--giants')) jobs.push(...['giants-1', 'giants-3'].map((recipe) => ({ recipe })));
const realmsOnly = args.includes('--realms'), dungeonsOnly = args.includes('--dungeons');
if (dungeonsOnly) jobs.push(...ERA_KEYS.map((era) => ({ era, dungeons: deep ? 6 : 3 })));
if (realmsOnly) jobs.push({ recipe: 'deep', realms: deep ? 10 : 5 }, { recipe: 'default', realms: deep ? 5 : 2 });
if (!jobs.length) jobs = land === 3 ? LAND3.map((recipe) => ({ recipe })) : [...RECIPE_KEYS.map((recipe) => ({ recipe })), ...ERA_KEYS.map((era) => ({ era })), { recipe: 'giants-1' }, { recipe: 'giants-3' }];

const OUT = fileURLToPath(new URL('../out/', import.meta.url));
mkdirSync(OUT, { recursive: true });
const results = [];
const t0 = Date.now();
for (const seed of seeds) for (const j of jobs) {
  const r = sweepWorld({ ...j, land, seed, deep, fix, log: process.env.VERBOSE ? console.log : () => {} });
  if (only) r.issues = r.issues.filter((i) => only.has(i.kind));
  results.push(r);
  const by = {};
  for (const i of r.issues) by[i.kind] = (by[i.kind] || 0) + 1;
  console.log(`${r.label} seed ${seed}: ${r.counts.settlements} settlements, ${r.counts.big} big places, ${r.counts.small} small, ${r.counts.wonders} wonders${r.counts.giants ? `, ${r.counts.giants} giant builds` : ""}${r.counts.realms ? `, ${r.counts.realms} deep realms` : ''}${r.counts.dungeons ? `, ${r.counts.dungeons} dungeons` : ''}; ${r.chunks} chunks (${(r.genMs / Math.max(1, r.chunks)).toFixed(1)} ms each), mesh ${r.meshMed.toFixed(0)}/${r.meshMax.toFixed(0)} ms; ${r.issues.length} issues ${JSON.stringify(by)}`);
}
if (play) {
  const { playSweep } = await import('./play.mjs');
  for (const r of results) {
    if (r.land < 4) continue;
    const found = await playSweep(r, { secs: deep ? 40 : 20 });
    if (only) r.issues.push(...found.filter((i) => only.has(i.kind))); else r.issues.push(...found);
    console.log(`${r.label}: played, ${found.length} issues`);
  }
}

// ---------------------------------------------------------------- the report
const all = results.flatMap((r) => r.issues);
const kinds = {};
for (const i of all) kinds[i.kind] = (kinds[i.kind] || 0) + 1;
const ABOUT = {
  error: 'an exception while generating, meshing or playing', floating: 'blocks in the air, joined to nothing', 'floating-leaves': 'leaves in the air (a tree cut off)',
  afloat: 'blocks resting on water, joined to nothing else', unsupported: 'things that need support (world.js hasSupport) with none',
  'no-entrance': 'a building with no way in from the streets', 'door-blocked': 'a door walled in or with something in front', 'sealed-room': 'floor inside a building you can’t get to',
  ladder: 'a ladder that ends under a ceiling', 'water-inside': 'water inside a building', 'lava-inside': 'lava inside a building', steep: 'a lot far above or dug into the ground',
  'in-water': 'a settlement whose middle is under water', 'no-chests': 'shops or settlements with no chest', 'border-cut': 'part of a place missing at a chunk border',
  spawn: 'spawn inside blocks, in water or over a drop', 'villager-stuck': 'a villager who spawns where they can’t walk out (or can’t spawn)',
  'mob-stuck': 'a creature inside blocks or that never moved', 'mob-fell': 'a creature that fell out of the world', slow: 'a chunk far slower to generate than the median',
};
const lines = [
  '# Cragmoor sweep report', '',
  `${new Date().toISOString().slice(0, 16)} · land ${land} · ${deep ? 'deep' : 'quick'} · seeds ${seeds.join(', ')} · ${results.length} worlds · ${((Date.now() - t0) / 1000).toFixed(0)} s`, '',
  `Run again: \`node tools/tests/sweep/run.mjs ${args.join(' ')}\`. Screenshots: \`node tools/tests/sweep/shots.cjs\` (server running).`, '',
  '## Issues by kind', '', '| Kind | Count | What it means |', '|---|---|---|',
  ...Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => `| ${k} | ${n} | ${ABOUT[k] || ''} |`), '',
  '## Worlds', '', '| World | Seed | Settlements | Big | Small | Wonders | Chunks | ms/chunk | Mesh median/max | Issues |', '|---|---|---|---|---|---|---|---|---|---|',
  ...results.map((r) => `| ${r.label} | ${r.seed} | ${r.counts.settlements} | ${r.counts.big} | ${r.counts.small} | ${r.counts.wonders} | ${r.chunks} | ${(r.genMs / Math.max(1, r.chunks)).toFixed(1)} | ${r.meshMed.toFixed(0)}/${r.meshMax.toFixed(0)} | ${r.issues.length} |`), '',
  '## Every issue', '',
];
for (const r of results) {
  if (!r.issues.length) continue;
  lines.push(`### ${r.label}, seed ${r.seed}`, '', '| Kind | Place | At (x, y, z) | Issue | Screenshot |', '|---|---|---|---|---|');
  for (const i of r.issues) {
    i.shot = `tools/tests/out/sweep/${(i.world + '-' + i.seed + '-' + i.kind + '-' + (i.at || []).join('_')).replace(/[^a-z0-9_-]+/gi, '-')}.png`;
    lines.push(`| ${i.kind} | ${i.place} | ${(i.at || []).join(', ')} | ${String(i.what || i.msg).replace(/\|/g, '/')} | ${i.shot} |`);
  }
  lines.push('');
}
const REPORT = opt('report') ? String(opt('report')) : path.join(OUT, 'sweep-report.md');     // (--report <file>: elsewhere, for runs side by side)
writeFileSync(REPORT, lines.join('\n'));
if (!opt('report')) writeFileSync(path.join(OUT, 'sweep-spots.json'), JSON.stringify(all.map((i) => ({ kind: i.kind, recipe: i.recipe, era: i.era, land: i.land, seed: i.seed, at: i.at, what: i.what || i.msg, place: i.place, shot: i.shot })), null, 1));
console.log(`${all.length} issues ${JSON.stringify(kinds)}\nreport: ${opt('report') || 'tools/tests/out/sweep-report.md'}`);
