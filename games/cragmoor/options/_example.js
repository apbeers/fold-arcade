// Cragmoor Options rows: (what your feature's setting changes). Copy this file to options/<feature>.js (no
// underscore), pick `order` (rows of lower numbers come first: 100 world ... 600 creative), then run
// node tools/precache.mjs to add it to options/index.js. Checklist: options/README.md.

export const order = 450;

export function rows(S) {
  const o = S.opts;   // the phone's settings (state.js DEFAULT_OPTS); a world's own setting is a saved field
  return [
    // change(d): d is -1 or +1 (left / right, or a tap); cycle through the values
    { label: 'My setting', value: o.mySetting ? 'On' : 'Off', change: () => { o.mySetting = !o.mySetting; } },
    // a row only some players see: spread an empty list when it doesn't apply
    ...(S.phase === 'title' ? [] : []),
  ];
}
