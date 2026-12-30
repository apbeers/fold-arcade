// The map of the whole area (M).

import { FONT } from './font.js';
import { MAP, MAP_MIDDLE, clamp } from './maths.js';
import { RUNWAYS, TOWNS } from './places.js';

export const town = (s, t, e, i) => [s, (e + 94.1) * 89800, -(t - 36.335) * 110960, i];
export const MAP_TOWNS = [
  town('Rogers', 36.332, -94.118, 1),
  town('Bentonville', 36.3728, -94.2088, 1),
  town('Springdale', 36.1867, -94.1288, 1),
  town('Fayetteville', 36.0626, -94.1574, 1),
  town('Bella Vista', 36.4668, -94.271),
  town('Lowell', 36.2554, -94.1308),
  town('Pea Ridge', 36.454, -94.1152),
  town('Centerton', 36.3598, -94.2852),
  town('Gravette', 36.422, -94.4535),
  town('Siloam Springs', 36.1881, -94.5405),
  town('Eureka Springs', 36.4012, -93.738),
  town('Garfield', 36.4484, -93.9744),
  town('Huntsville', 36.0862, -93.7413),
  town('Gentry', 36.2676, -94.4847),
  town('XNA airport', 36.2819, -94.3068),
  town('Beaver Lake', 36.3, -93.93),
];
export const mapFont = (s, t = 600) => `${t} ${s}px ${FONT}`;
export class BigMap {
  constructor(t) {
    this.w = t;
    this.on = false;
    this.wide = false;
    this.key = '';
  }
  view() {
    return this.wide
      ? {
          x: MAP_MIDDLE.x - 42000,
          z: MAP_MIDDLE.z - 42000,
          w: 84000,
          h: 84000,
        }
      : {
          x: MAP.x0,
          z: MAP.z0,
          w: MAP.w,
          h: MAP.h,
        };
  }
  build(t, e) {
    let i = this.view();
    let n = Math.round(t * e);
    let r = Math.round((n * i.w) / i.h);
    let a = n / i.h;
    let o = (E) => (E - i.x) * a;
    let l = (E) => (E - i.z) * a;
    let c = () => {
      let E = new OffscreenCanvas(1, 1);
      E.width = r;
      E.height = n;
      return E;
    };
    let h = (this.photo = c());
    let d = h.getContext('2d');
    let u = this.w.farImg;
    let m = this.w.lowImg;
    let x = this.w.roads;
    if (this.wide) {
      let E = u.width / (2 * MAP_MIDDLE.r);
      let _ = u.height / (2 * MAP_MIDDLE.r);
      d.drawImage(u, (i.x - MAP_MIDDLE.x + MAP_MIDDLE.r) * E, (i.z - MAP_MIDDLE.z + MAP_MIDDLE.r) * _, i.w * E, i.h * _, 0, 0, r, n);
    }
    d.imageSmoothingQuality = 'high';
    d.drawImage(m, o(MAP.x0), l(MAP.z0), MAP.w * a, MAP.h * a);
    d.fillStyle = 'rgba(8,20,18,.30)';
    d.fillRect(0, 0, r, n);
    let y = (this.lines = c());
    let f = y.getContext('2d');
    f.lineJoin = f.lineCap = 'round';
    let b = (E, _, T) => {
      f.beginPath();
      for (let S = _; S < E.length; S += 2) {
        f[S === _ ? 'moveTo' : 'lineTo'](o(E[S] * T), l(E[S + 1] * T));
      }
      f.stroke();
    };
    if (this.wide) {
      for (let [E, _, T] of [
        [1, 1.1, 'rgba(255,255,255,.55)'],
        [2, 2.6, '#ffd76a'],
      ]) {
        f.lineWidth = _ * e;
        f.strokeStyle = T;
        for (let S of x.w) {
          if (S[0] === E) {
            b(S, 1, 10);
          }
        }
      }
    } else {
      f.lineWidth = 0.9 * e;
      f.strokeStyle = 'rgba(255,255,255,.42)';
      for (let E of x.e) {
        b(E, 2, 0.5);
      }
      f.lineWidth = 2.8 * e;
      f.strokeStyle = '#ffd76a';
      for (let E of x.i) {
        b(E, 0, 0.5);
      }
    }
    f.setLineDash([9 * e, 6 * e]);
    f.lineWidth = 2 * e;
    f.strokeStyle = '#ff5a3c';
    f.strokeRect(o(MAP.x0 + 500), l(MAP.z0 + 500), (MAP.w - 1000) * a, (MAP.h - 1000) * a);
    f.setLineDash([]);
    f.fillStyle = '#fff';
    f.strokeStyle = 'rgba(6,14,12,.85)';
    for (let E of RUNWAYS) {
      if (E.paint) {
        f.lineCap = 'butt';
        for (let [_, T] of [
          [6, 'rgba(6,14,12,.85)'],
          [3.4, '#fff'],
        ]) {
          f.lineWidth = _ * e;
          f.strokeStyle = T;
          f.beginPath();
          f.moveTo(o(E.n[0]), l(E.n[1]));
          f.lineTo(o(E.s[0]), l(E.s[1]));
          f.stroke();
        }
        f.lineCap = 'round';
      }
    }
    let v = (this.names = c()).getContext('2d');
    v.lineJoin = 'round';
    v.textAlign = 'center';
    v.textBaseline = 'middle';
    v.lineWidth = 3.5 * e;
    v.strokeStyle = 'rgba(6,14,12,.85)';
    let M = [];
    let g = (E, _, T, S, w) => {
      v.font = mapFont(S * e, w);
      let p = v.measureText(E).width / 2 + 5 * e;
      let C = S * e * 0.55;
      _ = clamp(_, p, r - p);
      if (!M.some((A) => Math.abs(A[0] - _) < A[2] + p - 3 * e && Math.abs(A[1] - T) < A[3] + C)) {
        M.push([_, T, p, C]);
        v.strokeText(E, _, T);
        v.fillStyle = '#fff';
        v.fillText(E, _, T);
      }
    };
    if (this.wide) {
      for (let [E, _, T, S] of MAP_TOWNS) {
        v.fillStyle = '#fff';
        v.beginPath();
        v.arc(o(_), l(T), (S ? 3.4 : 2.2) * e, 0, 7);
        v.fill();
        g(E, o(_), l(T) - 11 * e, S ? 17 : 14, S ? 700 : 600);
      }
    } else {
      let E = TOWNS.filter((_) => _[4]).concat(TOWNS.filter((_) => !_[4]));
      for (let [_, T, S, , w] of E) {
        g(_, o(T), l(S), w ? 14.5 : 12.5, w ? 700 : 500);
      }
      for (let [_, T, S] of x.l) {
        v.font = mapFont(12 * e, 700);
        let w = v.measureText(_).width + 8 * e;
        let p = o(T);
        let C = l(S);
        if (!M.some((A) => Math.abs(A[0] - p) < A[2] + w / 2 && Math.abs(A[1] - C) < A[3] + 9 * e)) {
          v.fillStyle = 'rgba(10,22,18,.85)';
          v.fillRect(p - w / 2, C - 8 * e, w, 16 * e);
          v.fillStyle = '#ffd76a';
          v.fillText(_, p, C + e);
        }
      }
    }
  }
  tall(t, e) {
    let i = this.view();
    let n = i.w / i.h;
    return Math.round(Math.min(e * (this.wide ? 0.86 : 0.93), (t < 620 ? t * 0.94 : t * 0.62) / n));
  }
  size(t, e) {
    let i = this.view();
    return Math.round((this.tall(t, e) * i.w) / i.h);
  }
  draw(t, e, i, n, r, hud) {
    let a = this.view();
    let o = this.tall(i, n - hud.top);
    let l = this.size(i, n - hud.top);
    let c = `${o}|${r}|${this.wide}`;
    if (c !== this.key) {
      this.key = c;
      this.build(o, r);
    }
    let h = Math.round((i - l) / 2);
    let d = Math.round(hud.top + (n - hud.top - o) / 2);
    let u = (T) => h + ((T - a.x) / a.h) * o;
    let m = (T) => d + ((T - a.z) / a.h) * o;
    let x = t.jet;
    let y = performance.now() / 1000;
    e.save();
    e.shadowBlur = 0;
    e.globalAlpha = 0.44;
    e.drawImage(this.photo, h, d, l, o);
    e.globalAlpha = 0.88;
    e.drawImage(this.lines, h, d, l, o);
    e.globalAlpha = 1;
    e.strokeStyle = 'rgba(244,247,245,.55)';
    e.lineWidth = 1.5;
    e.strokeRect(h, d, l, o);
    e.beginPath();
    e.rect(h, d, l, o);
    e.clip();
    let f = this.wide ? 0.55 : 0.78;
    for (let T of t.targets.list) {
      let S = u(T.p.x);
      let w = m(T.p.z);
      let p = T === t.weapons.t;
      e.fillStyle = p ? '#fff' : T.kind === 'rainbow' ? '#ff80de' : T.air ? '#ffae3d' : '#ff4630';
      e.beginPath();
      if (T.air) {
        e.arc(S, w, (p ? 5 : 3) * f, 0, 7);
      } else if (T.road) {
        let C = 4.6 * f;
        e.moveTo(S, w - C);
        e.lineTo(S + C, w);
        e.lineTo(S, w + C);
        e.lineTo(S - C, w);
      } else {
        e.rect(S - 3 * f, w - 3 * f, 6 * f, 6 * f);
      }
      e.fill();
      if (T.road && !this.wide) {
        e.strokeStyle = 'rgba(0,0,0,.7)';
        e.lineWidth = 1;
        e.stroke();
      }
    }
    e.globalAlpha = 0.95;
    e.drawImage(this.names, h, d, l, o);
    e.globalAlpha = 1;
    let b = clamp(u(x.p.x), h + 8, h + l - 8);
    let v = clamp(m(x.p.z), d + 8, d + o - 8);
    let M = Math.atan2(x.f.x, -x.f.z);
    let g = (y % 1.4) / 1.4;
    e.strokeStyle = `rgba(120,215,255,${1 - g})`;
    e.lineWidth = 2.5;
    e.beginPath();
    e.arc(b, v, 10 + g * 22, 0, 7);
    e.stroke();
    e.translate(b, v);
    e.rotate(M);
    e.beginPath();
    e.moveTo(0, -14);
    e.lineTo(9, 10);
    e.lineTo(0, 5);
    e.lineTo(-9, 10);
    e.closePath();
    e.fillStyle = '#5fd0ff';
    e.fill();
    e.strokeStyle = '#04222f';
    e.lineWidth = 2;
    e.stroke();
    e.restore();
    e.save();
    e.textBaseline = 'middle';
    e.shadowColor = 'rgba(0,0,0,.9)';
    e.shadowBlur = 4;
    e.font = mapFont(14);
    e.fillStyle = '#fff';
    let E = h + 10;
    let _ = d + o - 14;
    e.textAlign = 'left';
    for (let [T, S] of [
      ['#5fd0ff', 'You'],
      ['#ff4630', 'Enemies'],
      ['#ffae3d', 'Balloons'],
      ['#ff80de', 'Rainbow'],
    ]) {
      e.fillStyle = T;
      e.fillRect(E, _ - 4, 8, 8);
      e.fillStyle = '#fff';
      e.fillText(S, E + 13, _ + 1);
      E += 25 + e.measureText(S).width;
    }
    if (t.input.mode === 'keys') {
      e.textAlign = 'right';
      let T = this.wide ? 'N zoom in   M close' : 'N wider   M close';
      if (E + e.measureText(T).width + 12 < h + l) {
        e.fillText(T, h + l - 10, _ + 1);
      }
    }
    e.restore();
  }
}
