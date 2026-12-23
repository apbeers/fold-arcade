// Back up and restore everything the arcade keeps on this phone (Settings → Backup): every record in the
// vault (vault.js: every game's saves, scores, stats, worlds, the arcade's settings), as one JSON file (typed
// arrays as base64). Restoring writes them back as new changes, so they upload to the cloud too. The cloud's
// device token is never in a backup.
//
//   const text = await exportBackup()          a JSON string
//   const r = await importBackup(text)         { records } put back (overwrites the same names)

import { vault } from './vault.js';

const MAGIC = 'fold-arcade-backup';

export async function exportBackup() {
  const d = await vault.dump();
  return JSON.stringify({ kind: MAGIC, version: 2, at: new Date().toISOString(), small: d.small, big: d.big, archived: d.archived });
}

export async function importBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('That file isn’t a Fold Arcade backup'); }
  if (data?.kind !== MAGIC) throw new Error('That file isn’t a Fold Arcade backup');
  if (data.version !== 2 || !Array.isArray(data.small) || !Array.isArray(data.big)) throw new Error('That backup is from an older version of the arcade and can’t be put back');
  const records = await vault.restore({ small: data.small, big: data.big, archived: Array.isArray(data.archived) ? data.archived : [] });
  return { records, keys: data.small.length };
}

// What a backup holds, for the confirm question.
export function describeBackup(text) {
  try {
    const d = JSON.parse(text);
    if (d?.kind !== MAGIC) return null;
    return { at: d.at, keys: (d.small || Object.keys(d.local || {})).length, records: (d.big || d.db || []).length, old: d.version !== 2 };
  } catch { return null; }
}
