// The platform's look lives in the themes (kit/themes/) and nowhere else: a colour written in a page, a css file
// or the kit's code would stay behind when the player switches theme. Checks that; that every theme names every
// value the css reads; that words can be read on what they sit on, in light and dark; and that the fonts are there.
//
//   node kit/tests/theme.mjs

import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import * as LIST from '../themes/index.js';
import { themeCss, DEFAULT_THEME } from '../theme.js';
import { createMenu } from '../menu.js';
import { check, done } from '../../tools/tests/lib/kit-stub.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const read = (f) => readFileSync(ROOT + f, 'utf8');
const themes = Object.values(LIST);
const kit = readdirSync(ROOT + 'kit').map((f) => `kit/${f}`);
const pages = ['index.html', 'settings.html', 'play.html', 'achievements.html'];
const css = ['site.css', ...kit.filter((f) => f.endsWith('.css'))];
// Not the platform's look: what a game draws in its canvas with the kit's help, the black behind a game, the
// players' own colours (data, the same on everyone's screen), and a QR code, which a camera must be able to read.
const DATA = { 'kit/ui.js': 'drawn in games', 'kit/fx.js': 'drawn in games', 'kit/people.js': 'players’ colours', 'kit/qr.js': 'black on white', 'kit/kit.js': 'behind a game', 'kit/loop.js': 'behind a game', 'kit/screen.js': 'behind a game', 'kit/diagnostics.js': 'a report' };

const COLOUR = /#[0-9a-fA-F]{3,8}\b(?![-\w])|\b(?:rgba?|hsla?|oklch)\(|(?<=[:\s'"])(?:white|black|red|green|blue|yellow|orange|gr[ae]y)(?=[;'"\s!}])/g;
const plain = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
const stray = (f, t) => plain(t).split('\n').flatMap((l) => (/<meta name="theme-color"/.test(l) ? [] : [...l.matchAll(COLOUR)].map((m) => m[0]))).map((c) => `${f}: ${c}`);
// in code only what is quoted as a colour ('#fff', "color:#fff"), so an id ('#games') isn't one
const inJs = (f, t) => plain(t).split('\n').flatMap((l) => [...l.matchAll(/['"`:\s](#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4}))['"`;\s]|\brgba?\(/g)].map((m) => `${f}: ${m[1] || m[0]}`));
const found = [...css.flatMap((f) => stray(f, read(f))), ...pages.flatMap((f) => inJs(f, read(f).replace(/<meta name="theme-color".*|<style id="first-look">[\s\S]*?<\/style>/g, ''))), ...kit.filter((f) => f.endsWith('.js') && !DATA[f]).flatMap((f) => inJs(f, read(f)))];
check('no colour outside the themes (put it in every file in kit/themes/ and read var(--fa-name))', !found.length, found.slice(0, 12).join(' · '));
check('…and the check would catch one', stray('x', 'a { color: #fff }').length === 1 && stray('x', 'a { background: rgba(0,0,0,.5) }').length === 1 && inJs('x', "s.color = '#fa0';").length === 1);

// the page before its theme is on: the default theme's background, or launching flashes another colour
{
  const T = themes.find((t) => t.id === DEFAULT_THEME), light = (T.light || T.values).bg, dark = T.dark?.bg || light;
  const wrong = pages.filter((f) => { const s = read(f); return !new RegExp(`html:not\\(\\[data-theme\\]\\) \\{ background: ${dark}`).test(s) || !new RegExp(`data-first=light\\]:not\\(\\[data-theme\\]\\) \\{ background: ${light}`).test(s) || (f !== 'play.html' && !s.includes(`meta name="theme-color" content="${dark}"`)); });
  const others = pages.flatMap((f) => read(f).match(/<style id="first-look">[\s\S]*?<\/style>/)[0].match(/#[0-9a-f]{3,8}\b/g).filter((c) => c !== light && c !== dark));
  check('…and nothing else is coloured there', !others.length, others.join());
  check('the first moment of a page is the default theme’s dark background, or its light one if picked', !wrong.length, wrong.join(', '));
  check('…and the installed app opens on it', JSON.parse(read('manifest.webmanifest')).background_color === dark);
}

// every value the css and code read is in every theme
const LAYOUT = new Set(['top', 'fs', 'maxw']);    // (set by frame.js: sizes for the room there is)
const used = new Set([...css, ...pages, ...kit.filter((f) => f.endsWith('.js'))].flatMap((f) => [...read(f).matchAll(/(?:var\(|getPropertyValue\(')--fa-([a-z0-9-]+)[,)']/g)].map((m) => m[1])).filter((n) => !LAYOUT.has(n)));
for (const f of [0, 1, 2, 3]) used.add(`fret-${f}`);
const modes = (t) => [['', { ...t.values, ...t.light }], ...(t.dark ? [[' dark', { ...t.values, ...t.light, ...t.dark }]] : [])];
for (const t of themes) {
  const have = new Set(Object.keys({ ...t.values, ...t.light }));
  const missing = [...used].filter((n) => !have.has(n));
  check(`${t.name}: has every value the look needs (${used.size})`, !missing.length, `missing: ${missing.join(', ')}`);
  const idle = [...have].filter((n) => !used.has(n) && n !== 'color-scheme');
  check(`${t.name}: and none that nothing reads`, !idle.length, idle.join(', '));
  if (t.light || t.dark) { const a = Object.keys(t.light || {}).sort().join(), b = Object.keys(t.dark || {}).sort().join(); check(`${t.name}: light and dark set the same values`, a === b); }
  for (const f of t.fonts || []) check(`${t.name}: the font ${f.family} is a file here, and small`, existsSync(`${ROOT}kit/themes/${f.file}`) && statSync(`${ROOT}kit/themes/${f.file}`).size < 40000);
}
if (themes.some((t) => t.fonts)) check('the fonts’ licence is beside them', /SIL Open Font License/i.test(read('kit/themes/fonts/LICENSE.txt')));
check('no value is `inherit` (inside a game’s menu it would take the page’s theme)', !themes.some((t) => modes(t).some(([, v]) => Object.values(v).includes('inherit'))));
check('the default theme is in the list', themes.some((t) => t.id === DEFAULT_THEME));
check('every theme becomes css under its own name', themes.every((t) => themeCss().includes(`:root[data-theme="${t.id}"]`)));

// ---- readable: WCAG contrast, 4.5 for words, 3 for big or secondary ones
const hex = (c) => { const m = /^#([0-9a-f]+)$/i.exec(c || ''); if (!m) return null; let s = m[1]; if (s.length < 6) s = [...s].map((x) => x + x).join(''); return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)).concat(s.length === 8 ? parseInt(s.slice(6), 16) / 255 : 1); };
const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
const lum = (c) => c.slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const PAIRS = [['ink', 'bg', 4.5], ['soft', 'bg', 4.5], ['quiet', 'bg', 4.5], ['faint', 'bg', 4.5], ['ink', 'card', 4.5], ['faint', 'card', 4.5], ['text', 'panel', 4.5], ['title', 'panel', 4.5], ['muted', 'panel', 4.5], ['quiet', 'panel', 4.5],
  ['text', 'item', 4.5], ['value', 'item', 4.5], ['text', 'sel', 4.5], ['main-text', 'main', 4.5], ['main-text', 'main-sel', 4.5], ['join-text', 'main', 4.5], ['danger-text', 'danger', 4.5], ['danger-text', 'danger-sel', 4.5], ['close-text', 'close', 4.5],
  ['warn-text', 'warn-fill', 4.5], ['good-text', 'bg', 4.5], ['bad-text', 'bg', 4.5], ['text', 'notice', 4.5], ['accent-text', 'accent', 3], ['dim', 'panel', 3], ['on-veil', 'veil', 4.5], ['pad-sys-ink', 'pad-sys', 4], ['btn-a-ink', 'btn-a', 3], ['btn-b-ink', 'btn-b', 3], ['btn-x-ink', 'btn-x', 3], ['btn-y-ink', 'btn-y', 3]];
const OLD = new Set(['faint', 'btn-a-ink', 'btn-b-ink', 'btn-x-ink', 'btn-y-ink']);      // Classic is kept as it was
for (const t of themes) for (const [mode, v] of modes(t)) {
  const get = (n) => { const m = /^var\(--fa-([a-z-]+)\)$/.exec(v[n]); return hex(m ? v[m[1]] : v[n]); };
  const bg = get('bg');
  const low = PAIRS.filter(([a]) => !(t.id === 'classic' && OLD.has(a))).map(([a, b, min]) => { const back = over(get(b), bg); return [a, b, contrast(over(get(a), back), back), min]; }).filter(([, , c, min]) => c < min);
  check(`${t.name}${mode}: words can be read on what they sit on`, !low.length, low.map(([a, b, c]) => `${a} on ${b} ${c.toFixed(1)}`).join(', '));
}

// ---- the letter buttons are told apart by colour, and are the same red, amber, blue and green family in every look
{
  const hue = (c) => { const [r, g, b] = hex(c), hi = Math.max(r, g, b), d = hi - Math.min(r, g, b); return d < 30 ? null : (60 * (hi === r ? (g - b) / d : hi === g ? 2 + (b - r) / d : 4 + (r - g) / d) + 360) % 360; };
  const FAMILY = { a: [335, 15], b: [30, 55], x: [195, 225], y: [80, 150] };
  for (const t of themes) for (const [mode, v] of modes(t)) {
    const off = Object.entries(FAMILY).filter(([k, [lo, hi]]) => { const h = hue(v[`btn-${k}`]); return h === null || (lo < hi ? h < lo || h > hi : h < lo && h > hi); }).map(([k]) => k);
    check(`${t.name}${mode}: A is red, B amber, X blue, Y green`, !off.length, off.join());
  }
}

// ---- a fold in a menu (menu.js): its row shows and hides what is in it, and keeps the highlight
{
  const m = createMenu();
  m.show({ title: 'T', items: [{ label: 'More', sub: '2 things', items: [{ label: 'One', pick() {} }, { label: 'Two', pick() {} }] }, { label: 'End', pick() {} }] });
  const names = () => m.items().map((i) => i.label).join();
  const shut = names(); m.choose('More'); const open = names(); m.choose('More');
  check('a menu can fold a part away: picking its row opens it, picking again closes it', shut === 'More,End' && open === 'More,One,Two,End' && names() === shut && m.focus === 0, `${shut} | ${open} | ${names()}`);
}
done();
