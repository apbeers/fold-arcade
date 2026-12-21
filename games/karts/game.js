// Kart Rally: a top-down kart race against three computer drivers, three laps, or against
// a friend on a second phone (Two phones on the title screen).
// The race itself (tracks, physics, drivers, laps, saving, HUD) is in race.js, shared
// with Kart Rally 3D; this file only draws the world from above, turning with your kart.

import { makeRaceGame, W, H, HW, wrapAngle } from './race.js';
export { _debug } from './race.js';

const ZOOM = 0.95;

export default makeRaceGame({
  title: 'Kart Rally',
  chat: true,
  background: '#2f7d3a',
  world: {
    draw(ctx, k, s, T) {
      const you = s.karts[s.me];
      // Camera: behind your kart, turning with it (smoothed so it doesn't wobble).
      s.camA += wrapAngle(you.a - s.camA) * 0.18;
      const cx = you.x + Math.cos(you.a) * 30, cy = you.y + Math.sin(you.a) * 30;

      ctx.fillStyle = T.grass;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.translate(W / 2, H * 0.6);
      ctx.scale(ZOOM, ZOOM);
      ctx.rotate(-Math.PI / 2 - s.camA);
      ctx.translate(-cx, -cy);

      // ground detail (only what's near)
      const near = (o, r) => Math.abs(o.x - you.x) < r && Math.abs(o.y - you.y) < r;
      ctx.fillStyle = T.tuft;
      for (const d of T.decor) if (!d.tree && near(d, 260)) ctx.fillRect(d.x, d.y, 3, 2);

      // road: kerbs, asphalt, centre line
      ctx.lineJoin = 'round';
      ctx.lineWidth = HW * 2 + 8; ctx.strokeStyle = '#f2f2f2'; ctx.stroke(T.path);
      ctx.setLineDash([10, 10]); ctx.strokeStyle = '#e0414f'; ctx.stroke(T.path); ctx.setLineDash([]);
      ctx.lineWidth = HW * 2; ctx.strokeStyle = '#41454f'; ctx.stroke(T.path);
      ctx.lineWidth = 1.5; ctx.setLineDash([10, 14]); ctx.strokeStyle = '#ffffff55'; ctx.stroke(T.path); ctx.setLineDash([]);

      // start line
      const p0 = T.pts[0];
      ctx.save();
      ctx.translate(p0[0], p0[1]); ctx.rotate(T.dir[0]);
      for (let i = 0; i < 10; i++) for (let j = 0; j < 2; j++) {
        ctx.fillStyle = (i + j) % 2 ? '#111' : '#fff';
        ctx.fillRect(-4 + j * 4, -HW + i * (HW / 5), 4, HW / 5);
      }
      ctx.restore();

      // boost pads
      for (const b of T.boosts) {
        const q = T.pts[b];
        ctx.save();
        ctx.translate(q[0], q[1]); ctx.rotate(T.dir[b]);
        ctx.fillStyle = '#ffd34d';
        ctx.fillRect(-10, -9, 20, 18);
        ctx.fillStyle = '#ff9f43';
        for (const o of [-5, 3]) { ctx.beginPath(); ctx.moveTo(o, -6); ctx.lineTo(o + 6, 0); ctx.lineTo(o, 6); ctx.lineTo(o + 2, 0); ctx.closePath(); ctx.fill(); }
        ctx.restore();
      }

      // karts
      for (const kt of s.karts) {
        ctx.save();
        ctx.translate(kt.x, kt.y); ctx.rotate(kt.a);
        ctx.fillStyle = '#00000040'; ctx.fillRect(-6, -3, 13, 8);           // shadow
        ctx.fillStyle = '#15171c';
        for (const [wx, wy] of [[-5, -5], [-5, 3], [3, -5], [3, 3]]) ctx.fillRect(wx, wy, 4, 2);
        ctx.fillStyle = kt.color;
        ctx.beginPath(); ctx.roundRect(-6, -3.5, 12, 7, 2.5); ctx.fill();
        ctx.fillStyle = '#ffffff60'; ctx.fillRect(3, -2.5, 2, 5);           // nose
        ctx.fillStyle = '#f4f4f4'; ctx.beginPath(); ctx.arc(-1.5, 0, 2.2, 0, Math.PI * 2); ctx.fill();  // helmet
        if (kt.boost > 0) { ctx.fillStyle = '#ffd34d'; ctx.fillRect(-9 - Math.random() * 3, -1.5, 3, 3); }
        ctx.restore();
      }

      // trees on top, so karts can pass "under" the edges
      for (const d of T.decor) {
        if (!d.tree || !near(d, 260)) continue;
        ctx.fillStyle = '#00000035'; ctx.beginPath(); ctx.arc(d.x + 2, d.y + 2, d.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = T.tree; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    },
  },
});
