// The context files agents read (AGENTS.md, CLAUDE.md, READMEs, docs/) stay small, linked and current:
// size budgets, links that resolve, a CLAUDE.md pointer beside every AGENTS.md, a header comment on every
// code file, file maps and registries generated from the code as it is now (AGENTS.md → "Context files").
import fs from 'node:fs';
import path from 'node:path';
import { filemaps, unmapped, headerOf } from '../../filemap.mjs';
import { registries } from '../../registries.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../..');
let pass = 0, fail = 0;
const check = (name, ok, why = '') => { if (ok) { pass++; console.log(`PASS ${name}`); } else { fail++; console.log(`FAIL ${name}${why ? `\n  ${why}` : ''}`); } };

const SKIP = new Set(['node_modules', 'vendor', 'out', '.git', '.claude', 'icons', '.venv', '__pycache__']);
const docs = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP.has(e.name) && !e.name.startsWith('.')) walk(path.join(d, e.name)); }
    else if (e.name.endsWith('.md')) docs.push(path.relative(ROOT, path.join(d, e.name)));
  }
})(ROOT);

// Budgets: the always-read file, the area maps, the pointers, everything else (topic docs, read on demand).
const budget = (f) => f === 'AGENTS.md' ? { lines: 150, kb: 12, what: 'the root map (always read)' }
  : f.endsWith('AGENTS.md') ? { lines: 200, kb: 26, what: 'an area map' }
  : f.endsWith('CLAUDE.md') ? { lines: 6, kb: 1, what: 'a pointer to AGENTS.md' }
  : { lines: 320, kb: 24, what: 'a topic doc' };
const over = [];
for (const f of docs) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8'), b = budget(f);
  const lines = src.split('\n').length - 1, kb = Buffer.byteLength(src) / 1024;
  if (lines > b.lines || kb > b.kb) over.push(`${f}: ${lines} lines, ${kb.toFixed(1)} KB (budget for ${b.what}: ${b.lines} lines, ${b.kb} KB)`);
}
check(`${docs.length} context files within their size budgets`, !over.length,
  over.join('\n  ') + '\n  Rule: maps stay lean; move detail into a topic doc they point to (AGENTS.md → "Context files").');

// Links between docs resolve (relative links; anchors and web links aren't checked).
const broken = [];
for (const f of docs) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/```[\s\S]*?```/g, '');
  for (const m of src.matchAll(/\]\(([^)\s]+)\)/g)) {
    const to = m[1].split('#')[0];
    if (!to || /^[a-z]+:/i.test(to)) continue;
    if (!fs.existsSync(path.resolve(ROOT, path.dirname(f), to))) broken.push(`${f} → ${m[1]}`);
  }
}
check('links between the docs resolve', !broken.length, broken.join('\n  ') + '\n  Fix the path, or the doc it points to moved.');

// Every AGENTS.md below the root has a CLAUDE.md beside it that points at it (Claude Code reads CLAUDE.md).
const noPointer = docs.filter((f) => f !== 'AGENTS.md' && f.endsWith('/AGENTS.md'))
  .filter((f) => { const c = path.join(ROOT, path.dirname(f), 'CLAUDE.md'); return !fs.existsSync(c) || !fs.readFileSync(c, 'utf8').includes('@AGENTS.md'); });
check('every area map has a CLAUDE.md pointer (@AGENTS.md)', !noPointer.length, noPointer.join(', ') + ': add a CLAUDE.md beside it containing @AGENTS.md');

// File maps current, headers present, every file on a map; registries current.
const maps = filemaps();
const stale = maps.filter((m) => m.stale).map((m) => m.path);
check('file maps match the code files\' headers', !stale.length, `stale: ${stale.join(', ')}: run node tools/precache.mjs`);
const noHeader = [...new Set(maps.flatMap((m) => m.missing))];
check('every mapped code file starts with a header comment', !noHeader.length,
  noHeader.join(', ') + '\n  Rule: every code file starts with a one-paragraph comment saying what it is for (AGENTS.md → "Context files").');
const CODE = /\.(m?js|cjs)$/, bare = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP.has(e.name) && !e.name.startsWith('.')) walk(path.join(d, e.name)); }
    else if (CODE.test(e.name) && e.name !== 'files.json') {
      const p = path.join(d, e.name);
      if (!headerOf(fs.readFileSync(p, 'utf8'))) bare.push(path.relative(ROOT, p));
    }
  }
})(ROOT);
check('every code file in the repo starts with a header comment', !bare.length,
  bare.join(', ') + '\n  Rule: every code file starts with a one-paragraph comment saying what it is for (AGENTS.md → "Context files").');
const loose = unmapped(maps);
check('every code file is on its area\'s file map', !loose.length, loose.join(', ') + '\n  Add its name to the <!-- filemap --> of its area (AGENTS.md → "Context files").');
const regs = registries().filter((r) => r.stale).map((r) => r.path);
check('registry index files list every file beside them', !regs.length, `stale: ${regs.join(', ')}: run node tools/precache.mjs`);

console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
