// k.fx: particles the kit updates and draws for you, on top of the game, in game
// coordinates. They're decoration only: not saved, cleared on restart.
//
//   k.fx.burst(x, y, '#ff5d73')                         a puff of 12 sparks
//   k.fx.burst(x, y, color, { n: 24, speed: 90, gravity: 160, life: 0.6, size: 2 })
//   k.fx.text(x, y, '+50', '#ffd34d')                   a floating score label

export function createFx() {
  let parts = [];
  return {
    burst(x, y, color, { n = 12, speed = 70, gravity = 0, life = 0.6, size = 2, drag = 0.92 } = {}) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.6);
        parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.6 + Math.random() * 0.4), max: life, color, size, gravity, drag });
      }
    },
    text(x, y, text, color = '#fff', { size = 9, life = 0.8 } = {}) {
      parts.push({ x, y, vx: 0, vy: -24, life, max: life, color, text, size, gravity: 0, drag: 1 });
    },
    update(dt) {
      for (const p of parts) {
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vy += p.gravity * dt;
        p.vx *= p.drag; p.vy *= p.drag;
        p.life -= dt;
      }
      parts = parts.filter((p) => p.life > 0);
    },
    draw(ctx) {
      for (const p of parts) {
        ctx.globalAlpha = Math.max(0, Math.min(1, (p.life / p.max) * 2));
        ctx.fillStyle = p.color;
        if (p.text) {
          ctx.font = `bold ${p.size}px ui-rounded, system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(p.text, p.x, p.y);
        } else ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.globalAlpha = 1;
    },
    clear() { parts = []; },
    get count() { return parts.length; },
  };
}
