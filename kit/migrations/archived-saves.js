// MIGRATION 'archived-saves' (layout 1 -> 2): from now on saves are archived, never deleted (kit/archive.js), and a
// game's archived saves sync in stores of their own. An app from before this passes over them when another device of
// the player sends them, and would never ask for them again. So each game's store is read from the start once more:
// what's already here is recognised by its revision and left alone. Changes no save.

export const archivedSaves = {
  id: 'archived-saves', title: 'Archived saves from your other devices', from: 1, to: 2,
  async run({ vault }) {
    let asked = 0;
    for (const [cid, m] of await vault.sync.meta.all()) {
      if (!cid.startsWith('g:') || !m?.since) continue;
      await vault.sync.meta.put(cid, { ...m, since: 0 });
      asked++;
    }
    return { asked };
  },
};
