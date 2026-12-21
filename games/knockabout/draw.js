// Drawing a Knockabout match: the camera, stage backgrounds, fighters (posed from their
// state and move), thrown things, hit sparks and the damage readout. Nothing here
// changes the match.

import { FIGHTERS } from './fighters.js';
import { STAGES } from './stages.js';

const W = 320, H = 225, HUD_H = 30;

// ---------------------------------------------------------------- camera
export function newCamera() { return { x: 0, y: -50, z: 1.4 }; }

export function moveCamera(cam, m, dt) {
  const st = STAGES[m.stage];
  let x0 = st.main.x0 + 30, x1 = st.main.x1 - 30, y0 = -70, y1 = 10;
  for (const f of m.fighters) {
    if (f.stocks <= 0 || f.state === 'out') continue;
    if (f.state === 'respawn') { y0 = Math.min(y0, f.y - 30); continue; }
    x0 = Math.min(x0, f.x - 40); x1 = Math.max(x1, f.x + 40);
    y0 = Math.min(y0, f.y - FIGHTERS[f.def].h - 30); y1 = Math.max(y1, f.y + 20);
  }
  x0 = Math.max(x0, st.blast.l + 20); x1 = Math.min(x1, st.blast.r - 20);
  y0 = Math.max(y0, st.blast.t + 20); y1 = Math.min(y1, st.blast.b - 10);
  const viewH = H - HUD_H - 30;
  const z = Math.max(0.75, Math.min(1.7, Math.min(W / (x1 - x0), viewH / (y1 - y0))));
  const tx = (x0 + x1) / 2, ty = (y0 + y1) / 2;
  const k = 1 - Math.exp(-dt * 4);
  cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; cam.z += (z - cam.z) * k;
}

// world -> screen
const sx = (cam, x) => (x - cam.x) * cam.z + W / 2;
const sy = (cam, y) => (y - cam.y) * cam.z + (H - HUD_H + 20) / 2;

// ---------------------------------------------------------------- backgrounds
const starCache = [];
for (let i = 0; i < 70; i++) starCache.push([(i * 97.13) % 1, (i * 53.71) % 1, (i * 13) % 3]);

function background(ctx, m, cam, time) {
  const st = STAGES[m.stage];
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, st.sky[0]); g.addColorStop(0.6, st.sky[1]); g.addColorStop(1, st.sky[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const px = (f) => -cam.x * f;
  if (st.id === 'rooftop') {
    ctx.fillStyle = '#fff';
    for (const [a, b, s] of starCache) { ctx.globalAlpha = 0.3 + 0.5 * ((Math.sin(time * 2 + a * 40) + 1) / 2); ctx.fillRect(((a * 400 + px(0.05)) % 400 + 400) % 400 - 40, b * 120, s ? 1 : 1.5, s ? 1 : 1.5); }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#f4ecc8'; ctx.beginPath(); ctx.arc(250 + px(0.04), 60, 14, 0, Math.PI * 2); ctx.fill();
    // far and near skylines with lit windows
    for (const [depth, col, base] of [[0.15, '#1c1838', 150], [0.3, '#130f28', 172]]) {
      for (let i = -6; i < 14; i++) {
        const bx = i * 38 + ((px(depth) % 38) + 38) % 38 - 38, hgt = 30 + ((i * 7919) % 47 + 47) % 47;
        ctx.fillStyle = col; ctx.fillRect(bx, base - hgt, 32, H);
        ctx.fillStyle = depth > 0.2 ? '#f2c66a55' : '#f2c66a30';
        for (let wy = base - hgt + 5; wy < H; wy += 8) for (let wx = 4; wx < 28; wx += 7) if (((i * 31 + wy * 7 + wx) % 5) === 0) ctx.fillRect(bx + wx, wy, 3, 4);
      }
    }
  } else if (st.id === 'skyisles') {
    ctx.fillStyle = '#ffffffb0';
    for (let i = 0; i < 9; i++) {
      const cx = ((i * 83 + px(0.1) + time * 6) % 480 + 480) % 480 - 80, cy = 40 + (i * 37) % 120;
      ctx.beginPath(); ctx.ellipse(cx, cy, 28, 8, 0, 0, Math.PI * 2); ctx.ellipse(cx + 16, cy - 5, 18, 8, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#ffffffd8';
    ctx.fillRect(0, 190, W, H);
    for (let i = 0; i < 14; i++) { ctx.beginPath(); ctx.arc(((i * 31 + px(0.2)) % 360 + 360) % 360 - 20, 192, 18, 0, Math.PI * 2); ctx.fill(); }
  } else {
    // the foundry: girders, glowing pours, sparks
    ctx.fillStyle = '#2a140c';
    for (let i = -4; i < 10; i++) { const bx = i * 60 + ((px(0.2) % 60) + 60) % 60 - 60; ctx.fillRect(bx, 0, 10, H); ctx.fillRect(bx - 20, 40 + (i % 3) * 20, 60, 5); }
    const glow = ctx.createLinearGradient(0, 150, 0, H);
    glow.addColorStop(0, '#ff6a0000'); glow.addColorStop(1, '#ff6a1890');
    ctx.fillStyle = glow; ctx.fillRect(0, 150, W, H);
    ctx.fillStyle = '#ffb04a';
    for (let i = 0; i < 18; i++) { const t = (time * 0.6 + i * 0.137) % 1; ctx.globalAlpha = 1 - t; ctx.fillRect((i * 61) % W + Math.sin(t * 9 + i) * 6, H - t * 120, 1.5, 1.5); }
    ctx.globalAlpha = 1;
  }
}

function stage(ctx, m, cam, time) {
  const st = STAGES[m.stage], mp = st.main;
  const x0 = sx(cam, mp.x0), x1 = sx(cam, mp.x1), y0 = sy(cam, mp.y), y1 = sy(cam, mp.y + mp.depth);
  const pal = st.id === 'rooftop' ? ['#4a4a62', '#2a2a3c', '#8a8aa8'] : st.id === 'skyisles' ? ['#6aa84a', '#7a5a3a', '#9ad86a'] : ['#5a4a44', '#2e2420', '#b0805a'];
  ctx.fillStyle = pal[1];
  if (st.id === 'skyisles') {
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); ctx.lineTo((x0 + x1) / 2 + 20 * cam.z, y1 + 40 * cam.z); ctx.lineTo((x0 + x1) / 2 - 30 * cam.z, y1 + 30 * cam.z); ctx.closePath(); ctx.fill();
  } else ctx.fillRect(x0, y0, x1 - x0, y1 - y0 + 200);
  ctx.fillStyle = pal[0]; ctx.fillRect(x0, y0, x1 - x0, 5 * cam.z);
  ctx.fillStyle = pal[2]; ctx.fillRect(x0, y0, x1 - x0, 1.5 * cam.z);
  if (st.id === 'rooftop') { // vents and an aerial on the roof
    ctx.fillStyle = '#1e1e2c';
    for (let i = 0; i < 6; i++) ctx.fillRect(x0 + (i + 0.5) * (x1 - x0) / 6 - 3 * cam.z, y0 + 12 * cam.z, 6 * cam.z, 12 * cam.z);
  }
  if (st.id === 'foundry') {
    ctx.fillStyle = '#3e302a';
    for (let i = 0; i < 12; i++) ctx.fillRect(x0 + i * (x1 - x0) / 12, y0 + 5 * cam.z, 1.5 * cam.z, 40 * cam.z);
    // vents: grates that glow, then blast
    for (const v of st.vents) {
      const vx = sx(cam, v);
      ctx.fillStyle = '#1a1210'; ctx.fillRect(vx - 10 * cam.z, y0, 20 * cam.z, 3 * cam.z);
      if (m.stageState.ventX === v && m.stageState.vent) {
        const blast = m.stageState.vent === 2;
        ctx.fillStyle = blast ? '#ffe0b0c0' : `rgba(255,160,80,${0.3 + 0.3 * Math.sin(time * 20)})`;
        if (blast) {
          const gr = ctx.createLinearGradient(0, y0 - 100 * cam.z, 0, y0);
          gr.addColorStop(0, '#ffffff00'); gr.addColorStop(1, '#ffe8c8e0');
          ctx.fillStyle = gr; ctx.fillRect(vx - 13 * cam.z, y0 - 100 * cam.z, 26 * cam.z, 100 * cam.z);
        } else ctx.fillRect(vx - 9 * cam.z, y0 - 4 * cam.z, 18 * cam.z, 4 * cam.z);
      }
    }
  }
  // thin platforms
  m.stageState.plats.forEach((p) => {
    const a = sx(cam, p.x0 + (p.ox || 0)), b = sx(cam, p.x1 + (p.ox || 0)), y = sy(cam, p.y + (p.oy || 0));
    if (st.id === 'skyisles') {
      ctx.fillStyle = '#7a5a3a'; ctx.beginPath(); ctx.moveTo(a, y); ctx.lineTo(b, y); ctx.lineTo((a + b) / 2, y + 16 * cam.z); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#6aa84a'; ctx.fillRect(a, y, b - a, 3 * cam.z);
    } else {
      ctx.fillStyle = st.id === 'rooftop' ? '#6a6a88' : '#8a6a50'; ctx.fillRect(a, y, b - a, 3 * cam.z);
      ctx.fillStyle = '#00000055'; ctx.fillRect(a, y + 3 * cam.z, b - a, 2 * cam.z);
    }
  });
}

// ---------------------------------------------------------------- fighters

function limb(ctx, x, y, len, ang, width, col) {
  ctx.strokeStyle = col; ctx.lineWidth = width; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); ctx.stroke();
  return [x + Math.cos(ang) * len, y + Math.sin(ang) * len];
}

// Pose angles (radians, 0 = facing forward, +PI/2 = down) for arms and legs.
function pose(f, F, time) {
  const t = f.t;
  const P = { armF: 1.9, armB: 1.3, legF: 1.75, legB: 1.4, lean: 0, squash: 1, active: false };
  const run = Math.sin(time * 18 + f.i) * 0.6;
  switch (f.state) {
    case 'run': Object.assign(P, { armF: 1.6 + run, armB: 1.6 - run, legF: 1.57 + run, legB: 1.57 - run, lean: 0.15 }); break;
    case 'crouch': Object.assign(P, { squash: 0.72, legF: 0.8, legB: 2.2 }); break;
    case 'jump': case 'jumpsquat': Object.assign(P, { armF: -0.6, armB: -2.4, legF: 1.2, legB: 2.0, squash: f.state === 'jumpsquat' ? 0.8 : 1.05 }); break;
    case 'fall': case 'tumble': Object.assign(P, { armF: -0.9, armB: -2.2, legF: 1.3, legB: 1.9 }); break;
    case 'hit': Object.assign(P, { armF: -2.4, armB: -0.8, legF: 0.9, legB: 2.4, lean: -0.5 }); break;
    case 'shield': case 'spotdodge': Object.assign(P, { armF: 0.6, armB: 0.9, squash: 0.92 }); break;
    case 'ledge': Object.assign(P, { armF: -1.3, armB: -1.4, legF: 1.6, legB: 1.7 }); break;
    case 'grab': Object.assign(P, { armF: 0.1, armB: 0.2 }); break;
    case 'grabbed': Object.assign(P, { armF: -2.0, armB: -1.0, legF: 1.9, legB: 1.2 }); break;
    case 'land': Object.assign(P, { squash: 0.85 }); break;
    case 'shieldbreak': Object.assign(P, { armF: -2.6, armB: -0.5, lean: -0.3 + Math.sin(time * 10) * 0.2 }); break;
    case 'attack': {
      const mv = F.moves[f.move];
      const hb = mv.hits?.find((h) => f.mt >= h.f0 - 3 && f.mt <= h.f1 + 2) || mv.hits?.[0];
      const live = mv.hits?.some((h) => f.mt >= h.f0 && f.mt <= h.f1);
      P.active = live;
      if (hb) {
        const a = Math.atan2(-(hb.y - F.h * 0.55), Math.abs(hb.x) < 3 ? 0.01 : hb.x);   // toward the hitbox
        const kick = hb.y < F.h * 0.3;
        const wind = f.mt < hb.f0 ? -0.6 : 0;
        if (kick) Object.assign(P, { legF: a + wind, legB: 2.0, armF: -0.8, armB: -2.3 });
        else Object.assign(P, { armF: a + wind, armB: 2.4, legF: 1.3, legB: 1.9 });
        if (mv.name === 'nair' || mv.name === 'uspec' && f.def !== 0) { P.spin = (f.mt * 0.5) % (Math.PI * 2); }
      }
      if (mv.charge && f.mt === mv.charge.f) { P.armF = 3.3; P.charging = f.charge / mv.charge.max; }
      if (mv.counter) { P.armF = -1.0; P.armB = -2.1; P.counter = f.mt >= mv.counter.f0 && f.mt <= mv.counter.f1; }
      if (mv.proj || mv.turret) { P.armF = f.mt < (mv.proj?.f || mv.turret.f) ? -1.2 : 0; }
      break;
    }
    default: P.armF = 1.9 + Math.sin(time * 3 + f.i) * 0.08; P.armB = 1.25 + Math.sin(time * 3 + f.i) * 0.08;
  }
  return P;
}

function drawFighter(ctx, f, cam, time, tag) {
  const F = FIGHTERS[f.def];
  if (f.state === 'out') return;
  const z = cam.z;
  let x = sx(cam, f.x), y = sy(cam, f.y);
  if (f.hitlag > 0 && f.state === 'hit') x += (Math.random() - 0.5) * 3;
  const P = pose(f, F, time);
  const s = z, face = f.face, h = F.h * P.squash;
  const blink = f.invuln > 0 && Math.floor(time * 20) % 2 === 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(face, 1);
  if (blink) ctx.globalAlpha = 0.55;
  if (f.state === 'respawn') {
    // a glowing pad to drop from
    ctx.fillStyle = '#ffffff40'; ctx.fillRect(-16 * s, 1 * s, 32 * s, 3 * s);
  }
  // shield bubble
  if (f.state === 'shield') {
    const r = (F.h * 0.55 + 3) * s * (0.5 + 0.5 * f.shield / 50);
    ctx.fillStyle = `rgba(120,200,255,${0.25 + 0.15 * Math.sin(time * 8)})`; ctx.strokeStyle = '#a8dcffc0'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, -F.h * 0.5 * s, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  if (P.spin) ctx.rotate(P.spin * 0.2);
  ctx.rotate(P.lean * 0.4);
  const hipY = -h * 0.38 * s, shY = -h * 0.72 * s, headY = -h * 0.88 * s;
  const lw = Math.max(2, F.w * 0.42 * s);
  const legL = h * 0.38 * s, armL = h * 0.34 * s;
  // back limbs (darker)
  if (F.id !== 'wisp') limb(ctx, 0, hipY, legL, P.legB, lw, F.color2);
  limb(ctx, -1 * s, shY, armL, P.armB, lw * 0.85, F.color2);
  // body
  ctx.fillStyle = F.color;
  if (F.id === 'brick') { ctx.fillRect(-F.w * s, shY - 3 * s, F.w * 2 * s, hipY - shY + 6 * s); ctx.fillStyle = F.color2; ctx.fillRect(-F.w * s, hipY - 2 * s, F.w * 2 * s, 3 * s); }
  else if (F.id === 'wisp') {
    // a glowing teardrop with a trailing tail
    ctx.beginPath(); ctx.ellipse(0, (shY + hipY) / 2, F.w * 1.1 * s, (hipY - shY) * 0.75, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-F.w * s, hipY - 2 * s); ctx.quadraticCurveTo(-F.w * 2 * s, hipY + 6 * s + Math.sin(time * 9) * 2 * s, -F.w * 2.6 * s, hipY + 2 * s); ctx.quadraticCurveTo(-F.w * 0.5 * s, hipY + 3 * s, F.w * s, hipY - 2 * s); ctx.fill();
  } else {
    ctx.fillRect(-F.w * 0.8 * s, shY - 2 * s, F.w * 1.6 * s, hipY - shY + 4 * s);
    if (F.id === 'gearjack') { ctx.fillStyle = '#8a7a5a'; ctx.fillRect(-F.w * 1.3 * s, shY, F.w * 0.6 * s, (hipY - shY) * 0.8); ctx.fillStyle = '#c0c8d0'; ctx.fillRect(-F.w * 1.4 * s, shY - 2 * s, 2 * s, 3 * s); }
    if (F.id === 'fern') { ctx.fillStyle = F.color2; ctx.fillRect(-F.w * 0.8 * s, hipY - 3 * s, F.w * 1.6 * s, 3 * s); }
  }
  // head
  const hr = (F.id === 'brick' ? 4.2 : F.id === 'wisp' ? 4.6 : 4.4) * s * (F.h / 24) ** 0.3;
  ctx.fillStyle = F.id === 'wisp' ? F.skin : F.skin;
  ctx.beginPath(); ctx.arc(1 * s, headY, hr, 0, Math.PI * 2); ctx.fill();
  if (F.id === 'brick') { ctx.fillStyle = '#3a2a20'; ctx.fillRect(-hr, headY - hr, hr * 2, hr * 0.6); }
  if (F.id === 'gearjack') { ctx.fillStyle = '#3a3a44'; ctx.fillRect(-hr * 0.4, headY - hr * 0.5, hr * 1.6, hr * 0.55); ctx.fillStyle = '#8ad8ff'; ctx.fillRect(hr * 0.2, headY - hr * 0.42, hr * 0.5, hr * 0.38); }
  if (F.id === 'fern') { ctx.fillStyle = '#3a6a2a'; ctx.beginPath(); ctx.moveTo(-hr, headY); ctx.lineTo(hr * 1.2, headY - hr * 1.1); ctx.lineTo(-hr * 1.6, headY - hr * 0.6); ctx.fill(); }
  // eye
  ctx.fillStyle = F.id === 'wisp' ? '#1a4a6a' : '#1a1a22';
  if (F.id !== 'gearjack') ctx.fillRect(hr * 0.35, headY - hr * 0.25, Math.max(1, 1.2 * s), Math.max(1.4, 1.8 * s));
  // front limbs
  if (F.id !== 'wisp') limb(ctx, 1 * s, hipY, legL, P.legF, lw, F.color);
  const hand = limb(ctx, 1 * s, shY, armL, P.armF, lw * 0.95, F.color);
  if (F.id === 'brick') { ctx.fillStyle = F.skin; ctx.beginPath(); ctx.arc(hand[0], hand[1], lw * 0.9, 0, Math.PI * 2); ctx.fill(); }
  if (F.id === 'fern' || F.sword) {
    const a = P.armF;
    ctx.strokeStyle = P.active ? '#ffffff' : '#d8e4ee'; ctx.lineWidth = Math.max(1.2, 1.6 * s);
    ctx.beginPath(); ctx.moveTo(hand[0], hand[1]); ctx.lineTo(hand[0] + Math.cos(a) * 14 * s, hand[1] + Math.sin(a) * 14 * s); ctx.stroke();
    if (P.active) { ctx.strokeStyle = '#ffffff60'; ctx.lineWidth = 4 * s; ctx.beginPath(); ctx.arc(hand[0] - Math.cos(a) * 4 * s, hand[1] - Math.sin(a) * 4 * s, 16 * s, a - 0.9, a + 0.2); ctx.stroke(); }
  }
  if (F.id === 'gearjack' && f.state === 'attack' && !FIGHTERS[f.def].moves[f.move].proj) {
    ctx.fillStyle = '#b8c0c8'; ctx.fillRect(hand[0] - 1 * s, hand[1] - 3 * s, 2.5 * s, 6 * s);
  }
  if (P.charging != null) { ctx.fillStyle = `rgba(255,${200 - P.charging * 150},80,${0.4 + P.charging * 0.5})`; ctx.beginPath(); ctx.arc(hand[0], hand[1], (3 + P.charging * 6) * s, 0, Math.PI * 2); ctx.fill(); }
  if (P.counter) { ctx.strokeStyle = '#ffffffa0'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, -F.h * 0.5 * s, F.h * 0.6 * s, 0, Math.PI * 2); ctx.stroke(); }
  if (f.state === 'attack' && P.active) {
    // a swoosh where the hit is
    const mv = F.moves[f.move];
    for (const hb of mv.hits || []) {
      if (f.mt < hb.f0 || f.mt > hb.f1) continue;
      ctx.fillStyle = '#ffffff30';
      ctx.beginPath(); ctx.ellipse(hb.x * s, -hb.y * s, hb.w * s, hb.h * s, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
  // player tag above the head
  if (tag) {
    const ty = y - (F.h + 9) * z;
    ctx.fillStyle = tag.color;
    ctx.beginPath(); ctx.moveTo(x - 3, ty); ctx.lineTo(x + 3, ty); ctx.lineTo(x, ty + 3); ctx.fill();
    ctx.font = 'bold 6px ui-rounded, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText(tag.text, x, ty - 1);
  }
}

function drawProj(ctx, p, cam, time) {
  const x = sx(cam, p.x), y = sy(cam, p.y), z = cam.z;
  ctx.save(); ctx.translate(x, y);
  switch (p.kind) {
    case 'spark':
      ctx.fillStyle = '#c8f8ff'; ctx.beginPath(); ctx.arc(0, 0, 3 * z, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#5fd4e860'; ctx.beginPath(); ctx.arc(-p.vx * 1.2 * z, 0, 4 * z, 0, Math.PI * 2); ctx.fill(); break;
    case 'wrench':
      ctx.rotate(p.t * 0.4 * p.face); ctx.fillStyle = '#b8c0c8'; ctx.fillRect(-5 * z, -1 * z, 10 * z, 2.5 * z); ctx.fillRect(3 * z, -3 * z, 3 * z, 6 * z); break;
    case 'boomerang':
      ctx.rotate(p.t * 0.5); ctx.strokeStyle = '#f2c64a'; ctx.lineWidth = 2 * z; ctx.beginPath(); ctx.moveTo(-5 * z, 3 * z); ctx.lineTo(0, -3 * z); ctx.lineTo(5 * z, 3 * z); ctx.stroke(); break;
    case 'leaf':
      ctx.rotate(Math.sin(p.t * 0.4) * 0.6); ctx.fillStyle = '#8ae07a'; ctx.beginPath(); ctx.ellipse(0, 0, 5 * z, 2.5 * z, 0, 0, Math.PI * 2); ctx.fill(); break;
    case 'bolt':
      ctx.fillStyle = '#ffe070'; ctx.fillRect(-4 * z, -1 * z, 8 * z, 2 * z); break;
    case 'turret':
      ctx.fillStyle = '#6a5a3a'; ctx.fillRect(-6 * z, 0, 12 * z, 6 * z);
      ctx.fillStyle = '#f2c64a'; ctx.fillRect(-4 * z, -4 * z, 8 * z, 5 * z);
      ctx.fillStyle = '#3a3a44'; ctx.fillRect(p.face > 0 ? 2 * z : -8 * z, -3 * z, 6 * z, 2 * z);
      if (p.t % 75 > 30 && p.t % 75 < 40) { ctx.fillStyle = '#ff6040'; ctx.fillRect(-1 * z, -6 * z, 2 * z, 2 * z); }
      break;
  }
  ctx.restore();
  void time;
}

// ---------------------------------------------------------------- effects (view only)
export function newFx() { return { parts: [], rings: [], flash: 0, shake: 0 }; }

export function fxEvents(fx, m, cam) {
  for (const e of m.events) {
    if (e.e === 'hit') {
      const n = Math.min(14, 4 + Math.round(e.kb * 1.5));
      for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 0.6 + Math.random() * (e.strong ? 3 : 1.6); fx.parts.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 14 + Math.random() * 10, col: e.strong ? '#fff4a0' : '#ffffff' }); }
      fx.rings.push({ x: e.x, y: e.y, t: 0, r: e.strong ? 18 : 10 });
      fx.shake = Math.max(fx.shake, e.strong ? 4 : 1.5);
    } else if (e.e === 'block') fx.rings.push({ x: e.x, y: e.y, t: 0, r: 8, col: '#8fd0ff' });
    else if (e.e === 'ko') {
      fx.flash = 1; fx.shake = 7;
      for (let i = 0; i < 40; i++) { const a = Math.random() * Math.PI * 2, v = 1 + Math.random() * 5; fx.parts.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 30 + Math.random() * 20, col: i % 2 ? '#ffd060' : '#ff7040' }); }
      fx.ko = { x: e.x, y: e.y, t: 0 };
    } else if (e.e === 'land' && e.hard) for (let i = 0; i < 5; i++) fx.parts.push({ x: m.fighters[e.i].x + (i - 2) * 3, y: m.fighters[e.i].y, vx: (i - 2) * 0.4, vy: -0.4, t: 0, life: 12, col: '#ffffff80' });
    else if (e.e === 'pound') { fx.shake = 5; fx.rings.push({ x: e.x, y: e.y, t: 0, r: 30, col: '#ffb070' }); }
  }
  void cam;
}

function drawFx(ctx, fx, cam) {
  for (const p of fx.parts) {
    p.t++; p.x += p.vx; p.y += p.vy; p.vy += 0.08; p.vx *= 0.96;
    ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
    ctx.fillStyle = p.col; ctx.fillRect(sx(cam, p.x) - 1, sy(cam, p.y) - 1, 2, 2);
  }
  ctx.globalAlpha = 1;
  fx.parts = fx.parts.filter((p) => p.t < p.life);
  for (const r of fx.rings) {
    r.t++;
    ctx.strokeStyle = r.col || '#ffffff'; ctx.globalAlpha = Math.max(0, 1 - r.t / 10); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(sx(cam, r.x), sy(cam, r.y), (r.r * (0.4 + r.t / 10)) * cam.z, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  fx.rings = fx.rings.filter((r) => r.t < 10);
  // the KO burst: a beam from the edge of the screen
  if (fx.ko) {
    fx.ko.t++;
    const x = Math.max(0, Math.min(W, sx(cam, fx.ko.x))), y = Math.max(0, Math.min(H, sy(cam, fx.ko.y)));
    const a = Math.atan2(H / 2 - y, W / 2 - x);
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.globalAlpha = Math.max(0, 1 - fx.ko.t / 40);
    const g = ctx.createLinearGradient(0, 0, 220, 0); g.addColorStop(0, '#fff8d0'); g.addColorStop(1, '#ff804000');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(220, -26 - fx.ko.t); ctx.lineTo(220, 26 + fx.ko.t); ctx.fill();
    ctx.restore(); ctx.globalAlpha = 1;
    if (fx.ko.t > 40) fx.ko = null;
  }
  if (fx.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${fx.flash * 0.35})`; ctx.fillRect(0, 0, W, H); fx.flash = Math.max(0, fx.flash - 0.08); }
}

// ---------------------------------------------------------------- HUD

export const SLOT_COLORS = ['#ff5a5a', '#4a9aff', '#ffd040', '#5adc7a'];

function hud(ctx, m, labels) {
  const n = m.fighters.length, w = Math.min(80, (W - 8) / n), x0 = (W - w * n) / 2, y = H - HUD_H;
  m.fighters.forEach((f, i) => {
    const F = FIGHTERS[f.def], x = x0 + i * w;
    ctx.fillStyle = '#0a0d14c0'; ctx.fillRect(x + 2, y + 2, w - 4, HUD_H - 4);
    ctx.fillStyle = SLOT_COLORS[i]; ctx.fillRect(x + 2, y + 2, 3, HUD_H - 4);
    ctx.fillStyle = F.color; ctx.beginPath(); ctx.arc(x + 14, y + 12, 6, 0, Math.PI * 2); ctx.fill();
    ctx.font = 'bold 6.5px ui-rounded, system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#c8d0dc'; ctx.fillText(labels[i] || F.name, x + 8, y + 23);
    if (f.state === 'out') { ctx.fillStyle = '#6a7388'; ctx.font = 'bold 9px ui-rounded, system-ui, sans-serif'; ctx.textAlign = 'right'; ctx.fillText('OUT', x + w - 6, y + 12); return; }
    const d = Math.floor(f.dmg);
    const heat = Math.min(1, d / 150);
    ctx.font = `900 ${13}px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'right';
    ctx.fillStyle = '#000a'; ctx.fillText(`${d}%`, x + w - 5, y + 12.6);
    ctx.fillStyle = `rgb(255,${Math.round(255 - heat * 190)},${Math.round(255 - heat * 230)})`;
    ctx.fillText(`${d}%`, x + w - 6, y + 12);
    for (let s = 0; s < Math.min(f.stocks, 5); s++) { ctx.fillStyle = F.color; ctx.fillRect(x + w - 8 - s * 5, y + 21, 3.5, 3.5); }
  });
}

// showHud: false behind the menus, whose own text sits where the damage panel would be.
export function drawMatch(ctx, m, cam, fx, time, labels = [], tags = [], showHud = true) {
  ctx.save();
  if (fx.shake > 0) { ctx.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake); fx.shake *= 0.85; if (fx.shake < 0.2) fx.shake = 0; }
  background(ctx, m, cam, time);
  stage(ctx, m, cam, time);
  for (const p of m.projs) drawProj(ctx, p, cam, time);
  for (const f of m.fighters) drawFighter(ctx, f, cam, time, tags[f.i]);
  drawFx(ctx, fx, cam);
  ctx.restore();
  if (showHud) hud(ctx, m, labels);
  // fighters off screen: a bubble at the edge
  for (const f of m.fighters) {
    if (f.state === 'out' || f.state === 'respawn') continue;
    const x = sx(cam, f.x), y = sy(cam, f.y - FIGHTERS[f.def].h / 2);
    if (x > -4 && x < W + 4 && y > -4 && y < H - HUD_H) continue;
    const bx = Math.max(10, Math.min(W - 10, x)), by = Math.max(46, Math.min(H - HUD_H - 10, y));
    ctx.fillStyle = '#000a'; ctx.beginPath(); ctx.arc(bx, by, 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = SLOT_COLORS[f.i]; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = FIGHTERS[f.def].color; ctx.beginPath(); ctx.arc(bx, by, 4, 0, Math.PI * 2); ctx.fill();
  }
}

// A fighter standing, for menus.
export function drawPortrait(ctx, defIndex, x, y, scale, time, i = 0) {
  const f = { def: defIndex, state: 'idle', t: 0, face: 1, i, invuln: 0, hitlag: 0, x: 0, y: 0, shield: 50, mt: 0 };
  drawFighter(ctx, f, { x: (W / 2 - x) / scale, y: ((H - HUD_H + 20) / 2 - y) / scale, z: scale }, time, null);
}
export { W, H, HUD_H };
