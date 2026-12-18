// Rivet Raid: everything you see. Pixel art drawn in code: Rook (the hero, in a rust
// flight jacket, red bandana and amber goggles), the Brass Dominion's Cogtroopers (teal
// coats, brass dome helmets, red-eyed masks), their machines, the Strider walker, the
// three bosses, and parallax backdrops for each mission.

import { S, L, W, H, DEF, WEAPONS, getEnt } from './sim.js';
import { TILE, T } from './levels.js';
import { V } from './vfx.js';

const FONT = 'ui-rounded, system-ui, sans-serif';
let cx0 = 0, cy0 = 0;          // camera, rounded, for this frame
let flashOn = false;           // draw everything white (hit flash)

function R(ctx, x, y, w, h, c) { ctx.fillStyle = flashOn ? '#ffffff' : c; ctx.fillRect(x, y, w, h); }
function text(ctx, s, x, y, { size = 9, color = '#f0f2f6', align = 'center', shadow = true, weight = 900 } = {}) {
  ctx.font = `${weight} ${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (shadow) { ctx.fillStyle = '#000000c0'; ctx.fillText(s, x + 1, y + 1); }
  ctx.fillStyle = color; ctx.fillText(s, x, y);
}
const hash = (n) => { n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };

// ---------------------------------------------------------------- themes

const THEMES = {
  shore: {
    sky: ['#6cb8ec', '#a8dcf4', '#f4e4b8'], ground: '#c79a58', groundTop: '#e8c878', groundDark: '#9a7040', speck: '#a8804a',
    metal: '#7a4a32', metalLight: '#a0663e', metalDark: '#4e2e20', plat: '#8a5a2a', platLight: '#b07a40',
    hazard: '#2a78b8', hazardTop: '#8ad0f0', far: '#8ab0c8', mid: '#5a7088', near: '#c8a060',
  },
  smelter: {
    sky: ['#2a1a2e', '#7a3a3a', '#e07a3a'], ground: '#4a3e38', groundTop: '#7a6a58', groundDark: '#2e2622', speck: '#5e5048',
    metal: '#5a6470', metalLight: '#7e8a98', metalDark: '#363c44', plat: '#8a96a4', platLight: '#b8c4d0',
    hazard: '#ff6a1a', hazardTop: '#ffd060', far: '#5a3040', mid: '#3a2430', near: '#2a1c24',
  },
  citadel: {
    sky: ['#161430', '#3a2a58', '#8a5a78'], ground: '#7a7262', groundTop: '#a49a84', groundDark: '#544e44', speck: '#6a6252',
    metal: '#6e6458', metalLight: '#8e8474', metalDark: '#463e36', plat: '#7a5a3a', platLight: '#a07a50',
    hazard: '#24485a', hazardTop: '#4a8aa0', far: '#3a3058', mid: '#2a2244', near: '#4a3e3a',
  },
};

// ---------------------------------------------------------------- tiles

const tileCache = {};
function tileImg(theme, kind, v) {
  const key = `${theme}.${kind}.${v}`;
  if (tileCache[key]) return tileCache[key];
  const th = THEMES[theme];
  const c = new OffscreenCanvas(TILE, TILE), g = c.getContext('2d');
  const r = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  if (kind === 'ground' || kind === 'groundTop') {
    r(0, 0, 16, 16, th.ground);
    for (let i = 0; i < 7; i++) r(Math.floor(hash(v * 31 + i) * 15), Math.floor(hash(v * 17 + i * 7) * 15), 2, 1, i % 2 ? th.speck : th.groundDark);
    if (theme === 'citadel') { r(0, 7, 16, 1, th.groundDark); r(v % 2 ? 5 : 11, 0, 1, 7, th.groundDark); r(v % 2 ? 11 : 4, 8, 1, 8, th.groundDark); }
    if (kind === 'groundTop') {
      r(0, 0, 16, 4, th.groundTop);
      r(0, 4, 16, 1, th.groundDark);
      if (theme === 'shore') for (let i = 0; i < 4; i++) r(Math.floor(hash(v + i * 3) * 14), 1 + (i % 2), 2, 1, '#f4dc98');
      if (theme === 'smelter') for (let i = 0; i < 3; i++) r(Math.floor(hash(v + i * 5) * 14), 0, 3, 1, '#9a8a70');
    }
  } else if (kind === 'metal') {
    r(0, 0, 16, 16, th.metal);
    r(0, 0, 16, 1, th.metalLight); r(0, 0, 1, 16, th.metalLight);
    r(0, 15, 16, 1, th.metalDark); r(15, 0, 1, 16, th.metalDark);
    r(2, 2, 1, 1, th.metalLight); r(13, 2, 1, 1, th.metalLight); r(2, 13, 1, 1, th.metalLight); r(13, 13, 1, 1, th.metalLight);
    if (theme === 'shore') for (let i = 0; i < 5; i++) r(Math.floor(hash(v * 7 + i) * 14), Math.floor(hash(v * 3 + i * 9) * 14), 2, 2, '#9a5a36');
    if (theme === 'citadel') { r(0, 7, 16, 1, '#d4a640'); r(0, 8, 16, 1, '#8a6a28'); }
    if (theme === 'smelter' && v % 3 === 0) { r(5, 5, 6, 6, th.metalDark); r(6, 6, 4, 4, '#ff9a3a'); }
  } else if (kind === 'plat') {
    r(0, 0, 16, 5, th.plat); r(0, 0, 16, 1, th.platLight); r(0, 4, 16, 1, '#00000060');
    if (theme === 'smelter') { for (let i = 1; i < 16; i += 3) r(i, 1, 1, 3, th.metalDark); }
    else { r(7, 1, 1, 3, '#00000040'); r(2, 5, 2, 4, th.plat); r(12, 5, 2, 4, th.plat); }
  }
  tileCache[key] = c;
  return c;
}

function drawTiles(ctx) {
  const th = THEMES[L.theme];
  const c0 = Math.max(0, Math.floor(cx0 / TILE)), c1 = Math.min(L.w - 1, Math.floor((cx0 + W) / TILE));
  const r0 = Math.max(0, Math.floor(cy0 / TILE)), r1 = Math.min(L.h - 1, Math.floor((cy0 + H) / TILE));
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const t = L.tiles[r * L.w + c];
    if (!t) continue;
    const x = c * TILE - cx0, y = r * TILE - cy0;
    if (t === T.HAZARD) {
      const above = r > 0 ? L.tiles[(r - 1) * L.w + c] : 0;
      ctx.fillStyle = th.hazard; ctx.fillRect(x, y, TILE, TILE);
      if (above !== T.HAZARD) {
        const k = S.t * (L.theme === 'smelter' ? 2 : 3);
        for (let i = 0; i < 16; i += 2) {
          const wy = Math.round(Math.sin((c * 16 + i) * 0.35 + k) * 1.5);
          ctx.fillStyle = th.hazardTop; ctx.fillRect(x + i, y + 1 + wy, 2, 2);
        }
        if (L.theme === 'smelter' && hash(c * 9 + Math.floor(S.t * 3)) > 0.85) { ctx.fillStyle = '#fff0a0'; ctx.fillRect(x + 6, y + 4, 3, 3); }
      }
      continue;
    }
    const v = Math.floor(hash(c * 131 + r * 17) * 4);
    let kind = t === T.GROUND ? 'ground' : t === T.METAL ? 'metal' : 'plat';
    if (t === T.GROUND && (r === 0 || L.tiles[(r - 1) * L.w + c] !== T.GROUND)) kind = 'groundTop';
    ctx.drawImage(tileImg(L.theme, kind, v), x, y);
  }
}

// ---------------------------------------------------------------- backdrops

function drawBackdrop(ctx) {
  const th = THEMES[L.theme];
  const horizon = Math.round(150 - (cy0 - 200) * 0.25);
  const g = ctx.createLinearGradient(0, 0, 0, Math.max(40, horizon + 30));
  g.addColorStop(0, th.sky[0]); g.addColorStop(0.6, th.sky[1]); g.addColorStop(1, th.sky[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const layer = (par, period, fn) => {
    const off = cx0 * par;
    const i0 = Math.floor(off / period) - 1, i1 = Math.floor((off + W) / period) + 1;
    for (let i = i0; i <= i1; i++) fn(Math.round(i * period - off), i);
  };
  if (L.theme === 'shore') {
    ctx.fillStyle = '#fff6d8'; ctx.beginPath(); ctx.arc(250, horizon - 70, 14, 0, 7); ctx.fill();
    layer(0.05, 120, (x, i) => { ctx.fillStyle = '#ffffffb0'; const w = 30 + hash(i) * 40; ctx.fillRect(x, horizon - 100 + hash(i + 9) * 40, w, 5); ctx.fillRect(x + 8, horizon - 104 + hash(i + 9) * 40, w * 0.5, 4); });
    ctx.fillStyle = '#4a8ab8'; ctx.fillRect(0, horizon, W, H - horizon);
    ctx.fillStyle = '#6aa8d0'; for (let i = 0; i < 6; i++) ctx.fillRect(((i * 61 - cx0 * 0.1) % 340 + 340) % 340 - 10, horizon + 3 + i * 4, 18, 1);
    layer(0.22, 230, (x, i) => {           // wrecked ships on the horizon
      if (hash(i * 3) < 0.4) return;
      ctx.fillStyle = th.far; const w = 60 + hash(i) * 50;
      ctx.beginPath(); ctx.moveTo(x, horizon + 2); ctx.lineTo(x + 8, horizon - 14); ctx.lineTo(x + w - 10, horizon - 18); ctx.lineTo(x + w, horizon + 2); ctx.fill();
      ctx.fillRect(x + w * 0.4, horizon - 34, 6, 18); ctx.fillRect(x + w * 0.6, horizon - 26, 10, 10);
    });
    layer(0.45, 160, (x, i) => {           // dunes and scrap
      ctx.fillStyle = th.near; ctx.beginPath(); ctx.ellipse(x + 80, horizon + 30, 110, 22 + hash(i) * 10, 0, Math.PI, 0); ctx.fill();
      if (hash(i * 7) > 0.5) { ctx.fillStyle = '#7a5a3a'; ctx.fillRect(x + 40, horizon + 4, 3, 20); ctx.fillRect(x + 30, horizon + 6, 22, 3); }
    });
  } else if (L.theme === 'smelter') {
    layer(0.12, 90, (x, i) => {            // far stacks with glow
      ctx.fillStyle = th.far; const hh = 50 + hash(i) * 60;
      ctx.fillRect(x + 20, horizon - hh, 14, hh + 60);
      ctx.fillStyle = '#ff9a4a60'; ctx.fillRect(x + 22, horizon - hh - 4, 10, 4);
      ctx.fillStyle = '#6a5060a0'; const k = (S.t * 8 + i * 13) % 40;
      ctx.beginPath(); ctx.arc(x + 27 + k * 0.4, horizon - hh - 10 - k, 6 + k * 0.25, 0, 7); ctx.fill();
    });
    layer(0.3, 130, (x, i) => {            // factory blocks with lit windows
      ctx.fillStyle = th.mid; const hh = 40 + hash(i * 5) * 40;
      ctx.fillRect(x, horizon - hh + 20, 100, hh + 80);
      ctx.fillRect(x + 10, horizon - hh + 8, 30, 12);
      for (let j = 0; j < 8; j++) if (hash(i * 11 + j) > 0.45) { ctx.fillStyle = '#ffb05a'; ctx.fillRect(x + 8 + (j % 4) * 22, horizon - hh + 30 + Math.floor(j / 4) * 16, 6, 4); }
    });
    layer(0.55, 200, (x, i) => { ctx.fillStyle = th.near; ctx.fillRect(x, horizon + 40, 200, 200); ctx.fillRect(x + 40, horizon + 10, 8, 30); ctx.fillRect(x + 40, horizon + 10, 60, 5); });
  } else {
    ctx.fillStyle = '#f0e8d0'; ctx.beginPath(); ctx.arc(70, horizon - 80, 10, 0, 7); ctx.fill();
    ctx.fillStyle = th.sky[0]; ctx.beginPath(); ctx.arc(74, horizon - 83, 9, 0, 7); ctx.fill();
    for (let i = 0; i < 30; i++) { ctx.fillStyle = hash(i + Math.floor(S.t * 2) * 0) > 0.5 ? '#ffffffa0' : '#ffffff60'; ctx.fillRect(Math.floor(hash(i * 3) * W), Math.floor(hash(i * 7) * (horizon - 40)), 1, 1); }
    layer(0.15, 140, (x, i) => {           // far towers with brass domes
      ctx.fillStyle = th.far; const hh = 60 + hash(i) * 50;
      ctx.fillRect(x + 30, horizon - hh, 22, hh + 60);
      ctx.fillStyle = '#8a6a38'; ctx.beginPath(); ctx.arc(x + 41, horizon - hh, 11, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#ffd070'; for (let j = 0; j < 3; j++) ctx.fillRect(x + 39, horizon - hh + 12 + j * 14, 4, 5);
    });
    layer(0.4, 96, (x, i) => {             // crenellated walls
      ctx.fillStyle = th.mid; ctx.fillRect(x, horizon - 4, 96, 200);
      for (let j = 0; j < 96; j += 16) ctx.fillRect(x + j, horizon - 12, 9, 8);
      if (hash(i * 3) > 0.5) { ctx.fillStyle = '#c84a3a'; ctx.fillRect(x + 40, horizon - 30, 2, 26); ctx.fillRect(x + 42, horizon - 30, 10, 7); }
    });
  }
}

// ---------------------------------------------------------------- characters

// Draw with the origin at an entity's bottom-centre, facing right (mirrored for left).
function at(ctx, e, face, fn) {
  ctx.save();
  ctx.translate(Math.round(e.x + e.w / 2 - cx0), Math.round(e.y + e.h - cy0));
  if (face < 0) ctx.scale(-1, 1);
  fn();
  ctx.restore();
}

function drawHero(ctx) {
  const h = S.hero;
  if (h.mech) return;
  if (h.inv > 0 && !h.dead && Math.floor(S.t * 16) % 2) return;
  at(ctx, h, h.face, () => {
    if (h.dead) { ctx.rotate(-Math.min(1.4, h.dead * 3)); }
    const crouch = h.crouch && !h.dead;
    const oy = crouch ? 8 : 0;
    const air = !h.onGround && !h.dead;
    const f = Math.floor(h.run * 12) % 4;
    const swing = air ? [2, -2] : h.vx ? [[-3, 3], [-1, 1], [3, -3], [1, -1]][f] : [-1, 1];
    // legs
    if (crouch) {
      R(ctx, -4, -6, 4, 3, '#2a3550'); R(ctx, 0, -5, 5, 2, '#2a3550');
      R(ctx, -5, -3, 4, 3, '#3a2a1e'); R(ctx, 3, -3, 4, 3, '#3a2a1e');
    } else {
      for (const [i, sx] of [[0, swing[0]], [1, swing[1]]]) {
        const lift = air ? (i ? -3 : -1) : 0;
        R(ctx, sx - 1, -10 + lift, 3, 7, i ? '#2a3550' : '#222c44');
        R(ctx, sx - 1, -3 + lift, 4, 3, '#3a2a1e');
      }
    }
    // backpack, belt, jacket
    R(ctx, -7, -17 + oy, 3, 7, '#5a5e66'); R(ctx, -7, -17 + oy, 3, 1, '#7a7e86'); R(ctx, -6, -19 + oy, 1, 2, '#3a3e44');
    R(ctx, -3, -11 + oy, 7, 2, '#5a3a20'); R(ctx, 0, -11 + oy, 2, 2, '#d4a640');
    R(ctx, -4, -17 + oy, 8, 7, '#d0642a'); R(ctx, -4, -17 + oy, 2, 7, '#a04a1e'); R(ctx, -1, -17 + oy, 4, 1, '#e88a4a');
    // head: tan face, red bandana with a tail, amber goggles
    R(ctx, -2, -22 + oy, 6, 5, '#e8b088'); R(ctx, -2, -18 + oy, 6, 1, '#c88a68');
    R(ctx, -3, -24 + oy, 7, 3, '#d03030'); R(ctx, -3, -24 + oy, 7, 1, '#f04a4a');
    const tail = Math.floor(S.t * 10) % 2;
    R(ctx, -6, -23 + oy + tail, 3, 1, '#d03030'); R(ctx, -8, -22 + oy, 2, 1, '#b02828');
    R(ctx, 1, -21 + oy, 3, 2, '#ffb020'); R(ctx, 1, -21 + oy, 1, 1, '#fff0a0'); R(ctx, 4, -21 + oy, 1, 2, '#3a2a1e');
    // arm and gun along the aim
    const fx = Math.abs(h.aimX), fy = h.aimY;
    const sx = 1, sy = -15 + oy;
    for (let i = 0; i < 5; i++) R(ctx, Math.round(sx + fx * i), Math.round(sy + fy * i), 2, 2, '#c05a24');
    const kick = h.shootT > 0.06 ? -1 : 0;
    const gun = { P: ['#2a2c30', 5], H: ['#3a3e44', 8], S: ['#2a4a7a', 7], R: ['#3a6a3a', 9], F: ['#8a4a1a', 8] }[h.weapon];
    for (let i = 4; i < 4 + gun[1]; i++) {
      const thick = h.weapon !== 'P' && i < 8 ? 3 : 2;
      R(ctx, Math.round(sx + fx * (i + kick)), Math.round(sy + fy * (i + kick)) - (thick > 2 ? 1 : 0), 2, thick, gun[0]);
    }
    if (h.weapon === 'F') R(ctx, -9, -15 + oy, 3, 5, '#e07a2a');
    R(ctx, Math.round(sx + fx * 4), Math.round(sy + fy * 4), 2, 2, '#e8b088');
    if (h.knife > 0) {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(6, -12 + oy, 9, -1.2 + (0.22 - h.knife) * 8, -0.2 + (0.22 - h.knife) * 8); ctx.stroke();
      R(ctx, 6, -13 + oy, 6, 1, '#e0e8f0');
    }
  });
}

function soldier(ctx, e) {
  const d = DEF[e.t];
  flashOn = e.flash > 0;
  at(ctx, e, e.face, () => {
    if (e.dying) { ctx.globalAlpha = Math.max(0, 1 - e.dying * 1.1); ctx.rotate(-Math.min(1.3, e.dying * 4)); }
    const f = Math.floor((e.walkT || 0) * 10) % 4;
    const sw = e.t === 'jet' ? [0, 2] : e.walkT ? [[-2, 2], [0, 0], [2, -2], [0, 0]][f] : [-1, 1];
    // legs (jet troopers dangle)
    R(ctx, sw[0] - 1, -8, 3, 5, '#4a5058'); R(ctx, sw[1] - 1, -8, 3, 5, '#5a6068');
    R(ctx, sw[0] - 1, -3, 4, 3, '#1e1e22'); R(ctx, sw[1] - 1, -3, 4, 3, '#26262a');
    // long teal coat with tails, brass belt
    R(ctx, -4, -15, 8, 9, '#2f7f78'); R(ctx, -4, -15, 2, 9, '#1f5a55'); R(ctx, -5, -8, 3, 3, '#2a706a');
    R(ctx, -4, -10, 8, 1, '#d4a640');
    if (e.t === 'grenadier') { R(ctx, -3, -15, 1, 5, '#e07a2a'); R(ctx, -2, -14, 1, 1, '#e07a2a'); R(ctx, 0, -12, 1, 1, '#e07a2a'); R(ctx, 3, -14, 2, 2, '#e07a2a'); }
    if (e.t === 'jet') {
      R(ctx, -8, -16, 4, 9, '#5a5e66'); R(ctx, -8, -16, 4, 1, '#8a8e96'); R(ctx, -8, -7, 2, 2, '#3a3e44'); R(ctx, -5, -7, 2, 2, '#3a3e44');
      const fl = Math.floor(S.t * 20) % 2;
      R(ctx, -8, -5, 2, 3 + fl, '#ffb030'); R(ctx, -5, -5, 2, 2 + (1 - fl), '#ff7020');
    }
    // brass dome helmet, gas mask with a red eye
    R(ctx, -3, -20, 7, 2, '#d4a640'); R(ctx, -2, -21, 5, 1, '#f0d070'); R(ctx, -4, -18, 9, 1, '#a07a28');
    R(ctx, -2, -17, 5, 3, '#3a3e44'); R(ctx, 1, -17, 2, 2, e.state === 'alert' || Math.floor(S.t * 4 + e.id) % 5 ? '#ff4030' : '#ffa090');
    R(ctx, 3, -15, 2, 1, '#2a2e34');
    // what they hold
    if (e.t === 'rifle' || e.t === 'jet') {
      R(ctx, -1, -12, 4, 2, '#6a4a2a'); R(ctx, 3, -12, 7, 2, '#2a2c30'); R(ctx, 2, -11, 2, 2, '#2f7f78');
    } else if (e.t === 'grenadier') {
      const up = (e.throwT || 0) > 0 || e.timer < 0.3;
      if (up) { R(ctx, 0, -20, 2, 6, '#2f7f78'); R(ctx, 0, -23, 3, 3, '#3a5a3a'); }
      else { R(ctx, 2, -12, 3, 2, '#2f7f78'); R(ctx, 4, -13, 3, 3, '#3a5a3a'); }
    } else if (e.t === 'shield') {
      if (e.state === 'fire') { R(ctx, 3, -12, 6, 2, '#2a2c30'); R(ctx, 4, -9, 4, 9, '#8a96a4'); }
      else {
        R(ctx, 5, -19, 4, 18, '#8a96a4'); R(ctx, 8, -19, 1, 18, '#5a6470'); R(ctx, 5, -19, 4, 1, '#c8d0da');
        R(ctx, 6, -16, 1, 1, '#d4a640'); R(ctx, 6, -10, 1, 1, '#d4a640'); R(ctx, 6, -4, 1, 1, '#d4a640'); R(ctx, 6, -14, 2, 2, '#3a3e44');
      }
    }
  });
  flashOn = false;
  if (e.state === 'alert' && !e.dying) text(ctx, '!', Math.round(e.x + e.w / 2 - cx0), Math.round(e.y - 7 - cy0), { size: 9, color: '#ffe060' });
}

function drawTurret(ctx, e) {
  flashOn = e.flash > 0;
  const x = Math.round(e.x - cx0), y = Math.round(e.y - cy0);
  R(ctx, x, y + 8, 16, 6, '#4a5058'); R(ctx, x, y + 8, 16, 1, '#7a828c'); R(ctx, x + 2, y + 10, 2, 2, '#d4a640'); R(ctx, x + 12, y + 10, 2, 2, '#d4a640');
  R(ctx, x + 3, y + 3, 10, 5, '#d4a640'); R(ctx, x + 4, y + 2, 8, 1, '#f0d070');
  const a = e.gunA ?? Math.PI;
  for (let i = 3; i < 12; i++) R(ctx, Math.round(x + 8 + Math.cos(a) * i) - 1, Math.round(y + 5 + Math.sin(a) * i) - 1, 2, 2, '#2a2c30');
  R(ctx, x + 6, y + 4, 4, 2, '#ff4030');
  flashOn = false;
}

function drawTank(ctx, e) {
  flashOn = e.flash > 0;
  at(ctx, e, e.face, () => {
    // treads and wheels
    R(ctx, -20, -8, 40, 8, '#2a2c30'); R(ctx, -20, -8, 40, 1, '#4a4e54');
    const tr = Math.floor(Math.abs(e.tread || 0)) % 4;
    for (let i = -18; i < 20; i += 4) R(ctx, i + tr % 4 - 2, -1, 2, 1, '#5a5e66');
    for (let i = -14; i <= 14; i += 7) { R(ctx, i - 2, -6, 5, 5, '#5a5e66'); R(ctx, i, -4, 1, 1, '#2a2c30'); }
    // hull, brass trim, turret and barrel
    R(ctx, -18, -15, 36, 7, '#2f7f78'); R(ctx, -18, -15, 36, 1, '#4aa098'); R(ctx, -18, -9, 36, 1, '#d4a640');
    R(ctx, -16, -13, 2, 2, '#d4a640'); R(ctx, 13, -13, 2, 2, '#d4a640');
    const rc = Math.round((e.recoil || 0) * 12);
    R(ctx, -9, -21, 16, 6, '#256a64'); R(ctx, -9, -21, 16, 1, '#4aa098'); R(ctx, -6, -23, 6, 2, '#d4a640');
    R(ctx, 7 - rc, -19, 14, 3, '#2a2c30'); R(ctx, 19 - rc, -20, 3, 5, '#3a3e44');
    R(ctx, -14, -18, 3, 3, '#3a3e44');
  });
  flashOn = false;
  if (Math.floor(S.t * 6 + e.id) % 6 === 0 && Math.random() < 0.3) V.puff(e.x + (e.face > 0 ? 4 : e.w - 4), e.y + 4, 2);
}

function drawMech(ctx, e) {
  const riding = S.hero.mech === e.id;
  flashOn = e.flash > 0;
  at(ctx, e, e.face, () => {
    const f = Math.floor((riding && e.vx ? S.t : 0) * 8) % 4;
    const st = [[-4, 3], [-1, 1], [3, -4], [1, -1]][f];
    // bird legs
    for (const [i, sx] of [[0, st[0]], [1, st[1]]]) {
      const c = i ? '#5a5048' : '#4a4038';
      R(ctx, sx - 2, -14, 4, 6, c); R(ctx, sx - 1, -8, 3, 6, c); R(ctx, sx - 4, -2, 8, 2, '#2a2420');
      R(ctx, sx - 1, -9, 3, 2, '#c8642a');
    }
    R(ctx, -7, -16, 14, 4, '#3a3430');
    // the cockpit pod, rusty orange with a glass bubble
    R(ctx, -10, -27, 20, 12, '#c8642a'); R(ctx, -10, -27, 20, 1, '#e88a4a'); R(ctx, -10, -16, 20, 1, '#8a4018');
    R(ctx, -8, -25, 2, 2, '#ffd060'); R(ctx, 6, -19, 2, 2, '#8a4018');
    R(ctx, -2, -26, 9, 7, riding ? '#7ac8f0' : '#4a7a98'); R(ctx, -1, -25, 3, 1, '#d8f4ff');
    if (riding) { R(ctx, 1, -23, 4, 4, '#e8b088'); R(ctx, 0, -25, 6, 2, '#d03030'); R(ctx, 3, -23, 2, 1, '#ffb020'); }
    // cannon on top
    R(ctx, -6, -30, 12, 3, '#3a3e44'); R(ctx, 6, -30, 6, 3, '#2a2c30');
    if (!riding && Math.floor(S.t * 2) % 2) text(ctx, 'Y', 0, -36, { size: 8, color: '#ffe060' });
  });
  // the arm gun turns freely
  const gx = Math.round(e.x + e.w / 2 - cx0), gy = Math.round(e.y + 10 - cy0);
  for (let i = 2; i < 14; i++) R(ctx, Math.round(gx + Math.cos(e.gunA) * i) - 1, Math.round(gy + Math.sin(e.gunA) * i) - 1, 3, 3, i < 6 ? '#5a5048' : '#2a2c30');
  flashOn = false;
  if (e.hp < 6 && Math.random() < 0.2) V.puff(e.x + e.w / 2, e.y + 4, 3);
}

function drawPrisoner(ctx, e) {
  at(ctx, e, e.face, () => {
    if (e.state === 'bound') {
      const wob = Math.floor(S.t * 3 + e.id) % 6 === 0 ? -1 : 0;
      R(ctx, -5, -4, 10, 4, '#5a4a3a');                         // legs folded
      R(ctx, -4, -11 + wob, 8, 7, '#e8e8e0'); R(ctx, -4, -9 + wob, 8, 1, '#c8a060'); R(ctx, -4, -7 + wob, 8, 1, '#c8a060');
      R(ctx, -2, -16 + wob, 6, 5, '#e8b088'); R(ctx, -2, -13 + wob, 6, 2, '#7a4a2a'); R(ctx, -3, -17 + wob, 7, 2, '#3050a0'); R(ctx, 3, -16 + wob, 2, 1, '#3050a0');
      if (Math.floor(S.t * 1.5 + e.id) % 3 === 0) text(ctx, 'HELP!', 0, -24, { size: 6.5, color: '#ffffff' });
    } else {
      const f = Math.floor((e.runT || 0) * 12) % 4, sw = e.state === 'run' ? [[-3, 3], [0, 0], [3, -3], [0, 0]][f] : [-1, 1];
      R(ctx, sw[0] - 1, -7, 3, 7, '#5a4a3a'); R(ctx, sw[1] - 1, -7, 3, 7, '#4a3a2a');
      R(ctx, -4, -14, 8, 7, '#e8e8e0');
      R(ctx, -2, -19, 6, 5, '#e8b088'); R(ctx, -2, -16, 6, 2, '#7a4a2a'); R(ctx, -3, -20, 7, 2, '#3050a0'); R(ctx, 3, -19, 2, 1, '#3050a0');
      if (e.state === 'salute') { R(ctx, 3, -21, 2, 7, '#e8e8e0'); R(ctx, 3, -22, 3, 2, '#e8b088'); }
      else R(ctx, 3, -13, 2, 5, '#e8e8e0');
    }
  });
}

function drawProp(ctx, e) {
  flashOn = e.flash > 0;
  const x = Math.round(e.x - cx0), y = Math.round(e.y - cy0);
  if (e.t === 'crate') {
    R(ctx, x, y, 14, 14, '#a0703a'); R(ctx, x, y, 14, 1, '#c8945a'); R(ctx, x, y + 13, 14, 1, '#5a3a1a');
    R(ctx, x, y, 1, 14, '#6e4a26'); R(ctx, x + 13, y, 1, 14, '#6e4a26');
    for (let i = 1; i < 13; i++) { R(ctx, x + i, y + i, 1, 1, '#6e4a26'); R(ctx, x + 13 - i, y + i, 1, 1, '#6e4a26'); }
  } else {
    R(ctx, x, y + 1, 12, 15, '#c83a2a'); R(ctx, x + 1, y, 10, 2, '#e05a46'); R(ctx, x, y + 6, 12, 3, '#ffd040');
    R(ctx, x + 2, y + 6, 2, 3, '#2a2c30'); R(ctx, x + 7, y + 6, 2, 3, '#2a2c30'); R(ctx, x + 9, y + 2, 2, 13, '#9a2a1e');
  }
  flashOn = false;
}

const PICK = { H: ['H', '#ff6a5a'], S: ['S', '#6ab4ff'], R: ['R', '#7ce07a'], F: ['F', '#ffa040'], G: ['◆', '#ffd060'], C: ['$', '#ffd060'] };
function drawPickup(ctx, e) {
  if (e.age > 16 && Math.floor(S.t * 10) % 2) return;
  const x = Math.round(e.x - cx0), y = Math.round(e.y - cy0) - (e.onGround ? Math.round(Math.abs(Math.sin(S.t * 4)) * 2) : 0);
  const [ch, col] = PICK[e.kind] || ['?', '#fff'];
  R(ctx, x, y, 12, 12, '#1a1e26'); R(ctx, x + 1, y + 1, 10, 10, col); R(ctx, x + 2, y + 2, 8, 8, '#1a1e26');
  text(ctx, ch, x + 6, y + 6.5, { size: 8, color: col, shadow: false });
}

// ---------------------------------------------------------------- bosses

function drawBoss(ctx, e) {
  flashOn = e.flash > 0.035;   // flicker, not solid white, under rapid fire
  const x = Math.round(e.x - cx0), y = Math.round(e.y - cy0);
  const hp = (i) => e.parts[i].hp;
  if (e.kind === 'dredger') {
    // treads
    R(ctx, x, y + 56, 104, 18, '#2a2c30'); R(ctx, x, y + 56, 104, 2, '#4a4e54');
    for (let i = 0; i < 7; i++) { R(ctx, x + 6 + i * 14, y + 61, 10, 10, '#5a5e66'); R(ctx, x + 10 + i * 14, y + 65, 2, 2, '#2a2c30'); }
    // hull with rust and brass
    R(ctx, x + 6, y + 30, 94, 27, '#2f7f78'); R(ctx, x + 6, y + 30, 94, 2, '#4aa098'); R(ctx, x + 6, y + 50, 94, 2, '#d4a640');
    for (let i = 0; i < 6; i++) R(ctx, x + 12 + i * 15, y + 36, 3, 3, '#d4a640');
    R(ctx, x + 14, y + 40, 20, 8, '#7a4a32'); R(ctx, x + 70, y + 38, 16, 9, '#7a4a32');
    // cabin and stack
    R(ctx, x + 46, y, 40, 32, '#256a64'); R(ctx, x + 46, y, 40, 2, '#4aa098');
    R(ctx, x + 50, y + 8, 30, 8, '#1a1e26'); R(ctx, x + 52, y + 10, 8, 4, '#ff4030'); R(ctx, x + 64, y + 10, 8, 4, '#ff4030');
    R(ctx, x + 88, y - 14, 8, 44, '#3a3e44'); R(ctx, x + 87, y - 16, 10, 3, '#d4a640');
    if (Math.random() < 0.3) V.puff(e.x + 92, e.y - 18, 4);
    // crane arm to the claw
    const c = e.claw, kx = Math.round(c.x - cx0), ky = Math.round(c.y - cy0);
    const bx = x + 50, by = y + 6;
    ctx.strokeStyle = flashOn ? '#fff' : '#d4a640'; ctx.lineWidth = 4;
    const mx = (bx + kx) / 2, my = Math.min(by, ky) - 30;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(mx, my); ctx.lineTo(kx, ky - 8); ctx.stroke();
    ctx.strokeStyle = '#3a3e44'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(mx, my); ctx.lineTo(kx, ky - 8); ctx.stroke();
    R(ctx, mx - 3, my - 3, 6, 6, '#3a3e44');
    R(ctx, kx - 10, ky - 10, 20, 8, '#4a5058'); R(ctx, kx - 10, ky - 2, 4, 14, '#5a6470'); R(ctx, kx + 6, ky - 2, 4, 14, '#5a6470');
    R(ctx, kx - 8, ky + 10, 3, 4, '#c8d0da'); R(ctx, kx + 5, ky + 10, 3, 4, '#c8d0da');
    if (c.state === 'aim') {
      const gy = Math.round(e.y + e.h - cy0);
      if (Math.floor(S.t * 12) % 2) { R(ctx, Math.round(c.tx - cx0) - 12, gy - 2, 24, 2, '#ff3030'); text(ctx, '▼', Math.round(c.tx - cx0), gy - 12, { size: 9, color: '#ff4040' }); }
    }
  } else if (e.kind === 'skyhook') {
    // twin rotor nacelles
    for (const nx of [8, 82]) {
      R(ctx, x + nx, y - 4, 22, 8, '#3a3e44'); R(ctx, x + nx + 9, y - 8, 4, 4, '#2a2c30');
      const bl = Math.floor(S.t * 30) % 2;
      R(ctx, x + nx - 10 + bl * 4, y - 10, 42 - bl * 8, 2, '#c8d0da80');
    }
    // hull
    R(ctx, x, y + 6, 112, 24, '#2f7f78'); R(ctx, x + 4, y + 4, 104, 2, '#4aa098'); R(ctx, x, y + 28, 112, 2, '#1f5a55');
    for (let i = 0; i < 7; i++) R(ctx, x + 8 + i * 15, y + 8, 2, 20, '#d4a640');
    R(ctx, x - 6, y + 12, 8, 12, '#256a64'); R(ctx, x - 10, y + 15, 6, 6, '#ff4030');
    R(ctx, x + 108, y + 10, 10, 6, '#256a64'); R(ctx, x + 116, y + 4, 4, 16, '#256a64');
    // gondola with a gun and the bomb bay
    R(ctx, x + 40, y + 30, 34, 9, '#3a3e44'); R(ctx, x + 44, y + 32, 6, 4, '#ff4030'); R(ctx, x + 60, y + 33, 10, 2, '#1a1e26');
    R(ctx, x + 36, y + 38, 6, 3, '#2a2c30');
    if (e.bombs > 0) R(ctx, x + 50, y + 37, 14, 3, '#ffb030');
  } else {
    // overseer: two legs, a torso, shoulder pods, and a core hanging between the legs
    const st = e.stomp > 0 ? Math.round(e.stomp * 10) : 0;
    for (const [i, l] of e.legs.entries()) {
      const lift = i === 0 ? st : 0;
      R(ctx, x + l.dx, y + l.dy - lift, l.w, l.h - 6, '#4a4038'); R(ctx, x + l.dx + 2, y + l.dy + 4 - lift, l.w - 4, 3, '#d4a640');
      R(ctx, x + l.dx - 5, y + l.dy + l.h - 6 - lift, l.w + 10, 6, '#2a2420'); R(ctx, x + l.dx - 5, y + l.dy + l.h - 6 - lift, l.w + 10, 1, '#5a5048');
    }
    R(ctx, x + 6, y + 20, 108, 44, '#6e6458'); R(ctx, x + 6, y + 20, 108, 2, '#a49a84'); R(ctx, x + 6, y + 60, 108, 4, '#463e36');
    for (let i = 0; i < 9; i++) R(ctx, x + 10 + i * 12, y + 24, 2, 2, '#d4a640');
    R(ctx, x + 40, y + 6, 40, 16, '#8a7a5a'); R(ctx, x + 46, y + 10, 28, 5, '#1a1e26'); R(ctx, x + 50 + Math.round(Math.sin(S.t * 2) * 8), y + 11, 6, 3, '#ff4030');
    R(ctx, x + 56, y + 64, 8, 4, '#463e36');
    e.parts.forEach((p) => {
      const px = x + p.dx, py = y + p.dy;
      if (p.pod) {
        if (p.hp > 0) {
          R(ctx, px, py, p.w, p.h, '#2f7f78'); R(ctx, px, py, p.w, 2, '#4aa098'); R(ctx, px + 2, py + p.h - 3, p.w - 4, 2, '#d4a640');
          R(ctx, px - 12, py + 5, 14, 4, '#2a2c30'); R(ctx, px - 12, py + 12, 14, 4, '#2a2c30');
        } else { R(ctx, px + 4, py + 8, p.w - 8, p.h - 8, '#2a2420'); if (Math.random() < 0.3) V.flame(e.x + p.dx + 15, e.y + p.dy + 8); }
      } else if (p.core) {
        const open = !e.parts.some((q) => q.pod && q.hp > 0);
        R(ctx, px, py, p.w, p.h, '#3a3430'); R(ctx, px, py, p.w, 2, '#5a5048');
        if (open && p.hp > 0) {
          const pulse = Math.floor(S.t * 6) % 2;
          R(ctx, px + 4, py + 4, p.w - 8, p.h - 8, pulse ? '#ff4030' : '#ff8a50'); R(ctx, px + 12, py + 12, p.w - 24, p.h - 24, '#fff0c0');
        } else if (p.hp > 0) { for (let j = 0; j < 4; j++) R(ctx, px + 2, py + 3 + j * 8, p.w - 4, 6, '#8a8e96'); }
      }
    });
  }
  flashOn = false;
}

// ---------------------------------------------------------------- shots

function drawShots(ctx) {
  for (const s of S.shots) {
    const x = Math.round(s.x - cx0), y = Math.round(s.y - cy0);
    switch (s.kind) {
      case 'bullet': R(ctx, x - 2, y - 1, 4, 2, '#fff6c0'); break;
      case 'hbullet': { const a = Math.atan2(s.vy, s.vx); R(ctx, Math.round(x - Math.cos(a) * 3) - 1, Math.round(y - Math.sin(a) * 3) - 1, 2, 2, '#ff9a30'); R(ctx, x - 1, y - 1, 3, 2, '#ffe080'); break; }
      case 'pellet': R(ctx, x - 1, y - 1, 3, 3, '#bfe0ff'); break;
      case 'rocket': { const a = Math.atan2(s.vy, s.vx); R(ctx, x - 3, y - 1, 6, 3, '#4a8a3a'); R(ctx, Math.round(x - Math.cos(a) * 5) - 1, Math.round(y - Math.sin(a) * 5) - 1, 3, 3, Math.floor(S.t * 30) % 2 ? '#ffd040' : '#ff7020'); break; }
      case 'flame': ctx.fillStyle = s.life > 0.25 ? '#fff0a0' : s.life > 0.12 ? '#ffa030' : '#e0461c'; ctx.beginPath(); ctx.arc(x, y, s.r, 0, 7); ctx.fill(); break;
      case 'grenade': case 'egrenade': R(ctx, x - 2, y - 2, 4, 4, s.kind === 'grenade' ? '#3a5a3a' : '#2f7f78'); if (Math.floor(S.t * 10) % 2) R(ctx, x - 1, y - 3, 2, 1, '#ff4030'); break;
      case 'ebullet': R(ctx, x - 2, y - 2, 4, 4, '#ff6a3a'); R(ctx, x - 1, y - 1, 2, 2, Math.floor(S.t * 20) % 2 ? '#fff0c0' : '#ffd060'); break;
      case 'shell': case 'cannon': R(ctx, x - 3, y - 2, 6, 4, s.kind === 'cannon' ? '#ffd060' : '#3a3e44'); R(ctx, x - 2, y - 1, 3, 2, '#ffb030'); break;
      case 'mortar': case 'bomb': R(ctx, x - 2, y - 2, 5, 5, '#1a1e26'); if (Math.floor(S.t * 12) % 2) R(ctx, x, y - 3, 1, 1, '#ff4030'); break;
      case 'wave': R(ctx, x - 5, y - 4, 10, 8, '#e8d8a0'); R(ctx, x - 3, y - 7, 6, 3, '#fff6d0'); R(ctx, x - 7, y, 14, 4, '#a08a60'); break;
    }
  }
}

// ---------------------------------------------------------------- the frame

export function drawWorld(ctx, k) {
  cx0 = Math.round(S.cam.x); cy0 = Math.round(S.cam.y);
  drawBackdrop(ctx);
  drawTiles(ctx);
  // back to front: props, friends, walkers, enemies, bosses, hero, shots, effects
  const order = { crate: 0, barrel: 0, pris: 1, pickup: 1, mech: 2, turret: 2, tank: 3, boss: 4 };
  const ents = [...S.ents].sort((a, b) => (order[a.t] ?? 3) - (order[b.t] ?? 3));
  for (const e of ents) {
    if (e.x > cx0 + W + 60 || e.x + e.w < cx0 - 60) continue;
    if (e.t === 'boss') drawBoss(ctx, e);
    else if (DEF[e.t]?.soldier) soldier(ctx, e);
    else if (e.t === 'turret') drawTurret(ctx, e);
    else if (e.t === 'tank') drawTank(ctx, e);
    else if (e.t === 'mech') drawMech(ctx, e);
    else if (e.t === 'pris') drawPrisoner(ctx, e);
    else if (e.t === 'pickup') drawPickup(ctx, e);
    else drawProp(ctx, e);
  }
  drawHero(ctx);
  drawShots(ctx);
  V.draw(ctx, cx0, cy0);
  if (V.flash > 0) { ctx.globalAlpha = Math.min(0.7, V.flash); ctx.fillStyle = '#fff8e0'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
}

export function drawHUD(ctx, k) {
  const h = S.hero, y = 49;
  text(ctx, String(S.score).padStart(7, '0'), 8, y, { size: 9, align: 'left', color: '#ffe08a' });
  // lives: little bandana heads
  for (let i = 0; i < Math.min(S.lives, 6); i++) {
    const x = 8 + i * 9;
    R(ctx, x, y + 6, 6, 5, '#e8b088'); R(ctx, x - 1, y + 5, 8, 2, '#d03030'); R(ctx, x + 3, y + 7, 2, 1, '#ffb020');
  }
  const m = h.mech ? getEnt(h.mech) : null;
  if (m) {
    text(ctx, `STRIDER  CANNON ${m.shells}`, 312, y, { size: 8, align: 'right', color: '#ffb060' });
    R(ctx, 262, y + 6, 50, 4, '#2a2c30'); R(ctx, 262, y + 6, Math.round(50 * Math.max(0, m.hp) / 14), 4, m.hp > 5 ? '#7ce07a' : '#ff5a4a');
  } else {
    const wp = WEAPONS[h.weapon];
    text(ctx, h.weapon === 'P' ? wp.name : `${wp.name} ${h.ammo}`, 312, y, { size: 8, align: 'right', color: wp.color });
    text(ctx, `◆ ${h.grenades}`, 312, y + 10, { size: 8, align: 'right', color: '#ffd060' });
    if (h.spare && h.weapon === 'P') text(ctx, `Y: ${WEAPONS[h.spare.w].name}`, 270, y + 10, { size: 7, align: 'right', color: '#8a93a8' });
  }
  // boss health
  const boss = S.bossId ? getEnt(S.bossId) : null;
  if (boss && boss.state !== 'dead') {
    const f = boss.parts.reduce((a, p) => a + Math.max(0, p.hp), 0) / boss.hpMax;
    R(ctx, 100, y - 3, 120, 7, '#00000090'); R(ctx, 101, y - 2, Math.round(118 * f), 5, '#ff4a3a');
    text(ctx, { dredger: 'THE DREDGER', skyhook: 'SKYHOOK', overseer: 'OVERSEER ENGINE' }[boss.kind], 160, y + 10, { size: 7, color: '#ffb0a0' });
  }
  // mission banner
  if (S.phase === 'play' && S.phaseT < 2.6) {
    const a = Math.min(1, (2.6 - S.phaseT) * 2);
    ctx.globalAlpha = a;
    text(ctx, `MISSION ${S.level + 1}`, 160, 100, { size: 18, color: '#ffe08a' });
    text(ctx, L.name.toUpperCase(), 160, 120, { size: 11, color: '#f0f2f6' });
    if (S.phaseT > 1.4) text(ctx, 'GO!', 160, 145, { size: 16, color: '#7ce07a' });
    ctx.globalAlpha = 1;
  }
}

export function drawTitle(ctx, k, best) {
  // backdrop: the shore, drifting
  ctx.fillStyle = '#10141c'; ctx.fillRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1a2a44'); g.addColorStop(0.6, '#c8603a'); g.addColorStop(1, '#3a2018');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffd080'; ctx.beginPath(); ctx.arc(160, 150, 30, 0, 7); ctx.fill();
  ctx.fillStyle = '#2a1a1a';
  for (let i = 0; i < 12; i++) { const x = ((i * 47 - k.time * 12) % 380 + 380) % 380 - 30; ctx.fillRect(x, 150 - hash(i) * 30, 14 + hash(i * 3) * 20, 80); }
  ctx.fillRect(0, 170, W, 60);
  // the name in chunky riveted letters
  ctx.save();
  ctx.font = `900 40px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1a0e08'; ctx.fillText('RIVET RAID', 163, 95);
  const lg = ctx.createLinearGradient(0, 78, 0, 112);
  lg.addColorStop(0, '#fff0c0'); lg.addColorStop(0.45, '#e0a040'); lg.addColorStop(0.5, '#a0602a'); lg.addColorStop(1, '#e08a3a');
  ctx.fillStyle = lg; ctx.fillText('RIVET RAID', 160, 92);
  ctx.restore();
  for (let i = 0; i < 9; i++) { ctx.fillStyle = '#5a3018'; ctx.fillRect(60 + i * 25, 112, 3, 3); }
  text(ctx, 'Free the captives. Scrap the Brass Dominion.', 160, 126, { size: 8, color: '#f0e0c8', weight: 700 });
  if (k.ui.blink()) text(ctx, 'PRESS A OR TAP TO START', 160, 160, { size: 10, color: '#ffe08a' });
  text(ctx, `BEST ${best}`, 160, 182, { size: 8, color: '#c8b8a0' });
  text(ctx, 'A jump · B fire · X grenade · Y swap gun / ride', 160, 206, { size: 7, color: '#c8b8a0', weight: 700 });
}

export function drawOverlay(ctx, k, { title, color = '#ffe08a', lines = [] }) {
  ctx.fillStyle = '#000000a8'; ctx.fillRect(0, 58, W, H - 58);
  text(ctx, title, 160, 100, { size: 20, color });
  lines.forEach(([s, c = '#d8dce6', blink = false], i) => { if (!blink || k.ui.blink()) text(ctx, s, 160, 126 + i * 15, { size: 9, color: c }); });
}
