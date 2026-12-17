// k.ui: drawing helpers for the bits every game has (score line, title and game-over
// screens). They respect k.insetTop, so text never hides under the phone's status bar.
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
      put(right, k.width - margin, 'right', '#8a93a8');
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
