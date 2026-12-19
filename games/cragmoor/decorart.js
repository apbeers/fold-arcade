// Cragmoor: the art for furniture and decorations (furniture.js), painted in code: the tiles the pieces
// are made of, twenty original paintings for picture frames, and the inventory icons (each piece drawn
// as a little isometric model from its own parts). textures.js calls paintDecor() to add the painters.

import { tile } from './defs.js';
import { decorKind } from './furniture.js';

// P: textures.js's painters (tile name -> (t) => ...); h: its colour helpers.
export function paintDecor(P, { hex, shade, mix, planks }) {
  const H = (c) => hex(c);
  // ---- what the pieces are made of
  P.terracotta = (t) => { t.fill(H('#b8643a'), 0.06); for (let x = 0; x < 16; x++) { t.set(x, 0, H('#d88a5a')); t.set(x, 15, H('#8a4628')); } for (let x = 0; x < 16; x += 2) t.set(x, 5, H('#9a4e2c')); };
  P.vase = (t) => { t.fill(H('#3a6ab8'), 0.05); for (let x = 0; x < 16; x++) { t.set(x, 3, H('#e8e0c8')); t.set(x, 4, H('#e8e0c8')); t.set(x, 11, H('#e8e0c8')); } for (let x = 1; x < 16; x += 4) { t.set(x, 7, H('#e8e0c8')); t.set(x + 1, 8, H('#e8e0c8')); } t.rect(2, 0, 1, 16, H('#7a9ad8'), 0); };
  P.fern = (t) => {
    t.clear();
    const G = H('#3f8a3c'), L = H('#6ab84a');
    for (const [x0, a] of [[7, -0.5], [8, 0.45], [6, -1.1], [9, 1.0], [7.5, 0]]) {
      let x = x0, y = 15;
      for (let k = 0; k < 13; k++) {
        const px = Math.round(x), py = Math.round(y);
        t.set(px, py, shade(G, k * 0.02));
        if (k > 2 && k % 2 === 0) { t.set(px - 1, py, L); t.set(px + 1, py - 1, L); }
        x += a * 0.45 * (k / 12); y -= 1;
      }
    }
  };
  P.books = (t) => {
    planks(t, H('#7a4a2e'));
    const cols = ['#b8352e', '#3a5ab8', '#5a8a2e', '#e8c43a', '#7a44a8', '#2e8a8a', '#e07a28', '#ece8de'].map(H);
    for (const [y0, y1] of [[1, 7], [9, 15]]) {
      for (let x = 1; x < 15;) {
        const w = 1 + Math.floor(t.r() * 2), hgt = y1 - y0 - Math.floor(t.r() * 2), c = cols[Math.floor(t.r() * cols.length)];
        for (let xx = x; xx < Math.min(15, x + w); xx++) for (let y = y1 - hgt; y < y1; y++) t.set(xx, y, shade(c, (xx === x ? 0.12 : -0.05) + (y === y1 - hgt + 1 ? 0.25 : 0)));
        x += w + (t.r() < 0.15 ? 1 : 0);
      }
      for (let x = 0; x < 16; x++) t.set(x, y1, H('#4a2c1a'));
    }
    for (let y = 0; y < 16; y++) { t.set(0, y, H('#4a2c1a')); t.set(15, y, H('#4a2c1a')); }
    for (let x = 0; x < 16; x++) t.set(x, 0, H('#4a2c1a'));
  };
  P.cupboard = (t) => {
    planks(t, H('#c9a46a'));
    for (let i = 0; i < 16; i++) { t.set(i, 0, H('#7a5232')); t.set(i, 15, H('#7a5232')); t.set(0, i, H('#7a5232')); t.set(15, i, H('#7a5232')); t.set(7, i, H('#7a5232')); t.set(8, i, H('#5a3a22')); }
    for (const x0 of [2, 10]) for (let y = 3; y < 13; y++) { t.set(x0, y, H('#a8844a')); t.set(x0 + 3, y, H('#e0c088')); }
    t.set(6, 8, H('#e8d8a0')); t.set(9, 8, H('#e8d8a0'));
  };
  P.lampshade = (t) => { t.fill(H('#f4dc9a'), 0.04); for (let x = 0; x < 16; x += 3) for (let y = 0; y < 16; y++) t.set(x, y, H('#e8c878')); for (let x = 0; x < 16; x++) { t.set(x, 0, H('#c8783a')); t.set(x, 15, H('#c8783a')); } };
  P.paperlantern = (t) => {
    t.fill(H('#e85a3a'), 0.05);
    for (const y of [3, 7, 11]) for (let x = 0; x < 16; x++) t.set(x, y, H('#a83a22'));
    t.blob(8, 7, 3, H('#ffb070'), 0.05);
    for (let x = 0; x < 16; x++) { t.set(x, 0, H('#3a2a20')); t.set(x, 15, H('#3a2a20')); }
  };
  P.rug = (t) => {
    const R = H('#a8402e'), C = H('#e8d0a0'), B = H('#2e5a7a');
    t.fill(R, 0.05);
    for (let i = 0; i < 16; i++) for (const e of [0, 15]) { t.set(i, e, C); t.set(e, i, C); }
    for (let i = 2; i < 14; i++) for (const e of [2, 13]) { t.set(i, e, B); t.set(e, i, B); }
    for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) if (Math.abs(x - 7.5) + Math.abs(y - 7.5) < 4) t.set(x, y, (Math.abs(x - 7.5) + Math.abs(y - 7.5) < 2) ? B : C);
    for (const e of [1, 14]) for (let i = 1; i < 15; i += 2) { t.set(i, e, shade(R, -0.25)); t.set(e, i, shade(R, -0.25)); }
  };
  P.curtain = (t) => { const c = H('#2e5aa8'); for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) t.set(x, y, shade(c, Math.sin(x * 1.6) * 0.18 + (t.r() - 0.5) * 0.05)); for (let x = 0; x < 16; x += 4) for (let y = 2; y < 16; y += 5) t.set(x + 1, y, H('#e8c43a')); };
  P.clockface = (t) => {
    t.fill(H('#7a4a2e'), 0.04);
    t.blob(7.5, 7.5, 6.6, H('#c89a30'), 0.03); t.blob(7.5, 7.5, 5.6, H('#f2ead2'), 0.02);
    for (const [x, y] of [[7, 2], [8, 2], [13, 7], [13, 8], [7, 13], [8, 13], [2, 7], [2, 8]]) t.set(x, y, H('#3a2a20'));
    for (let k = 0; k < 4; k++) t.set(7, 7 - k, H('#2a2a30'));
    for (let k = 0; k < 4; k++) t.set(8 + k, 8, H('#2a2a30'));
    t.set(7, 8, H('#b8352e'));
  };
  P.gilt = (t) => { t.fill(H('#c8962e'), 0.05); for (let x = 0; x < 16; x++) { t.set(x, 0, H('#f0d070')); t.set(x, 15, H('#7a5418')); } for (let i = 0; i < 16; i += 3) t.set(i, 7, H('#f0d070')); };
  P.framecloth = (t) => { t.fill(H('#3a5a3a'), 0.04); for (let y = 0; y < 16; y += 2) for (let x = y % 4 ? 0 : 1; x < 16; x += 2) t.set(x, y, H('#46684a')); };

  // ---- the paintings (furniture.js PAINTINGS, in that order): our own pictures, 16 x 16
  const sky = (t, top, bot, y1 = 16) => { for (let y = 0; y < y1; y++) for (let x = 0; x < 16; x++) t.set(x, y, mix(H(top), H(bot), y / Math.max(1, y1 - 1))); };
  const hill = (t, c, base, amp, freq, ph) => { for (let x = 0; x < 16; x++) { const h = Math.round(base - amp * Math.sin(x * freq + ph)); for (let y = h; y < 16; y++) t.set(x, y, shade(H(c), (y - h) * -0.03 + (t.r() - 0.5) * 0.06)); } };
  const pics = [
    (t) => {   // Moor at Sunset
      sky(t, '#5a3a7a', '#f2a050', 10); t.blob(10, 9, 2.6, H('#ffe080'), 0);
      for (let x = 0; x < 16; x++) t.set(x, 6, mix(H('#e87a5a'), H('#c86a8a'), x / 15));
      hill(t, '#5a3a5a', 10, 1.5, 0.5, 1); hill(t, '#3a2a3a', 12, 1.2, 0.7, 3);
      for (let i = 0; i < 8; i++) t.set(Math.floor(t.r() * 16), 13 + Math.floor(t.r() * 3), H('#b85aa0'));
    },
    (t) => {   // The Lighthouse
      sky(t, '#1a2a5a', '#3a5a8a', 11);
      for (let i = 0; i < 6; i++) t.set(Math.floor(t.r() * 16), Math.floor(t.r() * 6), H('#f0f0ff'));
      for (let y = 11; y < 16; y++) for (let x = 0; x < 16; x++) t.set(x, y, shade(H('#1e3a6a'), (Math.sin(x * 1.3 + y * 2) * 0.1)));
      t.rect(2, 12, 7, 4, H('#4a4a52'), 0.1);
      for (let y = 4; y < 12; y++) t.rect(4, y, 3, 1, H(Math.floor(y / 2) % 2 ? '#e8e8e8' : '#c83a2e'), 0);
      t.rect(4, 3, 3, 1, H('#2a2a2a'), 0); t.rect(4, 2, 3, 1, H('#ffe070'), 0); t.set(5, 1, H('#2a2a2a'));
      for (let k = 0; k < 8; k++) { t.set(7 + k, 2 + Math.floor(k / 3), H('#fff0a0'), 200); t.set(7 + k, 1 + Math.floor(k / 4), H('#fff6c0'), 140); }
    },
    (t) => {   // Sheep in Clover
      sky(t, '#7ab8e8', '#c8e4f4', 8); hill(t, '#5f9e3e', 8, 0.8, 0.4, 0);
      for (let i = 0; i < 10; i++) t.set(Math.floor(t.r() * 16), 9 + Math.floor(t.r() * 7), H(i % 2 ? '#f0f0f0' : '#e87ab0'));
      t.blob(8, 10, 3.1, H('#f4f0e6'), 0.06); t.blob(10.5, 9, 2, H('#f4f0e6'), 0.06);
      t.rect(4, 9, 2, 3, H('#3a3a40'), 0); t.set(4, 10, H('#ffffff'));
      for (const x of [6, 10]) t.rect(x, 13, 1, 2, H('#3a3a40'), 0);
      t.blob(3, 2, 1.4, H('#ffffff'), 0); t.blob(5, 2, 1.8, H('#ffffff'), 0);
    },
    (t) => {   // Mountain Lake
      sky(t, '#5a9ad8', '#b8d8f0', 9);
      for (let x = 0; x < 16; x++) { const h = Math.round(3 + Math.abs(x - 5) * 0.9 + (x > 9 ? -Math.abs(x - 12) * 0.6 + 1 : 0)); for (let y = h; y < 9; y++) t.set(x, y, y - h < 2 ? H('#f4f8fc') : shade(H('#6a7080'), (t.r() - 0.5) * 0.1)); }
      for (let y = 9; y < 16; y++) for (let x = 0; x < 16; x++) { const src = t.get(x, 17 - y - 1 < 9 ? 17 - y : 8); t.set(x, y, mix(src, H('#2a5a9a'), 0.45 + (y - 9) * 0.04)); }
      for (let x = 0; x < 16; x += 3) t.set(x + (x % 2), 11, H('#d8e8f8'));
    },
    (t) => {   // Bowl of Crabapples
      t.fill(H('#3a2e3a'), 0.04);
      t.rect(0, 12, 16, 4, H('#8a5a3a'), 0.06);
      for (const [x, y, c] of [[5, 8, '#c83a2e'], [8, 7, '#d8a030'], [11, 8, '#b8302a'], [7, 9.5, '#e05a3a'], [10, 10, '#8ab83a']]) { t.blob(x, y, 1.8, H(c), 0.08); t.set(Math.round(x) - 1, Math.round(y) - 1, H('#ffffff')); }
      for (let y = 10; y < 13; y++) { const w = 6 - (y - 10); t.rect(8 - w, y, w * 2, 1, H('#e8e0c8'), 0.04); }
      t.set(8, 5, H('#5a3a1a')); t.set(8, 4, H('#3f7f2c'));
    },
    (t) => {   // Ripples
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const d = Math.hypot(x - 7.5, y - 7.5), ring = Math.floor(d * 0.9) % 3;
        t.set(x, y, H(['#2e8a8a', '#e8c43a', '#e86a4a'][ring]));
      }
      t.blob(7.5, 7.5, 1.2, H('#f4f0e6'), 0);
    },
    (t) => {   // Woven Stripes
      const cols = ['#b8352e', '#e8c43a', '#3a5ab8', '#ece8de', '#5a8a2e'].map(H);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const a = cols[Math.floor((x + y) / 3) % 5], b = cols[Math.floor((x - y + 32) / 3) % 5];
        t.set(x, y, ((x >> 1) + (y >> 1)) % 2 ? a : shade(b, -0.1));
      }
    },
    (t) => {   // Night over the Crags
      sky(t, '#0a0e24', '#26305a', 16);
      for (let i = 0; i < 14; i++) t.set(Math.floor(t.r() * 16), Math.floor(t.r() * 9), H(i % 3 ? '#e8ecff' : '#ffe8a0'));
      t.blob(11.5, 3.5, 2.2, H('#f4ecc8'), 0); t.blob(12.6, 2.8, 1.8, H('#0e1430'), 0);
      for (let x = 0; x < 16; x++) { const h = Math.round(10 - (x % 7 < 4 ? x % 7 : 7 - x % 7) * 1.3 + (x > 8 ? 1 : 0)); for (let y = h; y < 16; y++) t.set(x, y, shade(H('#1a1a2a'), (t.r() - 0.5) * 0.15)); }
      t.set(4, 12, H('#ffd04a')); t.set(5, 12, H('#ffd04a'));
    },
    (t) => {   // Ashwood in Autumn
      sky(t, '#e8d0a0', '#f4e4c0', 16);
      for (let y = 12; y < 16; y++) for (let x = 0; x < 16; x++) t.set(x, y, shade(H('#8a6a3a'), (t.r() - 0.5) * 0.15));
      for (const [x, c] of [[3, '#d86a2a'], [8, '#e8a030'], [13, '#b8402a']]) {
        for (let y = 7; y < 13; y++) t.set(x, y, H('#5a3a22'));
        t.blob(x, 5, 3, H(c), 0.15);
      }
      for (let i = 0; i < 7; i++) t.set(Math.floor(t.r() * 16), 9 + Math.floor(t.r() * 7), H('#e8902a'));
    },
    (t) => {   // Sail at Noon
      sky(t, '#4a8ad8', '#a8d0f0', 10);
      for (let y = 10; y < 16; y++) for (let x = 0; x < 16; x++) t.set(x, y, shade(H('#2a6ab0'), Math.sin(x * 0.9 + y * 3) * 0.08 + (y - 10) * -0.03));
      t.blob(13, 2.5, 1.6, H('#fff4c0'), 0);
      t.rect(5, 10, 7, 1, H('#7a4a2e'), 0); t.rect(6, 11, 5, 1, H('#5a3a22'), 0);
      for (let y = 3; y < 10; y++) t.set(8, y, H('#4a3020'));
      for (let y = 3; y < 10; y++) for (let x = 9; x < 9 + Math.floor((y - 2) * 0.6); x++) t.set(x, y, H('#f4f0e6'));
      for (let y = 5; y < 10; y++) for (let x = 8 - Math.floor((y - 4) * 0.5); x < 8; x++) t.set(x, y, H('#e85a3a'));
    },
    (t) => {   // Sun Blooms
      t.fill(H('#4a6a8a'), 0.04);
      t.rect(0, 13, 16, 3, H('#6a4a3a'), 0.05);
      for (let y = 9; y < 13; y++) { const w = 3 - (y === 9 ? 1 : 0); t.rect(8 - w, y, w * 2, 1, H('#b8643a'), 0.05); }
      for (const [x, y] of [[8, 3], [5, 5], [11, 5], [7, 6.5], [10, 2.5]]) { t.blob(x, y, 1.6, H('#f2c230'), 0.05); t.set(Math.round(x), Math.round(y), H('#7a4a1a')); }
      for (let y = 5; y < 9; y++) { t.set(8, y, H('#3f7f2c')); }
      t.set(6, 8, H('#3f7f2c')); t.set(10, 8, H('#3f7f2c'));
    },
    (t) => {   // Village at Dusk
      sky(t, '#3a2a6a', '#e08a5a', 9);
      hill(t, '#2a3a2a', 11, 0.4, 0.3, 0);
      for (const [x0, w, h] of [[1, 5, 4], [7, 4, 5], [12, 4, 3]]) {
        t.rect(x0, 11 - h + 2, w, h, H('#4a3a30'), 0.05);
        for (let k = 0; k <= Math.ceil(w / 2); k++) t.rect(x0 + k, 11 - h + 2 - (Math.ceil(w / 2) - k), w - 2 * k, 1, H('#6a3a2a'), 0);
        t.set(x0 + 1, 11, H('#ffd04a')); t.set(x0 + w - 2, 12, H('#ffc040'));
      }
      t.blob(3, 3, 1, H('#fff0c0'), 0);
    },
    (t) => {   // The Cragmaw
      t.fill(H('#2a1e1e'), 0.06);
      t.blob(8, 9, 6.5, H('#5a5248'), 0.1);
      for (const [x, y] of [[3, 4], [13, 4]]) { t.set(x, y, H('#c8c0a8')); t.set(x, y + 1, H('#c8c0a8')); }
      t.rect(4, 7, 3, 2, H('#ff7a2a'), 0); t.rect(10, 7, 3, 2, H('#ff7a2a'), 0);
      t.rect(5, 12, 7, 2, H('#1a1010'), 0); for (let x = 5; x < 12; x += 2) t.set(x, 12, H('#e8e0c8'));
      t.speckle(H('#3a342e'), 0.1);
    },
    (t) => {   // The Falls
      t.fill(H('#3a6a3a'), 0.1);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (x < 3 || x > 12) t.set(x, y, shade(H('#6a6e76'), (t.r() - 0.5) * 0.2));
      for (let y = 0; y < 13; y++) for (let x = 5; x < 11; x++) t.set(x, y, shade(H('#8ac0f0'), ((x + y * 3) % 5 === 0 ? 0.4 : 0) + (t.r() - 0.5) * 0.1));
      for (let y = 13; y < 16; y++) for (let x = 0; x < 16; x++) t.set(x, y, H(y === 13 && x > 3 && x < 12 ? '#f4f8ff' : '#2a5a9a'));
      t.blob(2, 2, 2, H('#4a8a3a'), 0.15); t.blob(14, 3, 2, H('#4a8a3a'), 0.15);
    },
    (t) => {   // Dunes
      sky(t, '#e89a4a', '#f4d890', 8); t.blob(4, 4, 2, H('#fff4c0'), 0);
      hill(t, '#e0b860', 9, 1.5, 0.45, 0); hill(t, '#c89848', 12, 1.3, 0.6, 2);
      for (let y = 6; y < 12; y++) t.set(12, y, H('#4f8a3a')); t.set(11, 8, H('#4f8a3a')); t.set(10, 8, H('#4f8a3a')); t.set(10, 7, H('#4f8a3a')); t.set(13, 9, H('#4f8a3a')); t.set(14, 9, H('#4f8a3a')); t.set(14, 8, H('#4f8a3a'));
    },
    (t) => {   // Patchwork
      const cols = ['#b8352e', '#e8c43a', '#2e8a8a', '#e08aa8', '#5a8a2e', '#ece8de', '#7a44a8', '#e07a28'].map(H);
      for (let by = 0; by < 4; by++) for (let bx = 0; bx < 4; bx++) {
        const c = cols[(bx * 3 + by * 5 + bx * by) % cols.length];
        for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) t.set(bx * 4 + x, by * 4 + y, (x + y) % 3 === 0 ? shade(c, 0.2) : c);
        for (let k = 0; k < 4; k++) { t.set(bx * 4 + k, by * 4 + 3, shade(c, -0.25)); }
      }
    },
    (t) => {   // Frost Pines
      sky(t, '#b8c8e0', '#e8f0f8', 16);
      for (let y = 12; y < 16; y++) for (let x = 0; x < 16; x++) t.set(x, y, shade(H('#f4f8fc'), (t.r() - 0.5) * 0.05));
      for (const [x, h] of [[3, 9], [8, 11], [13, 8]]) for (let k = 0; k < h; k++) { const w = Math.floor(k / 3); for (let dx = -w; dx <= w; dx++) t.set(x + dx, 13 - h + k, (k + dx) % 3 === 0 ? H('#f4f8fc') : H('#2e5a4a')); }
      for (let i = 0; i < 10; i++) t.set(Math.floor(t.r() * 16), Math.floor(t.r() * 12), H('#ffffff'));
    },
    (t) => {   // Ginger Cat
      t.fill(H('#5a7a5a'), 0.04);
      t.blob(8, 11, 4.5, H('#e0882e'), 0.06); t.blob(8, 6, 3.4, H('#e0882e'), 0.06);
      t.line([[5, 2], [5, 3], [6, 3]], H('#e0882e')); t.line([[11, 2], [11, 3], [10, 3]], H('#e0882e'));
      t.set(6, 6, H('#3a8a3a')); t.set(10, 6, H('#3a8a3a')); t.set(8, 7, H('#e8708a'));
      for (const y of [9, 11, 13]) { t.set(5, y, H('#b8601e')); t.set(11, y, H('#b8601e')); }
      t.rect(7, 12, 3, 3, H('#f4e8d8'), 0);
    },
    (t) => {   // Toadstool Grove
      t.fill(H('#2a3a2e'), 0.08);
      for (let y = 13; y < 16; y++) for (let x = 0; x < 16; x++) t.set(x, y, shade(H('#3a5a2e'), (t.r() - 0.5) * 0.2));
      for (const [x, y, r] of [[5, 6, 3.2], [11, 9, 2.2], [2, 11, 1.4]]) {
        for (let yy = Math.round(y); yy < 14; yy++) { t.set(x, yy, H('#e8e0c8')); t.set(x + 1, yy, H('#d8d0b8')); }
        for (let yy = 0; yy < r + 1; yy++) { const w = Math.round(Math.sqrt(Math.max(0, r * r - (r - yy) ** 2))); for (let dx = -w; dx <= w; dx++) t.set(x + dx, Math.round(y - r + yy), H('#c83a2e')); }
        t.set(x - 1, Math.round(y - r + 1), H('#f4f0e6')); t.set(x + 1, Math.round(y - 1), H('#f4f0e6'));
      }
      for (let i = 0; i < 5; i++) t.set(Math.floor(t.r() * 16), Math.floor(t.r() * 10), H('#d8f080'));
    },
    (t) => {   // After the Rain
      sky(t, '#6a8ab0', '#c8dcec', 16);
      const bow = ['#e05a4a', '#f0a040', '#f0e050', '#6ac05a', '#4a8ae0', '#8a5ac0'].map(H);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - 8, y - 15); const b = Math.floor(11.5 - d); if (b >= 0 && b < 6) t.set(x, y, mix(t.get(x, y), bow[b], 0.75)); }
      hill(t, '#5f9e3e', 12, 1.2, 0.5, 0.5);
      t.blob(3, 3, 1.8, H('#8a98a8'), 0); t.blob(5, 2.5, 1.5, H('#8a98a8'), 0);
    },
  ];
  pics.forEach((f, i) => { P['painting' + i] = f; });
}

// The inventory icon of a piece (32 x 32): its parts drawn as a little isometric model, top, front and
// right side showing. g: the icon cell's context (already translated); face(t, dark): tile t as a 16 x 16
// canvas, darkened by `dark`.
export function drawDecorIcon(g, kind, face) {
  const proj = (x, y, z) => [(x - z) * 14, (x + z) * 7 - y * 14];
  const q = 1 / 16;
  const faces = [];
  for (const p of [...kind.parts].sort((a, b) => (a.b[0] + a.b[3] + a.b[2] + a.b[5]) - (b.b[0] + b.b[3] + b.b[2] + b.b[5]) || a.b[1] - b.b[1])) {
    const spec = typeof p.t === 'string' ? { top: p.t, side: p.t, front: p.t } : p.t;
    const [x0, y0, z0, x1, y1, z1] = p.b.map((v) => v * q);
    const tn = (n) => tile(n === 'front' && p.picture ? 'painting0' : (spec[n] || spec.side));
    const fit = (n) => p.fit?.includes(n);
    if (p.cross) {
      faces.push({ t: tn('side'), dark: 0, w: (u, v) => [x0 + u * (x1 - x0), y0 + v * (y1 - y0), z0 + u * (z1 - z0)] });
      faces.push({ t: tn('side'), dark: 0.1, w: (u, v) => [x1 - u * (x1 - x0), y0 + v * (y1 - y0), z0 + u * (z1 - z0)] });
      continue;
    }
    // world point for (u, v) on each face (v up), and the part of the tile it covers
    faces.push({ t: tn('side'), dark: 0.4, clip: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], w: (u, v) => [x1, v, 1 - u] });
    faces.push({ t: tn('front'), dark: 0.22, clip: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
      w: fit('front') ? (u, v) => [x0 + u * (x1 - x0), y0 + v * (y1 - y0), z1] : (u, v) => [u, v, z1] });
    faces.push({ t: tn('top'), dark: 0, clip: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]],
      w: fit('top') ? (u, v) => [x0 + u * (x1 - x0), y1, z0 + (1 - v) * (z1 - z0)] : (u, v) => [u, y1, 1 - v] });
  }
  // fit the model into the cell
  let lo = [1e9, 1e9], hi = [-1e9, -1e9];
  for (const p of kind.parts) {
    const b = p.b.map((v) => v * q);
    for (const x of [b[0], b[3]]) for (const y of [b[1], b[4]]) for (const z of [b[2], b[5]]) { const s = proj(x, y, z); lo = [Math.min(lo[0], s[0]), Math.min(lo[1], s[1])]; hi = [Math.max(hi[0], s[0]), Math.max(hi[1], s[1])]; }
  }
  const k = Math.min(29 / (hi[0] - lo[0]), 29 / (hi[1] - lo[1]), 1.5);
  g.save();
  g.translate(16 - (lo[0] + hi[0]) / 2 * k, 16 - (lo[1] + hi[1]) / 2 * k);
  g.scale(k, k);
  for (const f of faces) {
    const P = (u, v) => proj(...f.w(u, v));
    const o = P(0, 1), ex = P(1, 1), ey = P(0, 0);
    g.save();
    if (f.clip) { g.beginPath(); f.clip.forEach((c, i) => { const s = proj(...c); i ? g.lineTo(...s) : g.moveTo(...s); }); g.closePath(); g.clip(); }
    g.transform((ex[0] - o[0]) / 16, (ex[1] - o[1]) / 16, (ey[0] - o[0]) / 16, (ey[1] - o[1]) / 16, o[0], o[1]);
    g.drawImage(face(f.t, f.dark), 0, 0);
    g.restore();
  }
  g.restore();
}
export { decorKind };
