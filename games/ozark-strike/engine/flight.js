// How a jet flies: speed, turning, stalls, the runway, what it hits. No drawing in here.

import { clamp, ease, mix, smooth, vec } from './maths.js';
import { RUNWAYS } from './places.js';
import { THREE } from './three.js';

export const spin = new THREE.Quaternion();
export const X_AXIS = vec(1, 0, 0);
export const Y_AXIS = vec(0, 1, 0);
export const Z_AXIS = vec(0, 0, 1);
export const TURN_BY_SPEED = [
  [0, 0.12],
  [60, 0.45],
  [110, 0.86],
  [165, 1.02],
  [235, 0.8],
  [300, 0.6],
  [400, 0.42],
  [520, 0.34],
];
export const turnRate = (s) => {
  for (let t = 1; t < TURN_BY_SPEED.length; t++) {
    if (s < TURN_BY_SPEED[t][0]) {
      return mix(
        TURN_BY_SPEED[t - 1][1],
        TURN_BY_SPEED[t][1],
        (s - TURN_BY_SPEED[t - 1][0]) / (TURN_BY_SPEED[t][0] - TURN_BY_SPEED[t - 1][0]),
      );
    }
  }
  return 0.34;
};
export class Flight {
  constructor(t) {
    this.w = t;
    this.p = vec(0, 900, 0);
    this.v = vec(0, 0, -200);
    this.q = new THREE.Quaternion();
    this.rate = vec(0, 0, 0);
    this.cp = this.cr = this.cy = 0;
    this.thr = 0.6;
    this.ab = 0;
    this.g = 1;
    this.gear = 0;
    this.ground = false;
    this.f = vec(0, 0, -1);
    this.up = vec(0, 1, 0);
    this.rt = vec(1, 0, 0);
    this.spd = 200;
    this.agl = 900;
    this.cobra = 0;
    this.stall = false;
    this.dead = false;
    this.P = null;
  }
  basis() {
    this.f.set(0, 0, -1).applyQuaternion(this.q);
    this.up.set(0, 1, 0).applyQuaternion(this.q);
    this.rt.set(1, 0, 0).applyQuaternion(this.q);
  }
  heading(t, e = 0) {
    this.q.setFromAxisAngle(Y_AXIS, -t).multiply(spin.setFromAxisAngle(X_AXIS, e));
    this.basis();
  }
  airStart(t, e, i, n = 700) {
    this.p.set(t, Math.max(this.w.heightAt(t, e), 60) + n, e);
    this.heading(i);
    this.v.copy(this.f).multiplyScalar(this.P.start);
    this.spd = this.P.start;
    this.reset();
    this.gear = 0;
  }
  runwayStart(t = 'rogers') {
    let e = RUNWAYS.find((h) => h.id === t) || RUNWAYS[0];
    let [i, n] = e.n;
    let [r, a] = e.s;
    let o = Math.atan2(r - i, -(a - n));
    let l = mix(i, r, 0.03);
    let c = mix(n, a, 0.03);
    this.p.set(l, this.w.heightAt(l, c) + 2.3, c);
    this.heading(o);
    this.v.set(0, 0, 0);
    this.spd = 0;
    this.reset();
    this.ground = true;
    this.gear = 1;
  }
  reset() {
    this.rate.set(0, 0, 0);
    this.cp = this.cr = this.cy = 0;
    this.ground = false;
    this.dead = false;
    this.ab = 0;
    this.stall = false;
    this.cobra = 0;
  }
  step(t, e) {
    this.basis();
    let i = (this.spd = this.v.length());
    let n = this.P;
    this.cp = ease(this.cp, e.pitch, 14, t);
    this.cr = ease(this.cr, e.roll, 16, t);
    this.cy = ease(this.cy, e.yaw, 8, t);
    let r = e.ab;
    let a = e.throttle < -0.1;
    let o = e.throttle > 0.1;
    this.thr = ease(this.thr, r ? 1 : o ? mix(0.6, 0.92, e.throttle) : a ? 0.12 : this.ground ? 0.1 : 0.58, 4, t);
    this.ab = ease(this.ab, r && n.burner ? 1 : 0, r ? 7 : 4, t);
    if (this.ground) {
      return this.taxi(t, e, r, a, o);
    }
    let l = r ? (a ? n.boost * 0.3 : n.boost) : o ? mix(n.cruise, n.fast, e.throttle) : a ? mix(n.cruise, n.brake, -e.throttle) : n.cruise;
    let c = clamp((l - i) * 0.55, a ? -52 : -26, (r ? 62 : 30) * n.push);
    let h = Math.abs(this.rate.x);
    c -= h * h * i * 0.045;
    let d = turnRate(i * n.cs) * n.pitch;
    let u = 2.1 + i / 170;
    if (r && a && n.burner) {
      d = Math.max(d, 0.95) * (1.35 + 0.25 * smooth(230, 120, i)) * n.vec;
      u *= 0.55;
    }
    if (n.burner && a && !r && e.pitch > 0.55 && i > 175 && this.cobra <= 0 && this.cdn <= 0) {
      this.cobra = 1.15;
    }
    if (this.cobra > 0) {
      this.cobra -= t;
      if (e.pitch > 0.3) {
        d *= 2.1;
        u *= 0.28;
        c -= 62;
      }
      if (this.cobra <= 0) {
        this.cdn = 3;
      }
    }
    this.cdn = (this.cdn || 0) - t;
    this.stall = i < n.stall;
    if (this.stall) {
      d *= 0.75;
    }
    let x = this.rate;
    x.x = ease(x.x, this.cp * d * (this.cp < 0 ? 0.72 : 1), 9, t);
    x.z = ease(x.z, -this.cr * mix(2.6, 3.7, smooth(80, 200, i * n.cs)) * n.roll, 9, t);
    x.y = ease(x.y, -this.cy * mix(0.42, 0.24, smooth(120, 350, i)), 5, t);
    this.q
      .multiply(spin.setFromAxisAngle(X_AXIS, x.x * t))
      .multiply(spin.setFromAxisAngle(Z_AXIS, x.z * t))
      .multiply(spin.setFromAxisAngle(Y_AXIS, x.y * t));
    if (this.stall) {
      let w = ((n.stall - i) / n.stall) * 1.1;
      spin.setFromUnitVectors(this.f, vec(this.f.x, this.f.y - w * t, this.f.z).normalize());
      this.q.premultiply(spin);
    }
    this.q.normalize();
    this.basis();
    let y = this.v.clone().multiplyScalar(1 / Math.max(i, 1));
    let f = 1 - Math.exp(-u * t);
    let b = y.clone();
    y.lerp(this.f, f).normalize();
    let v = i + c * t - y.y * 13 * t;
    let M = 1 - y.dot(this.f);
    v -= M * 90 * t;
    v = clamp(v, 25, n.max);
    this.v.copy(y).multiplyScalar(v);
    let g = clamp(v / (n.stall * 1.25), 0, 1);
    this.v.y -= 14 * (1 - g * g) * t;
    this.g = ease(this.g, 1 + (((b.angleTo(y) / Math.max(t, 0.0001)) * i) / 9.81) * Math.sign(this.cp + 0.001), 8, t);
    if (this.p.y > 4300) {
      this.v.y -= (this.p.y - 4300) * 0.12 * t;
    }
    this.p.addScaledVector(this.v, t);
    let E = this.w.surfaceAt(this.p.x, this.p.z, this.p.y);
    let _ = this.w.heightAt(this.p.x, this.p.z);
    this.agl = this.p.y - _;
    let T = this.onStrip();
    this.gear = ease(this.gear, T && this.agl < 160 && i < 215 ? 1 : 0, 2.5, t);
    if (this.p.y < E + (this.gear > 0.7 ? 2.3 : 1.1)) {
      return this.gear > 0.7 && !this.w.hitBuilding && this.v.y > -13 && this.up.y > 0.93
        ? ((this.ground = true), (this.vy0 = this.v.y), (this.p.y = E + 2.3), (this.v.y = 0), 'touchdown')
        : this.w.isWater(this.p.x, this.p.z)
          ? 'water'
          : this.w.hitBridge
            ? 'bridge'
            : this.w.hitBuilding
              ? 'building'
              : 'ground';
    }
    let S = this.agl < 60;
    for (let w of [n.span, -n.span]) {
      let p = this.p.x + this.rt.x * w;
      let C = this.p.z + this.rt.z * w;
      let A = this.p.y + this.rt.y * w;
      if (A < this.w.heightAt(p, C) - 0.4) {
        return 'ground';
      }
      if (S && this.w.hwy.hits(p, A, C, 0.15)) {
        return 'bridge';
      }
    }
    return S && this.w.hwy.hits(this.p.x, this.p.y, this.p.z, 0.9) ? 'bridge' : null;
  }
  onStrip() {
    let t = null;
    let e = 110;
    for (let i of RUNWAYS) {
      let [n, r] = i.n;
      let [a, o] = i.s;
      let l = a - n;
      let c = o - r;
      let h = Math.hypot(l, c);
      let d = ((this.p.x - n) * l + (this.p.z - r) * c) / h;
      let u = Math.abs((this.p.x - n) * -c + (this.p.z - r) * l) / h;
      if (d > -900 && d < h + 900 && u < e) {
        e = u;
        t = i;
      }
    }
    return t;
  }
  track(t) {
    let e = this.onStrip();
    if (!e) {
      return 0;
    }
    let [i, n] = e.n;
    let [r, a] = e.s;
    let o = Math.hypot(r - i, a - n);
    let l = (r - i) / o;
    let c = (a - n) / o;
    if (l * t.x + c * t.z < 0) {
      l = -l;
      c = -c;
    }
    let h = clamp(((this.p.x - i) * -c + (this.p.z - n) * l) * 0.012, -0.2, 0.2);
    let d = l + c * h;
    let u = c - l * h;
    let m = t.x * d + t.z * u;
    return m < 0.7 ? 0 : clamp(Math.atan2(t.z * d - t.x * u, m) * 1.6, -0.22, 0.22);
  }
  taxi(t, e, i, n, r) {
    let a = this.P.to;
    let o = (i ? 230 : r ? 150 : 0) * a;
    let l = i ? 46 * a : r ? 24 : n ? -38 : -7;
    let c = this.spd;
    c = l > 0 ? Math.min(o, c + l * t) : Math.max(0, c + l * t);
    let h = vec(this.f.x, 0, this.f.z).normalize();
    let d = clamp(c / 12, 0, 1);
    let u = Math.abs(e.yaw) > 0.05 ? -clamp(e.yaw, -1, 1) * d * mix(0.9, 0.14, smooth(10, 90, c)) : this.track(h) * d;
    this.q.premultiply(spin.setFromAxisAngle(Y_AXIS, u * t));
    let m = Math.asin(clamp(this.f.y, -1, 1));
    let x = Math.max(c > 62 * a ? Math.max(0, e.pitch) * 0.24 : 0, c > 108 * a && (r || i) ? 0.13 : 0);
    this.q.multiply(spin.setFromAxisAngle(X_AXIS, clamp(x - m, -0.35 * t, 0.35 * t)));
    this.basis();
    this.v.copy(h).multiplyScalar(c);
    this.spd = c;
    this.p.addScaledVector(this.v, t);
    let y = this.w.heightAt(this.p.x, this.p.z);
    this.p.y = y + 2.3;
    this.agl = 2.3;
    this.gear = 1;
    this.g = 1;
    this.rate.set(0, 0, 0);
    return c > 88 * a && m > 0.07
      ? ((this.ground = false), (this.v.y = 5), (this.p.y += 0.3), 'liftoff')
      : this.w.surfaceAt(this.p.x, this.p.z) > y + 1 || (c > 30 && !this.onStrip())
        ? 'ground'
        : null;
  }
}
