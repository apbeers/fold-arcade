// Updates and offline downloads, for every page.
//
//   import { startApp } from './kit/updates.js';
//   startApp({ home: true });   // the home screen and Settings: register the service worker,
//                               // download / update everything now and each time it's shown again
//   startApp();                 // a game page: only registers the service worker
//
// How it works (kit/offline.js does the downloading, sw.js serves the files):
//   - files.json on the server lists every group (the platform, each game) with a hash. A group
//     whose hash differs from the copy on the phone is downloaded in the background into a new
//     cache, and switched to only when complete. Nothing is ever reloaded under a game: a game
//     you're playing keeps running its loaded code, and opens with the new one next time.
//   - When the platform itself was updated, the home screen reloads once, while it's showing.
//   - Offline or unreachable: nothing happens; everything runs from the phone.
//
// Every check is logged (last 20, on this phone: 'platform/device/updates', vault.js) for Settings → Updates.
// startApp also starts the cloud sync (vault-cloud.js) on every page.

import { buildInfo } from './version.js';
import { fetchManifest, offlineState, syncAll, syncGroup, compare } from './offline.js';
import { vault, PLATFORM } from './vault.js';
import { cloud } from './vault-cloud.js';
import { migrate } from './migrate.js';
import { clearRetired } from './retired.js';
import { leaving } from './leaving.js';
import { helperAhead } from './ask-ahead.js';

const LOG_KEY = 'updates';
const MAX_LOG = 20;
const GAP_MS = 30 * 1000;    // check again when shown at most this often

export function updateLog() {
  const l = vault.get(PLATFORM, 'device', LOG_KEY, []);
  return Array.isArray(l) ? l : [];
}
export function clearUpdateLog() {
  vault.del(PLATFORM, 'device', LOG_KEY);
}
function record(entry) {
  const full = { at: Date.now(), ...entry };
  vault.set(PLATFORM, 'device', LOG_KEY, [full, ...updateLog()].slice(0, MAX_LOG));
  return full;
}

// Download progress, for the home screen's rings and Settings: fn({ group, done, total, state })
// with state 'downloading' | 'done' | 'failed'.
const listeners = new Set();
export function onDownload(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const emit = (e) => listeners.forEach((fn) => { try { fn(e); } catch { /* a listener's problem */ } });
const progress = ({ group, done, total }) => emit({ group, done, total, state: 'downloading' });
function emitResults(result) {
  for (const [group, r] of Object.entries(result)) emit({ group, state: r instanceof Error ? 'failed' : 'done', error: r instanceof Error ? r.message : null });
}

// The platform hash this page was loaded with (what the service worker served it from).
const loadedPlatform = offlineState().then((st) => st.groups.platform?.hash || null);

// Check and download everything. reason: 'launch' | 'resume' | 'manual'.
// Resolves to { status: 'current' | 'updated' | 'offline' | 'error', groups, updated: [...] }.
let inFlight = null, lastCheck = 0;
export function checkForUpdates({ reason = 'manual', only } = {}) {
  inFlight ||= (async () => {
    lastCheck = Date.now();
    const running = await buildInfo();
    if (navigator.onLine === false) return { status: 'offline', ...record({ reason, result: 'offline', running: running.sha }) };
    let m;
    try { m = await fetchManifest(); } catch (e) {
      return { status: 'error', ...record({ reason, result: 'error', running: running.sha, error: e.name === 'AbortError' ? 'no answer' : e.message }) };
    }
    const before = compare(m, await offlineState());
    const result = await syncAll({ manifest: m, onProgress: progress, only });
    emitResults(result);
    const updated = Object.entries(result).filter(([, r]) => r === 'updated').map(([g]) => g);
    const failed = Object.entries(result).filter(([, r]) => r instanceof Error);
    const entry = failed.length
      ? record({ reason, result: 'error', running: running.sha, error: failed.map(([g, e]) => `${g}: ${e.message}`).join('; ').slice(0, 300), updated })
      : record({ reason, result: updated.length ? 'updated' : 'up to date', running: m.platform.sha || running.sha, updated });
    return { status: failed.length ? 'error' : updated.length ? 'updated' : 'current', before, manifest: m, ...entry };
  })().finally(() => { inFlight = null; });
  return inFlight;
}

// A game about to be opened, if it isn't on the phone yet: the platform and it, before any other. Resolves once it's
// here (at once if it was); rejects if it couldn't be fetched. onProgress(0..1)
export async function ensureGame(id, onProgress = () => {}) {
  if (!('caches' in globalThis) || (await offlineState()).groups[id]) return;
  const off = onDownload((e) => { if (e.group === id && e.total) onProgress(e.done / e.total); });
  try {
    const m = await fetchManifest();
    await syncGroup('platform', m, { onProgress: progress });
    emitResults({ [id]: await syncGroup(id, m, { onProgress: progress }) });
  } finally { off(); }
}

// One game (Settings → Update): needs the platform to be current.
export async function updateGame(id) {
  const m = await fetchManifest();
  const st = await offlineState();
  if (st.groups.platform?.hash !== m.platform.hash) return checkForUpdates({ reason: 'manual' });
  const r = await syncGroup(id, m, { onProgress: progress }).catch((e) => e);
  emitResults({ [id]: r });
  record({ reason: 'manual', result: r instanceof Error ? 'error' : r === 'updated' ? 'updated' : 'up to date', updated: r === 'updated' ? [id] : [], error: r instanceof Error ? r.message : undefined });
  return r;
}

// A new platform was downloaded while this page shows the old one: reload, but only the home
// screen and only while it's visible (never a game, never in the background).
async function maybeReload(home) {
  if (!home || document.visibilityState !== 'visible') return;
  const [was, st] = await Promise.all([loadedPlatform, offlineState()]);
  if (was && st.groups.platform?.hash && st.groups.platform.hash !== was) leaving.go(null, 'update');
}

export function startApp({ home = false } = {}) {
  migrate();                      // older data carried over (migrate.js) before anything is uploaded; pages that read storage await it
  cloud.start();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).catch((e) => {
      record({ reason: 'launch', result: 'error', error: `service worker registration: ${e.message}` });
    });
    navigator.serviceWorker.addEventListener?.('controllerchange', () => { navigator.serviceWorker.controller?.postMessage({ type: 'meta' }); });
  }
  if (!home) return Promise.resolve({ status: 'skipped' });
  migrate().then(() => clearRetired());      // the space a removed feature took (retired.js)
  const run = (reason) => checkForUpdates({ reason }).then((r) => { maybeReload(home).then(() => helperAhead()); return r; }).catch(() => {});
  const launch = run('launch');
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastCheck > GAP_MS) run('resume');
  });
  addEventListener('pageshow', (e) => { if (e.persisted && Date.now() - lastCheck > GAP_MS) run('resume'); });
  return launch;
}
