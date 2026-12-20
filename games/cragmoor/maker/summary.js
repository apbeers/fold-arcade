// The world maker's summary page and big wishes (pure): what a recipe will be, in a few plain lines
// (summarize, giantsLine), and "a giant castle" or "an enormous city" turned into giants and city sizes (bigWishes).

import { BIOMES, BIG_PLACES, DEFAULT_RECIPE, giantKey } from '../recipe.js';
import { WONDER_WORDS } from '../recipe/sections/places.js';
import { GIANT_KINDS, GIANT_NAMES, SCALE_WORDS } from '../gen/giants.js';
import { KIND_NAMES, VILLAGE_KINDS } from '../sites.js';
import { MOBS } from '../mobs.js';
import { ERA } from '../eras/index.js';
import { copy } from './prompts.js';

// ---------------------------------------------------------------- a recipe in a few plain lines (the summary page)
const amount = (v) => (v <= 0 ? 'no' : v < 0.75 ? 'few' : v < 1.4 ? null : v < 2.2 ? 'more' : 'lots of');
const LAND_NOUN = { ocean: 'sea', mountains: 'mountains', rivers: 'rivers', lakes: 'lakes', trees: 'trees', plants: 'plants', caves: 'caves', ores: 'ore', volcanic: 'volcanoes', wonders: 'wonders', underground: 'deep caves' };
export const placeName = (k) => { const n = (k.startsWith('village:') ? VILLAGE_KINDS[k.slice(8)] : KIND_NAMES[k]) || k; return (/s$/.test(n) ? n : `${n}s`).toLowerCase(); };
export function summarize(r) {
  const land = [];
  if (r.land.size <= 0.7) land.push('compact'); else if (r.land.size >= 1.5) land.push('vast');
  for (const [k, noun] of Object.entries(LAND_NOUN)) { const a = amount(r.land[k] ?? 1); if (a) land.push(`${a} ${noun}`); }
  const lands = Object.entries(r.land.biomes || {}).filter(([, w]) => w >= 2).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => BIOMES.find((b) => b.key === k)?.name || k);
  const off = Object.values(r.land.biomes || {}).filter((w) => w === 0).length;
  const p = r.places, places = [];
  const va = amount(p.villages), pa = amount(p.places);
  const st = r.settlements || {}, eraNames = Object.keys(st.eras || {}).map((k) => ERA[k]?.name).filter(Boolean);
  places.push(`${va ? `${va} ` : ''}${eraNames.length ? `${eraNames.slice(0, 3).join(', ')} ` : ''}villages`);
  if (st.towns > 0) places.push(`${amount(st.towns) || 'some'} towns`);
  if (st.cities > 0) places.push(`${amount(st.cities) || 'some'} ${st.citySize >= 3.5 ? 'colossal ' : st.citySize >= 2.5 ? 'huge ' : ''}cities`);
  if (pa) places.push(`${pa} places`);
  const more = Object.entries(p.kinds || {}).filter(([k, w]) => w >= 1.5 && !BIG_PLACES.has(k)).map(([k]) => placeName(k)).slice(0, 4);
  const wonders = Object.entries(p.wonders || {}).filter(([, w]) => w >= 2).map(([k]) => WONDER_WORDS[k] || k).slice(0, 3);
  const c = r.creatures, life = [];
  life.push(c.hostile === false ? 'no monsters' : amount(c.monsters) ? `${amount(c.monsters)} monsters` : 'monsters at night');
  const many = Object.entries(c.spawns || {}).filter(([, w]) => w >= 1.5).map(([k]) => (MOBS[k]?.name || k).toLowerCase()).slice(0, 3);
  if (many.length) life.push(`more ${many.join(', ')}`);
  life.push(r.rules.mode);
  if (r.rules.dayLength !== 1) life.push(r.rules.dayLength > 1 ? 'long days' : 'short days');
  if (r.rules.keepInventory) life.push('keep your things');
  const we = r.weather || {}, se = r.seasons || {};
  if (we.climate && we.climate !== 'normal') life.push(`${we.climate} weather`);
  if (we.wind >= 2) life.push('windy'); else if (we.wind <= 0.3) life.push('still air');
  if (se.on === false) life.push('no seasons'); else if (se.fixed) life.push(`always ${se.fixed}`);
  const story = typeof r.story === 'object' ? `${r.story.title} · ${storySteps(r)} steps${r.story.endings?.length ? ` · ${r.story.endings.length} endings` : ''}`
    : r.story === 'none' ? 'None (free play)' : r.story === 'moor' ? 'The Moor Chronicle' : String(r.story);
  return {
    land: `${lands.length ? lands.join(', ') : 'Every kind of land'}${off ? ` (${off} kinds off)` : ''}${land.length ? `; ${land.join(', ')}` : ''}`,
    places: `${places.join(', ')}${more.length ? `; more ${more.join(', ')}` : ''}${wonders.length ? `; ${wonders.join(', ')}` : ''}${giantsLine(r) ? `; ${giantsLine(r)}` : ''}`,
    life: life.join(', '),
    story,
  };
}
export const storySteps = (r) => (typeof r?.story === 'object' ? r.story.chapters.reduce((n, c) => n + c.steps.length, 0) : 0);

// ---------------------------------------------------------------- really big things (gen/giants.js) in plain words
const SCALE_OF = { big: 1, large: 1, great: 1, grand: 1, tall: 1, huge: 2, giant: 2, enormous: 2, massive: 2, gigantic: 2, towering: 2, vast: 2, colossal: 3, titanic: 3, mega: 3, immense: 3, monumental: 3, epic: 3 };
export const plural = (n) => { const l = n.toLowerCase(); return /s$/.test(l) ? l : /y$/.test(l) ? `${l.slice(0, -1)}ies` : `${l}s`; };
// The giants in a recipe, in a few words: "huge citadels and statues", or ''.
export function giantsLine(r) {
  const g = r?.giants;
  if (!(g?.amount > 0)) return '';
  const ks = Object.entries(g.kinds || {}).filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  if (!ks.length) return '';
  const names = ks.length >= GIANT_KINDS.length ? ['giant builds of every kind'] : ks.slice(0, 4).map((k) => GIANT_NAMES[k].toLowerCase());
  return `${amount(g.amount) ? `${amount(g.amount)} ` : ''}${(SCALE_WORDS[g.scale] || 'Huge').toLowerCase()} ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]}`;
}
// Size words before a building ("a colossal castle", "giant statues", "an enormous city") into the recipe:
// giants by kind and scale, and cities' size. Notes say what was done.
export function bigWishes(recipe, t, notes = []) {
  const ws = String(t || '').toLowerCase().replace(/mega-/g, 'mega ').match(/[a-z]+/g) || [];
  const kinds = {};
  let scale = 0, city = 0;
  ws.forEach((w, i) => {
    const sc = SCALE_OF[w];
    if (!sc) return;
    for (let j = i + 1; j <= i + 3 && j < ws.length; j++) {
      const n = ws[j];
      if (/^(city|cities|metropolis|capital|capitals|towns?)$/.test(n)) { city = Math.max(city, sc); return; }
      const k = giantKey(n);
      if (k) { kinds[k] = 1; scale = Math.max(scale, sc); return; }
    }
  });
  if (/\bmetropol(is|ises)\b|\bmegacit(y|ies)\b/.test(t)) city = Math.max(city, 3);
  if (Object.keys(kinds).length) {
    const g = recipe.giants = { ...copy(DEFAULT_RECIPE.giants), ...(recipe.giants || {}) };
    g.kinds = { ...(g.kinds || {}), ...kinds };
    g.amount = Math.max(g.amount || 0, 1);
    g.scale = Math.max(scale, Math.min(g.scale || 0, 3)) || 2;
    if (/\b(lots of|many|everywhere|dozens)\b/.test(t)) g.amount = 2;
    notes.push(`${SCALE_WORDS[g.scale]} ${Object.keys(kinds).map((k) => plural(GIANT_NAMES[k])).join(', ')}, as you asked.`);
  }
  if (city) {
    const st = recipe.settlements = { ...(recipe.settlements || {}) };
    st.citySize = Math.max(st.citySize || 1, city >= 3 ? 4 : city === 2 ? 3 : 2);
    if (/cit|metropol|capital/.test(t)) st.cities = Math.max(st.cities || 0, 1.2);
    st.towns = Math.max(st.towns || 0, 1);
    notes.push(`${st.citySize >= 4 ? 'Colossal' : st.citySize >= 3 ? 'Huge' : 'Big'} cities, as you asked.`);
  }
  return recipe;
}
