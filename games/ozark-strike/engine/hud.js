// The flight display, drawn on the kit's 2D canvas in screen pixels: sights, speed, compass, radar, weapons, score.

import { FONT } from './font.js';
import { BigMap } from './big-map.js';
import { shared } from './light.js';
import { MAP, clamp, vec } from './maths.js';
import { KNOTS, TOWNS } from './places.js';
import { THREE } from './three.js';

export const WHITE = 'rgba(244,247,245,';
export const RED = 'rgba(255,96,62,';
export const SMALL = `600 14px ${FONT}`;
export const headingOf = (s) => Math.atan2(s.f.x, -s.f.z);
export class Hud {
  constructor(t) {
    this.w = t;
    this.g = null;
    this.feed = [];
    this.hm = 9;
    this.hk = false;
    this.msg = '';
    this.mt = 0;
    this.zone = '';
    this.zt = 9;
    this.tmp = vec(0, 0, 0);
    this.big = new BigMap(t);
  }
  hit(t) {
    this.hm = 0;
    this.hk = t;
  }
  note(t, e = 1.2) {
    this.msg = t;
    this.mt = e;
  }
  score(t, e) {
    this.feed.unshift({
      t: t,
      p: e,
      a: 0,
    });
    this.feed.length = Math.min(4, this.feed.length);
  }
  pr(t) {
    let e = this.tmp.copy(t).applyMatrix4(this.vp);
    let i = this.vp.elements;
    let n = i[3] * t.x + i[7] * t.y + i[11] * t.z + i[15];
    return n > 0 ? [(e.x * 0.5 + 0.5) * this.W, (-e.y * 0.5 + 0.5) * this.Hh, n] : null;
  }
  // What the jet carries, from the bottom right corner up (tap one to take it: pick()), and the score at the top left.
  // brief: only the one in hand (a phone in the cockpit: the rest is on its screens)
  arms(n, c, brief) {
    const g = this.g, small = this.W <= 620, size = Math.round((small ? 12.5 : 16) * (small ? 1 : c)), row = size * 1.55;
    const right = this.W - (small ? 12 : 26), rows = brief ? [[n.cur, '']] : [...n.order.map((id) => [id, n.A[id].key]), ['flares', '3']].sort((a, b) => a[1] - b[1]);
    let y = this.Hh - (small ? 14 : 30) - row * (rows.length - 1);
    this.rows = [];
    this.radar = null;
    g.textAlign = 'right';
    for (const [id, key] of rows) {
      const fl = id === 'flares', st = fl ? n.flare : n.st[id], a = n.A[id], on = n.cur === id, busy = st.r > 0;
      const left = id === 'gun' ? '\u221e' : fl ? (busy ? '' : '1') : busy ? '' : String(st.n);
      const name = fl ? (small ? 'FLARES' : 'Flares') : small ? a.short : a.name;
      g.font = `${on ? 700 : 500} ${size}px ${FONT}`;
      const wide = g.measureText(name).width + size * 3.4;
      if (on) {
        g.fillStyle = 'rgba(255,150,50,.24)';
        g.fillRect(right - wide - 6, y - row / 2, wide + 12, row);
      }
      g.fillStyle = on ? 'rgba(255,196,110,1)' : WHITE + (busy ? '.45)' : '.85)');
      g.fillText(left, right, y);
      g.fillText(name, right - size * 1.9, y);
      if (!small && !this.touch) {
        g.fillStyle = WHITE + '.45)';
        g.fillText(key, right - wide + size * 0.5, y);
      }
      // reloading, or the cannon's heat
      const part = id === 'gun' ? n.heat : busy ? 1 - st.r / (fl ? 6 : a.reload) : 0;
      if (part > 0.01) {
        g.fillStyle = id === 'gun' && part > 0.8 ? RED + '1)' : 'rgba(255,196,110,.9)';
        g.fillRect(right - wide, y + row / 2 - 2, wide * clamp(part, 0, 1), 2);
      }
      this.rows.push({ id, x: right - wide - 8, y: y - row / 2, w: wide + 20, h: row });
      y += row;
    }
  }
  points(r, c) {
    const g = this.g, small = this.W <= 620, x = small ? 12 : 26, y = this.top + (small ? 14 : 34), big = (small ? 19 : 32) * (small ? 1 : c);
    g.textAlign = 'left';
    g.fillStyle = WHITE + '.95)';
    g.font = `700 ${big}px ${FONT}`;
    g.fillText(r.score.toLocaleString(), x, y);
    g.font = `500 ${small ? 12 : 15 * c}px ${FONT}`;
    g.fillStyle = WHITE + '.75)';
    g.fillText(`${r.kills} destroyed${r.streak > 1 ? `  \u00b7  ${r.streak} in a row` : ''}`, x, y + big * 0.86);
    if (r.clock != null) {
      const t = Math.max(0, Math.ceil(r.clock));
      g.textAlign = 'center';
      g.fillStyle = t <= 10 ? RED + '1)' : WHITE + '.95)';
      g.font = `700 ${small ? 20 : 30 * c}px ${FONT}`;
      g.fillText(`${(t / 60) | 0}:${String(t % 60).padStart(2, '0')}`, this.W / 2, this.top + (small ? 50 : 72));
    }
  }
  // What a finger on the display means, in screen pixels: a weapon's name, 'x' for flares, 'map', 'wide', or null.
  pick(x, y) {
    if (this.big.on) return this.big.wide ? 'map' : 'wide';
    for (const r of this.rows || []) if (x >= r.x && y >= r.y && x <= r.x + r.w && y <= r.y + r.h) return r.id === 'flares' ? 'x' : r.id;
    const m = this.radar;
    return m && Math.hypot(x - m.x, y - m.y) < m.r + 10 ? 'map' : null;
  }
  // room: { W, H, d } the canvas in screen pixels and its sharpness, top: rows under the phone's status bar, touch; and the score
  draw(t, e, ctx, room) {
    let i = (this.g = ctx);
    this.W = room.W;
    this.Hh = room.H;
    this.d = room.d;
    this.top = room.top;
    this.touch = room.touch;
    let n = t.weapons;
    let r = t.jet;
    let a = this.W;
    let o = this.Hh;
    let l = t.cam;
    i.setTransform(this.d, 0, 0, this.d, 0, 0);
    this.vp = new THREE.Matrix4().multiplyMatrices(l.projectionMatrix, l.matrixWorldInverse);
    i.lineJoin = 'round';
    i.textBaseline = 'middle';
    let c = clamp(Math.min(a / 1280, o / 720), 0.72, 1.25);
    let h = a / 2;
    let d = o / 2;
    i.shadowColor = 'rgba(0,0,0,.55)';
    i.shadowBlur = 3;
    this.hm += e;
    this.mt -= e;
    let u = (v, M, g, E = 'center', _ = SMALL, T = WHITE + '.95)') => {
      i.font = _;
      i.textAlign = E;
      i.fillStyle = T;
      i.fillText(v, M, g);
    };
    let m = t.cp && a >= 900;
    let x = m ? 'rgba(96,255,128,' : WHITE;
    let y = this.big.on && !t.pod;
    if (!y && !m) this.arms(n, c, t.cp);
    if (!y || a > 900) this.points(room, c);
    if (y) {
      this.big.draw(t, i, a, o, this.d, this);
      i.textBaseline = 'middle';
      i.shadowColor = 'rgba(0,0,0,.55)';
      i.shadowBlur = 3;
    }
    if (!t.dead) {
      let v = t.pod;
      let M = this.pr(vec(0, 0, 0).copy(r.p).addScaledVector(r.f, 2200));
      let g = t.cp && Math.abs(t.input.lookX) + Math.abs(t.input.lookY) < 0.05;
      let E = g ? d + (0.245 * o) / (2 * Math.tan(((l.fov + 6) * Math.PI) / 360)) : 1000000000;
      let _ = [];
      for (let R of t.targets.list) {
        let L = R.p.distanceTo(r.p);
        if (L > (R.air ? 7500 : n.cur === 'agm' || n.A[n.cur].kind === 'gps' ? 7000 : R.road ? 4500 : 3200)) {
          continue;
        }
        let P = this.pr(R.p);
        if (!(!P || P[0] < -20 || P[0] > a + 20 || P[1] < -20 || P[1] > Math.min(o + 20, E))) {
          _.push([R, P, L]);
        }
      }
      let T = o / (2 * Math.tan((l.fov * Math.PI) / 360));
      i.shadowBlur = 0;
      for (let [R, L, P] of _) {
        let F = P < 7500 ? clamp(1.15 - P / 7500, 0.28, 1) : 0;
        let I = (R.r * T) / Math.max(L[2], 1);
        let V = L[1] - Math.max(9, I * 1.12 + 7);
        let O = 4.4 * c;
        i.fillStyle = (R.kind === 'rainbow' ? 'rgba(255,128,222,' : R.air ? 'rgba(255,170,60,' : RED) + F + ')';
        i.beginPath();
        if (R.air) {
          i.moveTo(L[0], V + O);
          i.lineTo(L[0] - O, V - O * 0.5);
          i.lineTo(L[0], V - O);
          i.lineTo(L[0] + O, V - O * 0.5);
        } else {
          i.rect(L[0] - O * 0.8, V - O * 0.8, O * 1.6, O * 1.6);
        }
        i.fill();
        let z = Math.hypot(L[0] - h, L[1] - d);
        if (!y && !m && z < (a <= 620 ? 40 : 190 * c) && P < 5200 && R !== n.t) {
          u(
            P < 1000 ? Math.round(P / 10) * 10 + 'm' : (P / 1000).toFixed(1) + 'km',
            L[0],
            V - 13,
            'center',
            `600 13px ${FONT}`,
            WHITE + F + ')',
          );
        }
      }
      i.shadowBlur = 3;
      if (m && g && t.glass) {
        this.glass(t, c, headingOf(r));
      }
      if (t.set.labels && !v && !y && !m) {
        for (let [R, L, P, F] of TOWNS) {
          let I = Math.hypot(L - r.p.x, P - r.p.z);
          if (I < F * 0.8 || I > 9500) {
            continue;
          }
          let V = this.pr(vec(L, this.w.heightAt(L, P) + 90, P));
          if (!V || V[1] > E - 18) {
            continue;
          }
          let O = clamp(1.1 - I / 9500, 0, 0.8);
          i.strokeStyle = WHITE + O * 0.5 + ')';
          i.lineWidth = 1;
          i.beginPath();
          i.moveTo(V[0], V[1]);
          i.lineTo(V[0], V[1] + 16);
          i.stroke();
          u(R, V[0], V[1] - 8, 'center', `600 14px ${FONT}`, WHITE + O + ')');
        }
      }
      if (n.t) {
        let R = this.pr(n.t.p);
        if (R) {
          let L = 1 - n.prog;
          let P = Math.max(15 * c, ((n.t.r * T) / R[2]) * 1.25) + L * 42 * c;
          let F = P * 0.42;
          let I = n.locked ? RED + '1)' : x + '.9)';
          i.strokeStyle = I;
          i.lineWidth = n.locked ? 2.6 : 1.8;
          i.save();
          i.translate(R[0], R[1]);
          i.rotate(L * 0.8);
          i.beginPath();
          for (let [O, z] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ]) {
            i.moveTo(O * P, z * (P - F));
            i.lineTo(O * P, z * P);
            i.lineTo(O * (P - F), z * P);
          }
          i.stroke();
          i.restore();
          let V = n.t.p.distanceTo(r.p);
          u(n.locked ? 'LOCKED' : 'LOCKING', R[0], R[1] + P + 14 * c, 'center', `700 ${15 * c}px ${FONT}`, I);
          u(
            `${n.t.name}  ${(V / 1000).toFixed(1)} km`,
            R[0],
            R[1] + P + 30 * c,
            'center',
            `500 ${13.5 * c}px ${FONT}`,
            x + '.85)',
          );
        }
      }
      if (v) {
        this.drawPod(t, u, c);
      } else if (M) {
        let [R, L] = M;
        i.shadowBlur = m ? 0 : 3;
        i.strokeStyle = x + '.92)';
        i.lineWidth = 1.7;
        i.fillStyle = x + '.95)';
        i.beginPath();
        i.arc(R, L, 1.9, 0, 7);
        i.fill();
        if (n.cur === 'gun') {
          let F = 13 * c + n.heat * 5;
          i.beginPath();
          for (let O = 0; O < 4; O++) {
            let z = (O * Math.PI) / 2;
            i.moveTo(R + Math.cos(z) * F, L + Math.sin(z) * F);
            i.lineTo(R + Math.cos(z) * (F + 9 * c), L + Math.sin(z) * (F + 9 * c));
          }
          i.stroke();
          if (n.heat > 0.02) {
            i.strokeStyle = n.jam > 0 || n.heat > 0.8 ? RED + '1)' : x + '.7)';
            i.lineWidth = 3;
            i.beginPath();
            i.arc(R, L, 31 * c, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5 * n.heat);
            i.stroke();
            if (n.jam > 0) {
              u('OVERHEATED', R, L + 48 * c, 'center', SMALL, RED + '1)');
            }
          }
          let I = null;
          let V = 0.35;
          for (let O of t.targets.list) {
            if (O.p.distanceTo(r.p) > 2300) {
              continue;
            }
            let q = vec(0, 0, 0).subVectors(O.p, r.p).angleTo(r.f);
            if (q < V) {
              V = q;
              I = O;
            }
          }
          if (I) {
            let O = I.p.distanceTo(r.p);
            let z = O / n.A.gun.v0;
            let q = I.p.clone().addScaledVector(I.v, z).addScaledVector(r.v, -z).addScaledVector(r.f, 0);
            q.y += 4.9 * z * z;
            let X = this.pr(q);
            if (X) {
              i.strokeStyle = 'rgba(255,190,90,.95)';
              i.lineWidth = 1.8;
              i.beginPath();
              i.arc(X[0], X[1], 7 * c, 0, 7);
              i.stroke();
            }
          }
        } else if (n.A[n.cur].kind === 'gps' && r.ground) {
          i.beginPath();
          i.arc(R, L, 9 * c, 0, 7);
          i.stroke();
        } else if (n.A[n.cur].kind === 'gps') {
          let F = n.cur === 'nuke';
          i.beginPath();
          i.arc(R, L, 9 * c, 0, 7);
          i.stroke();
          if (n.cur === 'carpet') {
            this.carpet(t, c, E);
          }
          let I = this.pr(n.ccip);
          let V = I && I[1] < o - 40 && I[1] > 0 && I[0] > 0 && I[0] < a;
          let O = n.gps ? RED + '1)' : x + '.95)';
          i.strokeStyle = i.fillStyle = O;
          if (V) {
            i.lineWidth = 1.2;
            i.setLineDash([5, 5]);
            i.beginPath();
            i.moveTo(R, L + 10 * c);
            i.lineTo(I[0], I[1] - 16 * c);
            i.stroke();
            i.setLineDash([]);
            i.lineWidth = 2;
            i.beginPath();
            i.arc(I[0], I[1], 15 * c, 0, 7);
            i.moveTo(I[0] + 3, I[1]);
            i.arc(I[0], I[1], 3, 0, 7);
            i.stroke();
            u(F ? 'GROUND ZERO' : n.gps ? 'GPS LOCK' : 'IMPACT POINT', I[0], I[1] + 27 * c, 'center', SMALL, O);
          } else {
            let z = Math.min(o * 0.8, E - 22);
            i.beginPath();
            i.moveTo(h - 11, z);
            i.lineTo(h + 11, z);
            i.lineTo(h, z + 12);
            i.fill();
            u(`${n.gps ? 'GPS LOCK' : 'Impact point below you'}  \xB7  ${t.input.mode === 'keys' ? 'hold right mouse' : 'hold R'} for the bomb camera`, h, z - 14, 'center', SMALL, O);
          }
        } else {
          let F = Math.min(o * 0.4, Math.tan(n.A[n.cur].cone) * T);
          i.strokeStyle = WHITE + (n.t ? '.28)' : '.5)');
          i.lineWidth = 1.4;
          i.setLineDash([n.cur === 'ir' ? 200 : 14, n.cur === 'ir' ? 0 : 9]);
          i.beginPath();
          i.arc(R, L, F, 0, 7);
          i.stroke();
          i.setLineDash([]);
          i.strokeStyle = x + '.9)';
          i.beginPath();
          i.moveTo(R - 12 * c, L);
          i.lineTo(R - 5, L);
          i.moveTo(R + 5, L);
          i.lineTo(R + 12 * c, L);
          i.stroke();
        }
        let P = this.pr(vec(0, 0, 0).copy(r.p).addScaledVector(r.v, 8));
        if (P && !m && !r.ground && Math.hypot(P[0] - R, P[1] - L) > 12) {
          i.strokeStyle = x + '.55)';
          i.lineWidth = 1.3;
          i.beginPath();
          i.arc(P[0], P[1], 5, 0, 7);
          i.moveTo(P[0] - 13, P[1]);
          i.lineTo(P[0] - 5, P[1]);
          i.moveTo(P[0] + 5, P[1]);
          i.lineTo(P[0] + 13, P[1]);
          i.moveTo(P[0], P[1] - 5);
          i.lineTo(P[0], P[1] - 10);
          i.stroke();
        }
        if (t.simple && !r.ground) {
          let F = this.pr(vec(0, 0, 0).copy(r.p).addScaledVector(t.aim, 2200));
          if (F) {
            i.strokeStyle = 'rgba(150,215,255,.95)';
            i.lineWidth = 2;
            i.beginPath();
            i.arc(F[0], F[1], 17 * c, 0, 7);
            i.stroke();
          }
        } else if (t.set.steer === 'hold' && t.input.mode === 'keys') {
          let F = 62 * c;
          let I = R + t.input.sx * F;
          let V = L - t.input.sy * F * (t.set.invert ? -1 : 1);
          i.strokeStyle = x + '.16)';
          i.lineWidth = 1;
          i.beginPath();
          i.arc(R, L, F, 0, 7);
          i.stroke();
          i.fillStyle = 'rgba(150,215,255,.95)';
          i.beginPath();
          i.arc(I, V, 3.6, 0, 7);
          i.fill();
        }
      }
      i.shadowBlur = 3;
      for (let R of n.incoming()) {
        let L = this.pr(R.p);
        if (L) {
          i.strokeStyle = RED + '1)';
          i.lineWidth = 2;
          i.strokeRect(L[0] - 9, L[1] - 9, 18, 18);
        }
      }
      let S = h - 250 * c;
      let w = h + 250 * c;
      let p = `600 ${31 * c}px ${FONT}`;
      let C = `500 ${14 * c}px ${FONT}`;
      if (!m) {
        if (a > 620) {
          u(Math.round(r.spd * KNOTS), S, d, 'right', p);
          u('KNOTS', S, d + 23 * c, 'right', C, WHITE + '.7)');
          u(Math.round(r.agl), w, d, 'left', p, r.agl < 90 && !r.ground ? RED + '1)' : WHITE + '.95)');
          u('M ABOVE GROUND', w, d + 23 * c, 'left', C, WHITE + '.7)');
          let R = 92 * c;
          let L = S + 13 * c;
          i.fillStyle = WHITE + '.2)';
          i.fillRect(L, d - R / 2, 4, R);
          i.fillStyle = r.ab > 0.3 ? 'rgba(255,150,50,1)' : WHITE + '.95)';
          let P = clamp(r.thr, 0, 1);
          i.fillRect(L, d + R / 2 - R * P, 4, R * P);
          if (r.ab > 0.3) {
            u('AFTERBURNER', S, d - 28 * c, 'right', C, 'rgba(255,170,70,1)');
          }
          if (r.gear > 0.5) {
            u('GEAR DOWN', S, d + 42 * c, 'right', C, 'rgba(150,230,170,1)');
          }
        } else {
          u(Math.round(r.spd * KNOTS) + ' knots', 14, o * 0.42, 'left', `600 20px ${FONT}`);
          u(Math.round(r.agl) + ' m', a - 14, o * 0.42, 'right', `600 20px ${FONT}`);
        }
      }
      const Y = this.top - (a <= 620 ? 12 : 0);
      let A = ((Math.atan2(r.f.x, -r.f.z) * 180) / Math.PI + 360) % 360;
      let N = Math.min(210 * c, a * 0.3);
      i.save();
      i.beginPath();
      i.rect(h - N, Y, N * 2, 60);
      i.clip();
      for (let R = -60; R <= 60; R += 1) {
        let L = Math.round(A) + R;
        let P = h + ((L - A) * N) / 55;
        let F = ((L % 360) + 360) % 360;
        let I = 1 - Math.abs(R) / 60;
        if (F % 45 === 0) {
          u(
            ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][F / 45],
            P,
            Y + 26,
            'center',
            `700 ${17 * c}px ${FONT}`,
            WHITE + I + ')',
          );
        } else {
          if (F % 15 === 0) {
            u(F, P, Y + 26, 'center', `500 13px ${FONT}`, WHITE + I * 0.75 + ')');
          } else {
            if (F % 5 === 0) {
              i.fillStyle = WHITE + I * 0.5 + ')';
              i.fillRect(P, Y + 23, 1, 6);
            }
          }
        }
      }
      i.restore();
      i.fillStyle = WHITE + '1)';
      i.beginPath();
      i.moveTo(h - 5, Y + 42);
      i.lineTo(h + 5, Y + 42);
      i.lineTo(h, Y + 36);
      i.fill();
      if (t.warn) {
        let R = performance.now() % 500 < 330;
        let L = {
          missile: `MISSILE INCOMING \u2014 FLARES${t.input.mode === 'keys' ? ' [3]' : ''}`,
          pull: 'PULL UP',
          stall: 'STALL \u2014 ADD THROTTLE',
          bounds: `RETURN TO COMBAT AREA  ${Math.ceil(t.out)}`,
        }[t.warn];
        if (R) {
          u(L, h, o * (a <= 620 ? 0.36 : 0.27), 'center', `700 ${27 * c}px ${FONT}`, RED + '1)');
        }
      }
      if (t.hp < 100) {
        let R = 200 * c;
        i.fillStyle = 'rgba(0,0,0,.35)';
        i.fillRect(h - R / 2, o - 34, R, 6);
        i.fillStyle = t.hp < 35 ? RED + '1)' : WHITE + '.95)';
        i.fillRect(h - R / 2, o - 34, (R * t.hp) / 100, 6);
      }
    }
    if (this.hm < 0.28 && !t.pod) {
      let v = this.pr(vec(0, 0, 0).copy(r.p).addScaledVector(r.f, 2200)) || [h, d];
      let M = 1 - this.hm / 0.28;
      let g = 9 * c + this.hm * 22;
      i.strokeStyle = (this.hk ? RED : WHITE) + M + ')';
      i.lineWidth = this.hk ? 3.4 : 2.2;
      i.beginPath();
      for (let [E, _] of [
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ]) {
        i.moveTo(v[0] + E * g, v[1] + _ * g);
        i.lineTo(v[0] + E * (g + 9 * c), v[1] + _ * (g + 9 * c));
      }
      i.stroke();
    }
    let f = a <= 620 ? this.top + 66 : o * 0.225;
    for (let v of this.feed) {
      v.a += e;
      let M = clamp(v.a * 8, 0, 1) * clamp(3.4 - v.a, 0, 1);
      if (M > 0) {
        i.font = `600 ${18 * c}px ${FONT}`;
        let g = i.measureText(v.t + '  ').width;
        let E = v.p < 0;
        let _ = (E ? '\u2212' : '+') + Math.abs(v.p);
        let T = i.measureText(_).width;
        let S = h - (g + T) / 2;
        u(v.t, S, f, 'left', i.font, WHITE + M + ')');
        u(_, S + g, f, 'left', `700 ${18 * c}px ${FONT}`, E ? RED + M + ')' : `rgba(255,180,70,${M})`);
        f += 23 * c;
      }
    }
    this.feed = this.feed.filter((v) => v.a < 3.4);
    if (this.mt > 0) {
      u(this.msg, h, o * 0.6, 'center', `600 ${17 * c}px ${FONT}`, WHITE + clamp(this.mt * 3, 0, 1) + ')');
    }
    let b = '';
    for (let [v, M, g, E] of TOWNS) {
      if (Math.hypot(M - r.p.x, g - r.p.z) < E) {
        b = v;
        break;
      }
    }
    if (b && b !== this.zone) {
      this.zone = b;
      this.zt = 0;
    }
    this.zt += e;
    if (this.zt < 3.6 && !t.warn && !y) {
      let v = clamp(this.zt * 3, 0, 1) * clamp((3.6 - this.zt) * 2, 0, 1);
      u(this.zone, h, this.top + (a <= 620 ? (room.clock == null ? 46 : 78) : o * 0.165), 'center', `600 ${25 * c}px ${FONT}`, WHITE + v + ')');
    }
    if (!m && !(t.cp && a <= 620) && !(y && a < this.big.size(a, o) + 2 * (30 + 184 * c))) {
      this.map(t, c);
    }
    i.shadowBlur = 0;
  }
  glass(t, e, i) {
    let n = (this.holo ||= {
      c: new OffscreenCanvas(1, 1),
      a: new OffscreenCanvas(1, 1),
      b: new OffscreenCanvas(1, 1),
    });
    let r = this.d;
    let a = 10;
    let o = Math.floor(t.glass[0]) - a;
    let l = Math.floor(t.glass[1]) - a;
    let c = Math.ceil((t.glass[2] - t.glass[0] + a * 2) * r);
    let h = Math.ceil((t.glass[3] - t.glass[1] + a * 2) * r);
    if (c < 40 || h < 40 || c > 6000) {
      return;
    }
    if (!n.g || c > n.c.width || h > n.c.height || c < n.c.width * 0.5) {
      for (let [Z, xt] of [
        ['c', 1],
        ['a', 3],
        ['b', 7],
      ]) {
        n[Z].width = Math.ceil((c * 1.12) / xt);
        n[Z].height = Math.ceil((h * 1.12) / xt);
      }
      n.g = n.c.getContext('2d');
      n.ga = n.a.getContext('2d');
      n.gb = n.b.getContext('2d');
    }
    let d = n.g;
    d.setTransform(1, 0, 0, 1, 0, 0);
    d.clearRect(0, 0, n.c.width, n.c.height);
    d.setTransform(r, 0, 0, r, -o * r, -l * r);
    d.lineJoin = d.lineCap = 'round';
    d.textBaseline = 'middle';
    let u = t.jet;
    let m = t.weapons;
    let [x, y, f, b] = t.glass;
    let v = (x + f) / 2;
    let M = (Z) => `rgba(72,255,110,${Z})`;
    let g = Math.PI / 180;
    let E = f - x;
    let _ = b - y;
    let T = Math.min(_, E * 0.93);
    let S = (Z) => `600 ${Math.round(T * Z)}px ${FONT}`;
    let w = Math.asin(clamp(u.f.y, -1, 1)) / g;
    let p = (Z, xt) =>
      this.pr(
        vec(Math.sin(i + Z * g) * Math.cos(xt * g), Math.sin(xt * g), -Math.cos(i + Z * g) * Math.cos(xt * g))
          .multiplyScalar(2200)
          .add(u.p),
      );
    let C = (Z, xt, Rt, vt, Ft) => {
      d.font = S(Ft);
      d.textAlign = vt;
      d.fillStyle = M(1);
      d.fillText(Z, xt, Rt);
    };
    let A = Math.max(1.25, _ * 0.0068);
    let N = (Z, xt = []) => {
      d.setLineDash(xt);
      d.strokeStyle = M(1);
      d.lineWidth = A;
      d.stroke(Z);
      d.strokeStyle = 'rgba(224,255,230,.55)';
      d.lineWidth = A * 0.42;
      d.stroke(Z);
      d.setLineDash([]);
    };
    d.save();
    d.beginPath();
    if (d.roundRect) {
      d.roundRect(x, y, E, _, _ * 0.16);
    } else {
      d.rect(x, y, E, _);
    }
    d.clip();
    d.save();
    d.beginPath();
    d.rect(x, y + _ * 0.215, E, _);
    d.clip();
    let R = new Path2D();
    let L = new Path2D();
    for (let Z = Math.ceil((w - 11) / 5) * 5; Z <= w + 11; Z += 5) {
      if (Z > 88 || Z < -88) {
        continue;
      }
      let [xt, Rt] = Z ? [1.5, 4.2] : [1.5, 9];
      let vt = Z < 0 ? L : R;
      for (let Ft of [1, -1]) {
        let zt = p(xt * Ft, Z);
        let qt = p(Rt * Ft, Z);
        if (!zt || !qt) {
          continue;
        }
        let we = qt[0] - zt[0];
        let Ye = qt[1] - zt[1];
        let oe = Math.hypot(we, Ye) || 1;
        let Ht = (Z > 0 ? 1 : -1) * _ * 0.03;
        let he = (-Ye / oe) * Ft;
        let Ue = (we / oe) * Ft;
        vt.moveTo(zt[0], zt[1]);
        vt.lineTo(qt[0], qt[1]);
        if (Z) {
          vt.lineTo(qt[0] + he * Ht, qt[1] + Ue * Ht);
          C(Math.abs(Z), qt[0] + (we / oe) * _ * 0.06, qt[1] + (Ye / oe) * _ * 0.06, 'center', 0.06);
        }
      }
    }
    N(R);
    N(L, [_ * 0.03, _ * 0.02]);
    d.restore();
    let P = new Path2D();
    let F = u.spd > 25 && this.pr(vec(0, 0, 0).copy(u.p).addScaledVector(u.v, 8));
    if (F) {
      let Z = _ * 0.028;
      P.moveTo(F[0] + Z, F[1]);
      P.arc(F[0], F[1], Z, 0, 6.2832);
      P.moveTo(F[0] - Z * 3, F[1]);
      P.lineTo(F[0] - Z, F[1]);
      P.moveTo(F[0] + Z, F[1]);
      P.lineTo(F[0] + Z * 3, F[1]);
      P.moveTo(F[0], F[1] - Z);
      P.lineTo(F[0], F[1] - Z * 2.2);
    }
    let I = (i / g + 360) % 360;
    let V = y + _ * 0.085;
    for (let Z = -16; Z <= 16; Z++) {
      let xt = Math.round(I) + Z;
      let Rt = ((xt % 360) + 360) % 360;
      let vt = v + (xt - I) * E * 0.0165;
      if (!(Rt % 5)) {
        P.moveTo(vt, V + _ * 0.045);
        P.lineTo(vt, V + _ * (Rt % 10 ? 0.062 : 0.078));
        if (Rt % 10 === 0) {
          C(String(Rt / 10).padStart(2, '0'), vt, V + _ * 0.01, 'center', 0.065);
        }
      }
    }
    P.moveTo(v - _ * 0.02, y + _ * 0.195);
    P.lineTo(v, y + _ * 0.168);
    P.lineTo(v + _ * 0.02, y + _ * 0.195);
    let O = y + _ * 0.46;
    let z = T * 0.105;
    let q = T * 0.245;
    let X = x + E * 0.035;
    let et = f - E * 0.035;
    d.clearRect(X - 4, O - z / 2 - 3, q + 8, z + 6);
    d.clearRect(et - q - 4, O - z / 2 - 3, q + 8, z + 6);
    P.rect(X, O - z / 2, q, z);
    P.rect(et - q, O - z / 2, q, z);
    N(P);
    C(Math.round(u.spd * KNOTS), X + q - E * 0.015, O + 1, 'right', 0.088);
    C(Math.round(u.agl), et - E * 0.015, O + 1, 'right', 0.088);
    d.clearRect(X - 2, O - z * 0.95 - T * 0.034, T * 0.125, T * 0.064);
    d.clearRect(et - T * 0.15, O - z * 0.95 - T * 0.034, T * 0.152, T * 0.064);
    C('KNOTS', X + E * 0.01, O - z * 0.95, 'left', 0.05);
    C('M AGL', et - E * 0.01, O - z * 0.95, 'right', 0.05);
    C('G ' + u.g.toFixed(1), X, O + _ * 0.125, 'left', 0.06);
    C('M ' + (u.spd / 340).toFixed(2), X, O + _ * 0.195, 'left', 0.06);
    if (u.ab > 0.3) {
      C('A/B', X, O + _ * 0.265, 'left', 0.06);
    }
    if (u.gear > 0.5) {
      C('GEAR', X, O + _ * 0.335, 'left', 0.06);
    }
    C(m.A[m.cur].short + (m.cur === 'gun' ? '' : ' ' + m.st[m.cur].n), et, O + _ * 0.125, 'right', 0.06);
    C('ARM', et, O + _ * 0.195, 'right', 0.06);
    if (m.t) {
      C((m.t.p.distanceTo(u.p) / 1000).toFixed(1) + ' KM', et, O + _ * 0.265, 'right', 0.06);
    }
    d.restore();
    let it = this.g;
    let bt = n.c.width / 3;
    let It = n.c.height / 3;
    n.ga.clearRect(0, 0, bt + 1, It + 1);
    n.ga.drawImage(n.c, 0, 0, n.a.width, n.a.height);
    n.gb.clearRect(0, 0, n.b.width, n.b.height);
    n.gb.drawImage(n.a, 0, 0, n.b.width, n.b.height);
    let [k, U, Y, j] = t.glassEdge || t.glass;
    let D = n.c.width / r;
    let G = n.c.height / r;
    let Q = (shared.uNight.value ? 0.84 : 1) * (0.985 + 0.015 * Math.sin(performance.now() * 0.021));
    let K = (Z, xt, Rt = 0) => {
      it.globalAlpha = xt * Q;
      it.drawImage(Z, o, l + Rt, D, G);
    };
    it.save();
    it.shadowBlur = 0;
    it.shadowColor = 'transparent';
    it.beginPath();
    it.rect(k, U, Y - k, j - U);
    it.clip();
    let [ot, rt] = this.bloom || [0.17, 0.19];
    K(n.b, ot);
    K(n.a, rt);
    K(n.c, 0.05, -_ * 0.012);
    K(n.c, 1);
    it.restore();
  }
  carpet(t, e, i) {
    let n = this.g;
    let r = t.weapons;
    let a = t.jet;
    let o = Math.hypot(a.v.x, a.v.z) || 1;
    let l = r.stick ? r.stick.n : 5;
    let c = [];
    for (let h = 0; h < l; h++) {
      let d = r.ccip.x + (a.v.x / o) * 62 * h;
      let u = r.ccip.z + (a.v.z / o) * 62 * h;
      let m = this.pr(vec(d, this.w.heightAt(d, u), u));
      if (m && m[1] < Math.min(this.Hh - 20, i)) {
        c.push(m);
      }
    }
    n.save();
    n.strokeStyle = RED + '.95)';
    n.lineWidth = 1.6;
    n.beginPath();
    c.forEach((h, d) => (d ? n.lineTo(h[0], h[1]) : n.moveTo(h[0], h[1])));
    n.stroke();
    n.beginPath();
    for (let h of c) {
      let d = clamp((60 * this.Hh) / h[2], 4, 13) * e;
      n.moveTo(h[0] + d, h[1]);
      n.ellipse(h[0], h[1], d, d * 0.55, 0, 0, 7);
    }
    n.stroke();
    n.restore();
  }
  drawPod(t, e, i) {
    let n = this.g;
    let r = t.weapons;
    let a = this.W / 2;
    let o = this.Hh / 2;
    let l = r.gps ? RED + '1)' : WHITE + '.95)';
    let c = 46 * i;
    n.strokeStyle = l;
    n.lineWidth = 1.8;
    n.beginPath();
    n.moveTo(a - c * 3, o);
    n.lineTo(a - c * 0.4, o);
    n.moveTo(a + c * 0.4, o);
    n.lineTo(a + c * 3, o);
    n.moveTo(a, o - c * 2.4);
    n.lineTo(a, o - c * 0.4);
    n.moveTo(a, o + c * 0.4);
    n.lineTo(a, o + c * 2.4);
    n.stroke();
    n.strokeRect(a - c, o - c, c * 2, c * 2);
    e(
      r.cur === 'nuke' ? 'GROUND ZERO' : r.gps ? 'GPS LOCK' : 'IMPACT POINT',
      a,
      o + c + 18,
      'center',
      `700 ${17 * i}px ${FONT}`,
      l,
    );
    e(`Fall time ${r.ctof.toFixed(1)} s   Range ${(r.ccip.distanceTo(t.jet.p) / 1000).toFixed(1)} km`, a, o + c + 38, 'center', SMALL);
  }
  map(t, e) {
    let i = this.g;
    let n = t.jet;
    let r = this.W <= 620 ? 40 : 92 * e;
    let a = (this.W <= 620 ? 12 : 22) + r;
    let o = this.Hh - (this.W <= 620 ? 12 : 24) - r;
    this.radar = { x: a, y: o, r };
    let l = Math.atan2(n.f.x, -n.f.z);
    let c = 3200;
    let h = r / c;
    i.save();
    i.shadowBlur = 0;
    i.beginPath();
    i.arc(a, o, r, 0, 7);
    i.clip();
    i.fillStyle = '#1c2a22';
    i.fillRect(a - r, o - r, r * 2, r * 2);
    i.translate(a, o);
    i.rotate(-l);
    i.globalAlpha = shared.uNight.value ? 0.42 : 0.82;
    this.w.radarMap(i, n.p.x, n.p.z, r * 1.05, h);
    i.globalAlpha = 1;
    i.strokeStyle = RED + '.9)';
    i.lineWidth = 2;
    i.strokeRect((MAP.x0 + 500 - n.p.x) * h, (MAP.z0 + 500 - n.p.z) * h, (MAP.w - 1000) * h, (MAP.h - 1000) * h);
    for (let m of t.targets.list) {
      let x = (m.p.x - n.p.x) * h;
      let y = (m.p.z - n.p.z) * h;
      let f = Math.hypot(x, y);
      if (!(f > r * 2.2)) {
        if (f > r - 5) {
          if (!m.air) {
            continue;
          }
          x *= (r - 5) / f;
          y *= (r - 5) / f;
        }
        i.fillStyle = m === t.weapons.t ? '#fff' : m.kind === 'rainbow' ? '#ff80de' : m.air ? '#ffae3d' : m.road ? '#ff2f1c' : '#ff8a70';
        i.beginPath();
        if (m.air) {
          i.arc(x, y, m.kind === 'heavy' ? 4 : 2.9, 0, 7);
        } else {
          i.rect(x - 2.6, y - 2.6, 5.2, 5.2);
        }
        i.fill();
      }
    }
    if (t.weapons.A[t.weapons.cur].kind === 'gps') {
      let m = t.weapons.ccip;
      i.strokeStyle = '#fff';
      i.lineWidth = 1.5;
      i.beginPath();
      i.arc((m.x - n.p.x) * h, (m.z - n.p.z) * h, 5, 0, 7);
      i.stroke();
    }
    i.restore();
    i.strokeStyle = WHITE + '.55)';
    i.lineWidth = 1.5;
    i.beginPath();
    i.arc(a, o, r, 0, 7);
    i.stroke();
    i.fillStyle = '#fff';
    i.beginPath();
    i.moveTo(a, o - 8);
    i.lineTo(a + 6, o + 6);
    i.lineTo(a, o + 3);
    i.lineTo(a - 6, o + 6);
    i.fill();
    let d = a + Math.sin(-l) * (r - 9);
    let u = o - Math.cos(-l) * (r - 9);
    i.font = `700 13px ${FONT}`;
    i.textAlign = 'center';
    i.fillText('N', d, u);
  }
}
