// The graphics selector: one choice of Auto, Low, Medium, High or Ultra (and Resolution on a computer), the same
// in every game that opts in (`graphics: true`, or `graphics: { resolution: true }` for a 3D game whose
// sharpness a computer may set). Kept per game, and synced, one choice for the player's phones and one for their
// computers (prefs.js: a game that runs well on a computer may need less on a phone). Simple games don't opt in and show nothing.
// What a level means is the game's: it reads `k.graphics.mode` / `.resolution` (and gets onChange) and sets its
// own k.quality ladder from them; the kit shows the choice in the pause menu and Settings-style pages.
//
//   k.graphics.on                 the game opted in
//   k.graphics.mode               'auto' | 'low' | 'medium' | 'high' | 'ultra'      set(mode)
//   k.graphics.resolution         'auto' | 1 | 0.75 | 0.5 (computers)               setResolution(r)
//   k.graphics.label()            "Auto (High)": the mode, with Auto's level in use from k.quality
//   k.graphics.page()             the menu page (kit/menu.js) to choose them; k.graphics.open() shows it in k.menu
//   k.graphics.onChange(fn)       fn({ mode, resolution }) after the player changes either
// Pure apart from the vault (kit/vault.js; in Node it keeps records in memory).

import { vault as V } from './vault.js';
import { makePrefs } from './prefs.js';

export const MODES = ['auto', 'low', 'medium', 'high', 'ultra'];
export const MODE_NAMES = { auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };
export const RESOLUTIONS = ['auto', 1, 0.75, 0.5];
export function createGraphics(gameId, { opt = false, quality = null, desktop = () => false, scale = () => 1, menu = null, vault = V } = {}) {
  const on = !!opt, wantsRes = !!(opt && typeof opt === 'object' && opt.resolution);
  const listeners = new Set();
  const prefs = makePrefs(gameId, vault);
  const own = () => { const v = prefs.get('graphics'); return v && typeof v === 'object' ? v : {}; };
  const save = (patch) => prefs.set('graphics', { ...own(), ...patch });
  const emit = () => { for (const fn of listeners) { try { fn({ mode: api.mode, resolution: api.resolution }); } catch (e) { console.warn(e); } } };
  const resName = (r) => (r === 'auto' ? 'Auto' : `${Math.round(r * 100)}%`);

  const api = {
    get on() { return on; },
    get stored() { return Object.keys(own()).length > 0; },
    get mode() { const m = own().mode; return MODES.includes(m) ? m : 'auto'; },
    get resolution() { const r = own().res; return RESOLUTIONS.includes(r) ? r : 'auto'; },
    get hasResolution() { return wantsRes && !!desktop(); },
    set(mode) { if (!MODES.includes(mode) || mode === api.mode) return; save({ mode }); emit(); menu?.refresh?.(); },
    setResolution(r) { if (!RESOLUTIONS.includes(r) || r === api.resolution) return; save({ res: r }); emit(); menu?.refresh?.(); },
    // an older game setting brought over once (the game's own options before the kit had this)
    adopt({ mode, resolution } = {}) { if (api.stored) return; const p = {}; if (MODES.includes(mode) && mode !== 'auto') p.mode = mode; if (RESOLUTIONS.includes(resolution) && resolution !== 'auto') p.res = resolution; if (Object.keys(p).length) save(p); },   // (the defaults store nothing)
    label() {
      const m = api.mode;
      if (m !== 'auto') return MODE_NAMES[m];
      const lv = quality?.levels?.length > 1 ? quality.current?.name : null;
      return lv ? `Auto (${String(lv).replace(/\s*\(.*\)$/, '')})` : 'Auto';
    },
    resolutionLabel() {
      const r = api.resolution;
      return r === 'auto' ? `Auto (${Math.round((scale() ?? 1) * 100)}%)` : resName(r);
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    page() {
      const cur = api.mode;
      return {
        title: 'Graphics',
        text: desktop() ? 'Kept for this game on your computers.' : 'Kept for this game on your phones.',
        items: [
          ...MODES.map((m) => ({ label: `${m === cur ? '✓ ' : ''}${MODE_NAMES[m]}`, sub: m === 'auto' ? `Smooth first: draws less when it has to · now ${api.label().replace(/^Auto ?/, '') || 'Auto'}` : null, pick: () => api.set(m), main: false, color: m === cur ? 'var(--fa-title)' : null })),
          ...(api.hasResolution ? [{ label: 'Resolution', value: api.resolution === 'auto' ? 'Auto' : resName(api.resolution), change: (d) => { const i = RESOLUTIONS.indexOf(api.resolution), n = RESOLUTIONS.length; api.setResolution(RESOLUTIONS[(i + (d < 0 ? n - 1 : 1)) % n]); } }] : []),
        ],
      };
    },
    open(m = menu) { if (!m) return; if (m.open) m.push(() => api.page()); else m.show(() => api.page()); },
  };
  return api;
}
