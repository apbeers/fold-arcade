// Rivet Raid: everything you see. Pixel art drawn in code: Rook (the hero, in a rust
// flight jacket, red bandana and amber goggles), the Brass Dominion's Cogtroopers (teal
// coats, brass dome helmets, red-eyed masks), their machines, the Strider walker, the
// three bosses, and parallax backdrops for each mission.

import { S, L, W, H, DEF, WEAPONS, getEnt, heroes } from './sim.js';
import { TILE, T } from './levels.js';
import { V } from './vfx.js';
import { drawBackdrop, drawDeco, drawTiles } from './scenery.js';
import { spr, outlined, ROOK, WREN, ROOK_HEAD, ROOK_BODY, ROOK_LEGS, COG, COG_HEAD, COG_BODY, COG_LEGS, POW, POW_HEAD, POW_BODY } from './sprites.js';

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

// ---------------------------------------------------------------- characters

// Characters are drawn through outlined(): origin at an entity's bottom-centre, facing
// right (mirrored for left), into a game-resolution scratch canvas with one dark outline.
function sx(e) { return e.x + e.w / 2 - cx0; }
function sy(e) { return e.y + e.h - cy0; }
function at(ctx, e, face, fn) {   // a plain transform, no outline (shadows, labels)
  ctx.save();
  ctx.translate(Math.round(e.x + e.w / 2 - cx0), Math.round(e.y + e.h - cy0));
  if (face < 0) ctx.scale(-1, 1);
  fn();
  ctx.restore();
}
function shadow(ctx, e, w) {
  ctx.fillStyle = '#00000038';
  ctx.fillRect(Math.round(sx(e) - w / 2), Math.round(sy(e)), w, 2);
  ctx.fillRect(Math.round(sx(e) - w / 2 + 2), Math.round(sy(e)) + 2, w - 4, 1);
}
const put = (g, img, x, y) => g.drawImage(img, x, y);
const GM = { l: '#8a929e', g: '#3a3e46', G: '#22252a', w: '#7a4a24', W: '#4e2e14', b: '#3a5a9a', B: '#24386a', v: '#4a7a3a', V: '#2e5224', o: '#e07a2a', O: '#9a4a14', y: '#ffd040' };
const GUNS = {
  P: { rows: ['lllll..', 'ggggggG', 'gGW....', '.GW....'], gx: -1, gy: -1 },
  H: { rows: ['...llllllll...', '.gggggggggggll', 'wwgGGggggGGGGG', 'WW.gg.lg......', 'W...G.........'], gx: -3, gy: -2 },
  S: { rows: ['..lllllllll..', 'wwbbbbbbbbbbB', 'WwgGbBBBBBBB.', 'W..gG........'], gx: -3, gy: -1 },
  R: { rows: ['..vvvvvvvvvvvv', 'gVvvvvvvvvvvvVy', 'gVVVVVVVVVVVVVy', '...gG...gG....'], gx: -4, gy: -2 },
  F: { rows: ['....llllll...', '.oooggggggggl', 'OooogGGGGGGy.', 'O..gG........'], gx: -4, gy: -1 },
};
function gunImg(w) { return spr('gun' + w, GUNS[w].rows, GM); }

// Player 1 is Rook; player 2 (two phones) is Wren, in her own colours.
const PALS = [{ pal: ROOK, key: 'r', tag: '#ff8a6a' }, { pal: WREN, key: 'w', tag: '#8ab8ff' }];
const palOf = (h) => PALS[h === S.hero2 ? 1 : 0];

function drawHeroes(ctx) {
  const hs = heroes();
  for (const h of hs) drawHero(ctx, h);
  // two players: a little P1 / P2 tag over each, so you can find yourself
  if (hs.length > 1) hs.forEach((h, i) => {
    if (h.out || (h.dead && h.dead > 0.6)) return;
    const b = h.mech ? getEnt(h.mech) || h : h;
    text(ctx, `P${i + 1}`, Math.round(sx(b)), Math.round(b.y - cy0 - 13), { size: 7, color: PALS[i].tag });
  });
}

function drawHero(ctx, h) {
  if (h.mech || h.out) return;
  const { pal: ROOK, key } = palOf(h);
  if (h.inv > 0 && !h.dead && Math.floor(S.t * 16) % 2) return;
  const crouch = h.crouch && !h.dead;
  const air = !h.onGround && !h.dead;
  const f = Math.floor(h.run * 12) % 4;
  const legs = crouch ? 'crouch' : air ? 'jump' : h.vx ? ['run0', 'run1', 'run2', 'run1'][f] : 'stand';
  const bob = !crouch && !air && h.vx && f % 2 === 1 ? -1 : 0;
  if (!air) shadow(ctx, h, 14);
  outlined(ctx, sx(h), sy(h), h.face, [-16, -40, 22, 2], (g) => {
    const L = ROOK_LEGS[legs];
    const ly = -L.length, by = (crouch ? -12 : -16) + bob, hy = by - 12;
    put(g, spr(key + 'l.' + legs, L, ROOK), -5, ly);
    if (h.weapon === 'F') { g.fillStyle = '#9a4a14'; g.fillRect(-9, by, 4, 7); g.fillStyle = '#e07a2a'; g.fillRect(-9, by, 3, 6); g.fillStyle = '#ffd040'; g.fillRect(-8, by + 1, 1, 2); }
    put(g, spr(key + 'b', ROOK_BODY, ROOK), -5, by);
    // the bandana's tail streams behind
    const tail = Math.floor(S.t * 10) % 2;
    g.fillStyle = ROOK.r; g.fillRect(-8, hy + 4 + tail, 3, 2); g.fillStyle = ROOK.R; g.fillRect(-10, hy + 5 - tail, 2, 2);
    put(g, spr(key + 'h', ROOK_HEAD, ROOK), -6, hy);
    // arm and gun along the aim
    const ax = Math.abs(h.aimX), ay = h.aimY, ang = Math.atan2(ay, ax);
    const shx = 0, shy = by + 3, kick = h.shootT > 0.06 ? -1 : 0;
    g.save(); g.translate(shx, shy); g.rotate(ang);
    g.fillStyle = ROOK.O; g.fillRect(0, -1, 5, 3); g.fillStyle = ROOK.o; g.fillRect(0, -1, 5, 2); g.fillStyle = ROOK.p; g.fillRect(1, -1, 3, 1);
    const gd = GUNS[h.weapon];
    put(g, gunImg(h.weapon), 5 + gd.gx + kick, gd.gy);
    g.fillStyle = ROOK.s; g.fillRect(5 + kick, -1, 2, 2); g.fillStyle = ROOK.S; g.fillRect(5 + kick, 1, 2, 1);
    g.restore();
    if (h.dead) { /* drawn rotated by the caller */ }
  }, { rot: h.dead ? -Math.min(1.4, h.dead * 3) : 0 });
  if (h.knife > 0) at(ctx, h, h.face, () => {
    const oy = crouch ? 6 : 0;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(6, -13 + oy, 10, -1.2 + (0.22 - h.knife) * 8, -0.2 + (0.22 - h.knife) * 8); ctx.stroke();
    R(ctx, 6, -14 + oy, 7, 1, '#e0e8f0');
  });
}

const rifle = () => spr('crifle', ['.lllllll..', 'wwggggggGG', 'WW.gG.....'], GM);
function soldier(ctx, e) {
  const d = DEF[e.t];
  const f = Math.floor((e.walkT || 0) * 10) % 4;
  const legs = e.t === 'jet' ? 'dangle' : e.walkT ? ['walk0', 'walk1', 'walk0', 'walk1'][f] : 'stand';
  const flip = e.walkT && f >= 2;
  if (e.t !== 'jet' && !e.dying) shadow(ctx, e, 12);
  outlined(ctx, sx(e), sy(e), e.face, [-18, -34, 18, 2], (g) => {
    const L = COG_LEGS[legs];
    if (flip) { g.save(); g.scale(-1, 1); put(g, spr('cl.' + legs, L, COG), -5, -L.length); g.restore(); }
    else put(g, spr('cl.' + legs, L, COG), -5, -L.length);
    const by = -13, hy = -23;
    if (e.t === 'jet') {
      g.fillStyle = '#4a4e56'; g.fillRect(-9, by - 1, 5, 10); g.fillStyle = '#7a808a'; g.fillRect(-9, by - 1, 5, 1); g.fillRect(-9, by - 1, 1, 9);
      g.fillStyle = '#2a2c30'; g.fillRect(-9, by + 9, 2, 2); g.fillRect(-6, by + 9, 2, 2);
      const fl = Math.floor(S.t * 20) % 2;
      g.fillStyle = '#ffb030'; g.fillRect(-9, by + 11, 2, 3 + fl); g.fillStyle = '#ff7020'; g.fillRect(-6, by + 11, 2, 2 + (1 - fl));
      g.fillStyle = '#fff0a0'; g.fillRect(-9, by + 11, 1, 1); g.fillRect(-6, by + 11, 1, 1);
    }
    put(g, spr('cb', COG_BODY, COG), -5, by);
    if (e.t === 'grenadier') { g.fillStyle = '#5a3e12'; for (let i = 0; i < 4; i++) g.fillRect(-3 + i * 2, by + 1 + i, 2, 1); g.fillStyle = '#3a5a3a'; g.fillRect(-4, by + 5, 2, 2); g.fillRect(2, by + 2, 2, 2); }
    put(g, spr('ch', COG_HEAD, COG), -5, hy);
    if (e.state === 'alert' || Math.floor(S.t * 4 + e.id) % 5) { g.fillStyle = '#ff6a50'; g.fillRect(3, hy + 6, 1, 1); }
    // what they hold
    if (e.t === 'rifle' || e.t === 'jet') {
      put(g, rifle(), -1, by + 3); g.fillStyle = COG.T; g.fillRect(0, by + 3, 3, 3); g.fillStyle = COG.s; g.fillRect(2, by + 4, 2, 2);
    } else if (e.t === 'grenadier') {
      const up = (e.throwT || 0) > 0 || e.timer < 0.3;
      g.fillStyle = COG.T;
      if (up) { g.fillRect(0, by - 6, 3, 8); g.fillStyle = '#3a5a3a'; g.fillRect(-1, by - 10, 4, 4); g.fillStyle = '#6a8a5a'; g.fillRect(0, by - 10, 1, 1); }
      else { g.fillRect(1, by + 3, 4, 3); g.fillStyle = '#3a5a3a'; g.fillRect(4, by + 2, 4, 4); g.fillStyle = '#6a8a5a'; g.fillRect(5, by + 2, 1, 1); }
    } else if (e.t === 'shield') {
      if (e.state === 'fire') {
        put(g, rifle(), -1, by + 3);
        g.fillStyle = '#8a96a4'; g.fillRect(3, by + 7, 5, 12); g.fillStyle = '#5a6470'; g.fillRect(7, by + 7, 1, 12);
      } else {
        g.fillStyle = '#5a6470'; g.fillRect(5, -22, 6, 22);
        g.fillStyle = '#9aa6b4'; g.fillRect(5, -22, 5, 21); g.fillStyle = '#c8d2de'; g.fillRect(5, -22, 5, 1); g.fillRect(5, -22, 1, 21);
        g.fillStyle = '#d4a640'; for (const yy of [-19, -11, -4]) { g.fillRect(7, yy, 1, 1); }
        g.fillStyle = '#2e3238'; g.fillRect(6, -16, 3, 2);
      }
    }
  }, { flash: e.flash > 0, alpha: e.dying ? Math.max(0, 1 - e.dying * 1.1) : 1, rot: e.dying ? -Math.min(1.3, e.dying * 4) : 0 });
  if (e.state === 'alert' && !e.dying) text(ctx, '!', Math.round(sx(e)), Math.round(e.y - 12 - cy0), { size: 10, color: '#ffe060' });
}

function drawTurret(ctx, e) {
  outlined(ctx, sx(e), sy(e), 1, [-16, -22, 16, 2], (g) => {
    g.translate(-8, -14);
    const x = 0, y = 0;
    R(g, x - 2, y + 8, 20, 6, '#4a5058'); R(g, x - 2, y + 8, 20, 1, '#8a929c'); R(g, x - 2, y + 13, 20, 1, '#2a2e34');
    R(g, x, y + 10, 2, 2, '#d4a640'); R(g, x + 14, y + 10, 2, 2, '#d4a640'); R(g, x + 7, y + 10, 2, 2, '#d4a640');
    R(g, x + 2, y + 2, 12, 6, '#b8903a'); R(g, x + 3, y + 2, 10, 1, '#f0d070'); R(g, x + 2, y + 7, 12, 1, '#7a5a20'); R(g, x + 3, y + 1, 10, 1, '#d4a640');
    const a = e.gunA ?? Math.PI;
    for (let i = 3; i < 13; i++) { R(g, Math.round(x + 8 + Math.cos(a) * i) - 1, Math.round(y + 5 + Math.sin(a) * i) - 1, 3, 3, '#2a2c30'); R(g, Math.round(x + 8 + Math.cos(a) * i) - 1, Math.round(y + 5 + Math.sin(a) * i) - 1, 2, 1, '#5a5e66'); }
    R(g, x + 6, y + 4, 4, 2, '#ff4030'); R(g, x + 7, y + 4, 1, 1, '#ffc0a0');
  }, { flash: e.flash > 0 });
}

function drawTank(ctx, e) {
  outlined(ctx, sx(e), sy(e), e.face, [-30, -34, 30, 2], (g) => {
    // treads and wheels
    R(g, -20, -8, 40, 8, '#2a2c30'); R(g, -20, -8, 40, 1, '#4a4e54');
    const tr = Math.floor(Math.abs(e.tread || 0)) % 4;
    for (let i = -18; i < 20; i += 4) R(g, i + tr % 4 - 2, -1, 2, 1, '#5a5e66');
    for (let i = -14; i <= 14; i += 7) { R(g, i - 2, -6, 5, 5, '#5a5e66'); R(g, i, -4, 1, 1, '#2a2c30'); }
    // hull, brass trim, turret and barrel
    R(g, -18, -15, 36, 7, '#2f7f78'); R(g, -18, -15, 36, 1, '#4aa098'); R(g, -18, -9, 36, 1, '#d4a640');
    R(g, -16, -13, 2, 2, '#d4a640'); R(g, 13, -13, 2, 2, '#d4a640');
    const rc = Math.round((e.recoil || 0) * 12);
    R(g, -9, -21, 16, 6, '#256a64'); R(g, -9, -21, 16, 1, '#4aa098'); R(g, -6, -23, 6, 2, '#d4a640');
    R(g, 7 - rc, -19, 14, 3, '#2a2c30'); R(g, 19 - rc, -20, 3, 5, '#3a3e44');
    R(g, -14, -18, 3, 3, '#3a3e44'); R(g, -18, -12, 36, 1, '#1f5a55'); R(g, -9, -16, 16, 1, '#1a524c'); for (let i = -12; i < 14; i += 6) R(g, i, -13, 3, 1, '#5cc4b6');
  }, { flash: e.flash > 0 });
  if (Math.floor(S.t * 6 + e.id) % 6 === 0 && Math.random() < 0.3) V.puff(e.x + (e.face > 0 ? 4 : e.w - 4), e.y + 4, 2);
}

function drawMech(ctx, e) {
  const rider = heroes().find((h) => h.mech === e.id), riding = !!rider;
  const rp = rider ? palOf(rider).pal : ROOK;
  outlined(ctx, sx(e), sy(e), e.face, [-20, -42, 20, 2], (g) => {
    const f = Math.floor((riding && e.vx ? S.t : 0) * 8) % 4;
    const st = [[-4, 3], [-1, 1], [3, -4], [1, -1]][f];
    // bird legs
    for (const [i, sx] of [[0, st[0]], [1, st[1]]]) {
      const c = i ? '#5a5048' : '#4a4038';
      R(g, sx - 2, -14, 4, 6, c); R(g, sx - 1, -8, 3, 6, c); R(g, sx - 4, -2, 8, 2, '#2a2420');
      R(g, sx - 1, -9, 3, 2, '#c8642a');
    }
    R(g, -7, -16, 14, 4, '#3a3430');
    // the cockpit pod, rusty orange with a glass bubble
    R(g, -10, -27, 20, 12, '#c8642a'); R(g, -10, -27, 20, 1, '#e88a4a'); R(g, -10, -16, 20, 1, '#8a4018');
    R(g, -8, -25, 2, 2, '#ffd060'); R(g, 6, -19, 2, 2, '#8a4018');
    R(g, -2, -26, 9, 7, riding ? '#7ac8f0' : '#4a7a98'); R(g, -1, -25, 3, 1, '#d8f4ff');
    if (riding) { R(g, 1, -23, 4, 4, rp.s); R(g, 0, -25, 6, 2, rp.r); R(g, 3, -23, 2, 1, rp.g); }
    // cannon on top
    R(g, -6, -30, 12, 3, '#3a3e44'); R(g, 6, -30, 6, 3, '#2a2c30');
      }, { flash: e.flash > 0 });
  if (!riding && Math.floor(S.t * 2) % 2) text(ctx, 'Y', Math.round(sx(e)), Math.round(sy(e) - 40), { size: 8, color: '#ffe060' });
  // the arm gun turns freely
  const gx = Math.round(e.x + e.w / 2 - cx0), gy = Math.round(e.y + 10 - cy0);
  for (let i = 2; i < 14; i++) R(ctx, Math.round(gx + Math.cos(e.gunA) * i) - 1, Math.round(gy + Math.sin(e.gunA) * i) - 1, 3, 3, i < 6 ? '#5a5048' : '#2a2c30');
  if (e.hp < 6 && Math.random() < 0.2) V.puff(e.x + e.w / 2, e.y + 4, 3);
}

function drawPrisoner(ctx, e) {
  const bound = e.state === 'bound';
  if (!bound || true) shadow(ctx, e, 14);
  outlined(ctx, sx(e), sy(e), e.face, [-14, -30, 14, 2], (g) => {
    if (bound) {
      const wob = Math.floor(S.t * 3 + e.id) % 6 === 0 ? -1 : 0;
      g.fillStyle = POW.N; g.fillRect(-6, -4, 12, 4); g.fillStyle = POW.n; g.fillRect(-6, -4, 11, 3);
      g.fillStyle = POW.f; g.fillRect(4, -2, 3, 2);
      put(g, spr('pb', POW_BODY, POW), -4, -9 + wob);
      g.fillStyle = POW.r; g.fillRect(-4, -7 + wob, 9, 1); g.fillRect(-4, -5 + wob, 9, 1); g.fillStyle = POW.R; g.fillRect(-5, -6 + wob, 2, 3);
      put(g, spr('ph', POW_HEAD, POW), -5, -17 + wob);
    } else {
      const fr = Math.floor((e.runT || 0) * 12) % 4, run = e.state === 'run';
      const sw = run ? [[-3, 3], [0, 0], [3, -3], [0, 0]][fr] : [-1, 1];
      for (const [i, x] of [[0, sw[0]], [1, sw[1]]]) { g.fillStyle = i ? POW.n : POW.N; g.fillRect(x - 1, -7, 3, 6); g.fillStyle = POW.f; g.fillRect(x - 1, -2, 4, 2); }
      put(g, spr('pb', POW_BODY, POW), -4, -12);
      put(g, spr('ph', POW_HEAD, POW), -5, -20);
      g.fillStyle = POW.w;
      if (e.state === 'salute') { g.fillRect(3, -24, 2, 9); g.fillStyle = POW.s; g.fillRect(3, -25, 3, 2); }
      else { g.fillRect(3, -11, 2, 5); g.fillStyle = POW.s; g.fillRect(3, -6, 2, 2); }
    }
  });
  if (bound && Math.floor(S.t * 1.5 + e.id) % 3 === 0) text(ctx, 'HELP!', Math.round(sx(e)), Math.round(e.y - 10 - cy0), { size: 7, color: '#ffffff' });
}

function drawProp(ctx, e) {
  outlined(ctx, sx(e), sy(e), 1, [-10, -20, 10, 2], (g) => {
    if (e.t === 'crate') {
      g.translate(-7, -14);
      R(g, 0, 0, 14, 14, '#a0703a'); R(g, 0, 0, 14, 1, '#d8a868'); R(g, 0, 13, 14, 1, '#5a3a1a');
      R(g, 0, 0, 2, 14, '#6e4a26'); R(g, 12, 0, 2, 14, '#6e4a26'); R(g, 0, 0, 14, 2, '#6e4a26'); R(g, 0, 12, 14, 2, '#6e4a26');
      R(g, 0, 0, 14, 1, '#c8945a');
      for (let i = 2; i < 12; i++) { R(g, i, i, 2, 1, '#6e4a26'); }
      R(g, 4, 6, 1, 1, '#c8945a'); R(g, 9, 3, 1, 1, '#c8945a');
      R(g, 1, 1, 1, 1, '#d4a640'); R(g, 12, 1, 1, 1, '#d4a640'); R(g, 1, 12, 1, 1, '#d4a640'); R(g, 12, 12, 1, 1, '#d4a640');
    } else {
      g.translate(-6, -16);
      R(g, 0, 1, 12, 15, '#c83a2a'); R(g, 1, 0, 10, 2, '#e05a46'); R(g, 2, 1, 2, 14, '#e86a52'); R(g, 9, 2, 3, 13, '#8a2418');
      R(g, 0, 5, 12, 1, '#7a2014'); R(g, 0, 11, 12, 1, '#7a2014');
      R(g, 0, 7, 12, 3, '#ffd040'); R(g, 2, 7, 2, 3, '#2a2c30'); R(g, 7, 7, 2, 3, '#2a2c30'); R(g, 0, 7, 12, 1, '#fff0a0');
      R(g, 4, 0, 4, 1, '#3a3e44');
    }
  }, { flash: e.flash > 0 });
}

const PICK = { H: ['H', '#ff6a5a'], S: ['S', '#6ab4ff'], R: ['R', '#7ce07a'], F: ['F', '#ffa040'], G: ['◆', '#ffd060'], C: ['$', '#ffd060'] };
function drawPickup(ctx, e) {
  if (e.age > 16 && Math.floor(S.t * 10) % 2) return;
  const x = Math.round(e.x - cx0), y = Math.round(e.y - cy0) - (e.onGround ? Math.round(Math.abs(Math.sin(S.t * 4)) * 2) : 0);
  const [ch, col] = PICK[e.kind] || ['?', '#fff'];
  outlined(ctx, x + 6, y + 12, 1, [-8, -14, 8, 2], (g) => {
    R(g, -6, -12, 12, 12, '#2a2e38'); R(g, -6, -12, 12, 1, '#5a6070'); R(g, -5, -11, 10, 10, col); R(g, -4, -10, 8, 8, '#1a1e26'); R(g, -5, -11, 10, 1, '#ffffff80');
  });
  text(ctx, ch, x + 6, y + 6.5, { size: 8, color: col, shadow: false });
}

// ---------------------------------------------------------------- bosses

function drawBoss(ctx, e) {
  const flash = e.flash > 0.035;   // flicker, not solid white, under rapid fire
  outlined(ctx, sx(e), sy(e), 1, [-e.w / 2 - 24, -e.h - 24, e.w / 2 + 24, 4], (g) => {
  g.translate(-Math.round(e.w / 2), -e.h);
  const x = 0, y = 0;
  if (e.kind === 'dredger') {
    // treads
    R(g, x, y + 56, 104, 18, '#2a2c30'); R(g, x, y + 56, 104, 2, '#4a4e54');
    for (let i = 0; i < 7; i++) { R(g, x + 6 + i * 14, y + 61, 10, 10, '#5a5e66'); R(g, x + 10 + i * 14, y + 65, 2, 2, '#2a2c30'); }
    // hull with rust and brass
    R(g, x + 6, y + 30, 94, 27, '#2f7f78'); R(g, x + 6, y + 30, 94, 2, '#4aa098'); R(g, x + 6, y + 50, 94, 2, '#d4a640');
    for (let i = 0; i < 6; i++) R(g, x + 12 + i * 15, y + 36, 3, 3, '#d4a640');
    R(g, x + 14, y + 40, 20, 8, '#7a4a32'); R(g, x + 70, y + 38, 16, 9, '#7a4a32');
    R(g, x + 6, y + 32, 94, 1, '#6ac8bc'); R(g, x + 6, y + 46, 94, 4, '#1f5a55'); for (let i = 1; i < 6; i++) R(g, x + 6 + i * 16, y + 32, 1, 14, '#1f5a55');
    R(g, x + 15, y + 41, 18, 1, '#a0663e'); R(g, x + 20, y + 48, 2, 4, '#7a4a32'); R(g, x + 76, y + 47, 2, 5, '#7a4a32');
    // cabin and stack
    R(g, x + 46, y, 40, 32, '#256a64'); R(g, x + 46, y, 40, 2, '#4aa098');
    R(g, x + 50, y + 8, 30, 8, '#1a1e26'); R(g, x + 52, y + 10, 8, 4, '#ff4030'); R(g, x + 64, y + 10, 8, 4, '#ff4030');
    R(g, x + 80, y + 2, 6, 30, '#1a524c'); R(g, x + 46, y + 2, 2, 30, '#4aa098'); R(g, x + 53, y + 10, 2, 1, '#ffc0a0'); R(g, x + 65, y + 10, 2, 1, '#ffc0a0'); R(g, x + 50, y + 20, 30, 2, '#1f5a55'); for (let i = 0; i < 4; i++) R(g, x + 52 + i * 8, y + 25, 4, 1, '#d4a640');
    R(g, x + 88, y - 14, 8, 44, '#3a3e44'); R(g, x + 87, y - 16, 10, 3, '#d4a640');
    if (Math.random() < 0.3) V.puff(e.x + 92, e.y - 18, 4);
  } else if (e.kind === 'skyhook') {
    // twin rotor nacelles
    for (const nx of [8, 82]) {
      R(g, x + nx, y - 4, 22, 8, '#3a3e44'); R(g, x + nx + 9, y - 8, 4, 4, '#2a2c30');
      const bl = Math.floor(S.t * 30) % 2;
      R(g, x + nx - 10 + bl * 4, y - 10, 42 - bl * 8, 2, '#c8d0da80');
    }
    // hull
    R(g, x, y + 6, 112, 24, '#2f7f78'); R(g, x + 4, y + 4, 104, 2, '#4aa098'); R(g, x, y + 28, 112, 2, '#1f5a55');
    R(g, x, y + 22, 112, 6, '#256a64'); R(g, x + 8, y + 10, 96, 1, '#6ac8bc'); for (let i = 0; i < 8; i++) { R(g, x + 12 + i * 12, y + 14, 6, 4, '#1a2a30'); R(g, x + 12 + i * 12, y + 14, 6, 1, '#7ad0e0'); }
    for (let i = 0; i < 7; i++) R(g, x + 8 + i * 15, y + 8, 2, 20, '#d4a640');
    R(g, x - 6, y + 12, 8, 12, '#256a64'); R(g, x - 10, y + 15, 6, 6, '#ff4030');
    R(g, x + 108, y + 10, 10, 6, '#256a64'); R(g, x + 116, y + 4, 4, 16, '#256a64');
    // gondola with a gun and the bomb bay
    R(g, x + 40, y + 30, 34, 9, '#3a3e44'); R(g, x + 44, y + 32, 6, 4, '#ff4030'); R(g, x + 60, y + 33, 10, 2, '#1a1e26');
    R(g, x + 36, y + 38, 6, 3, '#2a2c30');
    if (e.bombs > 0) R(g, x + 50, y + 37, 14, 3, '#ffb030');
  } else {
    // overseer: two legs, a torso, shoulder pods, and a core hanging between the legs
    const st = e.stomp > 0 ? Math.round(e.stomp * 10) : 0;
    for (const [i, l] of e.legs.entries()) {
      const lift = i === 0 ? st : 0;
      R(g, x + l.dx, y + l.dy - lift, l.w, l.h - 6, '#4a4038'); R(g, x + l.dx + 2, y + l.dy + 4 - lift, l.w - 4, 3, '#d4a640');
      R(g, x + l.dx - 5, y + l.dy + l.h - 6 - lift, l.w + 10, 6, '#2a2420'); R(g, x + l.dx - 5, y + l.dy + l.h - 6 - lift, l.w + 10, 1, '#5a5048');
    }
    R(g, x + 6, y + 20, 108, 44, '#6e6458'); R(g, x + 6, y + 20, 108, 2, '#a49a84'); R(g, x + 6, y + 60, 108, 4, '#463e36');
    for (let i = 0; i < 9; i++) R(g, x + 10 + i * 12, y + 24, 2, 2, '#d4a640');
    R(g, x + 6, y + 22, 108, 2, '#8a8070'); R(g, x + 6, y + 50, 108, 10, '#564e44'); R(g, x + 6, y + 22, 3, 38, '#8a8070'); R(g, x + 111, y + 22, 3, 38, '#463e36');
    for (let i = 1; i < 5; i++) R(g, x + 6 + i * 22, y + 28, 1, 22, '#564e44'); R(g, x + 30, y + 34, 60, 10, '#5a5248'); R(g, x + 30, y + 34, 60, 1, '#8a8070'); for (let i = 0; i < 6; i++) R(g, x + 34 + i * 10, y + 37, 6, 4, '#2e2a26');
    R(g, x + 40, y + 6, 40, 16, '#8a7a5a'); R(g, x + 46, y + 10, 28, 5, '#1a1e26'); R(g, x + 50 + Math.round(Math.sin(S.t * 2) * 8), y + 11, 6, 3, '#ff4030');
    R(g, x + 56, y + 64, 8, 4, '#463e36');
    e.parts.forEach((p) => {
      const px = x + p.dx, py = y + p.dy;
      if (p.pod) {
        if (p.hp > 0) {
          R(g, px, py, p.w, p.h, '#2f7f78'); R(g, px, py, p.w, 2, '#4aa098'); R(g, px + 2, py + p.h - 3, p.w - 4, 2, '#d4a640');
          R(g, px - 12, py + 5, 14, 4, '#2a2c30'); R(g, px - 12, py + 12, 14, 4, '#2a2c30');
        } else { R(g, px + 4, py + 8, p.w - 8, p.h - 8, '#2a2420'); if (Math.random() < 0.3) V.flame(e.x + p.dx + 15, e.y + p.dy + 8); }
      } else if (p.core) {
        const open = !e.parts.some((q) => q.pod && q.hp > 0);
        R(g, px, py, p.w, p.h, '#3a3430'); R(g, px, py, p.w, 2, '#5a5048');
        if (open && p.hp > 0) {
          const pulse = Math.floor(S.t * 6) % 2;
          R(g, px + 4, py + 4, p.w - 8, p.h - 8, pulse ? '#ff4030' : '#ff8a50'); R(g, px + 12, py + 12, p.w - 24, p.h - 24, '#fff0c0');
        } else if (p.hp > 0) { for (let j = 0; j < 4; j++) R(g, px + 2, py + 3 + j * 8, p.w - 4, 6, '#8a8e96'); }
      }
    });
  }
  }, { flash });
  if (e.kind === 'dredger') drawClaw(ctx, e, flash);
}

function drawClaw(ctx, e, flash) {
    // crane arm to the claw
  const c = e.claw, kx = Math.round(c.x - cx0), ky = Math.round(c.y - cy0);
  const x = Math.round(e.x - cx0), y = Math.round(e.y - cy0), bx = x + 50, by = y + 6;
  ctx.strokeStyle = flash ? '#fff' : '#d4a640'; ctx.lineWidth = 4;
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
  ctx.imageSmoothingEnabled = false;
  drawBackdrop(ctx, L.theme, cx0, cy0, S.t);
  drawDeco(ctx, L, cx0, cy0, S.t);
  drawTiles(ctx, L, cx0, cy0, S.t);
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
  drawHeroes(ctx);
  drawShots(ctx);
  V.draw(ctx, cx0, cy0);
  if (V.flash > 0) { ctx.globalAlpha = Math.min(0.7, V.flash); ctx.fillStyle = '#fff8e0'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
}

// Big outlined arcade lettering with a two-tone fill.
function chunky(ctx, s, x, y, { size = 12, top = '#fff6c0', bottom = '#e8a030', align = 'center', line = '#1a0e08' } = {}) {
  ctx.font = `900 ${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, size / 4.5); ctx.strokeStyle = line;
  ctx.strokeText(s, x + 1, y + 1); ctx.strokeText(s, x, y);
  const g = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2);
  g.addColorStop(0, top); g.addColorStop(0.5, top); g.addColorStop(0.55, bottom); g.addColorStop(1, bottom);
  ctx.fillStyle = g; ctx.fillText(s, x, y);
}
function plate(ctx, x, y, w, h) {
  ctx.fillStyle = '#283040d0'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#9aa4b4'; ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y, 1, h);
  ctx.fillStyle = '#2a2e38'; ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x + w - 1, y, 1, h);
  ctx.fillStyle = '#d4a640'; for (const [px, py] of [[x + 2, y + 2], [x + w - 3, y + 2], [x + 2, y + h - 3], [x + w - 3, y + h - 3]]) ctx.fillRect(px, py, 1, 1);
}

// me: which hero's weapons to show (on two phones, your own).
export function drawHUD(ctx, k, me = 0) {
  const h = heroes()[me] || S.hero, y = 50;
  chunky(ctx, String(S.score).padStart(7, '0'), 8, y, { size: 11, align: 'left' });
  // lives: little bandana heads
  for (let i = 0; i < Math.min(S.lives, 6); i++) {
    const x = 9 + i * 10;
    R(ctx, x - 1, y + 7, 9, 7, '#1a0e08');
    R(ctx, x, y + 9, 7, 4, '#f2c69a'); R(ctx, x, y + 8, 7, 2, '#d8382a'); R(ctx, x + 4, y + 10, 2, 1, '#ffb020'); R(ctx, x - 1, y + 9, 1, 1, '#d8382a');
  }
  const m = h.mech ? getEnt(h.mech) : null;
  // the weapon panel sits in the top-right corner, left of the outer screen's status bar
  const dx = k.hudRight - W;
  ctx.save(); ctx.translate(dx, 0);
  plate(ctx, 226, y - 8, 88, 24);
  if (m) {
    chunky(ctx, 'STRIDER', 232, y - 1, { size: 8, align: 'left', top: '#ffd8a0', bottom: '#e07a2a' });
    chunky(ctx, String(m.shells), 308, y - 1, { size: 9, align: 'right' });
    R(ctx, 232, y + 7, 76, 5, '#1a0e08'); R(ctx, 233, y + 8, Math.round(74 * Math.max(0, m.hp) / 14), 3, m.hp > 5 ? '#7ce07a' : '#ff5a4a');
  } else {
    const wp = WEAPONS[h.weapon];
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(gunImg(h.weapon), 232, y - 4);
    chunky(ctx, h.weapon === 'P' ? '∞' : String(h.ammo), 270, y - 1, { size: 10, align: 'right', top: '#ffffff', bottom: wp.color });
    R(ctx, 278, y - 5, 5, 6, '#1a0e08'); R(ctx, 279, y - 4, 3, 4, '#4a7a3a'); R(ctx, 279, y - 4, 1, 1, '#8aba6a'); R(ctx, 280, y - 6, 1, 2, '#8a929e');
    chunky(ctx, String(h.grenades), 308, y - 1, { size: 10, align: 'right' });
    ctx.font = `800 6px ${FONT}`; ctx.textAlign = 'left'; ctx.fillStyle = wp.color; ctx.fillText(wp.name, 232, y + 10);
    if (h.spare && h.weapon === 'P') { ctx.fillStyle = '#9aa4b4'; ctx.textAlign = 'right'; ctx.fillText(`Y ${WEAPONS[h.spare.w].name}`, 310, y + 10); }
  }
  ctx.restore();
  if (h.out && S.phase === 'play') text(ctx, 'OUT OF LIVES: HANG ON, PARTNER!', 160, 196, { size: 8, color: '#ffb0a0' });
  // boss health
  const boss = S.bossId ? getEnt(S.bossId) : null;
  if (boss && boss.state !== 'dead') {
    const y = dx ? 50 + 28 : 50;   // under the weapon panel when it has moved left
    const f = boss.parts.reduce((a, p) => a + Math.max(0, p.hp), 0) / boss.hpMax;
    plate(ctx, 98, y - 6, 124, 10);
    R(ctx, 100, y - 4, 120, 6, '#3a0e0a'); R(ctx, 100, y - 4, Math.round(120 * f), 6, '#ff4a3a'); R(ctx, 100, y - 4, Math.round(120 * f), 2, '#ff9a80');
    chunky(ctx, { dredger: 'THE DREDGER', skyhook: 'SKYHOOK', overseer: 'OVERSEER ENGINE' }[boss.kind], 160, y + 11, { size: 8, top: '#ffd0c0', bottom: '#ff6a5a' });
  }
  // mission banner
  if (S.phase === 'play' && S.phaseT < 2.6) {
    const a = Math.min(1, (2.6 - S.phaseT) * 2), slide = Math.max(0, 1 - S.phaseT * 4) * 160;
    ctx.globalAlpha = a;
    chunky(ctx, `MISSION ${S.level + 1}`, 160 - slide, 100, { size: 24 });
    chunky(ctx, L.name.toUpperCase(), 160 + slide, 124, { size: 12, top: '#ffffff', bottom: '#b8c4d8' });
    if (S.phaseT > 1.4) chunky(ctx, 'GO!', 160, 150, { size: 22, top: '#e0ffb0', bottom: '#4ac04a' });
    ctx.globalAlpha = 1;
  }
}

export function drawTitle(ctx, k, best, menu = null) {
  // the shore, drifting by at golden hour
  ctx.imageSmoothingEnabled = false;
  const cam = (k.time * 18) % (L.pxW - W - 400) + 40, cy = 172;
  cx0 = Math.round(cam); cy0 = cy;
  drawBackdrop(ctx, L.theme, cx0, cy0, k.time);
  drawDeco(ctx, L, cx0, cy0, k.time);
  drawTiles(ctx, L, cx0, cy0, k.time);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#20104080'); g.addColorStop(0.5, '#ff803030'); g.addColorStop(1, '#20100860');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Rook, standing guard
  const hero = { x: 60, y: 0, w: 10, h: 22 };
  outlined(ctx, 64, 22 * TILE - cy0, 1, [-16, -40, 22, 2], (gg) => {
    put(gg, spr('rl.stand', ROOK_LEGS.stand, ROOK), -5, -8);
    put(gg, spr('rb', ROOK_BODY, ROOK), -5, -16);
    const tail = Math.floor(k.time * 8) % 2;
    gg.fillStyle = ROOK.r; gg.fillRect(-8, -24 + tail, 3, 2); gg.fillStyle = ROOK.R; gg.fillRect(-10, -23 - tail, 2, 2);
    put(gg, spr('rh', ROOK_HEAD, ROOK), -6, -28);
    gg.save(); gg.translate(0, -13); gg.rotate(-0.5);
    gg.fillStyle = ROOK.o; gg.fillRect(0, -1, 5, 2); put(gg, gunImg('H'), 5 + GUNS.H.gx, GUNS.H.gy); gg.fillStyle = ROOK.s; gg.fillRect(5, -1, 2, 2);
    gg.restore();
  });
  void hero;
  // the name in chunky riveted letters
  const lx = Math.round((k.hudRight - W) / 2);   // the logo stays clear of the outer screen's status bar
  chunky(ctx, 'RIVET RAID', 160 + lx, 88, { size: 40, top: '#fff4c8', bottom: '#e0782a', line: '#1a0a04' });
  for (let i = 0; i < 9; i++) { ctx.fillStyle = '#1a0a04'; ctx.fillRect(59 + lx + i * 25, 110, 5, 5); ctx.fillStyle = '#d4a640'; ctx.fillRect(60 + lx + i * 25, 111, 3, 3); }
  if (!menu || menu.screen === 'title') {
    chunky(ctx, 'FREE THE CAPTIVES. SCRAP THE BRASS DOMINION.', 160, 126, { size: 8, top: '#ffffff', bottom: '#f0d8b0' });
    chunky(ctx, `BEST ${best}`, 160, 192, { size: 9, top: '#ffffff', bottom: '#c8d0e0' });
    text(ctx, 'A jump · B fire · X grenade · Y swap gun / ride', 160, 212, { size: 7, color: '#ffffff', weight: 800 });
  }
  if (menu) drawMenu(ctx, k, menu);
}

// The title's choices, and the two-phone screens over the same backdrop. Rows sit at
// MENU_Y; the ✕ in BACK_BOX backs out. game.js hit-tests taps against the same boxes.
export const MENU_Y = [148, 168];
export const MENU_X = [88, 232];
export const BACK_BOX = { x: 6, y: 44, w: 22, h: 18 };
function drawMenu(ctx, k, m) {
  if (m.screen !== 'title') {
    ctx.fillStyle = '#0c0a14b8'; ctx.fillRect(0, 118, W, H - 118);
    plate(ctx, BACK_BOX.x, BACK_BOX.y, BACK_BOX.w, BACK_BOX.h);
    text(ctx, '✕', BACK_BOX.x + BACK_BOX.w / 2, BACK_BOX.y + BACK_BOX.h / 2 + 1, { size: 10, color: '#ffffff' });
    (m.lines || []).forEach(([str, c], i) => text(ctx, str, 160, 128 + i * 10, { size: 7, color: c || '#d8dce6', weight: 800 }));
    if (m.help) m.help.forEach((str, i) => text(ctx, str, 160, 190 + i * 10, { size: 6.5, color: '#c8d0e0', weight: 700 }));
  }
  m.rows.forEach((r, i) => {
    const y = MENU_Y[i], on = i === m.cursor;
    if (y == null) return;
    plate(ctx, MENU_X[0], y - 8, MENU_X[1] - MENU_X[0], 16);
    if (on) { ctx.strokeStyle = '#ffd060'; ctx.lineWidth = 1; ctx.strokeRect(MENU_X[0] - 0.5, y - 8.5, MENU_X[1] - MENU_X[0] + 1, 17); }
    const blink = on && !r.idle && k.ui.blink();
    chunky(ctx, (on && !r.idle ? '▸ ' : '') + r.label, 160, y, { size: 10, top: r.idle ? '#c8d0e0' : '#fff6c0', bottom: r.idle ? '#7d879a' : blink ? '#ffd060' : '#ffb040' });
  });
  if (m.toast) text(ctx, m.toast, 160, m.screen === 'title' ? 182 : 210, { size: 7, color: '#ffb0a0', weight: 800 });
}

export function drawOverlay(ctx, k, { title, color = '#ffe08a', lines = [] }) {
  ctx.fillStyle = '#000000a8'; ctx.fillRect(0, 58, W, H - 58);
  chunky(ctx, title, 160, 100, { size: 20, top: '#ffffff', bottom: color });
  lines.forEach(([s, c = '#d8dce6', blink = false], i) => { if (!blink || k.ui.blink()) text(ctx, s, 160, 126 + i * 15, { size: 9, color: c }); });
}
