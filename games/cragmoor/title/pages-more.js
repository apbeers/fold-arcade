// More of the menu's pages: Customise land and its sub-pages, Add Server, confirmations, Play Multiplayer,
// Direct Connect and joining a nearby phone's world.

import { kk, toast, T } from '../state.js';
import { H, landLabel, homePage, recipeOfKey, nextRecipe, loadRecipe, makeServer, NET, refreshServers, multiRows, play } from './menu.js';
import { SLIDERS, BIOME_WORDS, BIOME_LIST, shownGen, changeGen, setBiome, biomeW, KIND_WORDS, kindLevels, levelOf, KIND_LIST, ERA_LIST, eraValue, setEra, REALM_LIST, realmValue, setRealm, GIANT_LIST, giantValue, setGiant, setKind, leaveLand, deleteMulti, joinRow, directOnline } from './land.js';
import { PER_COL, SL, box, ROW2, ROW1 } from './layout.js';
import { rowOf, settingRow } from './pages.js';

export function landPage() {
  const p = H.page;
  const g = shownGen(), ro = !!H.view, done = () => (p === 'land' ? leaveLand()
    : p === 'kinds' ? Object.assign(H, { page: 'biomes', focus: BIOME_LIST.length + (H.view ? 0 : 1) })
      : Object.assign(H, { page: 'land', focus: SLIDERS.length + (H.view ? 0 : 1) }));
  const title = ro ? `The land of ${H.view.name}` : `Customise land: ${landLabel(g)}`;
  if (p === 'land') {
    // two columns of sliders, read down the first then the second (▲▼ go through them in that order)
    const items = SLIDERS.map((sl, i) => ({ slider: sl, label: sl.label, b: box(SL.x[i >= PER_COL ? 1 : 0], SL.y + (i % PER_COL) * SL.h, SL.w, SL.h - 1) }));
    const kinds = { label: 'Kinds of land…', go: () => Object.assign(H, { page: 'biomes', focus: 0 }) };
    items.push(...rowOf(ROW2, ro ? [kinds, { label: 'Back', go: done }] : [{ label: 'Reset', go: () => { H.custom = null; H.pending = 1; } }, kinds, { label: 'Done', go: done, main: true }], 30, 260));
    return {
      title, items, linear: true, sliders: true, ro,
      keys: { b: done, y: () => Object.assign(H, { page: 'biomes', focus: 0 }) },
      hint: ro ? 'A world’s land is set when it’s made · B back' : 'Drag a slider · ▲▼ pick · ◀▶ change · Y kinds of land · B done',
    };
  }
  if (p === 'giants') {
    // really big builds: how many, how big, which (gen/giants.js)
    const items = GIANT_LIST.map((e, i) => {
      const wOf = (q) => levelOf(e.levels, giantValue(q, e)), set = (w) => setGiant(e, e.levels[w]);
      return { biome: e, label: e.name, words: e.words, norm: e.norm, wOf, set, size: 5.5,
        b: box(14 + Math.floor(i / 5) * 148, 60 + (i % 5) * 17, 146, 16), change: (d) => set(Math.max(0, Math.min(e.levels.length - 1, wOf(g) + d))) };
    });
    const back = () => Object.assign(H, { page: 'eras', focus: ERA_LIST.length + (H.view ? 0 : 1) });
    items.push(...rowOf(ROW2 + 3, ro ? [{ label: 'Back', go: back }] : [{ label: 'None', go: () => changeGen((q) => { delete q.giants; }) }, { label: 'Done', go: back, main: true }], 60, 200));
    return {
      title: ro ? title : 'Giant builds', items, linear: true, ro,
      notes: [['Huge castles, pyramids, temples, statues, walls, bridges, ships and ruins', 150]],
      keys: { b: back },
      hint: ro ? 'A world’s land is set when it’s made · B back' : '▲▼ pick · ◀▶ or tap to change · B done',
    };
  }
  if (p === 'eras') {
    // the eras the settlements are built in, and how many towns and cities (land 4: eras/, gen/)
    const items = ERA_LIST.map((e, i) => {
      const wOf = (q) => (e.key === 'crews' ? e.levels.indexOf(eraValue(q, e)) : levelOf(e.levels, eraValue(q, e))), set = (w) => setEra(e, e.levels[w]);
      return { biome: e, label: e.name, words: e.words, norm: e.norm, wOf, set, size: 5.5,
        b: box(14 + Math.floor(i / 8) * 148, 57 + (i % 8) * 16, 146, 15), change: (d) => set(Math.max(0, Math.min(e.levels.length - 1, wOf(g) + d))) };
    });
    const back = () => Object.assign(H, { page: 'kinds', focus: KIND_LIST.length + (H.view ? 0 : 1) });
    const giants = { label: 'Giants…', go: () => Object.assign(H, { page: 'giants', focus: 0 }) };
    const realms = { label: 'Deep realms…', go: () => Object.assign(H, { page: 'realms', focus: 0 }) };
    items.push(...rowOf(ROW2 + 3, ro ? [giants, realms, { label: 'Back', go: back }] : [{ label: 'Frontier only', go: () => changeGen((q) => { q.eras = {}; q.towns = 0; q.cities = 0; }) }, giants, realms, { label: 'Done', go: back, main: true }], 16, 288));
    return {
      title: ro ? title : 'Towns and eras', items, linear: true, ro,
      keys: { b: back, y: () => Object.assign(H, { page: 'giants', focus: 0 }), x: () => Object.assign(H, { page: 'realms', focus: 0 }) },
      hint: ro ? 'A world’s land is set when it’s made · Y giants · X deep realms · B back' : '▲▼ pick · ◀▶ or tap to change · Y giants · X deep realms · B done',
    };
  }
  if (p === 'realms') {
    // the deep realms: towns in caverns far under ground (land 5: gen/realms.js)
    const items = REALM_LIST.map((e, i) => {
      const wOf = (q) => (typeof e.levels[0] === 'string' ? Math.max(0, e.levels.indexOf(realmValue(q, e))) : levelOf(e.levels, realmValue(q, e))), set = (w) => setRealm(e, e.levels[w]);
      return { biome: e, label: e.name, words: e.words, norm: e.norm, wOf, set, size: 5.5,
        b: box(14 + Math.floor(i / 5) * 148, 57 + (i % 5) * 18, 146, 16), change: (d) => set(Math.max(0, Math.min(e.levels.length - 1, wOf(g) + d))) };
    });
    const back = () => Object.assign(H, { page: 'eras', focus: ERA_LIST.length + (H.view ? 0 : 1) + 1 });
    items.push(...rowOf(ROW2 + 3, ro ? [{ label: 'Back', go: back }] : [{ label: 'None', go: () => changeGen((q) => { q.v = Math.max(q.v || 0, 5); q.realms = 0; }) }, { label: 'Done', go: back, main: true }], 60, 200));
    return {
      title: ro ? title : 'Deep realms', items, linear: true, ro,
      notes: g.v < 5 ? [['This world’s land is older than the deep realms', 154]] : undefined,
      keys: { b: back },
      hint: ro ? 'A world’s land is set when it’s made · B back' : '▲▼ pick · ◀▶ or tap to change · B done',
    };
  }
  if (p === 'kinds') {
    // each kind of place and wonder of nature: Off, Few, On, More (worldgen.js kinds, wkinds)
    const items = KIND_LIST.map((kd, i) => {
      const levels = kindLevels(kd.field === 'wkinds', kd.key), wOf = (q) => levelOf(levels, q?.[kd.field]?.[kd.key] ?? 1), set = (w) => setKind(kd.field, kd.key, levels[w]);
      return { biome: kd, label: kd.name, words: KIND_WORDS.slice(0, levels.length), norm: 2, wOf, set, size: 5.5,
        b: box(10 + Math.floor(i / 10) * 75.5, 57 + (i % 10) * 13, 74, 12), change: (d) => set(Math.max(0, Math.min(levels.length - 1, wOf(g) + d))) };
    });
    const eras = { label: 'Towns and eras…', go: () => Object.assign(H, { page: 'eras', focus: 0 }) };
    items.push(...rowOf(ROW2 + 3, ro ? [eras, { label: 'Back', go: done }] : [{ label: 'All on', go: () => changeGen((q) => { delete q.kinds; delete q.wkinds; }) }, eras, { label: 'Done', go: done, main: true }], 30, 260));
    return {
      title: ro ? title : 'Kinds of place', items, linear: true, ro,
      keys: { b: done, y: () => Object.assign(H, { page: 'eras', focus: 0 }) },
      hint: ro ? 'A world’s land is set when it’s made · Y towns and eras · B back' : '▲▼ pick · ◀▶ or tap: off, few, on, more · Y towns and eras · B done',
    };
  }
  // each kind of land: Off, Normal, More, Lots (its weight, worldgen.js biomes)
  const items = BIOME_LIST.map((bm, i) => ({ biome: bm, label: bm.name, words: BIOME_WORDS, norm: 1, wOf: (q) => biomeW(q, bm.key), set: (w) => setBiome(bm.key, w),
    b: box(14 + Math.floor(i / 9) * 98, 58 + (i % 9) * 14.5, 96, 13.5),
    change: (d) => setBiome(bm.key, Math.max(0, Math.min(3, biomeW(g, bm.key) + d))) }));
  // and on to the kinds of place (Y)
  const places = { label: 'Places…', go: () => Object.assign(H, { page: 'kinds', focus: 0 }) };
  items.push(...rowOf(ROW2, ro ? [places, { label: 'Back', go: done }] : [{ label: 'All normal', go: () => changeGen((q) => { q.biomes = {}; }) }, places, { label: 'Done', go: done, main: true }], 40, 240));
  return {
    title: ro ? title : 'Kinds of land', items, linear: true, ro,
    keys: { b: done, y: () => Object.assign(H, { page: 'kinds', focus: 0 }) },
    hint: ro ? 'A world’s land is set when it’s made · Y places · B back' : '▲▼ pick · ◀▶ or tap: off, normal, more, lots · Y places · B done',
  };
}
export function serverPage() {
  const r = recipeOfKey(H.land), back = () => homePage('multi', { sel: H.back?.sel || 0 });
  const items = [
    settingRow(80, 'Recipe', r.name, (d) => { H.land = nextRecipe(H.land, d || 1); H.sc = recipeOfKey(H.land).rules.mode === 'creative'; }, { land: true }),
    settingRow(100, 'Creative for everyone', H.sc ? 'On' : 'Off', () => { H.sc = !H.sc; }),
    { label: 'Load recipe…', go: loadRecipe, b: box(110, 122, 100, 13), small: true },
    ...rowOf(146, [{ label: 'Create Server', go: makeServer, main: true }, { label: 'Cancel', go: back }], 46, 228),
  ];
  return {
    title: 'Add Server', items,
    notes: [['An online world that’s always there, for anyone with its code', 64]],
    keys: { a: makeServer, b: back },
    hint: items[H.focus]?.land ? r.about || r.name : 'A create · B cancel · ◀▶ change',
    panel: box(36, 44, 248, 126),
  };
}
export function confirmPage() {
  const c = H.confirm || {}, back = () => { const b = H.back || { page: 'main' }; homePage(b.page, b); };
  return {
    title: c.title,
    items: rowOf(ROW1 - 30, [{ label: 'Delete', danger: true, go: () => c.go?.() }, { label: 'Cancel', go: back }]).map((o) => ({ ...o, b: box(o.b.x + 40, o.b.y, o.b.w - 80, 18) })),
    notes: (c.text || []).map((t, i) => [t, 96 + i * 11]),
    keys: { b: back },
    hint: 'B cancel',
    panel: box(26, 60, 268, 110),
  };
}
export function multiPage() {
  if (kk?.online && Date.now() - NET.at > 20000) refreshServers();    // now and then while it's open
  const rows = multiRows(), r = rows[H.sel], has = !!r, on = !!kk?.online;
  return {
    title: 'Play Multiplayer',
    list: { rows, open: (i) => joinRow(rows[i]), multi: true },
    items: [
      ...rowOf(ROW1, [
        { label: 'Join', off: !has || (r.kind === 'online' && (!on || !r.id)), go: () => joinRow(r) },
        { label: 'Direct Connect', go: () => Object.assign(H, { page: 'direct', focus: 0, back: { page: 'multi', sel: H.sel } }) },
        { label: 'Add Server', off: !on, go: () => homePage('server', { back: { page: 'multi', sel: H.sel } }) },
        { label: 'Host Nearby', go: () => homePage('single', { host: true }) },
      ]),
      ...rowOf(ROW2, [{ label: 'Delete', off: !has, danger: true, go: () => deleteMulti(r) }, { label: 'Refresh', off: !on, go: () => { refreshServers(); toast('Checking the servers…'); } }, { label: 'Back', go: () => homePage('main') }]),
    ],
    keys: { y: () => Object.assign(H, { page: 'direct', focus: 0, back: { page: 'multi', sel: H.sel } }), x: () => on && refreshServers(), b: () => homePage('main') },
    hint: on ? `${kk.online.name ? `Online as ${kk.online.name} · ` : ''}A join · Y direct · X refresh · B back` : 'Online servers aren’t available here · A join · B back',
    empty: ['No servers or shared worlds yet.', on ? 'Add Server makes one; Direct Connect joins by its code.' : 'Direct Connect joins a nearby phone by its code.'],
  };
}
export function directPage() {
  const on = !!kk?.online, back = () => homePage('multi', { sel: H.back?.sel || 0 });
  return {
    title: 'Direct Connect',
    items: [
      { label: 'An online server: scan its code or type its id', off: !on, go: directOnline, b: box(40, 76, 240, 19) },
      { label: 'A nearby phone: scan the code it shows', go: () => T?.join(), b: box(40, 114, 240, 19) },
      ...rowOf(ROW1 + 6, [{ label: 'Back', go: back }]).map((o) => ({ ...o, b: box(110, o.b.y, 100, 16) })),
    ],
    notes: [[on ? 'Anywhere, over the internet' : 'Online play isn’t available here', 101.5], ['Same Wi-Fi or hotspot; the host picks Host Nearby', 139.5]],
    keys: { b: back },
    hint: 'A pick · B back',
    panel: box(26, 44, 268, 162),
  };
}
export function nearbyPage() {
  const r = H.info || {}, back = () => homePage('multi', { sel: H.back?.sel || 0 });
  return {
    title: `Join ${r.name || 'a shared world'}`,
    items: [
      { label: 'Scan their code', go: () => T?.join(), b: box(60, 120, 200, 19), main: true },
      { label: 'Play my copy alone', go: () => r.copy && play(r.copy.id, false), b: box(60, 143, 200, 17), off: !r.copy },
      ...rowOf(ROW1 + 6, [{ label: 'Back', go: back }]).map((o) => ({ ...o, b: box(110, o.b.y, 100, 16) })),
    ],
    notes: [[`${r.host || 'The host'}’s phone hosts this world: ask them to pick`, 66], ['Multiplayer → Host Nearby (or Edit World → Host for', 77], ['nearby phones), then scan the code their phone shows.', 88], ['Your copy merges with theirs when you meet.', 104]],
    keys: { b: back },
    hint: 'A pick · B back',
    panel: box(26, 44, 268, 162),
  };
}
