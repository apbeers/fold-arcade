// The pilot's hands and arms in the cockpit.

import { hash } from './light.js';
import { clamp, mix, smooth, vec } from './maths.js';
import { merge, tint } from './mesh.js';
import { THREE } from './three.js';

export const length3 = (s, t, e) => Math.sqrt(s * s + t * t + e * e);
export const blendMin = (s, t, e) => {
  let i = Math.max(e - Math.abs(s - t), 0) / e;
  return Math.min(s, t) - i * i * e * 0.25;
};
export const capsuleAt = (s, t, e, i) => {
  let [n, r, a, o, l, c, h, d] = s;
  let u = o - n;
  let m = l - r;
  let x = c - a;
  let y = t - n;
  let f = e - r;
  let b = i - a;
  let v = clamp((y * u + f * m + b * x) / (u * u + m * m + x * x + 1e-12), 0, 1);
  return length3(y - u * v, f - m * v, b - x * v) - (h + (d - h) * v);
};
export const ellipsoidAt = (s, t, e, i, n) => {
  let r = (e - s[0]) / t[0];
  let a = (i - s[1]) / t[1];
  let o = (n - s[2]) / t[2];
  return (length3(r, a, o) - 1) * Math.min(t[0], t[1], t[2]);
};
export function surfaceOf(s, t, e, i, n) {
  let r = Math.ceil((e[0] - t[0]) / i / 4) * 4 + 1;
  let a = Math.ceil((e[1] - t[1]) / i / 4) * 4 + 1;
  let o = Math.ceil((e[2] - t[2]) / i / 4) * 4 + 1;
  let l = new Float32Array(r * a * o).fill(1);
  let c = (g, E, _) => g + r * (E + a * _);
  let h = i * 4 * 1.05;
  for (let g = 0; g < o - 1; g += 4) {
    for (let E = 0; E < a - 1; E += 4) {
      for (let _ = 0; _ < r - 1; _ += 4) {
        let T = s(t[0] + (_ + 2) * i, t[1] + (E + 2) * i, t[2] + (g + 2) * i);
        let S = Math.abs(T) < h;
        for (let w = 0; w <= 4; w++) {
          for (let p = 0; p <= 4; p++) {
            for (let C = 0; C <= 4; C++) {
              let A = c(_ + C, E + p, g + w);
              if (S) {
                l[A] = s(t[0] + (_ + C) * i, t[1] + (E + p) * i, t[2] + (g + w) * i);
              } else {
                if (l[A] === 1) {
                  l[A] = T;
                }
              }
            }
          }
        }
      }
    }
  }
  let d = new Int32Array(l.length).fill(-1);
  let u = [];
  let m = [];
  for (let g = 0; g < o - 1; g++) {
    for (let E = 0; E < a - 1; E++) {
      for (let _ = 0; _ < r - 1; _++) {
        let T = 0;
        let S = [];
        for (let N = 0; N < 8; N++) {
          let R = l[c(_ + (N & 1), E + ((N >> 1) & 1), g + (N >> 2))];
          S.push(R);
          if (R < 0) {
            T |= 1 << N;
          }
        }
        if (!T || T === 255) {
          continue;
        }
        let w = 0;
        let p = 0;
        let C = 0;
        let A = 0;
        for (let N = 0; N < 8; N++) {
          for (let R of [1, 2, 4]) {
            if (N & R) {
              continue;
            }
            let L = N | R;
            let P = S[N];
            let F = S[L];
            if (P < 0 == F < 0) {
              continue;
            }
            let I = P / (P - F);
            w += (N & 1) + (R === 1 ? I : 0);
            p += ((N >> 1) & 1) + (R === 2 ? I : 0);
            C += (N >> 2) + (R === 4 ? I : 0);
            A++;
          }
        }
        d[c(_, E, g)] = u.length / 3;
        u.push(t[0] + (_ + w / A) * i, t[1] + (E + p / A) * i, t[2] + (g + C / A) * i);
      }
    }
  }
  let x = (g, E, _, T, S) => {
    if (!(g < 0 || E < 0 || _ < 0 || T < 0)) {
      if (S) {
        m.push(g, _, E, g, T, _);
      } else {
        m.push(g, E, _, g, _, T);
      }
    }
  };
  for (let g = 1; g < o - 1; g++) {
    for (let E = 1; E < a - 1; E++) {
      for (let _ = 1; _ < r - 1; _++) {
        let T = l[c(_, E, g)] < 0;
        if (T !== l[c(_ + 1, E, g)] < 0) {
          x(d[c(_, E - 1, g - 1)], d[c(_, E, g - 1)], d[c(_, E, g)], d[c(_, E - 1, g)], !T);
        }
        if (T !== l[c(_, E + 1, g)] < 0) {
          x(d[c(_ - 1, E, g - 1)], d[c(_ - 1, E, g)], d[c(_, E, g)], d[c(_, E, g - 1)], !T);
        }
        if (T !== l[c(_, E, g + 1)] < 0) {
          x(d[c(_ - 1, E - 1, g)], d[c(_, E - 1, g)], d[c(_, E, g)], d[c(_ - 1, E, g)], !T);
        }
      }
    }
  }
  let y = [];
  let f = [];
  let b = i * 0.6;
  let v = new THREE.Color();
  for (let g = 0; g < u.length; g += 3) {
    let E = u[g];
    let _ = u[g + 1];
    let T = u[g + 2];
    let S = s(E + b, _, T) - s(E - b, _, T);
    let w = s(E, _ + b, T) - s(E, _ - b, T);
    let p = s(E, _, T + b) - s(E, _, T - b);
    let C = length3(S, w, p) || 1;
    y.push(S / C, w / C, p / C);
    let A = n(E, _, T, S / C, w / C, p / C);
    v.setHex(A[0]).multiplyScalar(A[1]);
    f.push(v.r, v.g, v.b);
  }
  let M = new THREE.BufferGeometry();
  M.setAttribute('position', new THREE.Float32BufferAttribute(u, 3));
  M.setAttribute('normal', new THREE.Float32BufferAttribute(y, 3));
  M.setAttribute('color', new THREE.Float32BufferAttribute(f, 3));
  M.setIndex(m);
  return M;
}
export const KNUCKLES = [
  [0.03, 0.001, -0.09],
  [0.0095, 0.003, -0.096],
  [-0.0115, 0.002, -0.091],
  [-0.0305, -0.003, -0.081],
];
export const FINGERS = [
  [0.046, 0.029, 0.025],
  [0.051, 0.033, 0.026],
  [0.047, 0.031, 0.025],
  [0.036, 0.024, 0.022],
];
export const FINGER_SPREAD = [0.05, 0, -0.05, -0.11];
export const HAND_POSES = {
  grip: {
    c: [
      [1.12, 1.2, 0.8],
      [1.15, 1.2, 0.8],
      [1.17, 1.2, 0.8],
      [1.2, 1.15, 0.8],
    ],
    t: [
      [0.05, -0.026, -0.05],
      [0.046, -0.047, -0.08],
      [0.026, -0.057, -0.099],
    ],
  },
  stick: {
    c: [
      [0.7, 1.05, 0.75],
      [1.12, 1.2, 0.8],
      [1.17, 1.2, 0.8],
      [1.2, 1.15, 0.8],
    ],
    t: [
      [0.05, -0.018, -0.052],
      [0.056, -0.03, -0.084],
      [0.05, -0.044, -0.108],
    ],
  },
  point: {
    c: [
      [0.13, 0.15, 0.1],
      [1.3, 1.62, 1],
      [1.36, 1.62, 1],
      [1.4, 1.55, 1],
    ],
    t: [
      [0.05, -0.026, -0.05],
      [0.041, -0.046, -0.08],
      [0.018, -0.05, -0.099],
    ],
  },
};
export const GLOVE = 1777434;
export const GLOVE_PALM = 2827032;
export const GLOVE_DARK = 1316634;
export const SLEEVE = 4014892;
export function gloveModel(s, t) {
  let e = HAND_POSES[s];
  let i = [];
  let n = [];
  let r = [];
  e.c.forEach((h, d) => {
    let [u, m, x] = KNUCKLES[d];
    let y = 0;
    u *= t;
    n.push([u * 0.52, -0.003, 0.002, u, m - 0.003, x + 0.006, 0.0165, 0.015]);
    let f = [];
    let b = FINGER_SPREAD[d] * t;
    let v = d === 3 ? 0.0098 : 0.0112;
    h.forEach((M, g) => {
      y += M;
      let E = FINGERS[d][g];
      let _ = u + Math.sin(b) * E * Math.cos(y);
      let T = m - Math.sin(y) * E;
      let S = x - Math.cos(y) * E;
      f.push([u, m, x, _, T, S, v - g * 0.0007, v - (g + 1) * 0.0007]);
      r.push([u, m, x]);
      u = _;
      m = T;
      x = S;
    });
    i.push(f);
    if (d === 0) {
      r.tip = [u, m, x - 0.01];
    }
  });
  let a = [[0.024 * t, -0.012, -0.018], ...e.t.map((h) => [h[0] * t, h[1], h[2]])];
  let o = [
    [...a[0], ...a[1], 0.017, 0.0135],
    [...a[1], ...a[2], 0.0132, 0.0122],
    [...a[2], ...a[3], 0.0122, 0.0108],
  ];
  r.push(a[1], a[2]);
  let c = surfaceOf(
    (h, d, u) => {
      let m = 9;
      for (let v of n) {
        m = blendMin(m, capsuleAt(v, h, d, u), 0.012);
      }
      m = blendMin(m, capsuleAt([0, -0.002, 0.03, 0, -0.002, -0.01, 0.027, 0.0255], h, d * 1.18, u), 0.022);
      m = blendMin(m, ellipsoidAt([-0.02 * t, -0.014, -0.03], [0.018, 0.016, 0.036], h, d, u), 0.012);
      let x = 9;
      for (let v of i) {
        let M = 9;
        for (let g of v) {
          M = blendMin(M, capsuleAt(g, h, d, u), 0.0045);
        }
        x = blendMin(x, M, 0.0022);
      }
      let y = 9;
      for (let v of o) {
        y = blendMin(y, capsuleAt(v, h, d, u), 0.006);
      }
      let f = blendMin(blendMin(m, x, 0.011), y, 0.01);
      f += 0.0007 * Math.sin(h * 210 + u * 90) * Math.sin(u * 170 - d * 120) * smooth(0.02, -0.03, u);
      let b = 9;
      for (let v of r) {
        b = Math.min(b, length3(h - v[0], d - v[1], u - v[2]));
      }
      return f + 0.001 * Math.cos(Math.min(b * 640, 6.3)) * smooth(0.018, 0.012, b);
    },
    [-0.075, -0.098, -0.215],
    [0.075, 0.04, 0.034],
    0.0026,
    (h, d, u, m, x, y) => {
      let f = 1;
      let b = 9;
      for (let M of r) {
        b = Math.min(b, length3(h - M[0], d - M[1], u - M[2]));
      }
      if (x > 0) {
        f *= mix(1.28, 1, smooth(0.004, 0.017, b));
      }
      let v = x < -0.25 && u < -0.004;
      f *= 0.82 + 0.36 * hash(Math.round(h * 420), Math.round(u * 420) + Math.round(d * 420) * 7) * 0.55 + 0.09;
      return u > 0.012 ? [GLOVE_DARK, 0.8 + 0.35 * (Math.sin(u * 2100) > 0)] : [v ? GLOVE_PALM : GLOVE, f];
    },
  );
  c.userData.tip = vec(...r.tip);
  return c;
}
export function sleeveModel(s = 0.27, t = 1) {
  let e = [];
  let i = [];
  let n = [];
  let o = new THREE.Color();
  let l = (h) =>
    h < 0.01
      ? mix(0.0275, 0.0305, h / 0.01)
      : h < 0.052
        ? 0.0345 + 0.0012 * Math.sin(h * 90)
        : mix(0.035, 0.052, (h - 0.052) / (s - 0.052)) + 0.003 * smooth(0.05, 0.075, h);
  for (let h = 0; h <= 40; h++) {
    for (let d = 0; d <= 44; d++) {
      let u = 0.004 + (h / 40) * (s - 0.004);
      let m = (d / 44) * Math.PI * 2;
      let x = smooth(0.055, 0.1, u);
      let y =
        Math.sin(u * 105 + 2.2 * Math.sin(m * 2 + t) + 1.4 * Math.sin(m * 3 + u * 30)) * 0.003 * x +
        Math.sin(u * 47 + m * 2 + t * 2) * 0.0026 * x;
      let f = l(u) + y;
      e.push(Math.cos(m) * f * 1.08, Math.sin(m) * f * 0.93, u);
      o.setHex(u < 0.01 ? GLOVE_DARK : SLEEVE).multiplyScalar(u < 0.01 ? 0.9 : u < 0.052 ? 0.8 : 0.92 + y * 70);
      if (u > 0.012 && u < 0.05 && Math.abs(Math.sin(m) - 0.2) < 0.45 && Math.cos(m) > 0) {
        o.multiplyScalar(0.72);
      }
      i.push(o.r, o.g, o.b);
    }
  }
  for (let h = 0; h < 40; h++) {
    for (let d = 0; d < 44; d++) {
      let u = h * 45 + d;
      let m = u + 1;
      let x = u + 44 + 1;
      let y = x + 1;
      n.push(u, m, x, m, y, x);
    }
  }
  let c = new THREE.BufferGeometry();
  c.setAttribute('position', new THREE.Float32BufferAttribute(e, 3));
  c.setAttribute('color', new THREE.Float32BufferAttribute(i, 3));
  c.setIndex(n);
  c.computeVertexNormals();
  return c;
}
export const madeOnce = {};
export const handModel = (s, t, e) =>
  (madeOnce[s + t] ||= (() => {
    let i = gloveModel(s, t);
    let n = merge([
      i,
      sleeveModel(0.27, e),
      tint(new THREE.SphereGeometry(1, 26, 18).scale(0.059, 0.0535, 0.06).translate(0, 0, 0.262), SLEEVE),
    ]);
    n.userData.tip = i.userData.tip;
    return n;
  })());
export const UPPER_ARM = 0.125;
export const SHOULDER = [0.175, -0.525, -0.235];
export const HIP = [0.165, -0.9, -0.52];
export const bodyShape = (s, t, e) => {
  let i = Math.abs(s);
  let n = ellipsoidAt([0, -0.42, 0.235], [0.185, 0.235, 0.135], s, t, e);
  n = blendMin(n, ellipsoidAt([0, -0.6, 0.225], [0.185, 0.13, 0.145], s, t, e), 0.06);
  n = blendMin(n, capsuleAt([0.07, -0.225, 0.225, 0.205, -0.262, 0.215, 0.066, 0.07], i, t, e), 0.05);
  n = blendMin(n, capsuleAt([0, -0.215, 0.215, 0, -0.12, 0.2, 0.06, 0.058], s, t, e), 0.03);
  let r = capsuleAt([UPPER_ARM, -0.655, 0.2, ...SHOULDER, 0.1, 0.074], i, t, e);
  r = blendMin(r, capsuleAt([...SHOULDER, ...HIP, 0.072, 0.05], i, t, e), 0.03);
  r += 0.0035 * Math.sin(e * 58 + 1.8 * Math.sin(i * 40)) * Math.sin(t * 31 + i * 22) + 0.002 * Math.sin(e * 120 + i * 60);
  n = blendMin(n, r, 0.045);
  return n + 0.003 * Math.sin(t * 62 + 2 * Math.sin(i * 24)) * Math.sin(i * 34 + 1) * smooth(-0.62, -0.5, t);
};
export function bodyModel() {
  return surfaceOf(bodyShape, [-0.3, -0.98, -0.62], [0.3, -0.1, 0.4], 0.01, (s, t, e, i, n, r) => {
    let a = Math.abs(s);
    let o = SLEEVE;
    let l = 1;
    if (t > -0.555 && a < 0.172 && e < 0.3 && t < -0.225 + a * 0.1) {
      o = 2896162;
      if (Math.abs(a - 0.012) < 0.0045) {
        l = 0.55;
      }
    }
    if (t < -0.5 && e < 0.12 && a > 0.06) {
      let c = (e + 0.235) / 0.43;
      if (t < -0.8) {
        o = 1381391;
      } else {
        if (Math.abs(c - 0.52) < 0.27 && e > -0.2) {
          o = 3488295;
          if (Math.abs(Math.abs(c - 0.52) - 0.262) < 0.02) {
            l = 0.7;
          }
        }
      }
    }
    return [o, l];
  });
}
export function strap(s, t, e, i = 0.004, n = bodyShape) {
  let r = new THREE.CatmullRomCurve3(s.map((y) => vec(...y)));
  let a = Math.max(12, Math.round(r.getLength() / 0.012));
  let o = 0.002;
  let l = (y) =>
    vec(
      n(y.x + o, y.y, y.z) - n(y.x - o, y.y, y.z),
      n(y.x, y.y + o, y.z) - n(y.x, y.y - o, y.z),
      n(y.x, y.y, y.z + o) - n(y.x, y.y, y.z - o),
    ).normalize();
  let c = [];
  let h = [];
  let d = [];
  let u = [];
  let m = new THREE.Color(e);
  for (let y = 0; y <= a; y++) {
    let f = r.getPoint(y / a);
    for (let b = 0; b < 7; b++) {
      let v = n(f.x, f.y, f.z);
      if (v > 0 && v > 0.06) {
        break;
      }
      f.addScaledVector(l(f), -v * 0.9);
    }
    u.push(f);
  }
  for (let y = 0; y < 2; y++) {
    for (let f = 1; f < a; f++) {
      u[f].lerp(
        u[f - 1]
          .clone()
          .add(u[f + 1])
          .multiplyScalar(0.5),
        0.5,
      );
    }
  }
  for (let y = 0; y <= a; y++) {
    let f = u[Math.min(a, y + 1)]
      .clone()
      .sub(u[Math.max(0, y - 1)])
      .normalize();
    let b = l(u[y]);
    let v = vec(0, 0, 0).crossVectors(f, b).normalize();
    let M = vec(0, 0, 0).crossVectors(v, f);
    for (let [g, E, _] of [
      [-1, 0, 0.45],
      [-1, 1, 0.8],
      [-0.78, 1, 1.18],
      [-0.7, 1, 0.92],
      [0.7, 1, 0.92],
      [0.78, 1, 1.18],
      [1, 1, 0.8],
      [1, 0, 0.45],
    ]) {
      let T = u[y]
        .clone()
        .addScaledVector(v, (g * t) / 2)
        .addScaledVector(M, i + E * 0.0026);
      let S = n(T.x, T.y, T.z);
      if (S < 0.0015) {
        T.addScaledVector(M, 0.0015 - S);
      }
      c.push(T.x, T.y, T.z);
      let w = _ * (0.94 + 0.12 * (y & 1));
      h.push(m.r * w, m.g * w, m.b * w);
    }
  }
  for (let y = 0; y < a; y++) {
    for (let f = 0; f < 7; f++) {
      let b = y * 8 + f;
      d.push(b, b + 8, b + 1, b + 1, b + 8, b + 9);
    }
  }
  let x = new THREE.BufferGeometry();
  x.setAttribute('position', new THREE.Float32BufferAttribute(c, 3));
  x.setAttribute('color', new THREE.Float32BufferAttribute(h, 3));
  x.setIndex(d);
  x = x.toNonIndexed();
  x.computeVertexNormals();
  return x;
}
export function onBody(s, t, e, i = 0) {
  let n = vec(s, t, e);
  let r = 0.003;
  let a = (h) =>
    vec(
      bodyShape(h.x + r, h.y, h.z) - bodyShape(h.x - r, h.y, h.z),
      bodyShape(h.x, h.y + r, h.z) - bodyShape(h.x, h.y - r, h.z),
      bodyShape(h.x, h.y, h.z + r) - bodyShape(h.x, h.y, h.z - r),
    ).normalize();
  for (let h = 0; h < 8; h++) {
    n.addScaledVector(a(n), -bodyShape(n.x, n.y, n.z) * 0.9);
  }
  let o = a(n);
  let l = vec(0, 1, 0).addScaledVector(o, -o.y).normalize();
  let c = vec(0, 0, 0).crossVectors(l, o);
  return new THREE.Matrix4().makeBasis(c, l, o).setPosition(n).multiply(new THREE.Matrix4().makeRotationZ(i));
}
export class Hand {
  constructor(t, e, i, n, r, a, o = 0.1) {
    this.thr = i;
    let l = (f) => {
      let b = new THREE.Mesh(f, e);
      b.castShadow = b.receiveShadow = true;
      b.frustumCulled = false;
      return b;
    };
    let c = handModel('grip', 1, 1);
    let h = handModel('stick', -1, 4);
    let d = handModel('point', 1, 1);
    this.rest = new THREE.Group();
    this.rest.add(l(c));
    this.rest.position.copy(n).add(vec(-0.008, 0.035, 0.078));
    this.rest.rotation.set(-0.1, -0.1, 0.06);
    i.add(this.rest);
    let u = new THREE.Group();
    let m = l(h);
    m.position.set(0, 0.036, 0.078);
    let x = new THREE.Group();
    x.rotation.z = -Math.PI / 2 + 0.12;
    x.add(m);
    u.position.copy(a);
    u.rotation.set(-0.04, o, 0);
    u.add(x);
    r.add(u);
    this.right = m;
    this.tip = d.userData.tip;
    this.reach = new THREE.Group();
    this.reach.add(l(d));
    this.reach.visible = false;
    t.add(this.reach);
    let y = () => {
      let f = l(new THREE.CylinderGeometry(0.066, 0.054, 1, 26, 10).translate(0, 0.5, 0));
      let b = f.geometry.attributes.position;
      for (let v = 0; v < b.count; v++) {
        let M = b.getY(v);
        let g = Math.atan2(b.getZ(v), b.getX(v));
        let E = 1 + 0.05 * Math.sin(M * 26 + 2 * Math.sin(g * 2)) + 0.03 * Math.sin(M * 13 + g * 3);
        b.setX(v, b.getX(v) * E);
        b.setZ(v, b.getZ(v) * E);
      }
      f.geometry.computeVertexNormals();
      f.geometry = tint(f.geometry, SLEEVE);
      t.add(f);
      return f;
    };
    this.upL = y();
    this.upR = y();
    this.g = t;
    this.k = 1;
    this.T = null;
    this.from = vec(0, 0, 0);
    this.fq = new THREE.Quaternion();
    this.hit = false;
    this.pos = vec(0, 0, 0);
    this.q = new THREE.Quaternion();
  }
  press(t, e) {
    let i = t.clone();
    let n = i
      .clone()
      .sub(vec(-0.4, -0.6, 0.02))
      .normalize()
      .lerp(e.clone().negate(), 0.3)
      .normalize();
    let r = n.clone().negate();
    let a = vec(-0.34, 1, 0.1)
      .addScaledVector(r, -vec(-0.34, 1, 0.1).dot(r))
      .normalize();
    let o = vec(0, 0, 0).crossVectors(a, r);
    this.want = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(o, a, r));
    this.T = i.sub(this.tip.clone().applyQuaternion(this.want));
    this.dir = n;
    this.home(this.from, this.fq);
    if (this.reach.visible) {
      this.from.copy(this.reach.position);
      this.fq.copy(this.reach.quaternion);
    }
    this.k = 0;
    this.hit = false;
    this.back = false;
  }
  home(t, e) {
    this.g.updateWorldMatrix(true, true);
    this.rest.matrixWorld.decompose(t, e, (this.s ||= vec(1, 1, 1)));
  }
  settle() {
    this.k = 1;
    this.tap = false;
    this.reach.visible = false;
    this.rest.visible = true;
  }
  update(t) {
    let e = 0;
    let i = this.reach;
    if (this.k < 1) {
      this.k = Math.min(1, this.k + t / 0.74);
      let r = this.k;
      let a = smooth(0, 0.34, r);
      let o = smooth(0.54, 1, r);
      e = smooth(0.32, 0.39, r) * smooth(0.54, 0.46, r);
      this.home(this.pos, this.q);
      if (o > 0) {
        i.position.lerpVectors(this.T, this.pos, o);
        i.quaternion.slerpQuaternions(this.want, this.q, o);
      } else {
        i.position.lerpVectors(this.from, this.T, a);
        i.quaternion.slerpQuaternions(this.fq, this.want, a);
      }
      i.position.addScaledVector(this.dir, e * 0.0045 - Math.sin(Math.min(r / 0.34, 1) * Math.PI) * 0.012);
      i.position.y += Math.sin(Math.min(1, a) * Math.PI) * 0.018 + Math.sin(o * Math.PI) * 0.012;
      let l = r < 0.94;
      i.visible = l;
      this.rest.visible = !l;
      if (e > 0.8 && !this.hit) {
        this.hit = true;
        this.tap = true;
      }
    }
    let n = (r, a, o, l) => {
      o.updateWorldMatrix(true, false);
      let c = (this.e ||= vec(0, 0, 0)).set(0, 0, 0.262).applyMatrix4(o.matrixWorld);
      let h = (this.d ||= vec(0, 0, 0)).copy(a).sub(c);
      let d = h.length();
      r.position.copy(c);
      r.scale.set(1, d, 1);
      r.quaternion.setFromUnitVectors((this.uy ||= vec(0, 1, 0)), h.divideScalar(d));
    };
    n(this.upL, (this.SL ||= vec(-0.225, -0.265, 0.215)), this.reach.visible ? this.reach.children[0] : this.rest.children[0]);
    n(this.upR, (this.SR ||= vec(0.225, -0.265, 0.215)), this.right);
    return e;
  }
}
export function pilotBody(s, t) {
  if (madeOnce.body) {
    let h = new THREE.Mesh(madeOnce.body, t);
    h.castShadow = h.receiveShadow = true;
    s.add(h);
    return h;
  }
  let e = 4868662;
  let i = [bodyModel()];
  let n = 10133667;
  let r = (h, d, u) => {
    h = tint(h, d);
    if (u) {
      h.applyMatrix4(u);
    }
    i.push(h);
  };
  let a = (h, d, u, m = 0, x = 0, y = 0) => new THREE.BoxGeometry(h, d, u).translate(m, x, y);
  for (let h of [1, -1]) {
    i.push(
      strap(
        [
          [0.115 * h, -0.175, 0.33],
          [0.112 * h, -0.165, 0.24],
          [0.108 * h, -0.22, 0.13],
          [0.092 * h, -0.33, 0.08],
          [0.07 * h, -0.46, 0.08],
          [0.04 * h, -0.565, 0.09],
        ],
        0.044,
        e,
      ),
    );
    i.push(
      strap(
        [
          [0.24 * h, -0.7, 0.27],
          [0.2 * h, -0.61, 0.16],
          [0.13 * h, -0.585, 0.09],
          [0.04 * h, -0.58, 0.08],
        ],
        0.044,
        e,
      ),
    );
    i.push(
      strap(
        [
          [(UPPER_ARM + 0.1) * h, -0.64, 0.02],
          [(UPPER_ARM + 0.03) * h, -0.56, 0.01],
          [(UPPER_ARM - 0.06) * h, -0.6, 0.02],
        ],
        0.034,
        2829602,
        0.003,
      ),
    );
    i.push(
      strap(
        [
          [(SHOULDER[0] + 0.07) * h, -0.6, -0.14],
          [SHOULDER[0] * h, -0.5, -0.15],
          [(SHOULDER[0] - 0.07) * h, -0.58, -0.14],
        ],
        0.03,
        2829602,
        0.003,
      ),
    );
    let d = onBody(0.094 * h, -0.315, 0.06, -0.1 * h);
    r(a(0.056, 0.04, 0.008, 0, 0, 0.009), 2237994, d);
    r(a(0.05, 0.006, 0.005, 0, 0.012, 0.014), n, d);
    r(a(0.05, 0.006, 0.005, 0, -0.012, 0.014), n, d);
    r(a(0.018, 0.014, 0.006, 0, 0, 0.015), 12728870, d);
    let u = onBody(0.105 * h, -0.43, 0.06, 0.05 * h);
    r(a(0.082, 0.094, 0.02, 0, 0, 0.009), 3093540, u);
    r(a(0.088, 0.03, 0.024, 0, 0.036, 0.01), 3422760, u);
    r(new THREE.CylinderGeometry(0.006, 0.006, 0.004, 12).rotateX(Math.PI / 2).translate(0, 0.03, 0.023), 1382170, u);
    let m = onBody((SHOULDER[0] - 0.005) * h, -0.47, -0.02);
    for (let x = 0; x < 9; x++) {
      r(a(0.004, 0.008, 0.003, -0.004 + (x & 1) * 0.008, -0.034 + x * 0.0085, 0.003), 9077864, m);
    }
  }
  let o = onBody(0, -0.565, 0.07);
  r(new THREE.CylinderGeometry(0.03, 0.032, 0.012, 28).rotateX(Math.PI / 2).translate(0, 0, 0.01), 3422524, o);
  r(new THREE.CylinderGeometry(0.021, 0.021, 0.006, 6).rotateX(Math.PI / 2).translate(0, 0, 0.018), n, o);
  r(a(0.026, 0.006, 0.004, 0, 0, 0.022), 12728870, o);
  let l = new THREE.CatmullRomCurve3([
    vec(0.03, -0.13, 0.02),
    vec(0.05, -0.24, 0.045),
    vec(0.09, -0.36, 0.055),
    vec(0.17, -0.47, 0.1),
    vec(0.27, -0.55, 0.16),
  ]);
  i.push(tint(new THREE.TubeGeometry(l, 70, 0.0135, 12), 1645340));
  for (let h = 0; h < 34; h++) {
    let d = l.getPoint(h / 34);
    let u = l.getTangent(h / 34);
    r(
      new THREE.TorusGeometry(0.0138, 0.0017, 6, 14),
      2500907,
      new THREE.Matrix4().compose(d, new THREE.Quaternion().setFromUnitVectors(vec(0, 0, 1), u), vec(1, 1, 1)),
    );
  }
  let c = new THREE.Mesh((madeOnce.body = merge(i)), t);
  c.castShadow = c.receiveShadow = true;
  s.add(c);
  return c;
}
