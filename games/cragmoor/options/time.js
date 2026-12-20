// Cragmoor Options rows: time on this phone and in this world: growing while away, fast forward (the host's).
// One file of the Options registry (options/README.md): screens.js lists every file's rows by `order`.

export const order = 400;

export function rows(S) {
  const o = S.opts;
  return [
    { label: 'Grow while away', value: o.growAway ? 'On' : 'Off', change: () => { o.growAway = !o.growAway; } },
    { label: 'Fast forward', value: S.isGuest?.() ? 'Host only' : S.fast > 1 ? `${S.fast}×` : 'Off', change: (d) => {
      if (S.isGuest?.()) return;
      const f = [1, 4, 16], i = f.indexOf(S.fast || 1);
      S.fast = f[(i + (d < 0 ? 2 : 1)) % 3];
    } },
  ];
}
