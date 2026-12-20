#!/usr/bin/env node
// File maps for the agent context files, generated from each code file's header comment, so the maps in
// AGENTS.md files never go stale. A map file marks where its list goes:
//
//   <!-- filemap: . -->            (the code files in the map's own folder, and its subfolders)
//   <!-- filemap: render -->       (another folder, relative to the map)
//   <!-- filemap: .. gen.js sites.js gen/ -->   (only these files and subfolders of a folder: an area's map
//                                  when its files share a folder with other areas')
//   ...generated table...
//   <!-- /filemap -->
//
// Each file's line is the first sentence of its header comment (the comment it starts with), without a
// leading "Cragmoor: "; a subfolder's line is its index.js header, else the first paragraph of its AGENTS.md
// or README.md. A folder some maps list by name must have every code file in one of them (a new file
// gets a place on a map). `node tools/filemap.mjs` rewrites every map; `--check` only says which are stale,
// which files have no header and which aren't on any map (bots/docs.mjs runs it). Write the header when you add a file: one paragraph, what
// the file is for and what it owns (AGENTS.md → "Context files").

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CODE = /\.(m?js|cjs)$/;
const SKIP_DIRS = new Set(['node_modules', 'vendor', 'out', '.git', '.claude', 'icons', 'server']);
const MARK = /<!-- filemap: ([^>]+?) -->\n[\s\S]*?<!-- \/filemap -->/g;

// The first comment of a file, as plain text (// lines or a /* */ block), '' if it starts with code.
export function headerOf(src) {
  const lines = src.replace(/^#!.*\n/, '').split('\n');
  const out = [];
  if (/^\s*\/\*/.test(lines[0] || '')) {
    for (const l of lines) { out.push(l.replace(/^\s*\/?\*+\/?\s?/, '').replace(/\*\/\s*$/, '')); if (/\*\//.test(l)) break; }
  } else {
    for (const l of lines) { if (!/^\s*\/\//.test(l)) break; out.push(l.replace(/^\s*\/\/\s?/, '')); }
  }
  return out.join(' ').replace(/\s+/g, ' ').trim();
}

// The first sentence, short enough for a table row.
export function summaryOf(text, max = 170) {
  let s = text.replace(/^Cragmoor(?:'s)?:\s*/, '').replace(/^Cragmoor's\s/, '');
  const m = s.match(/^(.+?[.!?])(\s|$)/);
  if (m && m[1].length >= 24) s = m[1];
  s = s.replace(/\|/g, '/');
  if (s.length > max) s = s.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

function dirSummary(dir) {
  for (const doc of ['AGENTS.md', 'README.md']) {
    const p = path.join(dir, doc);
    if (!fs.existsSync(p)) continue;
    const para = fs.readFileSync(p, 'utf8').split(/\n\s*\n/).map((s) => s.trim()).find((s) => s && !s.startsWith('#') && !s.startsWith('<!--'));
    if (para) return summaryOf(para.replace(/\s+/g, ' '));
  }
  const idx = path.join(dir, 'index.js');
  if (fs.existsSync(idx)) {
    const src = fs.readFileSync(idx, 'utf8').replace(/^\/\/ @registry.*\n/, '');
    const h = headerOf(src); if (h) return summaryOf(h);
  }
  // a big file's parts (maker/ beside maker.js)
  if (fs.existsSync(dir + '.js')) return `The parts of \`${path.basename(dir)}.js\` (it imports and re-exports them).`;
  return '';
}

const codeFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && CODE.test(e.name)).map((e) => e.name).sort();
const subDirs = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .filter((e) => e.isDirectory() && !SKIP_DIRS.has(e.name) && !e.name.startsWith('.')).map((e) => e.name).sort();

// The table for one folder (paths relative to the map's folder).
export function tableFor(mapDir, spec) {
  const [rel, ...names] = spec.trim().split(/\s+/);
  const dir = path.resolve(mapDir, rel);
  const pick = (n) => !names.length || names.includes(n) || names.includes(n + '/');
  const pre = rel === '.' ? '' : rel.replace(/\/$/, '') + '/';
  const rows = ['| File | What it is |', '|---|---|'];
  const missing = [];
  for (const f of codeFiles(dir).filter(pick)) {
    const h = headerOf(fs.readFileSync(path.join(dir, f), 'utf8'));
    if (!h) missing.push(path.relative(ROOT, path.join(dir, f)));
    rows.push(`| \`${pre}${f}\` | ${summaryOf(h) || '(no header comment)'} |`);
  }
  for (const d of subDirs(dir).filter(pick)) {
    const has = fs.readdirSync(path.join(dir, d)).some((n) => CODE.test(n) || n.endsWith('.md'));
    if (!has) continue;
    const map = ['AGENTS.md', 'README.md'].find((n) => fs.existsSync(path.join(dir, d, n)));
    const name = map ? `[\`${pre}${d}/\`](${pre}${d}/${map})` : `\`${pre}${d}/\``;
    rows.push(`| ${name} | ${dirSummary(path.join(dir, d)) || 'Folder'} |`);
  }
  return { text: rows.join('\n'), missing, dir, names };
}

function mapFiles(dir = ROOT, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) mapFiles(path.join(dir, e.name), out); }
    else if (e.name.endsWith('.md')) {
      const p = path.join(dir, e.name);
      if (fs.readFileSync(p, 'utf8').includes('<!-- filemap: ')) out.push(p);
    }
  }
  return out;
}

// Every map: its new text, whether it changed, files with no header.
export function filemaps() {
  return mapFiles().map((p) => {
    const src = fs.readFileSync(p, 'utf8');
    const missing = [], lists = [];
    const text = src.replace(MARK, (_, spec) => {
      const t = tableFor(path.dirname(p), spec);
      missing.push(...t.missing);
      lists.push({ dir: t.dir, names: t.names });
      return `<!-- filemap: ${spec} -->\n${t.text}\n<!-- /filemap -->`;
    });
    return { path: path.relative(ROOT, p), file: p, text, stale: text !== src, missing, lists };
  });
}

// Code files and subfolders of folders listed by name that no map lists.
export function unmapped(maps = filemaps()) {
  const byDir = new Map();
  for (const m of maps) for (const { dir, names } of m.lists) {
    if (!byDir.has(dir)) byDir.set(dir, new Set());
    const set = byDir.get(dir);
    if (!names.length) set.add('*'); else for (const n of names) set.add(n.replace(/\/$/, ''));
  }
  const out = [];
  for (const [dir, set] of byDir) {
    if (set.has('*')) continue;
    const ownMap = (d) => byDir.get(path.join(dir, d))?.has('*');   // a folder with a map of its own
    for (const f of [...codeFiles(dir), ...subDirs(dir).filter((d) => fs.readdirSync(path.join(dir, d)).some((n) => CODE.test(n)))]) {
      if (!set.has(f) && !ownMap(f)) out.push(path.relative(ROOT, path.join(dir, f)));
    }
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  let bad = 0;
  const maps = filemaps();
  for (const f of unmapped(maps)) { console.log(`not on any file map: ${f} (add its name to the map of its area: AGENTS.md → "Context files")`); bad++; }
  for (const m of maps) {
    for (const f of m.missing) { console.log(`no header comment: ${f} (every code file starts with a one-paragraph comment: AGENTS.md → "Context files")`); bad++; }
    if (!m.stale) continue;
    if (check) { console.log(`stale file map: ${m.path} (run node tools/filemap.mjs)`); bad++; }
    else { fs.writeFileSync(m.file, m.text); console.log(`wrote ${m.path}`); }
  }
  process.exit(check && bad ? 1 : 0);
}
