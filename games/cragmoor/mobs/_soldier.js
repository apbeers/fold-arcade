// Creatures: the box model every soldier and corsair shares (body, tabard, helm with a crest, a sword or a
// bow), coloured per side. Starts with `_`, so the creature registry loads it only through the files that
// import it (mobs/README.md).

export function soldierModel(tunic, tabard, helm, crest, skin, bow) {
  return [
    ['body', 0.5, 0.7, 0.3, 0, 1.05, 0, tunic],
    ['tabard', 0.3, 0.62, 0.02, 0, 1.0, 0.16, tabard],
    ['belt', 0.52, 0.08, 0.32, 0, 0.74, 0, '#3a2a1a'],
    ['head', 0.42, 0.42, 0.42, 0, 1.62, 0, skin],
    ['helm', 0.48, 0.2, 0.48, 0, 1.86, 0, helm],
    ['crest', 0.08, 0.14, 0.4, 0, 2.0, -0.02, crest],
    ['eyeL', 0.06, 0.05, 0.02, -0.1, 1.64, 0.215, '#1a1210'],
    ['eyeR', 0.06, 0.05, 0.02, 0.1, 1.64, 0.215, '#1a1210'],
    ['arm', 0.15, 0.66, 0.16, 0.33, 1.06, 0, tunic, 'arm'],
    bow ? ['bow', 0.05, 1.0, 0.06, 0.33, 0.9, 0.14, '#6b4a2a', 'arm'] : ['sword', 0.05, 1.15, 0.09, 0.33, 0.84, 0.14, '#c9ced4', 'arm'],
    ['arm', 0.15, 0.66, 0.16, -0.33, 1.06, 0, tunic, 'arm2'],
    ['leg', 0.2, 0.7, 0.22, -0.12, 0.35, 0, '#3a3448', 'leg'],
    ['leg', 0.2, 0.7, 0.22, 0.12, 0.35, 0, '#3a3448', 'leg2'],
  ];
}
