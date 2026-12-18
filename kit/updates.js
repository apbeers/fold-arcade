// Updates: when the app launches (and when it comes back to the foreground), check
// whether a newer version has been deployed and, if so, reload into it. If the check
// can't run (offline, slow network, GitHub Pages down), nothing happens and the app
// works as normal on the code it has.
//
//   import { startApp } from './kit/updates.js';
//   startApp();                // every page: registers the service worker and checks
//
// How "newer" is decided: the deploy writes build.json with the commit it deployed.
// The build this page loaded with is buildInfo() (read once, when the page loaded).
// The latest is build.json fetched again with a cache-busting query, so neither the
// service worker's cache, the browser cache nor GitHub Pages' CDN can answer with a
// stale copy. Different commit: reload.
//
// Every check is logged (last 20, in localStorage) for Settings > Updates.

import { buildInfo } from './version.js';

const LOG_KEY = 'fold-arcade.updates';
const GUARD_KEY = 'fold-arcade.updates.reloaded';
const MAX_LOG = 20;
const TIMEOUT_MS = 6000;
const RESUME_GAP_MS = 60 * 1000;   // check again on resume at most once a minute

export function updateLog() {
  try { return JSON.parse(localStorage.getItem(LOG_KEY)) || []; } catch { return []; }
}
export function clearUpdateLog() {
  try { localStorage.removeItem(LOG_KEY); } catch { /* storage unavailable */ }
}
function record(entry) {
  const full = { at: Date.now(), ...entry };
  try {
    const log = [full, ...updateLog()].slice(0, MAX_LOG);
    localStorage.setItem(LOG_KEY, JSON.stringify(log));
  } catch { /* storage unavailable: nothing to log to */ }
  return full;
}

// The newest deployed build, straight from the server.
export async function latestBuild() {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const url = new URL(`../build.json?check=${Date.now()}`, import.meta.url);
    const res = await fetch(url, { cache: 'no-store', signal: ctl.signal });
    if (!res.ok) throw new Error(`build.json answered HTTP ${res.status}`);
    const b = await res.json().catch(() => { throw new Error('build.json is not valid JSON'); });
    if (!b?.sha) throw new Error('build.json has no commit in it');
    return b;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`no answer within ${TIMEOUT_MS / 1000} s`);
    if (e instanceof TypeError) throw new Error(`network error (${e.message})`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

let inFlight = null;
let lastCheck = 0;

// Check for a newer build. reason: 'launch' | 'resume' | 'manual'.
// Returns { status: 'current' | 'updating' | 'offline' | 'error' | 'dev' | 'stuck', ... }
// and, for 'updating' (unless reload is false), reloads the page into the new build.
export function checkForUpdates({ reason = 'manual', reload = true } = {}) {
  inFlight ||= (async () => {
    lastCheck = Date.now();
    const running = await buildInfo();
    if (running.sha === 'dev') {
      if (reason === 'manual') record({ reason, result: 'skipped', detail: 'local copy (no build.json)' });
      return { status: 'dev' };
    }
    if (navigator.onLine === false) {
      return { status: 'offline', ...record({ reason, result: 'offline', running: running.sha }) };
    }
    let latest;
    try {
      latest = await latestBuild();
    } catch (e) {
      return { status: 'error', ...record({ reason, result: 'error', running: running.sha, error: e.message }) };
    }
    if (latest.sha === running.sha) {
      sessionStorage.removeItem(GUARD_KEY);
      return { status: 'current', ...record({ reason, result: 'up to date', running: running.sha }) };
    }
    // Newer build. Don't loop: if we already reloaded for this build a moment ago and are
    // still on the old one, something in between (a cache) is serving old files.
    const guard = sessionStorage.getItem(GUARD_KEY);
    if (guard === latest.sha) {
      return { status: 'stuck', ...record({ reason, result: 'error', running: running.sha, latest: latest.sha,
        error: `reloaded for ${latest.sha} but still running ${running.sha}; old files are still cached somewhere. Will try again next launch.` }) };
    }
    const entry = record({ reason, result: 'updating', running: running.sha, latest: latest.sha });
    if (reload) {
      sessionStorage.setItem(GUARD_KEY, latest.sha);
      try {
        // Let the service worker pick up its new version too (bounded: never block the reload).
        const reg = await navigator.serviceWorker?.getRegistration();
        await Promise.race([reg?.update(), new Promise((r) => setTimeout(r, 2500))]);
      } catch (e) {
        record({ reason, result: 'error', running: running.sha, latest: latest.sha, error: `service worker update: ${e.message}` });
      }
      location.reload();
    }
    return { status: 'updating', ...entry };
  })().finally(() => { inFlight = null; });
  return inFlight;
}

// Registers the service worker and runs the launch and resume checks. Safe to call on
// every page; never throws and never blocks the page.
export function startApp() {
  if ('serviceWorker' in navigator) {
    // When a new version's service worker takes over, reload once to run it.
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) location.reload(); });
    navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).catch((e) => {
      record({ reason: 'launch', result: 'error', error: `service worker registration: ${e.message}` });
    });
  }
  const launch = checkForUpdates({ reason: 'launch' }).catch(() => {});
  // iOS keeps installed apps alive in the background; coming back is a "launch" too.
  // Going to the home screen checks too: a game has just saved, so if a newer version is
  // live the app reloads into it while nobody is looking, and comes back already updated.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') checkForUpdates({ reason: 'background' }).catch(() => {});
    else if (Date.now() - lastCheck > RESUME_GAP_MS) checkForUpdates({ reason: 'resume' }).catch(() => {});
  });
  return launch;   // resolves when the launch check is done (Settings refreshes its log then)
}
