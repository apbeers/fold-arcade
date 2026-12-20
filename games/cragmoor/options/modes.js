// Cragmoor Options rows: modes (title.js): your own mode, and the host's Creative for guests.
// One file of the Options registry (options/README.md): screens.js lists every file's rows by `order`.

export const order = 500;

export function rows(S) {
  return [
    // your own mode (each player has theirs: title.js); Creative in someone else's world only if they allow it
    { label: 'Your mode', value: S.creative ? 'Creative' : S.peaceful ? 'Peaceful' : 'Survival', change: (d) => {
      const modes = S.creativeAllowed?.() === false ? ['survival', 'peaceful'] : ['survival', 'peaceful', 'creative'];
      const i = Math.max(0, modes.indexOf(S.creative ? 'creative' : S.peaceful ? 'peaceful' : 'survival'));
      S.setMode(modes[(i + (d < 0 ? modes.length - 1 : 1)) % modes.length]);
    } },
    // the host: whether guests may play Creative here (a world's setting, saved with it; also Edit World)
    ...(!S.isHosting?.() ? [] : [{ label: 'Creative for guests', value: S.guestCreative ? 'Allowed' : 'Off', change: () => { S.guestCreative = !S.guestCreative; } }]),
  ];
}
