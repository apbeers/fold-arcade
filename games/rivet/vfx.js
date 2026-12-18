// Rivet Raid: explosions, smoke, debris, sparks, casings and muzzle flashes. Decoration
// only: never saved and never read by the game rules, so it may use Math.random.

const rnd = (a, b) => a + Math.random() * (b - a);

export const V = {
  parts: [],
  flash: 0,           // white screen flash for big blasts
  clear() { this.parts = []; this.flash = 0; },

  // A chunky explosion of radius r (game pixels).
  boom(x, y, r = 14, { debris = true, flash = 0 } = {}) {
    const n = Math.round(4 + r / 3);
    for (let i = 0; i < n; i++) {
      const a = rnd(0, Math.PI * 2), d = rnd(0, r * 0.7);
      this.parts.push({ k: 'fire', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * 0.8, vx: Math.cos(a) * rnd(5, 25), vy: Math.sin(a) * rnd(5, 20) - 18,
        r: rnd(r * 0.35, r * 0.7), t: -i * 0.025, life: rnd(0.35, 0.6) });
    }
    for (let i = 0; i < n; i++) {
      this.parts.push({ k: 'smoke', x: x + rnd(-r, r) * 0.6, y: y + rnd(-r, r) * 0.4, vx: rnd(-10, 10), vy: rnd(-30, -12), r: rnd(r * 0.3, r * 0.6), t: -0.15 - i * 0.03, life: rnd(0.9, 1.5) });
    }
    this.parts.push({ k: 'ring', x, y, r: r * 1.3, t: 0, life: 0.22 });
    if (debris) for (let i = 0; i < 3 + r / 5; i++) this.debris(x, y, '#3a3530');
    for (let i = 0; i < 6 + r / 3; i++) this.spark(x, y, '#ffd060', rnd(60, 160));
    if (flash) this.flash = Math.max(this.flash, flash);
  },
  debris(x, y, color, speed = 1) {
    const a = rnd(-Math.PI * 0.95, -Math.PI * 0.05);
    const v = rnd(70, 170) * speed;
    this.parts.push({ k: 'chunk', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: rnd(2, 4) | 0, color, t: 0, life: rnd(0.8, 1.4), spin: rnd(0, 6) });
  },
  spark(x, y, color = '#ffe08a', speed = 90) {
    const a = rnd(0, Math.PI * 2), v = rnd(0.4, 1) * speed;
    this.parts.push({ k: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, color, t: 0, life: rnd(0.15, 0.35) });
  },
  hit(x, y, color = '#fff2b0') { for (let i = 0; i < 4; i++) this.spark(x, y, color, 70); },
  casing(x, y, face) {
    this.parts.push({ k: 'casing', x, y, vx: -face * rnd(30, 60), vy: rnd(-110, -70), t: 0, life: 0.7 });
  },
  muzzle(x, y, ax, ay, big = false) {
    this.parts.push({ k: 'muzzle', x, y, ax, ay, t: 0, life: big ? 0.08 : 0.05, big });
  },
  puff(x, y, r = 4) { this.parts.push({ k: 'smoke', x, y, vx: rnd(-6, 6), vy: rnd(-16, -6), r, t: 0, life: rnd(0.4, 0.7) }); },
  flame(x, y) { this.parts.push({ k: 'fire', x, y, vx: rnd(-8, 8), vy: rnd(-30, -10), r: rnd(2, 4), t: 0, life: rnd(0.15, 0.3) }); },

  update(dt) {
    this.flash = Math.max(0, this.flash - dt * 4);
    for (const p of this.parts) {
      p.t += dt;
      if (p.t < 0) continue;
      p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt;
      if (p.k === 'chunk' || p.k === 'casing') p.vy += 420 * dt;
      if (p.k === 'spark') { p.vx *= 0.9; p.vy *= 0.9; }
      if (p.k === 'smoke') { p.vx *= 0.97; p.r += dt * 6; }
      if (p.k === 'fire') { p.vx *= 0.92; p.vy *= 0.92; }
    }
    this.parts = this.parts.filter((p) => p.t < p.life);
    if (this.parts.length > 700) this.parts.splice(0, this.parts.length - 700);
  },

  draw(ctx, cx, cy) {
    const FIRE = ['#ffffff', '#fff3a0', '#ffc840', '#ff8a20', '#e0461c', '#7a2a1a'];
    // smoke first, as shaded puffs with a dark rim; then fireballs with a dark red rim
    for (const p of this.parts) {
      if (p.k !== 'smoke' || p.t < 0) continue;
      const f = p.t / p.life, x = Math.round(p.x - cx), y = Math.round(p.y - cy), a = (1 - f) * 0.8;
      ctx.globalAlpha = a; ctx.fillStyle = '#2a2420'; circle(ctx, x, y, p.r + 1);
      ctx.fillStyle = f < 0.25 ? '#5e5048' : '#4a4440'; circle(ctx, x, y, p.r);
      ctx.fillStyle = f < 0.25 ? '#8a7a6a' : '#6a6460'; circle(ctx, x - p.r * 0.3, y - p.r * 0.3, p.r * 0.55);
    }
    for (const p of this.parts) {
      if (p.k !== 'fire' || p.t < 0) continue;
      const f = p.t / p.life, x = Math.round(p.x - cx), y = Math.round(p.y - cy), r = p.r * (0.7 + f * 0.6);
      ctx.globalAlpha = 1; ctx.fillStyle = '#5a140a'; circle(ctx, x, y, r + 1.2);
    }
    for (const p of this.parts) {
      if (p.t < 0) continue;
      const f = p.t / p.life, x = Math.round(p.x - cx), y = Math.round(p.y - cy);
      if (p.k === 'smoke') continue;
      if (p.k === 'fire') {
        ctx.globalAlpha = 1;
        const r = p.r * (0.7 + f * 0.6);
        ctx.fillStyle = FIRE[Math.min(FIRE.length - 1, Math.floor(f * FIRE.length) + 1)];
        circle(ctx, x, y, r);
        ctx.fillStyle = FIRE[Math.min(FIRE.length - 1, Math.floor(f * FIRE.length))];
        circle(ctx, x - r * 0.2, y - r * 0.25, r * 0.6);
      } else if (p.k === 'ring') {
        ctx.globalAlpha = 1 - f;
        ctx.strokeStyle = '#fff6c8'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, p.r * (0.3 + f), 0, Math.PI * 2); ctx.stroke();
      } else if (p.k === 'chunk') {
        ctx.globalAlpha = 1;
        ctx.fillStyle = p.color;
        ctx.fillRect(x, y, p.s, p.s);
      } else if (p.k === 'spark') {
        ctx.globalAlpha = 1 - f;
        ctx.fillStyle = p.color;
        ctx.fillRect(x, y, 2, 1);
      } else if (p.k === 'casing') {
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#e8c060';
        ctx.fillRect(x, y, 2, 1);
      } else if (p.k === 'muzzle') {
        ctx.globalAlpha = 1;
        const s = p.big ? 7 : 4;
        ctx.fillStyle = '#fff6c0';
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
        ctx.fillStyle = '#ffb030';
        ctx.fillRect(Math.round(x + p.ax * s), Math.round(y + p.ay * s) - 1, 3, 3);
        ctx.fillRect(Math.round(x - p.ay * 3) - 1, Math.round(y + p.ax * 3) - 1, 2, 2);
        ctx.fillRect(Math.round(x + p.ay * 3) - 1, Math.round(y - p.ax * 3) - 1, 2, 2);
      }
    }
    ctx.globalAlpha = 1;
  },
};

function circle(ctx, x, y, r) {
  ctx.beginPath(); ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2); ctx.fill();
}
