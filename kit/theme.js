// The arcade's look: one place for every colour, font, corner, line and movement of the platform (home,
// Settings, share and scan, menus, notices) and the controller. A theme is a file of named values
// (kit/themes/<id>.js, listed in kit/themes/index.js); this file writes them out as CSS variables (--fa-<name>)
// and puts the player's choice on the page as <html data-theme="…">. The css files and pad.js only ever read the
// variables: a colour written anywhere else fails tools/tests/bots/theme.mjs, because it would not switch.
//
// The choice is a synced setting (platform/settings/theme), so it follows the player to their other devices, and
// applies at once with no reload. A theme with `light` and `dark` is dark unless the player picks Light, or Auto (what
// the device has): platform/settings/shade, on the page as <html data-shade="dark|light">. The first moment of a page,
// before this file is there, reads the same two settings itself (<script id="opening"> in each page).
//
// Games are never dressed by the theme. A game's own `menuTheme` is laid over Classic, whichever theme is on: those
// colours were picked against it, and half a dark theme over a light one would leave unreadable words.
//
//   themes()  [{ id, name, about, shades }]     themeId()     setTheme(id)     onTheme(fn)
//   shade()  'dark' | 'light' | 'auto'     setShade(s)
//   applyTheme(el, menuTheme)           dress one element (a menu, the notices) in a game's menuTheme; null: undress

import { vault, PLATFORM } from './vault.js';
import * as LIST from './themes/index.js';

export const DEFAULT_THEME = 'paper';
const ALL = Object.values(LIST);
const root = typeof document === 'undefined' ? null : document.documentElement;
const watchers = new Set();

export const themes = () => ALL.map(({ id, name, about, dark }) => ({ id, name, about, shades: !!dark }));
export const themeId = () => { const id = vault.get(PLATFORM, 'settings', 'theme', null); return ALL.some((t) => t.id === id) ? id : DEFAULT_THEME; };
export function setTheme(id) { vault.set(PLATFORM, 'settings', 'theme', id); show(); }
const SHADES = ['dark', 'light', 'auto'];
export const shade = () => { const s = vault.get(PLATFORM, 'settings', 'shade', null); return SHADES.includes(s) ? s : SHADES[0]; };
export function setShade(s) { vault.set(PLATFORM, 'settings', 'shade', s); show(); }
export function onTheme(fn) { watchers.add(fn); return () => watchers.delete(fn); }

const block = (v) => Object.entries(v || {}).map(([k, x]) => (k === 'color-scheme' ? `color-scheme:${x}` : `--fa-${k}:${x}`)).join(';');
// (exported for the test) Every theme as css. `[data-fa-look]`: one element in a theme of its own.
export function themeCss(list = ALL, base = new URL('./themes/', import.meta.url).href) {
  return list.map((t) => {
    const on = `:root[data-theme="${t.id}"],[data-fa-look="${t.id}"]`;
    const faces = (t.fonts || []).map((f) => `@font-face{font-family:"${f.family}";src:url("${base}${f.file}") format("woff2");font-weight:${f.weight};font-display:swap}`);
    const inLight = `:root[data-shade="light"][data-theme="${t.id}"],:root[data-shade="light"] [data-fa-look="${t.id}"]`;
    return [...faces, `${on}{${block({ ...t.values, ...t.dark })}}`, t.light ? `${inLight}{${block(t.light)}}` : ''].join('\n');
  }).join('\n');
}

function show() {
  if (!root) return;
  const id = themeId(), s = shade(), now = s === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : s;
  const changed = root.dataset.theme !== id || root.dataset.shade !== now;
  root.dataset.theme = id; root.dataset.shade = now;
  // the browser's own bar around the page (not the game page's, which stays black round the game)
  for (const meta of document.querySelectorAll('meta[name="theme-color"]:not([data-fixed])')) meta.content = getComputedStyle(root).getPropertyValue('--fa-bg').trim();
  if (changed) for (const fn of watchers) fn(id);
}
if (root && !document.getElementById('fa-themes')) {
  const s = document.createElement('style');
  s.id = 'fa-themes'; s.textContent = themeCss();
  document.head.prepend(s);
  const start = () => {
    show();
    vault.onChange((c) => { if (c.space === PLATFORM && c.store === 'settings') show(); });     // changed on another device or tab
  };
  // (vault.js reaches this file too, by the notices: loaded from there, it isn't ready until this has run)
  try { start(); } catch { queueMicrotask(start); }
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', show);
}

// ---------------------------------------------------------------- a game's own menuTheme
// Colours are any CSS colour; sizes any CSS length; `backdrop` any CSS background. All optional:
//   { font, text, title, muted, panel, panelLine, panelBorder, panelRadius, shadow, item, itemLine, itemRadius, borderWidth,
//     selected, selectedLine, selectedGlow, main, mainLine, mainSelected, danger, dangerLine, dangerText, dangerSelected,
//     value, close, closeLine, closeText, field, fieldLine, fieldRadius, accent, backdrop, blur, clear, more, moreLine,
//     notice, noticeRadius, noticeShadow, sounds: { select: 'bump' } }   (sounds: the kit's sound names)
const GAME_NAMES = { borderWidth: 'border', selected: 'sel', selectedLine: 'sel-line', selectedGlow: 'sel-glow', mainSelected: 'main-sel', dangerSelected: 'danger-sel' };
const PLAIN = ['font', 'text', 'title', 'muted', 'panel', 'panelLine', 'panelBorder', 'panelRadius', 'shadow', 'item', 'itemLine', 'itemRadius', 'main', 'mainLine',
  'danger', 'dangerLine', 'dangerText', 'value', 'close', 'closeLine', 'closeText', 'field', 'fieldLine', 'fieldRadius', 'accent', 'backdrop', 'blur', 'clear',
  'notice', 'noticeRadius', 'noticeShadow', 'more', 'moreLine'];
for (const n of PLAIN) GAME_NAMES[n] = n.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
export function applyTheme(el, theme) {
  if (!el) return;
  if (theme) el.dataset.faLook = 'classic'; else delete el.dataset.faLook;
  for (const [key, v] of Object.entries(GAME_NAMES)) {
    if (theme?.[key] != null && theme[key] !== '') el.style.setProperty(`--fa-${v}`, String(theme[key])); else el.style.removeProperty(`--fa-${v}`);
  }
}
