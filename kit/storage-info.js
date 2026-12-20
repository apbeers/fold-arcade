// How much the arcade keeps on the phone, and how safely (Settings → Storage; a gentle notice in games).
//
//   await storageSummary()   { persisted, canAsk, usage, quota, near }: Safari can wipe a site's data it
//                            doesn't consider persisted; near: over 85% of what the phone allows
//   await askPersist()       ask again (true once granted)
//   await cacheList()        the caches: [{ name, kind: 'offline' | 'helper' | 'stale' | 'runtime' | 'other', current }]
//   await cleanCaches()      deletes only caches that can be made again (stale copies of the offline files,
//                            the runtime cache): never saves, worlds, the current offline files or the helper
//   await quotaNotice()      in a game: a notice (once a day) when storage is nearly full

import { makeNote } from './health.js';

export const NEAR = 0.85;

export async function storageSummary() {
  const s = typeof navigator !== 'undefined' ? navigator.storage : null;
  const [est, persisted] = await Promise.all([s?.estimate?.().catch(() => null), s?.persisted?.().catch(() => null)]);
  const usage = est?.usage ?? null, quota = est?.quota ?? null;
  return { persisted: persisted ?? null, canAsk: !!s?.persist, usage, quota, near: !!(usage && quota && usage / quota > NEAR) };
}

export async function askPersist() {
  try { return !!(await navigator.storage?.persist?.()); } catch { return false; }
}

export async function cacheList() {
  if (typeof caches === 'undefined') return [];
  let meta = null;
  try { const r = await (await caches.open('fa-meta')).match(new URL('../__fa/meta.json', import.meta.url).href); meta = r ? await r.json() : null; } catch { meta = null; }
  const current = new Set(Object.values(meta?.groups || {}).map((g) => g.cache).filter(Boolean));
  return (await caches.keys()).map((name) => {
    if (name === 'fa-meta') return { name, kind: 'offline', current: true };
    if (name.startsWith('webllm')) return { name, kind: 'helper', current: true };
    if (name === 'fa-runtime') return { name, kind: 'runtime', current: false };
    if (name.startsWith('fa-') || name.startsWith('fold-arcade-')) return { name, kind: current.has(name) ? 'offline' : 'stale', current: current.has(name) };
    return { name, kind: 'other', current: true };
  });
}

// Only what can be made again, and isn't in use: stale offline copies and the runtime cache.
export async function cleanCaches() {
  let n = 0;
  for (const c of await cacheList()) if (c.kind === 'stale' || c.kind === 'runtime') { if (await caches.delete(c.name).catch(() => false)) n++; }
  return n;
}

const QUOTA_SEEN = 'fold-arcade.quota-note';
export async function quotaNotice() {
  if (typeof document === 'undefined') return;
  try { if (Date.now() - (+localStorage.getItem(QUOTA_SEEN) || 0) < 864e5) return; } catch { return; }
  const s = await storageSummary();
  if (!s.near) return;
  try { localStorage.setItem(QUOTA_SEEN, String(Date.now())); } catch { /* full: shown anyway */ }
  const el = makeNote('fa-quota-note');
  el.style.background = '#2b2a14f2'; el.style.borderColor = '#ffe27a';
  el.querySelector('.fa-note-text').textContent = `The phone’s storage for Fold Arcade is nearly full (${fmt(s.usage)} of ${fmt(s.quota)}). Your game is fine; back up or remove old worlds in Settings → Storage soon.`;
  setTimeout(() => { el.hidden = true; }, 15000);
}
export function fmt(n) {
  if (n == null) return '?';
  return n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
}
