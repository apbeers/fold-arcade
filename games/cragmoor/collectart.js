// Cragmoor: the art for collecting (collect.js), painted in code: an icon for every bug, shell and fossil,
// the message bottle and the bug net, dig spots (cracked earth), and the tiles the museum case and the curios
// are made of. textures.js calls paintCollect() to add the painters.

import { BUGS, SHELLS, FOSSILS } from './collect.js';

export function paintCollect(P, { hex, shade, mix }) {
  const H = (c) => hex(c);

  // ---- bugs: seen from above, wings spread
  const bugIcon = (b) => (t) => {
    t.clear();
    const body = H(b.body), wing = H(b.wing), spot = H(b.spot || b.wing), glow = b.glow ? H(b.glow) : null;
    if (b.shape === 'butterfly' || b.shape === 'moth') {
      const big = b.shape === 'moth' ? 4.2 : 4.6;
      for (const s of [-1, 1]) {
        t.blob(7.5 + s * 3.6, 5.5, big, wing, 0.06);
        t.blob(7.5 + s * 3, 10.5, big - 1.4, shade(wing, -0.12), 0.06);
        t.blob(7.5 + s * 4.2, 5, 1.2, spot, 0.04);
        if (b.shape === 'butterfly') t.set(Math.round(7.5 + s * 5.5), 3, shade(body, 0.1));
      }
      for (let y = 3; y < 14; y++) { t.set(7, y, body); t.set(8, y, shade(body, -0.15)); }
      t.set(6, 1, body); t.set(5, 0, body); t.set(9, 1, body); t.set(10, 0, body);
      t.outline(shade(body, -0.4));
    } else if (b.shape === 'dragonfly') {
      for (const s of [-1, 1]) for (const [y, l] of [[5, 7], [8, 6]]) for (let i = 1; i <= l; i++) { t.set(7 + s * i + (s > 0 ? 1 : 0), y, shade(wing, -i * 0.02)); t.set(7 + s * i + (s > 0 ? 1 : 0), y + 1, shade(wing, -0.1 - i * 0.02)); }
      for (let y = 2; y < 15; y++) { const c = y < 5 ? shade(body, 0.15) : shade(body, (y % 2) * -0.15); t.set(7, y, c); t.set(8, y, shade(c, -0.1)); }
      t.set(6, 2, H('#1a1a1a')); t.set(9, 2, H('#1a1a1a'));
      t.outline(shade(body, -0.5));
    } else {
      // beetles and fireflies: a rounded shell, six legs
      const legs = H('#2a2018');
      for (const s of [-1, 1]) for (const y of [6, 9, 12]) { t.set(Math.round(7.5 + s * 4.5), y, legs); t.set(Math.round(7.5 + s * 5.5), y + (y < 9 ? -1 : 1), legs); }
      t.blob(7.5, 9, 4, wing, 0.06);
      for (let y = 6; y < 14; y++) t.set(y % 2 ? 7 : 8, y, shade(wing, -0.3));
      t.blob(7.5, 4.5, 2.4, body, 0.05);
      if (b.horns) { t.line([[5, 2], [4, 1], [4, 0], [10, 2], [11, 1], [11, 0]], shade(body, -0.2)); }
      if (glow) { t.blob(7.5, 11.5, 2.6, glow, 0.04); t.set(7, 11, H('#ffffff')); }
      t.set(6, 4, H('#f0f0e0')); t.set(9, 4, H('#f0f0e0'));
      t.outline(shade(body, -0.45));
    }
  };
  BUGS.forEach((b) => { P['bug_' + b.key] = bugIcon(b); });

  // ---- shells
  const shellIcon = (s) => (t) => {
    t.clear();
    const a = H(s.a), b = H(s.b);
    if (s.look === 'spire') {
      for (let y = 1; y < 15; y++) { const w = Math.max(1, (y - 1) * 0.42); for (let x = Math.round(7.5 - w); x <= Math.round(7.5 + w); x++) t.set(x, y, shade(mix(a, b, ((x + y * 2) % 5) / 5), (x < 7 ? 0.15 : -0.05))); }
      for (let y = 3; y < 15; y += 3) for (let x = 3; x < 13; x++) if (t.alpha(x, y)) t.set(x, y, shade(b, -0.2));
    } else if (s.look === 'fan') {
      for (let y = 2; y < 13; y++) for (let x = 1; x < 15; x++) { const dx = x - 7.5, dy = 13 - y; if (Math.hypot(dx, dy) < 11 && Math.abs(Math.atan2(dx, dy)) < 1.05) t.set(x, y, Math.round(Math.atan2(dx, dy) * 5) % 2 ? a : shade(b, 0.05)); }
      t.rect(6, 12, 4, 2, b, 0.05);
    } else if (s.look === 'cup') {
      t.blob(7.5, 8.5, 5.5, a, 0.05); t.blob(7.5, 7.5, 3.6, shade(a, 0.25), 0.04); t.blob(7.5, 7, 1.6, b, 0.05);
    } else if (s.look === 'whorl') {
      t.blob(7.5, 8, 6, a, 0.06);
      for (let k = 0; k < 40; k++) { const r = k * 0.13, ang = k * 0.5; t.set(Math.round(7.5 + Math.cos(ang) * r), Math.round(8 + Math.sin(ang) * r), b); }
    } else if (s.look === 'cowl') {
      for (let y = 3; y < 14; y++) { const w = 5.2 * Math.sin((y - 2) / 12 * Math.PI); for (let x = Math.round(7.5 - w); x <= Math.round(7.5 + w); x++) t.set(x, y, shade(a, x < 7 ? 0.15 : -0.05)); }
      for (let y = 5; y < 13; y++) t.set(7 + (y % 2), y, shade(b, -0.2));
      for (let x = 4; x < 12; x += 2) t.set(x, 7, H('#ffffff'));
    } else if (s.look === 'star') {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const dx = x - 7.5, dy = y - 8, r = Math.hypot(dx, dy), ang = Math.atan2(dy, dx); if (r < 3.2 + 3.6 * Math.max(0, Math.cos(ang * 5 + 1.57))) t.set(x, y, shade(r < 2.5 ? b : a, (t.r() - 0.5) * 0.1)); }
      t.set(7, 8, H('#fff0e0'));
    } else {
      t.blob(7.5, 8, 5.8, b, 0.04); t.blob(7.5, 8, 4.6, a, 0.03); t.blob(6, 6.5, 1.6, H('#ffffff'), 0); t.set(10, 10, shade(b, -0.1));
    }
    t.outline(shade(b, -0.45));
  };
  SHELLS.forEach((s) => { P['shell_' + s.key] = shellIcon(s); });

  P.bottle = (t) => {
    t.clear();
    const glass = H('#8ad0c0');
    t.rect(4, 5, 8, 9, glass, 0.06); t.rect(6, 2, 4, 3, shade(glass, -0.1), 0.05); t.rect(6, 1, 4, 1, H('#a87448'), 0);
    t.rect(5, 7, 6, 5, H('#f0e0b0'), 0.05); t.line([[6, 8], [7, 8], [8, 8], [6, 10], [7, 10], [9, 10]], H('#8a6a40'));
    t.rect(5, 5, 1, 8, H('#e8fff8'), 0);
    t.outline(H('#2a5a50'));
  };

  // ---- fossils: bone-white on a slab of stone
  const BONE = H('#e8dcc0'), BONE2 = H('#c8b890'), ROCK = H('#8a8478');
  const fossilIcon = (f) => (t) => {
    t.clear();
    t.blob(7.5, 8, 7, ROCK, 0.1);
    const b = (pts, c = BONE) => t.line(pts, c);
    switch (f.look) {
      case 'skull':
        t.blob(6.5, 7.5, 3.6, BONE, 0.04); t.rect(9, 6, 5, 3, BONE, 0.04); t.rect(9, 9, 5, 1, BONE2, 0); t.set(6, 7, H('#3a3428')); t.set(5, 7, H('#3a3428')); t.set(11, 7, H('#3a3428'));
        for (let x = 9; x < 14; x += 2) t.set(x, 10, BONE);
        break;
      case 'coil':
        for (let k = 0; k < 46; k++) { const r = 0.6 + k * 0.12, ang = k * 0.42; t.set(Math.round(7.5 + Math.cos(ang) * r), Math.round(8 + Math.sin(ang) * r), k % 4 ? BONE : BONE2); }
        break;
      case 'claw':
        for (let i = 0; i < 9; i++) { t.set(4 + i, 4 + Math.round(i * i / 9), BONE); t.set(4 + i, 5 + Math.round(i * i / 9), BONE2); }
        b([[4, 3], [5, 3], [3, 4]]);
        break;
      case 'leafprint':
        for (let y = 2; y < 14; y++) { t.set(7, y, BONE2); if (y > 3) { const w = Math.round(4 - Math.abs(y - 8) * 0.5); for (let k = 1; k <= w; k++) { t.set(7 - k, y - Math.ceil(k / 2), BONE); t.set(8 + k - 1, y - Math.ceil(k / 2), BONE); } } }
        break;
      case 'tusk':
        for (let i = 0; i < 11; i++) { const y = 12 - Math.round(Math.sin(i / 10 * 2.2) * 7); t.set(3 + i, y, BONE); t.set(3 + i, y + 1, i < 8 ? BONE : BONE2); if (i < 5) t.set(3 + i, y + 2, BONE2); }
        break;
      case 'spine':
        for (let x = 2; x < 14; x++) { t.set(x, 8, BONE); if (x % 2 === 0) { t.set(x, 7, BONE); t.set(x, 6, BONE2); t.set(x, 10, BONE2); t.set(x, 9, BONE); } }
        break;
      case 'jaw':
        for (let x = 3; x < 13; x++) { t.set(x, 10, BONE); t.set(x, 11, BONE2); if (x % 2) t.set(x, 9, BONE); }
        b([[3, 9], [3, 8], [3, 7], [4, 6], [2, 7]]);
        break;
      case 'plume':
        for (let i = 0; i < 12; i++) { const x = 3 + i, y = 13 - i; t.set(x, y, BONE2); t.set(x - 1, y - 1 + (i % 2), BONE); t.set(x + 1, y + 1 - (i % 2), BONE); if (i > 2 && i < 10) { t.set(x - 2, y - 2, BONE); t.set(x + 2, y + 2, BONE); } }
        break;
      case 'plate':
        for (let y = 4; y < 13; y++) { const w = Math.round(5 - Math.abs(y - 8) * 0.6); for (let x = 7 - w; x <= 8 + w; x++) t.set(x, y, (x + y) % 3 ? BONE : BONE2); }
        break;
      case 'egg':
        t.blob(7.5, 8.5, 4.6, BONE, 0.04); t.blob(6.5, 6.5, 1.4, H('#f8f0e0'), 0); b([[8, 6], [9, 7], [8, 8], [9, 9], [10, 10]], BONE2);
        break;
      default:
        break;
    }
    t.outline(H('#3a362e'));
  };
  FOSSILS.forEach((f) => { P['fossil_' + f.key] = fossilIcon(f); });
  P.fossil_unknown = (t) => {
    t.clear();
    t.blob(7.5, 8.5, 6.4, H('#9a8a6a'), 0.12);
    t.blob(5, 6, 1.6, H('#7a6a50'), 0.1); t.blob(10, 11, 1.4, H('#7a6a50'), 0.1);
    t.line([[6, 9], [7, 9], [8, 10], [9, 9], [10, 9]], BONE); t.set(8, 8, BONE);
    t.outline(H('#3a3226'));
  };

  // ---- the bug net: a hoop on a pole
  P.net = (t) => {
    t.clear();
    for (let i = 0; i < 9; i++) { t.set(2 + i, 14 - i, H('#9a6a3e')); t.set(3 + i, 14 - i, H('#6e4626')); }
    for (let a = 0; a < 6.3; a += 0.25) t.set(Math.round(10.5 + Math.cos(a) * 3.6), Math.round(4.5 + Math.sin(a) * 3.6), H('#c8c8d0'));
    for (let y = 2; y < 8; y++) for (let x = 8; x < 14; x++) if ((x + y) % 2 === 0 && Math.hypot(x - 10.5, y - 4.5) < 3.2) t.set(x, y, H('#f0f0f8'), 160);
  };

  // ---- dig spots: cracks in the ground, a little heap beside them
  const cracks = (t) => {
    const dark = H('#3a2a1a');
    t.line([[4, 4], [5, 5], [6, 6], [7, 7], [8, 8], [9, 8], [10, 9], [11, 10], [7, 8], [6, 9], [5, 10], [9, 7], [10, 6], [11, 5], [8, 9], [8, 10], [9, 11]], dark);
    t.line([[3, 4], [12, 11], [4, 11]], shade(dark, 0.3));
    t.rect(11, 2, 3, 2, H('#8a6038'), 0.1); t.set(12, 1, H('#9a7048'));
  };
  P.digspot = (t) => { P.turf_top(t); for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) if (Math.hypot(x - 7.5, y - 7.5) < 5) t.set(x, y, shade(H('#7a5638'), (t.r() - 0.5) * 0.15)); cracks(t); };
  P.digspot_sand = (t) => { P.sand(t); for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) if (Math.hypot(x - 7.5, y - 7.5) < 5) t.set(x, y, shade(H('#b89a60'), (t.r() - 0.5) * 0.15)); cracks(t); };
  P.digspot_snow = (t) => { P.snow(t); for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) if (Math.hypot(x - 7.5, y - 7.5) < 5) t.set(x, y, shade(H('#7a5638'), (t.r() - 0.5) * 0.15)); cracks(t); };

  // ---- the museum case and the curios' tiles
  P.caseglass = (t) => {
    t.clear();
    const f = H('#e8f4fa');
    for (let i = 0; i < 16; i++) for (const e of [0, 15]) { t.set(i, e, f, 200); t.set(e, i, f, 200); }
    for (let k = 0; k < 4; k++) { t.set(3 + k, 9 - k, H('#ffffff'), 120); t.set(4 + k, 9 - k, H('#ffffff'), 80); }
  };
  P.shelllamp = (t) => { t.fill(H('#f8e0c8'), 0.04); for (let x = 0; x < 16; x++) { const y = 15 - Math.round(Math.abs(((x * 3) % 16) - 8) * 0.4); for (let yy = y; yy < 16; yy += 4) t.set(x, yy, H('#e8b898')); } for (let y = 0; y < 16; y += 4) for (let x = 0; x < 16; x++) t.set(x, y, shade(H('#f8e0c8'), 0.15)); };
  P.bone = (t) => { t.fill(H('#e8dcc0'), 0.06).speckle(H('#c8b890'), 0.12); };
  P.globe = (t) => { t.fill(H('#3a6ab8'), 0.05); for (let i = 0; i < 4; i++) t.blob(t.r() * 16, t.r() * 16, 2 + t.r() * 2, H('#5a9a4a'), 0.1); for (let x = 0; x < 16; x++) t.set(x, 8, H('#d8c070')); };
  P.starlantern = (t) => { t.fill(H('#2a2a5a'), 0.05); for (const [x, y] of [[3, 3], [11, 4], [7, 9], [2, 12], [13, 12], [8, 2]]) { t.set(x, y, H('#fff8c0')); t.set(x + 1, y, H('#ffd860')); t.set(x, y + 1, H('#ffd860')); } };

  // ---- the witch's and the wizard's curios
  P.cauldron = (t) => { t.fill(H('#3a3a40'), 0.06).speckle(H('#55555e'), 0.15); for (let x = 0; x < 16; x++) t.set(x, 1, H('#6a6a74')); };
  P.brewbubble = (t) => { t.fill(H('#4ad06a'), 0.08); for (let i = 0; i < 6; i++) { const x = 1 + t.r() * 13, y = 1 + t.r() * 13; t.blob(x, y, 1.2, H('#a8ff9a'), 0.05); t.set(Math.floor(x), Math.floor(y), H('#e8ffe0')); } };
  P.herbbunch = (t) => {
    t.clear();
    t.rect(2, 1, 12, 1, H('#7a5232'), 0);
    for (const [x, c] of [[3, '#5a8a3a'], [6, '#8a6aa8'], [9, '#7aa04a'], [12, '#c8a040']]) {
      t.set(x, 2, H('#c8b080')); t.set(x, 3, H('#c8b080'));
      for (let y = 4; y < 13; y++) { const w = y < 6 ? 0 : y < 11 ? 1 : 0; for (let dx = -w; dx <= w; dx++) t.set(x + dx, y, shade(H(c), (t.r() - 0.5) * 0.25)); }
    }
  };
  P.seeingglass = (t) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - 6, y - 6) / 14; t.set(x, y, mix(H('#e8f8ff'), H('#6a5ad8'), Math.min(1, d + t.r() * 0.08))); } t.blob(5, 5, 1.5, H('#ffffff'), 0); for (const [x, y] of [[10, 11], [12, 8], [8, 12]]) t.set(x, y, H('#d8c8ff')); };
  // ---- brews: a round flask of colour, a cork
  const flask = (c) => (t) => {
    t.clear();
    const glass = H('#d8eef0'), col = H(c);
    t.blob(7.5, 10, 4.6, glass, 0); t.rect(6, 2, 4, 4, glass, 0); t.rect(6, 1, 4, 2, H('#a87448'), 0.05);
    for (let y = 8; y < 15; y++) for (let x = 3; x < 13; x++) if (Math.hypot(x - 7.5, y - 10) < 4) t.set(x, y, shade(col, (y - 10) * -0.04 + (t.r() - 0.5) * 0.08));
    t.set(5, 8, H('#ffffff')); t.set(5, 9, H('#ffffff')); t.set(9, 11, shade(col, 0.5));
    t.outline(H('#2a3a44'));
  };
  P.brew_mend = flask('#e8506a');
  P.brew_sight = flask('#7ae0ff');
  P.brew_swift = flask('#a8f05a');
  P.brew_warm = flask('#ff9a3a');
}
