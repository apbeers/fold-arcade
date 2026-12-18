// Rivet Raid: pixel-art sprites as text grids, and the outliner that gives every
// character and machine its dark arcade outline. Decoration only (never read by sim.js).
//
// A grid is rows of characters; each character is a palette key ('.' is clear). spr()
// turns one into a canvas once and caches it. outlined() draws a figure into a scratch
// canvas at game resolution, then stamps a dark silhouette around it and the figure on
// top, so parts drawn separately (legs, coat, arm, gun) share one clean outline.

const cache = new Map();

export function spr(name, rows, pal) {
  let c = cache.get(name);
  if (c) return c;
  const w = Math.max(...rows.map((r) => r.length)), h = rows.length;
  c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d');
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = pal[row[x]];
      if (col) { g.fillStyle = col; g.fillRect(x, y, 1, 1); }
    }
  });
  cache.set(name, c);
  return c;
}

// ---------------------------------------------------------------- the outliner

const SW = 256, SH = 192, OX = 128, OY = 150;   // scratch size and the figure's origin in it
let scr = null, sg = null, sil = null, lg = null;
function scratch() {
  if (scr) return;
  scr = new OffscreenCanvas(SW, SH); sg = scr.getContext('2d');
  sil = new OffscreenCanvas(SW, SH); lg = sil.getContext('2d');
  sg.imageSmoothingEnabled = false; lg.imageSmoothingEnabled = false;
}

// Draw fn(g) with g's origin at the figure's bottom-centre (facing right; mirrored for
// face < 0), then put it on ctx at screen point (x, y). box = [left, top, right, bottom]
// around the origin, in pixels, big enough for the figure. Options: flash (draw it all
// white), alpha, rot (radians, about the origin), line (outline colour, null for none).
export function outlined(ctx, x, y, face, box, fn, { flash = false, alpha = 1, rot = 0, line = '#160e0a' } = {}) {
  scratch();
  const [l, t, r, b] = box;
  const bx = OX + l - 1, by = OY + t - 1, bw = r - l + 2, bh = b - t + 2;
  sg.setTransform(1, 0, 0, 1, 0, 0);
  sg.clearRect(bx, by, bw, bh);
  sg.setTransform(face < 0 ? -1 : 1, 0, 0, 1, OX, OY);
  if (rot) sg.rotate(rot);
  fn(sg);
  sg.setTransform(1, 0, 0, 1, 0, 0);
  const dx = Math.round(x) - OX, dy = Math.round(y) - OY;
  ctx.globalAlpha = alpha;
  if (line || flash) {
    lg.globalCompositeOperation = 'copy';
    lg.drawImage(scr, bx, by, bw, bh, bx, by, bw, bh);
    lg.globalCompositeOperation = 'source-in';
    lg.fillStyle = line || '#ffffff';
    lg.fillRect(bx, by, bw, bh);
    lg.globalCompositeOperation = 'source-over';
    if (line) for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ctx.drawImage(sil, bx, by, bw, bh, bx + dx + ox, by + dy + oy, bw, bh);
  }
  if (flash) {
    lg.globalCompositeOperation = 'source-in'; lg.fillStyle = '#ffffff'; lg.fillRect(bx, by, bw, bh); lg.globalCompositeOperation = 'source-over';
    ctx.drawImage(sil, bx, by, bw, bh, bx + dx, by + dy, bw, bh);
  } else ctx.drawImage(scr, bx, by, bw, bh, bx + dx, by + dy, bw, bh);
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- Rook, the hero

export const ROOK = {
  R: '#8e2016', r: '#d8382a', l: '#ff7a5a',              // red bandana
  H: '#3a2010', h: '#5e3818',                            // hair
  s: '#f2c69a', S: '#c98c64', z: '#9a6448',              // skin
  G: '#4a3a28', g: '#ffb020', Y: '#fff4b0',              // goggles
  o: '#d06a2c', p: '#f29452', O: '#8e4018',              // flight jacket
  w: '#5a3a20', b: '#f0c850',                            // belt, buckle
  m: '#6e7258', M: '#4a4e3a', q: '#8e9474',              // pack
  n: '#3e4e70', N: '#28324c', u: '#56688e',              // trousers
  f: '#6a4426', F: '#3a2410', e: '#22160c',              // boots
  k: '#1c120c',
};

// Wren, player 2 on two phones: the same build in a sky-blue bandana, an olive field jacket,
// pale hair and green goggles, so the two heroes never get mixed up.
export const WREN = {
  ...ROOK,
  R: '#1c3e86', r: '#3a7ae0', l: '#8ab8ff',
  H: '#a8a090', h: '#e8e0cc',
  s: '#d49a6a', S: '#a86e44', z: '#7a4a2c',
  G: '#24382a', g: '#5ae08a', Y: '#d8ffe4',
  o: '#5e7a2a', p: '#8aaa48', O: '#3a4e18',
  n: '#4a4a52', N: '#2e2e36', u: '#66666e',
};

export const ROOK_HEAD = [
  '...RRRRRR...',
  '..RrrrllllR.',
  '.RrrrrrrrlrR',
  '.RrrrrrrrrrR',
  'RRRRRRRRRRRR',
  '.HhhhssssssS',
  '.HhGGGGGgYgG',
  '.HhhsssSgggG',
  '..HhssssGGGs',
  '..HhsssssssS',
  '...HSsssskS.',
  '....SSsssS..',
  '......SSS...',
];

export const ROOK_BODY = [
  '...pppppp.',
  '.mmOoooppo',
  'qmmOoooopo',
  'mmmOoooooo',
  'mmMOOooooo',
  'mmMOOooooO',
  '.MwwwwbbwO',
  '..OooooooO',
];

// legs: 10 wide, origin column 5, bottom row at y = -1
export const ROOK_LEGS = {
  stand: [
    '..NnnnuN..',
    '..NnnNnn..',
    '..Nnn.Nnu.',
    '..Nnn.Nnn.',
    '..NNn.NNn.',
    '..fff.fff.',
    '.ffff.ffff',
    '.eeee.eeee',
  ],
  run0: [
    '..NnnnnuN.',
    '.NnnN.Nnnu',
    'Nnn....Nnn',
    'Nn......Nn',
    'fF......NN',
    'ff......ff',
    'ee......fff',
    '........eee',
  ],
  run1: [
    '..NnnnuN..',
    '..NnNnnn..',
    '..Nnnnn...',
    '...Nnnu...',
    '...NNn....',
    '...fff....',
    '..fffff...',
    '..eeeee...',
  ],
  run2: [
    '.NnnnnuN..',
    'unnN.Nnn..',
    'nnN...Nnn.',
    'nN.....Nnn',
    'NN......fF',
    'ff......ff',
    'fff......e',
    'eee.......',
  ],
  jump: [
    '..NnnnuN..',
    '.NnnNNnnu.',
    'Nnn....Nnn',
    'fNN....Nnf',
    'ff......ff',
    'ee......ee',
    '..........',
    '..........',
  ],
  crouch: [
    '.NnnnnnuuN.',
    'NnnnnnnnnnN',
    'fNNnn.NNnnf',
    'fff....ffff',
    'eeee...eeee',
  ],
};

// ---------------------------------------------------------------- Cogtroopers

export const COG = {
  a: '#f4d878', A: '#d4a640', B: '#8a6420', C: '#5a3e12',   // brass helmet and trim
  m: '#4a5058', M: '#2e3238', x: '#6a727c',                 // gas mask
  e: '#ff4030', E: '#ffc0a0',                               // red eye
  t: '#3aa094', T: '#2a7a72', D: '#1a524c', v: '#5cc4b6',   // teal greatcoat
  n: '#4a4e58', N: '#30333a',                               // trousers
  f: '#26262c', F: '#16161a',                               // boots
  s: '#d8a888',                                             // a little skin at the neck
};

export const COG_HEAD = [
  '....aaa....',
  '...aAAAa...',
  '..aAAAAAA..',
  '.aAAAAAAAB.',
  'BBBBBBBBBBB',
  '.CmmmmmxxM.',
  '.MmmmmxEeeM',
  '.MmmmmxeeeM',
  '.MMmmmmxxmm',
  '..MMmmmMxmM',
  '...MMmMMMM.',
];

export const COG_BODY = [
  '..vtttttT.',
  '.TttttttTT',
  '.TttvttttT',
  'TTttvtttTT',
  'TTAAAAAAAT',
  'DTttttttTT',
  'DTtttTtttT',
  'DDttT.TttT',
];

export const COG_LEGS = {
  stand: ['..NnnNnn..', '..Nnn.Nnn.', '..Nnn.Nnn.', '..fff.fff.', '.Ffff.ffff'],
  walk0: ['.NnnN.Nnn.', 'Nnn....Nnn', 'Nn......Nn', 'ff......ff', 'FF......FF'],
  walk1: ['..NnnNn...', '..Nnnnn...', '...Nnn....', '...fff....', '..Fffff...'],
  dangle: ['..NnnNnn..', '...Nn.Nn..', '...Nn..Nn.', '...ff..ff.', '...FF..FF.'],
};

// ---------------------------------------------------------------- captives

export const POW = {
  s: '#f2c69a', S: '#c98c64', z: '#9a6448',
  h: '#7a5232', H: '#4a3018',                         // beard and hair
  c: '#3060c0', C: '#1c3c80',                         // cap
  w: '#f0ece0', W: '#c4bca8', V: '#9a927e',           // vest
  n: '#7a6448', N: '#54432e',                         // trousers
  r: '#c89a50', R: '#8a6428',                         // rope
  f: '#3a2a1a',
};

export const POW_HEAD = [
  '..cccccc..',
  '.cccccccc.',
  'CCCCCCCCCC',
  '.HhssssskS',
  '.HhsssssSs',
  '.Hhhhhhhhs',
  '..hhhhhhh.',
  '...hhhhh..',
];

export const POW_BODY = [
  '.wwwwwww.',
  'WwwwwwwwW',
  'WwwwwwwwV',
  'WwwwwwwwV',
  '.NnnnnnN.',
];
