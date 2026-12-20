// What the arcade knows about this phone and its own state: shown as one line at the
// bottom of the home screen, and as a full report (Settings → Copy report) to paste
// into a bug report or a chat.

import { updateLog } from './updates.js';
import { KIT_VERSION, buildInfo } from './version.js';
import { computeLayout, screenMode, readSafeArea, layoutHeight, knownDevice } from './layout.js';
import { settings } from './storage.js';
import { problemLog } from './problems.js';
import { GAMES } from '../games/games.js';

const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

// "kit 10 · 97bdf6d · 669×951 installed · split 476 (iPhone Duo)"
export async function buildLine() {
  const b = await buildInfo();
  const L = computeLayout();
  const parts = [KIT_VERSION, b.sha, `${innerWidth}×${L.height} ${standalone() ? 'installed' : 'browser'}`];
  parts.push(L.crease ? `split ${Math.round(L.crease.y)} (${L.crease.source})` : screenMode());
  return parts.join(' · ');
}

function storageSummary() {
  const out = {};
  let bytes = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key.startsWith('fold-arcade.')) continue;
    const v = localStorage.getItem(key) || '';
    bytes += key.length + v.length;
    out[key] = v.length > 80 ? `${v.length} chars` : v;
  }
  return { bytes, keys: out };
}

export async function fullReport() {
  const b = await buildInfo();
  const L = computeLayout();
  const device = knownDevice();
  let estimate = null;
  try { estimate = await navigator.storage?.estimate?.(); } catch { /* not supported */ }
  let persisted = null;
  try { persisted = await navigator.storage?.persisted?.(); } catch { /* not supported */ }
  return {
    kit: KIT_VERSION,
    build: b,
    problems: problemLog().slice(0, 10),
    updates: updateLog().slice(0, 8).map((e) => ({ ...e, at: new Date(e.at).toISOString() })),
    at: new Date().toISOString(),
    userAgent: navigator.userAgent,
    display: { standalone: standalone(), mode: screenMode(), device: device?.name || null },
    viewport: {
      inner: `${innerWidth}×${innerHeight}`,
      layoutHeight: layoutHeight(),
      screen: `${screen.width}×${screen.height}`,
      devicePixelRatio,
      safeArea: readSafeArea(),
      orientation: screen.orientation?.type || null,
    },
    layout: {
      mode: L.mode,
      crease: L.crease && { y: Math.round(L.crease.y), gap: L.crease.gap, source: L.crease.source },
      game: L.game && { w: Math.round(L.game.w), h: Math.round(L.game.h) },
      pad: L.pad && { y: Math.round(L.pad.y), h: Math.round(L.pad.h) },
    },
    fold: {
      viewportSegments: window.viewport?.segments ? window.viewport.segments.length : 'unsupported',
      devicePosture: navigator.devicePosture?.type || 'unsupported',
    },
    input: { maxTouchPoints: navigator.maxTouchPoints, gamepads: [...(navigator.getGamepads?.() || [])].filter(Boolean).map((g) => g.id) },
    settings: { sound: settings.get('sound') },
    games: GAMES.map((g) => g.id),
    // each game's last Performance report (k.perf.publish: per-system ms, counts, the device tier)
    performance: Object.fromEntries(GAMES.map((g) => {
      try { const v = JSON.parse(localStorage.getItem(`fold-arcade.${g.id}.perf`)); return v?.text ? [g.id, { at: new Date(v.t).toISOString(), report: v.text.split('\n') }] : null; } catch { return null; }
    }).filter(Boolean)),
    storage: { ...storageSummary(), persisted, quota: estimate && { usage: estimate.usage, quota: estimate.quota } },
  };
}
