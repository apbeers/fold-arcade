// Cars on the roads.

import { LANE, PULL_GLSL } from './highway.js';
import { lampMaterial } from './land.js';
import { LAND_GLSL, pick, shared } from './light.js';
import { clamp, mix, rand, vec } from './maths.js';
import { merge } from './mesh.js';
import { THREE } from './three.js';

export const CONVOYS = 40;
export const TRAFFIC_REACH = 4400;
export const TRAFFIC_MAX = 64;
export const CAR_SCALE = 1.12;
export const CARS = {
  sedan: {
    name: 'Civilian car',
    r: 3.4,
    hp: 14,
    len: 5.2,
    pts: 250,
  },
  suv: {
    name: 'Civilian SUV',
    r: 3.6,
    hp: 18,
    len: 5.4,
    pts: 250,
  },
  pickup: {
    name: 'Civilian pickup',
    r: 3.8,
    hp: 18,
    len: 6.2,
    pts: 250,
  },
  van: {
    name: 'Delivery van',
    r: 4.2,
    hp: 22,
    len: 7.4,
    pts: 250,
  },
  semi: {
    name: 'Civilian semi',
    r: 7.5,
    hp: 55,
    len: 21,
    pts: 400,
  },
  police: {
    name: 'State trooper',
    r: 3.7,
    hp: 20,
    len: 5.5,
    pts: 500,
  },
};
export const CAR_PAINTS = [
  [0.8, 0.8, 0.78],
  [0.8, 0.8, 0.78],
  [0.02, 0.02, 0.022],
  [0.03, 0.032, 0.035],
  [0.2, 0.21, 0.22],
  [0.36, 0.37, 0.38],
  [0.09, 0.1, 0.11],
  [0.33, 0.025, 0.02],
  [0.03, 0.07, 0.2],
  [0.05, 0.1, 0.07],
  [0.3, 0.25, 0.17],
  [0.42, 0.1, 0.02],
];
export const CIVILIAN_PAINTS = [
  [0.55, 0.03, 0.02],
  [0.75, 0.75, 0.73],
  [0.03, 0.06, 0.18],
  [0.02, 0.02, 0.022],
  [0.05, 0.16, 0.08],
  [0.6, 0.3, 0.03],
];
export function carBox(s, t, e, i, n, r, a, o = 0, l = 1, c = 1, h = 0) {
  let d = new THREE.BoxGeometry(s, t, e).toNonIndexed();
  let u = d.attributes.position;
  let m = u.count;
  for (let b = 0; b < m; b++) {
    if (u.getY(b) > 0) {
      u.setX(b, u.getX(b) * l);
      u.setZ(b, u.getZ(b) * c + h);
    }
    u.setXYZ(b, u.getX(b) + i, u.getY(b) + n, u.getZ(b) + r);
  }
  d.computeVertexNormals();
  let x = new THREE.Color(a);
  let y = new Float32Array(m * 3);
  let f = new Float32Array(m * 2);
  for (let b = 0; b < m; b++) {
    y.set([x.r, x.g, x.b], b * 3);
    f[b * 2] = o;
  }
  d.setAttribute('color', new THREE.BufferAttribute(y, 3));
  d.setAttribute('uv', new THREE.BufferAttribute(f, 2));
  return d;
}
export const axle = (s, t, e, i) => {
  let n = new THREE.CylinderGeometry(s, s, t, 12)
    .rotateZ(Math.PI / 2)
    .translate(e, s, i)
    .toNonIndexed();
  let r = n.attributes.position.count;
  n.setAttribute('color', new THREE.BufferAttribute(new Float32Array(r * 3).fill(0.012), 3));
  n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(r * 2), 2));
  return n;
};
export const wheels = (s, t, e, i) => i.flatMap((n) => [axle(s, t, e, n), axle(s, t, -e, n)]);
export const carShadow = (s, t) => carBox(s - 0.22, 0.01, t - 0.15, 0, 0.03, 0, 197379);
export const WINDOW_BLACK = 659219;
export const TRIM_BLACK = 789774;
export const CHROME = 9278100;
export const mirrors = (s, t, e, i) => [
  carBox(0.42, 0.16, 0.06, s, t, e, 16777215, 3),
  carBox(0.42, 0.16, 0.06, -s, t, e, 16777215, 3),
  carBox(0.34, 0.18, 0.06, s, t + 0.1, i, 16719888, 4),
  carBox(0.34, 0.18, 0.06, -s, t + 0.1, i, 16719888, 4),
];
export const CAR_MODELS = {
  sedan: () => [
    carBox(1.84, 0.56, 4.75, 0, 0.62, 0, 16777215, 1, 0.94, 0.97),
    carBox(1.62, 0.5, 2.75, 0, 1.14, 0.22, WINDOW_BLACK, 2, 0.8, 0.58, 0.06),
    carBox(1.28, 0.04, 1.5, 0, 1.4, 0.28, 16777215, 1),
    carBox(1.86, 0.22, 4.65, 0, 0.38, 0, TRIM_BLACK),
    ...wheels(0.34, 0.24, 0.8, [-1.45, 1.42]),
    ...mirrors(0.62, 0.68, -2.36, 2.36),
    carShadow(1.9, 4.9),
  ],
  suv: () => [
    carBox(1.94, 0.74, 4.75, 0, 0.78, 0, 16777215, 1, 0.95, 0.97),
    carBox(1.74, 0.58, 3.35, 0, 1.44, 0.48, WINDOW_BLACK, 2, 0.84, 0.78, 0.04),
    carBox(1.48, 0.05, 2.55, 0, 1.75, 0.54, 16777215, 1),
    carBox(1.96, 0.24, 4.65, 0, 0.44, 0, TRIM_BLACK),
    ...wheels(0.39, 0.26, 0.84, [-1.48, 1.48]),
    ...mirrors(0.68, 0.86, -2.36, 2.36),
    carShadow(2, 4.9),
  ],
  pickup: () => [
    carBox(1.98, 0.66, 5.75, 0, 0.84, 0, 16777215, 1, 0.96, 0.98),
    carBox(1.76, 0.6, 2.25, 0, 1.44, -0.25, WINDOW_BLACK, 2, 0.84, 0.74, 0.06),
    carBox(1.46, 0.05, 1.62, 0, 1.76, -0.18, 16777215, 1),
    carBox(1.6, 0.1, 1.85, 0, 1.17, 1.82, TRIM_BLACK),
    carBox(1.98, 0.24, 5.6, 0, 0.48, 0, TRIM_BLACK),
    ...wheels(0.42, 0.28, 0.86, [-1.85, 1.85]),
    ...mirrors(0.7, 0.94, -2.86, 2.86),
    carShadow(2.1, 5.9),
  ],
  van: () => [
    carBox(2.05, 0.8, 1.7, 0, 0.92, -2.45, 16777215, 1, 0.96, 0.8, 0.16),
    carBox(1.9, 0.62, 1.15, 0, 1.58, -2, WINDOW_BLACK, 2, 0.9, 0.62, 0.18),
    carBox(2.16, 2.05, 4.75, 0, 1.68, 0.85, 16777215, 1),
    carBox(2, 0.26, 6.3, 0, 0.46, 0, TRIM_BLACK),
    ...wheels(0.42, 0.28, 0.9, [-2.15, 1.75]),
    ...mirrors(0.74, 0.8, -3.31, 3.24),
    carShadow(2.2, 6.6),
  ],
  semi: () => [
    carBox(2.4, 1.55, 2, 0, 1.75, -8.05, 16777215, 1, 0.94, 0.98),
    carBox(2.1, 0.85, 1.6, 0, 1.3, -9.55, 16777215, 1, 0.82, 0.94, 0.05),
    carBox(2.2, 0.72, 0.1, 0, 2.62, -9, WINDOW_BLACK, 2, 0.92, 1),
    carBox(2.3, 1.65, 1.5, 0, 2.95, -7.35, 16777215, 1, 0.92, 0.74, 0.16),
    carBox(2, 0.62, 0.12, 0, 1.2, -10.36, CHROME),
    carBox(1.1, 0.35, 6.2, 0, 0.88, -7, TRIM_BLACK),
    carBox(0.16, 3, 0.16, 1.1, 2.6, -6.4, CHROME),
    carBox(0.16, 3, 0.16, -1.1, 2.6, -6.4, CHROME),
    carBox(2.56, 2.75, 14.6, 0, 2.72, 2.9, 16777215, 5),
    carBox(2.3, 0.3, 14.2, 0, 1.18, 2.9, TRIM_BLACK),
    ...wheels(0.5, 0.55, 0.98, [-9.25, -6.55, -5.3, 7.55, 8.8]),
    ...mirrors(0.86, 1.05, -10.4, 10.23),
    carShadow(2.7, 20.6),
  ],
};
CAR_MODELS.police = () => [
  ...CAR_MODELS.suv().slice(0, -1),
  carBox(1.96, 0.4, 1.75, 0, 0.84, 0.05, 329482, 0),
  carBox(1.3, 0.13, 0.34, 0, 1.85, 0.3, 1056842),
  carBox(2.02, 0.1, 3.9, 0, 0.74, 0.3, 12095530),
  carShadow(2, 4.9),
];
export class Traffic {
  constructor(t, e, i) {
    this.scene = t;
    this.h = e;
    this.fx = i;
    this.cars = [];
    this.near = [];
    this.dir = 1;
    this.mesh = {};
    this.tick = 0;
    let n = new THREE.ShaderMaterial({
      uniforms: shared,
      vertexColors: true,
      vertexShader: `${PULL_GLSL} attribute float burnt; attribute vec3 tone,tone2; varying vec3 vR,vC,vN; varying float vP; void main(){ vec4 p=instanceMatrix*vec4(position,1.); vN=mat3(instanceMatrix)*normal; float k=uv.x; vP=k; vC=k>4.5?tone2:k>.5&&k<1.5?tone:color; vC=mix(vC,vec3(.018,.016,.015),burnt); if(burnt>.5)vP=0.; vR=p.xyz-cameraPosition; vec4 q=viewMatrix*p; q.xyz*=1.-pull(length(vR))-.0007; gl_Position=projectionMatrix*q; }`,
      fragmentShader: `${LAND_GLSL} varying vec3 vR,vC,vN; varying float vP; void main(){ vec3 N=normalize(vN),wp=vR+cameraPosition,e=normalize(vR); float gs=groundShade(wp,N); vec3 c=vC*(ambient(N)+uSunC*max(dot(N,uSun),0.)*gs+blastLight(wp,N));
        float sh=vP>1.5&&vP<2.5?.9:vP>.5&&vP<1.5?.45:0.; if(sh>0.){ vec3 r=reflect(e,N); c+=skyCol(r)*(.04+.60*pow(1.-max(dot(-e,N),0.),4.))*sh; c+=uSunC*pow(max(dot(r,uSun),0.),60.)*1.6*sh*gs; }
        if(vP>2.5&&vP<4.5)c+=vC*(uNight*2.2+uRain*.8+.10); gl_FragColor=vec4(applyHaze(c,vR,cameraPosition.y),1.); }`,
    });
    for (let o in CAR_MODELS) {
      let l = CAR_MODELS[o]();
      let c = merge(l);
      c.scale(CAR_SCALE, CAR_SCALE, CAR_SCALE);
      for (let [d, u] of [
        ['burnt', 1],
        ['tone', 3],
        ['tone2', 3],
      ]) {
        c.setAttribute(d, new THREE.InstancedBufferAttribute(new Float32Array(TRAFFIC_MAX * u), u));
      }
      let h = (this.mesh[o] = new THREE.InstancedMesh(c, n, TRAFFIC_MAX));
      h.count = 0;
      h.frustumCulled = false;
      t.add(h);
    }
    let r = (o) => (o < 3 ? 'police' : o % 6 === 0 ? 'semi' : pick(['sedan', 'sedan', 'sedan', 'suv', 'suv', 'pickup', 'pickup', 'van']));
    for (let o = 0; o < CONVOYS; o++) {
      let l = r(o);
      let c = CARS[l];
      this.cars.push({
        civ: true,
        road: true,
        air: false,
        kind: l,
        name: c.name,
        r: c.r,
        pts: c.pts,
        len: c.len,
        p: vec(0, -999, 0),
        v: vec(0, 0, 0),
        h: 0,
        alive: false,
        off: 0,
        sp: 0,
        smoke: 0,
        back: 0,
        dead: -99,
        out: true,
        id: o,
      });
    }
    let a = new THREE.BufferGeometry();
    for (let [o, l] of [
      ['position', 3],
      ['c', 4],
    ]) {
      a.setAttribute(o, new THREE.BufferAttribute(new Float32Array(48 * l), l));
    }
    this.bars = new THREE.Points(a, lampMaterial(false));
    this.bars.frustumCulled = false;
    this.bars.renderOrder = 4;
    t.add(this.bars);
  }
  lay(t) {
    let e = t.path;
    let i = Math.min(t.i || 0, e.n - 2);
    for (; i > 0 && t.s < e.s[i];) {
      i--;
    }
    for (; i < e.n - 2 && t.s > e.s[i + 1];) {
      i++;
    }
    t.i = i;
    let n = e.s[i + 1] - e.s[i] || 1;
    let r = clamp((t.s - e.s[i]) / n, 0, 1);
    let a = mix(e.tx[i], e.tx[i + 1], r);
    let o = mix(e.tz[i], e.tz[i + 1], r);
    t.W = mix(e.w[i], e.w[i + 1], r);
    t.R = e.r[i];
    t.p.set(mix(e.x[i], e.x[i + 1], r) - o * t.off, mix(e.y[i], e.y[i + 1], r) + 0.03, mix(e.z[i], e.z[i + 1], r) + a * t.off);
    t.slope = Math.atan2(e.y[i + 1] - e.y[i], n);
    t.h = Math.atan2(-a, -o) - (t.yaw || 0);
    t.v.set(a * t.sp, 0, o * t.sp);
    return t;
  }
  locate(t) {
    this.near = this.h.main.map((e) => {
      let i = 1000000000000000000;
      let n = 0;
      for (let r = 0; r < e.n; r++) {
        let a = (e.x[r] - t.x) ** 2 + (e.z[r] - t.z) ** 2;
        if (a < i) {
          i = a;
          n = r;
        }
      }
      return {
        s: e.s[n],
        d: Math.sqrt(i),
      };
    });
  }
  place(t, e, i) {
    let n = this.near.map((l, c) => [l, this.h.main[c]]).filter((l) => l[0].d < 3600);
    t.out = true;
    if (!n.length) {
      return;
    }
    let [r, a] = pick(n);
    let o = CARS[t.kind];
    for (let l = 0; l < 8; l++) {
      let c = r.s + (Math.random() < 0.5 ? 1 : -1) * rand(i ? 60 : 1500, 3700);
      if (c < 60 || c > a.L - 60) {
        continue;
      }
      let h = this.lanes(a, c);
      let d = t.kind === 'semi' ? Math.max(0, h - 1 - (Math.random() < 0.3 ? 1 : 0)) : (Math.random() * h) | 0;
      if (!this.all(a).some((u) => Math.abs(u.s - c) < 45 && Math.abs(u.off - (d + 0.5) * LANE) < 3)) {
        Object.assign(t, {
          path: a,
          s: c,
          i: 0,
          lane: d,
          off: (d + 0.5) * LANE,
          v0: t.kind === 'semi' ? rand(26, 29.5) : rand(28.5, 35),
          hp: o.hp,
          alive: true,
          out: false,
          fear: 0,
          job: null,
          lit: false,
          park: false,
          yaw: 0,
          smoke: 0,
          back: 0,
          side: 0,
          tone: t.kind === 'police' ? [0.62, 0.63, 0.64] : pick(t.kind === 'semi' ? CIVILIAN_PAINTS : CAR_PAINTS),
          tone2: Math.random() < 0.7 ? [0.74, 0.74, 0.72] : pick(CIVILIAN_PAINTS),
        });
        t.sp = t.v0;
        {
          let u = 0;
          for (; u < a.n - 2 && a.s[u + 1] < c;) {
            u++;
          }
          t.i = u;
        }
        this.lay(t);
        this.flow?.push(t);
        if (t.kind === 'police' && Math.random() < 0.55) {
          this.stop(t);
        }
        return;
      }
    }
  }
  stop(t) {
    if (this.cars.some((n) => n !== t && !n.out && n.path === t.path && n.off > t.W && Math.abs(n.s - t.s) < 90) || t.s > t.path.L - 80) {
      return;
    }
    let e = this.cars.find(
      (n) => n.kind !== 'police' && n.kind !== 'semi' && !n.park && (n.out || Math.hypot(n.p.x - this.jp.x, n.p.z - this.jp.z) > 1500),
    );
    if (!e) {
      return;
    }
    t.park = t.lit = true;
    t.sp = t.v0 = 0;
    t.off = t.W + 1.35;
    this.lay(t);
    let i = CARS[e.kind];
    Object.assign(e, {
      path: t.path,
      s: Math.min(t.path.L - 5, t.s + 13),
      i: t.i,
      lane: 9,
      off: t.off,
      v0: 0,
      sp: 0,
      hp: i.hp,
      alive: true,
      out: false,
      fear: 0,
      job: null,
      lit: false,
      park: true,
      yaw: 0,
      smoke: 0,
      back: 0,
      side: 0,
      tone: e.tone || pick(CAR_PAINTS),
      tone2: e.tone2 || CIVILIAN_PAINTS[1],
    });
    this.lay(e);
  }
  lanes(t, e) {
    let i = 0;
    let n = t.n - 1;
    for (; n - i > 1;) {
      let r = (i + n) >> 1;
      if (t.s[r] <= e) {
        i = r;
      } else {
        n = r;
      }
    }
    return Math.max(1, Math.round(Math.min(t.w[i], t.w[n]) / LANE));
  }
  free(t, e, i, n) {
    return !this.flow || !this.flow.some((r) => r.path === t && Math.abs(r.s - e) < n && Math.abs(r.off - i) < 3);
  }
  all(t) {
    return this.flow ? this.flow.filter((e) => e.path === t) : [];
  }
  scare(t, e) {
    for (let i of this.cars) {
      if (!i.alive || i.out) {
        continue;
      }
      let n = Math.hypot(i.p.x - t.x, i.p.z - t.z);
      if (n > e || (i.fear > 1 && i.how)) {
        continue;
      }
      let r = (t.x - i.p.x) * -Math.sin(i.h) + (t.z - i.p.z) * -Math.cos(i.h) > -8;
      let a = Math.random();
      i.wait = rand(0.15, 0.7) + n / 900;
      i.fear = rand(5, 10);
      if (i.park) {
        i.how = 'stay';
        continue;
      }
      i.how = r ? (a < 0.45 ? 'brake' : a < 0.85 ? 'swerve' : 'run') : 'run';
      i.side = i.lane <= 0 && Math.random() < 0.5 ? -1 : 1;
      i.wob = rand(6.28);
    }
  }
  think(t, e, i) {
    let n = t.len || 10;
    let r = this.aim(t);
    let a = 1000000000;
    let o = null;
    let l = t.v0;
    let c = Math.min(Math.max(1, Math.round(t.W / LANE)), this.lanes(t.path, t.s + 60 + t.sp * 4));
    if (!t.park && !t.job && t.lane > c - 1) {
      t.lane = c - 1;
    }
    for (let g of e) {
      if (g === t || g.path !== t.path) {
        continue;
      }
      let E = g.s - t.s;
      if (E <= 0 || E > 420) {
        continue;
      }
      let _ = g.alive ? 2.5 : 3.1;
      let T = Math.abs(g.off - r) >= _;
      if (Math.abs(g.off - t.off) > _ && (T || E > 90)) {
        continue;
      }
      let S = E - (n + (g.len || 10)) / 2;
      if (T && g.sp < 1 && S > 1.5) {
        S = Math.max(S, 9);
      }
      if (S < a) {
        a = S;
        o = g;
      }
    }
    let h = 1;
    let d = 4;
    if (t.fear > 0) {
      t.wait -= i;
      if (t.wait <= 0) {
        t.fear -= i;
        d = 9;
        if (t.how === 'run') {
          h = 1.32;
        } else {
          if (t.how === 'brake') {
            h = t.fear > 2.2 ? 0 : 0.5;
          } else {
            if (t.how === 'swerve') {
              h = t.fear > 2.2 ? 0.1 : 0.45;
            }
          }
        }
      }
    } else {
      t.how = null;
    }
    if (t.job) {
      let g = t.job;
      let E = g.s - 24 - t.s;
      if (g.alive || g.out || E < -60 || (t.sp < 0.5 && (t.stay -= i) < 0)) {
        t.job = null;
        t.lit = false;
      } else {
        l = Math.min(47, Math.sqrt(Math.max(0, 2 * 4.2 * E)));
        if (E < 1) {
          l = 0;
        }
        d = 6;
      }
    }
    l *= h;
    let u = o ? t.sp - (o.alive ? o.sp : 0) : 0;
    if (o && !t.park && (t.cd = (t.cd || 0) - i) < 0 && a < Math.max(30, t.sp * 2.6) && (u > 2 || !o.alive)) {
      let g = [t.lane - 1, t.lane + 1].filter(
        (E) =>
          E >= 0 &&
          E < c &&
          !e.some(
            (_) =>
              _ !== t &&
              _.path === t.path &&
              Math.abs(_.off - (E + 0.5) * LANE) < 2.6 &&
              _.s > t.s - 26 - Math.max(0, (_.sp - t.sp) * 2.2) &&
              _.s < t.s + Math.max(24, a + 12),
          ),
      );
      if (g.length) {
        t.lane = g[0];
        t.cd = 3;
      } else {
        t.cd = 0.5;
      }
    }
    let m = 1.7;
    let x = 3.2;
    let y = 5 + 1.35 * t.sp + (t.sp * u) / (2 * Math.sqrt(m * x));
    let f = l < 0.1 ? -d : m * (1 - (t.sp / l) ** 4);
    if (o) {
      f -= m * (Math.max(3, y) / Math.max(1, a)) ** 2;
    }
    if (t.sp > l && l >= 0.1) {
      f = Math.min(f, Math.max(-d, (l - t.sp) * 1.2));
    }
    t.sp = Math.max(0, t.sp + clamp(f, -9.5, t.job ? 3.6 : 2.4) * i);
    let b = this.aim(t);
    let v = clamp((b - t.off) * (t.fear > 0 ? 1.7 : 0.8), -1, 1) * (t.fear > 0 ? 5 : 2.2) * clamp(t.sp / 12, 0.16, 1);
    t.off += v * i;
    let M = t.how === 'swerve' && t.fear > 2.2 && t.wait <= 0 ? Math.sin(shared.uT.value * 5 + t.wob) * 0.1 * clamp(t.sp / 20, 0, 1) : 0;
    t.yaw = mix(t.yaw || 0, clamp(-v / Math.max(6, t.sp), -0.3, 0.3) + M, Math.min(1, i * 7));
    t.brake = f < -1.2;
  }
  aim(t) {
    return t.park
      ? t.off
      : t.job && t.job.s - t.s < 170
        ? t.W + 1.35
        : t.how === 'swerve' && t.wait <= 0 && t.fear > 2.2
          ? t.side < 0
            ? -1
            : t.W + 1.5
          : (t.lane + 0.5) * LANE;
  }
  damage(t, e) {
    return t.alive
      ? ((t.hp -= e),
        t.hp > 0
          ? ((t.fear = Math.max(t.fear, 4)), (t.how ||= 'swerve'), (t.wait = 0), (t.side = 1), (t.wob = 0), false)
          : ((t.alive = false),
            (t.dead = shared.uT.value),
            (t.smoke = 24),
            (t.sp *= 0.35),
            (t.back = rand(34, 46)),
            (t.lit = false),
            this.fx.boom(t.p.clone().add(vec(0, 1.6, 0)), t.kind === 'semi' ? 1.6 : 1.1, false),
            this.scare(t.p, 170),
            true))
      : false;
  }
  update(t, e, i) {
    this.jp = e.p;
    if ((this.tick -= t) <= 0) {
      this.tick = 0.4;
      this.locate(e.p);
    }
    let n = shared.uT.value;
    let r = !this.near.some((f) => f.d < 3900);
    let a = e.p;
    let o = (f) => Math.abs(f.p.x - a.x) < TRAFFIC_REACH && Math.abs(f.p.z - a.z) < TRAFFIC_REACH;
    let l = (this.flow = []);
    for (let f of this.cars) {
      if (!f.out) {
        l.push(f);
      }
    }
    for (let f of i) {
      if (o(f)) {
        l.push(f);
      }
    }
    if (t > 0) {
      for (let f of this.cars) {
        if (f.out) {
          if (!r && (f.back -= t) <= 0) {
            this.place(f, a, !this.warm);
            f.back = rand(0.05, 0.5);
          }
          continue;
        }
        if (Math.hypot(f.p.x - a.x, f.p.z - a.z) > TRAFFIC_REACH || f.s > f.path.L - 40 || (!f.alive && n - f.dead > f.back)) {
          f.out = true;
          f.back = rand(0, 1);
          continue;
        }
        if (f.alive) {
          if (f.park) {
            if (f.fear > 0) {
              f.fear -= t;
            }
          } else {
            this.think(f, l, t);
          }
        } else {
          f.sp = Math.max(0, f.sp - 13 * t);
        }
        f.s += f.sp * t;
        this.lay(f);
      }
      this.warm = !r;
      for (let f of i) {
        if (f.alive && o(f)) {
          this.think(f, l, t);
        }
      }
      if ((this.look = (this.look || 0) - t) <= 0) {
        this.look = 0.8;
        for (let f of this.cars) {
          if (f.kind === 'police' && f.alive && !f.out && !f.job && !(f.park && f.fear > 0)) {
            let b = null;
            let v = 2700;
            for (let M of l) {
              if (!M.alive && M.path === f.path && M.s - f.s > 60 && M.s - f.s < v && !this.cars.some((g) => g.job === M)) {
                v = M.s - f.s;
                b = M;
              }
            }
            if (b) {
              f.job = b;
              f.lit = true;
              f.park = false;
              f.stay = rand(18, 30);
              f.lane = Math.max(0, Math.round(f.W / LANE) - 1);
              f.v0 = rand(30, 34);
            }
          }
        }
      }
    }
    for (let f in this.mesh) {
      this.mesh[f].count = 0;
    }
    let c = (this.m ||= new THREE.Matrix4());
    let h = (this.q ||= new THREE.Quaternion());
    let d = (this.e ||= new THREE.Euler(0, 0, 0, 'YXZ'));
    let u = (this.one ||= vec(1, 1, 1));
    let { position: m, c: x } = this.bars.geometry.attributes;
    let y = 0;
    for (let f of this.cars) {
      if (f.out) {
        continue;
      }
      let b = this.mesh[f.kind];
      let v = b.count;
      if (v >= TRAFFIC_MAX) {
        continue;
      }
      d.set(f.slope || 0, f.h, 0);
      b.setMatrixAt(v, c.compose(f.p, h.setFromEuler(d), u));
      let M = b.geometry.attributes;
      M.burnt.setX(v, f.alive ? 0 : 1);
      M.tone.setXYZ(v, ...f.tone);
      M.tone2.setXYZ(v, ...f.tone2);
      b.count = v + 1;
      if (f.lit && f.alive && y < 40) {
        let g = (n * 2.6 + f.id * 0.37) % 1;
        let E = Math.sin(f.h);
        let _ = Math.cos(f.h);
        for (let T of [1, -1]) {
          let S = T > 0 ? g < 0.5 : g >= 0.5;
          let w = (g * 6) % 1 < 0.55;
          m.setXYZ(y, f.p.x + _ * T * 0.6 - E * -0.35, f.p.y + 2.15, f.p.z - E * T * 0.6 - _ * -0.35);
          let p = S && w ? 1 : 0.04;
          x.setXYZW(y++, 0.22 * p * 4, 0.42 * p * 4, 4.6 * p, 2.3);
          if (p > 0.5) {
            m.setXYZ(y, f.p.x + _ * T * 1.6, f.p.y + 1.2, f.p.z - E * T * 1.6);
            x.setXYZW(y++, 0.012, 0.03, 0.26, 7.5);
          }
        }
      }
      if (!f.alive && f.smoke > 0) {
        f.smoke -= t;
        if (Math.random() < t * 8) {
          this.fx.puff(
            f.p.clone().add(vec(0, 2, 0)),
            vec(rand(1, 4), rand(6, 11), rand(-2, 2)),
            rand(4, 6.5),
            2,
            rand(8, 14),
            2367775,
            0.62,
            0.2,
            -0.4,
          );
          if (f.smoke > 9) {
            this.fx.fire(f.p.clone().add(vec(rand(-1, 1), 1.4, rand(-1, 1))), vec(0, 5, 0), 0.8, 1.8, 3.6, 0.9);
          }
        }
      }
    }
    for (let f in this.mesh) {
      let b = this.mesh[f];
      b.visible = b.count > 0;
      if (b.count) {
        b.instanceMatrix.needsUpdate = true;
        for (let v of ['burnt', 'tone', 'tone2']) {
          b.geometry.attributes[v].needsUpdate = true;
        }
      }
    }
    m.needsUpdate = x.needsUpdate = true;
    this.bars.geometry.setDrawRange(0, y);
    this.bars.visible = y > 0;
  }
  clear() {
    for (let t of this.cars) {
      t.out = true;
      t.back = 0;
      t.alive = false;
    }
    this.warm = false;
    this.tick = 0;
  }
}
