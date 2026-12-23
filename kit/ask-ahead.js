// Ask's helper got ready ahead of time, so it's there when a player wants it (owner, 2026-12-23): the home screen and
// Settings start it once the games are up to date (updates.js), and a game carries on with it a little after it has
// started (kit.js). The rules are ask-model.js's (ahead). A device that can't run the model doesn't even load that file.
//
//   helperAhead(busy)      busy() true: wait, now is a bad moment (playing with others)

export async function helperAhead(busy = () => false) {
  if (!navigator.gpu || !globalThis.caches || navigator.onLine === false) return;
  try { await (await import('./ask-model.js')).ahead(busy); } catch (e) { console.warn('the helper wasn’t got ahead of time', e); }
}
