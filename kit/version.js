// Which version is running. Never edit KIT_VERSION: the deploy numbers it (commits that touched kit/,
// tools/precache.mjs --stamp);
// build.json is written by the deploy workflow (.github/workflows/pages.yml) with the
// commit and time of the deploy. Locally there is no build.json, so it reads "dev".

export const KIT_VERSION = 'kit dev';

let cached = null;
export function buildInfo() {
  cached ||= fetch(new URL('../build.json', import.meta.url), { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((b) => b || { sha: 'dev', date: null });
  return cached;
}
