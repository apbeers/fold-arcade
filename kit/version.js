// Which version is running. KIT_VERSION is bumped by hand when the kit changes;
// build.json is written by the deploy workflow (.github/workflows/pages.yml) with the
// commit and time of the deploy. Locally there is no build.json, so it reads "dev".

export const KIT_VERSION = 'kit 23';

let cached = null;
export function buildInfo() {
  cached ||= fetch(new URL('../build.json', import.meta.url), { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((b) => b || { sha: 'dev', date: null });
  return cached;
}
