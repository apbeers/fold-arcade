// The guides for coding agents (AGENTS.md and what they point at) stay short and true: each is under its size, and
// every file, test and section they name exists, as do the guides that code comments point at. An agent reads these
// before every change, so a long one costs every change and a dead link sends it searching. A guide over its size:
// move details to the header of the file they are about (or a topic page in docs/), don't raise the number.
//
//   node tools/tests/checks/docs.mjs

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { check, done } from '../lib/kit-stub.mjs';
import { ROOT } from '../map.mjs';

const LIMITS = {   // bytes
  'AGENTS.md': 5000, 'games/AGENTS.md': 5000, 'kit/AGENTS.md': 7000, 'games/cragmoor/AGENTS.md': 7000, 'games/ozark-strike/AGENTS.md': 5000, 'server/AGENTS.md': 7000,
  'docs/common-bugs.md': 5500, 'docs/online.md': 4000, 'docs/saves.md': 7000, 'docs/multiplayer.md': 4000, 'docs/multiplayer-design.md': 5000, 'docs/multiplayer-recipes.md': 4000, 'docs/devices.md': 5500, 'docs/testing.md': 6000, 'tools/tests/README.md': 3000,
};
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => f && existsSync(join(ROOT, f)));
const guides = files.filter((f) => f.endsWith('.md') && f !== 'docs/bugs.md');   // (that one is the owner's list: it names what is to come)

for (const [f, max] of Object.entries(LIMITS)) {
  const size = existsSync(join(ROOT, f)) ? Buffer.byteLength(read(f)) : Infinity;
  check(`${f} is short enough to read every time`, size <= max, `${size} of ${max} bytes`);
}
{
  const extra = guides.filter((f) => /(^|\/)AGENTS\.md$/.test(f) && !LIMITS[f]);
  check('every AGENTS.md has a size here', !extra.length, extra.join(', ') || 'yes');
  const alone = guides.filter((f) => /(^|\/)AGENTS\.md$/.test(f) && !existsSync(join(ROOT, dirname(f), 'CLAUDE.md')));
  check('every AGENTS.md has a CLAUDE.md beside it that loads it', !alone.length, alone.join(', ') || 'yes');
}

// ---- what a guide names in `code` as a file is there: from the top, beside the guide, or among the tests; a bare name anywhere
const names = new Set(files.map((f) => f.split('/').pop()));
const made = /^(files\.json|build\.json|.*\/out\/.*)$/;   // written by the deploy or a test run
const isFile = (name, from) => names.has(name) || [ROOT, join(ROOT, dirname(from)), join(ROOT, 'tools/tests'), join(ROOT, 'kit'), join(ROOT, 'games')].some((base) => {
  const path = join(base, name);
  if (!name.includes('*')) return existsSync(path);
  const re = new RegExp(`^${path.split('/').pop().replace(/[.]/g, '\\.').replace(/\*/g, '.*')}$`);
  return !dirname(path).includes('*') && existsSync(dirname(path)) && readdirSync(dirname(path)).some((n) => re.test(n));
});
const headings = (f) => read(f).split('\n').filter((l) => /^#+ /.test(l)).map((l) => l.replace(/^#+ /, '').toLowerCase());
const dead = [], lost = [];
const sections = (f, text) => {
  for (const [, doc, name] of text.matchAll(/([\w./-]+\.md)`?,? \(?(?:the )?"([^"\n]+)"/g)) {
    const at = [doc, join(dirname(f), doc)].find((p) => existsSync(join(ROOT, p)));
    if (at && !headings(at).some((h) => h.startsWith(name.toLowerCase()))) lost.push(`${f}: ${doc} "${name}"`);
  }
};
for (const f of guides) {
  const text = read(f);
  for (const [, code] of text.replace(/```[\s\S]*?```/g, '').matchAll(/`([^`\n]+)`/g)) {
    for (const name of code.split(/\s+/)) if (/^[\w.*/-]+\.(m?js|cjs|md|css|html|json|sh|py|yml)$/.test(name) && !made.test(name) && !isFile(name, f)) dead.push(`${f}: ${name}`);
  }
  for (const [, link] of text.matchAll(/\]\(([^)#\s]+)[^)]*\)/g)) if (!/^\w+:/.test(link) && !existsSync(join(ROOT, dirname(f), link))) dead.push(`${f}: ${link}`);
  sections(f, text);
}
for (const f of files) {
  if (!/\.(m?js|cjs|py|sh|yml|html|css)$/.test(f) || f.includes('/vendor/') || f === 'tools/tests/checks/docs.mjs') continue;
  const text = read(f);
  for (const [, doc] of text.matchAll(/((?:docs|kit|games|server|tools)\/[\w./-]*\.md)\b/g)) if (!existsSync(join(ROOT, doc))) dead.push(`${f}: ${doc}`);
  sections(f, text);
}
check('every file and test the guides name exists', !dead.length, dead.slice(0, 40).join(', ') || `${guides.length} guides`);
check('every section a guide or a comment points at exists', !lost.length, lost.slice(0, 12).join(', ') || 'yes');

done();
