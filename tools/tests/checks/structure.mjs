// The platform's shape, read from the code in a moment, so a change to one part can't break another:
// - a game loads only its own files and lives on `k`: no other game's, none of the kit's, never the page;
// - the platform names no game;
// - nothing is loaded from another site (people play on planes, and it's nobody's business that they do);
// - a file that has grown big gets a warning, never a failure.
// Something breaks a rule: change the code. An exception is the owner's to make, with its reason, in the lists here.
//
//   node tools/tests/checks/structure.mjs

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { check, done } from '../lib/kit-stub.mjs';
import { GAMES } from '../lib/games.mjs';

const ROOT = join(import.meta.dirname, '../../..');

// ---------------------------------------------------------------- the exceptions
// What a game may use of the browser itself: OffscreenCanvas and Image (pictures), Worker (heavy work, its own file),
// timers, performance.now(), crypto. Not these, which are the page's, the phone's or the network's: ask `k`.
const PAGE = ['document', 'window', 'self', 'globalThis', 'navigator', 'location', 'localStorage', 'sessionStorage', 'indexedDB', 'caches',
  'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'RTCPeerConnection', 'BroadcastChannel', 'addEventListener', 'requestAnimationFrame', 'matchMedia', 'getComputedStyle',
  'alert', 'AudioContext', 'webkitAudioContext', 'Audio', 'Notification', 'importScripts'];
// Words a game may well use for its own things: the page's only when used as the page's are.
const PAGE_USE = /(?<![\w$.])(?:screen\.(?:width|height|avail\w+|orientation)|parent\.(?:postMessage|document|location)|history\.(?:back|go|\w+State)|(?:confirm|prompt)\(['"`])/g;
const ALLOWED = [/\bnavigator\.hardwareConcurrency\b/g];     // (how many workers to start)
const WORKER = new Set(['games/cragmoor/worker.js']);        // (a worker's `self` is its own, not the page)
// The one-time import of what phones kept before the vault: it has to know those games' old names.
const NAMES = new Set(['kit/migrations/legacy-fold-arcade.js']);
// Ozark Strike's own bundled copy of Three.js (its engine was built with it, and the kit's copy can't be swapped in
// without rewriting the minified engine). The owner approved this game's exception; the file is only Three.js itself,
// and the engine that drives it (engine/core.js) still has to pass every check above. Reason in games/ozark-strike/AGENTS.md.
const OWN_THREE = new Set(['games/ozark-strike/engine/three.js']);
// Our own addresses, and names that look like addresses but are never fetched.
const SITES = [/^https:\/\/andrewbeers\.me\/fold-arcade\//, /^https:\/\/fold-arcade-01fd476582a6\.herokuapp\.com/, /^http:\/\/www\.w3\.org\//, /^http:\/\/(localhost|127\.0\.0\.1)/];
const BIG = 60000;   // bytes

// ---------------------------------------------------------------- reading code
// A script without its comments; and without its strings too (what is between ${ } in a template stays).
export function strip(src, strings = false) {
  let out = '', i = 0, last = '';
  const stack = [];          // depth of { } inside each open template's ${ }
  const text = (q) => {      // from just after the opening quote, to its end (or to a ${)
    while (i < src.length) {
      const c = src[i];
      if (c === '\\') { if (!strings) out += src.slice(i, i + 2); i += 2; continue; }
      if (q === '`' && c === '$' && src[i + 1] === '{') { out += '${'; i += 2; stack.push(0); return; }
      i++;
      if (c === q) { out += c; return; }
      if (!strings || c === '\n') out += c;
      if (c === '\n' && q !== '`') return;
    }
  };
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2), end = e < 0 ? src.length : e + 2; out += src.slice(i, end).replace(/[^\n]/g, ''); i = end; continue; }
    if (c === '/' && (!last || '(,=:[!&|?{};+-*%<>~^'.includes(last) || /\b(return|typeof|case|in|of)\s*$/.test(out.slice(-10)))) {   // a regular expression
      let cls = false; out += c; i++;
      while (i < src.length && src[i] !== '\n') { const r = src[i++]; if (!strings) out += r; if (r === '\\') { if (!strings) out += src[i]; i++; } else if (r === '[') cls = true; else if (r === ']') cls = false; else if (r === '/' && !cls) break; }
      if (strings) out += '/'; last = '/'; continue;
    }
    out += c; i++;
    if (c === "'" || c === '"' || c === '`') { text(c); last = c; continue; }
    if (stack.length) {
      if (c === '{') stack[stack.length - 1]++;
      else if (c === '}' && stack[stack.length - 1]-- === 0) { stack.pop(); text('`'); last = '`'; continue; }
    }
    if (!/\s/.test(c)) last = c;
  }
  return out;
}
const lineOf = (text, at) => text.slice(0, at).split('\n').length;
const LOADS = [/\b(?:import|from)\s*\(?\s*(['"`])([^'"`\n]+)\1/g, /new\s+(?:URL|Worker|SharedWorker)\(\s*(['"`])([^'"`\n]+)\1/g];

// ---------------------------------------------------------------- the rules: what each finds wrong in a file, as text
const inGame = (f) => f.match(/^games\/[^/]+\//)?.[0];
const RULES = {
  leaves(f, src) {
    const code = strip(src);
    return [...code.matchAll(/\blocation\s*(?:\.href\s*)?=(?!=)|\blocation\.(?:assign|replace|reload)\s*\(/g)].map((m) => `${f}:${lineOf(code, m.index)} goes by itself`);
  },
  own(f, src) {
    if (OWN_THREE.has(f)) return [];
    const home = inGame(f), code = strip(src), out = [];
    for (const re of LOADS) for (const m of code.matchAll(re)) {
      const to = /^\.{0,2}\//.test(m[2]) || re === LOADS[1] ? posix.normalize(posix.join(posix.dirname(f), m[2])) : m[2];
      if (!to.startsWith(home)) out.push(`${f}:${lineOf(code, m.index)} loads ${to}`);
    }
    for (const m of code.matchAll(/\bimport\s*\(\s*(?!['"`])/g)) out.push(`${f}:${lineOf(code, m.index)} loads a file whose name is worked out: write it`);
    return out;
  },
  page(f, src) {
    if (OWN_THREE.has(f)) return [];
    let code = strip(src, true);
    for (const re of ALLOWED) code = code.replace(re, '');
    // (not a property of something else, a key, a parameter or a variable of the game's own by that name)
    const names = PAGE.filter((n) => !(WORKER.has(f) && n === 'self') && !new RegExp(`\\b(?:const|let|var|function)\\s+${n}\\b|\\b(?:const|let|var)\\s[^;=]*[,{]\\s*${n}\\b`).test(code));
    return [...code.matchAll(new RegExp(`(?<![\\w$.])(?:${names.join('|')})\\b(?!\\s*:)`, 'g')), ...code.matchAll(PAGE_USE)].map((m) => `${f}:${lineOf(code, m.index)} uses ${m[0]}`);
  },
  names(f, src) {
    if (NAMES.has(f)) return [];
    const code = f.endsWith('.js') ? strip(src) : src.replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, '')).replace(/^\s*\/\/.*$/gm, '');
    const re = new RegExp(`(?<![\\w-])(${GAMES.flatMap((g) => [g.id, g.title]).join('|')})(?![\\w-])`, 'gi');
    return [...code.matchAll(re)].map((m) => `${f}:${lineOf(code, m.index)} names ${m[1]}`);
  },
  sites(f, src) {
    const code = f.endsWith('.js') ? strip(src) : src.replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ''));
    return [...code.matchAll(/\b(?:https?|wss?):\/\/[\w.-]+[^\s'"`)<]*|(?<=\b(?:src|href)=["']|url\(\s*["']?|\b(?:import|from)\s*\(?\s*["'`])\/\/[\w.-]+[^\s'"`)]*/g)]
      .filter((m) => !SITES.some((s) => s.test(m[0]))).map((m) => `${f}:${lineOf(code, m.index)} ${m[0].slice(0, 60)}`);
  },
};

// ---------------------------------------------------------------- the files a player gets
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\n')
  .filter((f) => /^(kit|games)\/.*\.(js|css)$|^[^/]+\.(html|js|css|webmanifest)$/.test(f) && !/\/(tests|vendor)\//.test(f) && existsSync(join(ROOT, f)));
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const games = files.filter((f) => /^games\/[^/]+\/.*\.js$/.test(f)), platform = files.filter((f) => !f.startsWith('games/'));
const all = (rule, list) => list.flatMap((f) => RULES[rule](f, read(f)));
const say = (name, bad, list) => check(name, list.length > 5 && !bad.length, bad.slice(0, 20).join('; ') || `${list.length} files`);

say('a game loads only its own files (another game’s or the kit’s: what it needs belongs on `k`)', all('own', games), games);
say('a game never touches the page, the phone’s storage or the network: `k` has what it needs', all('page', games), games);
say('the platform names no game', all('names', platform), platform);
const LEAVES = new Set(['kit/leaving.js', 'kit/kit.js']);      // (kit.js: an address with no such game, before anything is open)
const kit = platform.filter((f) => /^kit\/[^/]+\.js$/.test(f) && !LEAVES.has(f));
say('the platform goes to another page only through leaving.js: saved, let go of, and animated', all('leaves', kit), kit);
say('nothing comes from another site', all('sites', files), files);
for (const [f, size] of files.map((f) => [f, statSync(join(ROOT, f)).size]).filter(([, s]) => s > BIG).sort((a, b) => b[1] - a[1])) console.log(`WARN  ${f} is ${Math.round(size / 1000)} KB: a part that stands alone could be a file of its own`);

// ---------------------------------------------------------------- and each rule catches what it is for
const catches = [
  ['leaves', 'kit/menu.js', "location.href = './';"], ['leaves', 'kit/menu.js', 'location.reload();'],
  ['own', 'games/snake/game.js', "import { x } from '../breakout/game.js';"], ['own', 'games/snake/game.js', "const m = await import('../../kit/vault.js');"], ['own', 'games/snake/game.js', "new Worker(new URL('../trucks/game.js', import.meta.url))"],
  ['page', 'games/snake/game.js', 'const t = `${document.title}`;'], ['page', 'games/snake/game.js', 'if (navigator.onLine) go();'], ['page', 'games/snake/game.js', "window.x = 1 // it's"], ['page', 'games/snake/game.js', "const w = screen.width; if (confirm('Sure?')) go();"],
  ['names', 'kit/menu.js', "if (id === 'snake') faster();"], ['names', 'index.html', '<b>Cragmoor</b>'],
  ['sites', 'kit/menu.js', "import x from 'https://esm.sh/x';"], ['sites', 'kit/ask-chat.js', "fetch('https://huggingface.co/mlc-ai/Qwen2.5-0.5B-Instruct-q4f16_1-MLC')"],
  ['sites', 'site.css', 'a { background: url(//cdn.example.com/a.png) }'], ['sites', 'index.html', '<script src="https://cdn.example.com/a.js"></script>'],
];
const fine = [
  ['leaves', 'kit/menu.js', "if (location.href === a) go(location.href); // location.reload()"],
  ['own', 'games/karts3d/game.js', "import { x } from './race.js'; import './look.js'; // from '../snake/game.js'"],
  ['page', 'games/snake/game.js', "k.menu.show({ title: 'The window' }); // document\nconst s = 'fetch'; a.location; ({ screen: 1 }); const re = /['\"]/; k.time;"],
  ['names', 'kit/menu.js', "// as in Snake\nconst x = 'snakes';"], ['sites', 'kit/menu.js', "// https://example.com\nconst SITE = 'https://andrewbeers.me/fold-arcade/';"],
];
const missed = catches.filter(([r, f, src]) => !RULES[r](f, src).length), wrong = fine.filter(([r, f, src]) => RULES[r](f, src).length);
check('each rule catches what it is for, and nothing in a comment or in words', !missed.length && !wrong.length, [...missed.map((m) => `missed: ${m[2]}`), ...wrong.map((m) => `wrongly: ${RULES[m[0]](m[1], m[2])}`)].join('; '));
done();
