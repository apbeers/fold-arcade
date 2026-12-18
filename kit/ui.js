// k.ui: drawing helpers for the bits every game has (score line, title and game-over
// screens). They respect k.insetTop and k.hudRight, so text never hides under the phone's
// status bar (along the top inside, in the top-right corner on the outer screen).
//
//   k.ui.text(ctx, 'HELLO', x, y, { size: 11, color, align: 'center', shadow: true })
//   k.ui.hud(ctx, { left: `SCORE ${n}`, center: 'LEVEL 2', right: ['♥♥♥', '#ff5d73'] })
//   k.ui.panel(ctx, { title: 'GAME OVER', color: '#ff5d73', lines: [
//     `SCORE ${score}`,                       // plain line
//     ['NEW BEST!', '#ffd34d'],               // [text, color]
//     ['PRESS A TO PLAY AGAIN', '#e6e9ef', true],   // third item: blink
//   ] })
//   k.ui.blink()   true half the time; use for "PRESS A" prompts

const FONT = 'ui-rounded, system-ui, sans-serif';

export function createUI(k) {
  const ui = {
    font: FONT,
    hudY: () => k.insetTop + 9,
    blink: (rate = 2) => Math.floor(k.time * rate) % 2 === 0,

    text(ctx, str, x, y, { size = 11, color = '#e6e9ef', align = 'center', weight = 'bold', shadow = false, baseline = 'middle' } = {}) {
      ctx.font = `${weight} ${size}px ${FONT}`;
      ctx.textAlign = align;
      ctx.textBaseline = baseline;
      if (shadow) { ctx.shadowColor = '#000'; ctx.shadowBlur = 3; }
      ctx.fillStyle = color;
      ctx.fillText(str, x, y);
      ctx.shadowBlur = 0;
    },

    hud(ctx, { left, center, right, size = 10, margin = 8 } = {}) {
      const y = ui.hudY();
      const put = (item, x, align, color) => {
        if (item == null) return;
        const [str, c] = Array.isArray(item) ? item : [item, color];
        ui.text(ctx, String(str), x, y, { size, color: c, align, shadow: true });
      };
      put(left, margin, 'left', '#e6e9ef');
      put(center, k.width / 2, 'center', '#8a93a8');
      put(right, k.hudRight - margin, 'right', '#8a93a8');
    },

    // Menus are laid out for rows insetTop..height across the full width. On the outer
    // screen the status bar covers the top-right corner, so fitMenu draws fn() scaled to fit
    // beside it (and leaves it alone elsewhere); menuPoint maps a pointer point the same way.
    //   k.ui.fitMenu(ctx, () => drawMyMenu(ctx));   const p = k.ui.menuPoint(k.input.pointer());
    menuFit() {
      const c = k.cover;
      if (!c || c.x + c.w < k.width - 1) return null;
      const top = k.insetTop, h = k.height - top;
      const s = Math.min(c.x / k.width, k.height / h);
      if (s >= 1) return null;
      return { s, ox: (c.x - k.width * s) / 2, oy: (k.height - h * s) / 2 - top * s };
    },
    fitMenu(ctx, fn) {
      const f = ui.menuFit();
      if (!f) { fn(); return; }
      ctx.save();
      ctx.transform(f.s, 0, 0, f.s, f.ox, f.oy);
      fn();
      ctx.restore();
    },
    menuPoint(p) {
      const f = ui.menuFit();
      if (!f || !p) return p;
      const m = (q) => (q ? { ...q, x: (q.x - f.ox) / f.s, y: (q.y - f.oy) / f.s } : q);
      return { ...p, x: (p.x - f.ox) / f.s, y: (p.y - f.oy) / f.s, ...(p.start ? { start: m(p.start) } : {}) };
    },

    panel(ctx, { title, color = '#e6e9ef', lines = [], dim = true, size = 26 } = {}) {
      const top = ui.hudY() + 9;
      if (dim) { ctx.fillStyle = '#000000b0'; ctx.fillRect(0, top, k.width, k.height - top); }
      const mid = (top + k.height) / 2 - lines.length * 6;
      ui.text(ctx, title, k.width / 2, mid - size * 0.6, { size, color });
      lines.forEach((line, i) => {
        const [str, c = '#8a93a8', flash = false] = Array.isArray(line) ? line : [line];
        if (flash && !ui.blink()) return;
        ui.text(ctx, str, k.width / 2, mid + 20 + i * 17, { size: 11, color: c });
      });
    },
  };
  return ui;
}
