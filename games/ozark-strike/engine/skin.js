// Painting a jet's skin onto a texture.

import { FONT } from './font.js';
import { shared } from './light.js';
import { clamp, mix } from './maths.js';
import { makeSolid } from './mesh.js';
import { THREE } from './three.js';

export const jetLights = {
  value: 0,
};
export const seeded = (s) => () => {
  s = (s + 1831565813) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const SECTION_KEYS = ['w', 'y', 't', 'b', 'e', 'x'];
export function sections(s, t) {
  s = s.map((a) => ({
    x: 0,
    ...a,
  }));
  let e = s.length;
  let i = [];
  let n = [];
  let r = {};
  for (let a = 0; a < e - 1; a++) {
    n.push(s[a + 1].z - s[a].z);
  }
  for (let a of SECTION_KEYS) {
    let o = n.map((c, h) => (s[h + 1][a] - s[h][a]) / c);
    let l = [o[0]];
    for (let c = 1; c < e - 1; c++) {
      l.push(o[c - 1] * o[c] <= 0 ? 0 : (3 * (n[c - 1] + n[c])) / ((2 * n[c] + n[c - 1]) / o[c - 1] + (n[c] + 2 * n[c - 1]) / o[c]));
    }
    l.push(o[e - 2]);
    r[a] = l;
  }
  for (let a = 0; a < e - 1; a++) {
    for (let o = 0; o < t; o++) {
      let l = o / t;
      let c = 2 * l ** 3 - 3 * l * l + 1;
      let h = l ** 3 - 2 * l * l + l;
      let d = 1 - c;
      let u = l ** 3 - l * l;
      let m = {
        z: s[a].z + n[a] * l,
      };
      for (let x of SECTION_KEYS) {
        m[x] = c * s[a][x] + h * n[a] * r[x][a] + d * s[a + 1][x] + u * n[a] * r[x][a + 1];
      }
      i.push(m);
    }
  }
  i.push(s[e - 1]);
  return i;
}
export const wingShape = (s) => (s < 0.38 ? Math.sin((Math.PI / 2) * (s / 0.38) ** 0.55) : 1 - ((s - 0.38) / 0.62) ** 2.33);
export const CHORD = [0, 0.006, 0.02, 0.05, 0.1, 0.18, 0.28, 0.38, 0.5, 0.62, 0.75, 0.88, 1];
export const cross = (s, t) => [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]];
export const unit = (s) => {
  let t = Math.hypot(...s) || 1;
  return s.map((e) => e / t);
};
export const minus = (s, t) => [s[0] - t[0], s[1] - t[1], s[2] - t[2]];
export const shell = (s, t) => ({
  P: [],
  N: [],
  U: [],
  I: [],
  isl: s,
  parent: t,
  own: true,
});
export class Skin {
  constructor(t, e) {
    this.look = t;
    this.isl = [];
    this.chunks = [];
    this.size = 0;
    let i = (this.mat = new THREE.MeshStandardMaterial({
      side: THREE.DoubleSide,
      roughness: 1,
      metalness: 1,
      map: new THREE.Texture(),
      normalMap: new THREE.Texture(),
    }));
    i.onBeforeCompile = (n) => {
      n.uniforms.uInside = e;
      n.uniforms.uGlow = jetLights;
      n.uniforms.uWet = shared.uRain;
      for (let [r, a] of [
        [
          '#include <common>',
          `#include <common>
uniform float uInside,uGlow,uWet;`,
        ],
        [
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
float zIn=vViewPosition.z-2.*fwidth(vViewPosition.z); if(uInside>.5&&zIn<2.1)discard;`,
        ],
        ['#include <map_fragment>', 'vec4 skC=texture2D(map,vMapUv),skN=texture2D(normalMap,vNormalMapUv); diffuseColor.rgb*=skC.rgb;'],
        ['#include <roughnessmap_fragment>', 'float roughnessFactor=skN.b*(1.-.48*uWet);'],
        ['#include <metalnessmap_fragment>', 'float metalnessFactor=skN.a;'],
        [
          '#include <normal_fragment_maps>',
          'vec3 mapN=vec3(skN.xy*2.-1.,0.); mapN.z=sqrt(max(.05,1.-dot(mapN.xy,mapN.xy))); normal=normalize(tbn*mapN);',
        ],
        ['#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vec3(.50,1.,.34)*skC.a*uGlow;'],
        [
          '#include <lights_fragment_maps>',
          `#include <lights_fragment_maps>
#ifdef USE_ENVMAP
radiance=mix(vec3(dot(radiance,vec3(.3,.55,.15))),radiance,.74)*1.45; iblIrradiance*=1.3;
#endif`,
        ],
        [
          '#include <opaque_fragment>',
          `#include <opaque_fragment>
gl_FragColor.a=0.;`,
        ],
      ]) {
        n.fragmentShader = n.fragmentShader.replace(r, a);
      }
    };
  }
  island(t, e) {
    let i = {
      flow: t,
      draw: e,
      x: 0,
      y: 0,
      rot: 0,
      tris: [],
    };
    this.isl.push(i);
    return i;
  }
  loft(t, { n: e = 56, sub: i = 3, caps: n = true, parent: r, draw: a } = {}) {
    let o = sections(t, i);
    let l = [];
    let c = [];
    let h = shell(
      this.island([0, 1], (f) =>
        a?.(f, (b, v) => {
          let M = 0;
          for (; M < o.length - 2 && o[M + 1].z < b;) {
            M++;
          }
          let g = clamp((b - o[M].z) / (o[M + 1].z - o[M].z), 0, 1);
          return [v * mix(l[M], l[M + 1], g), b];
        }),
      ),
      r,
    );
    let d = o.length;
    for (let f of o) {
      for (let b = 0; b < e; b++) {
        let v = Math.PI * 1.5 - (b / e) * Math.PI * 2;
        let M = Math.cos(v);
        let g = Math.sin(v);
        let E = 2 / f.e;
        c.push(f.x + f.w * Math.sign(M) * Math.abs(M) ** E, f.y + (g > 0 ? f.t : f.b) * Math.sign(g) * Math.abs(g) ** E, f.z);
      }
    }
    let u = [];
    for (let f = 0; f < d - 1; f++) {
      for (let b = 0; b < e; b++) {
        let v = f * e + b;
        let M = f * e + ((b + 1) % e);
        u.push(v, v + e, M, M, v + e, M + e);
      }
    }
    let m = new THREE.BufferGeometry();
    m.setAttribute('position', new THREE.Float32BufferAttribute(c, 3));
    m.setIndex(u);
    m.computeVertexNormals();
    let x = m.attributes.normal.array;
    for (let f = 0; f < d; f++) {
      let b = [0];
      for (let M = 1; M <= e; M++) {
        let g = (f * e + M - 1) * 3;
        let E = (f * e + (M % e)) * 3;
        b.push(b[M - 1] + Math.hypot(c[E] - c[g], c[E + 1] - c[g + 1]));
      }
      let v = b[e / 2];
      l.push(v || 0.01);
      for (let M = 0; M <= e; M++) {
        let g = (f * e + (M % e)) * 3;
        h.P.push(c[g], c[g + 1], c[g + 2]);
        h.N.push(x[g], x[g + 1], x[g + 2]);
        h.U.push(b[M] - v, o[f].z);
      }
    }
    let y = e + 1;
    for (let f = 0; f < d - 1; f++) {
      for (let b = 0; b < e; b++) {
        let v = f * y + b;
        h.I.push(v, v + y, v + 1, v + 1, v + y, v + y + 1);
      }
    }
    if (n) {
      for (let f of [0, d - 1]) {
        let b = h.P.length / 3;
        let v = f ? 1 : -1;
        for (let M = 0; M <= e; M++) {
          let g = (f * y + M) * 3;
          h.P.push(h.P[g], h.P[g + 1], h.P[g + 2]);
          h.N.push(0, 0, v);
          h.U.push(h.U[(f * y + M) * 2], o[f].z);
        }
        h.P.push(o[f].x, o[f].y, o[f].z);
        h.N.push(0, 0, v);
        h.U.push(0, o[f].z);
        for (let M = 0; M < e; M++) {
          if (f) {
            h.I.push(b + M, b + e + 1, b + M + 1);
          } else {
            h.I.push(b + M, b + M + 1, b + e + 1);
          }
        }
      }
    }
    this.chunks.push(h);
    return h;
  }
  wing(t, { up: e = [0, 1, 0], side: i = 1, parent: n, uv: r, span: a = 0, draw: o } = {}) {
    let l = [];
    let c = [];
    for (let u = 0; u < t.length - 1; u++) {
      for (let m = 0; m < 3; m++) {
        c.push(t[u].map((x, y) => mix(x, t[u + 1][y], m / 3)));
      }
    }
    c.push(t[t.length - 1]);
    let h = (u, m, x) => {
      let y = (u[4] / 2) * wingShape(m) * x;
      return [(u[0] + e[0] * y) * i, u[1] + e[1] * y, mix(u[2], u[3], m) + e[2] * y];
    };
    let d = CHORD.length;
    for (let u of [1, -1]) {
      let m = u > 0;
      let x = this.island(e[0] ? [m ? -1 : 1, 0] : [0, 1], (b) =>
        o?.(
          b,
          (v, M) => {
            let g = 0;
            for (; g < t.length - 2 && t[g + 1][a] < v;) {
              g++;
            }
            let E = t[g];
            let _ = t[g + 1];
            let T = (v - E[a]) / (_[a] - E[a]);
            let S = E.map((w, p) => mix(w, _[p], T));
            return r([S[0] * i, S[1], mix(S[2], S[3], M)], m);
          },
          m,
        ),
      );
      let y = shell(x, n);
      for (let b = 0; b < c.length; b++) {
        for (let v = 0; v < d; v++) {
          let M = h(c[b], CHORD[v], u);
          let g = h(c[b], Math.max(0, CHORD[v] - 0.004), u);
          let E = h(c[b], Math.min(1, CHORD[v] + 0.004), u);
          let _ = h(c[Math.max(0, b - 1)], CHORD[v], u);
          let T = h(c[Math.min(c.length - 1, b + 1)], CHORD[v], u);
          let S = unit(cross(minus(E, g), minus(T, _)));
          if ((S[0] * e[0] * i + S[1] * e[1] + S[2] * e[2]) * u < 0) {
            S = S.map((w) => -w);
          }
          y.P.push(...M);
          y.N.push(...S);
          y.U.push(...r(M, m));
        }
      }
      let f = (() => {
        let b = y.P.slice(0, 3);
        let v = y.P.slice(3 * (d * 1 + 7), 3 * (d + 8));
        let M = y.P.slice(21, 24);
        let g = cross(minus(v, b), minus(M, b));
        return (g[0] * e[0] * i + g[1] * e[1] + g[2] * e[2]) * u < 0;
      })();
      for (let b = 0; b < c.length - 1; b++) {
        for (let v = 0; v < d - 1; v++) {
          let M = b * d + v;
          let g = M + d;
          if (f) {
            y.I.push(M, M + 1, g, g, M + 1, g + 1);
          } else {
            y.I.push(M, g, M + 1, M + 1, g, g + 1);
          }
        }
      }
      if (m) {
        for (let b of [0, c.length - 1]) {
          let v = y.P.length / 3;
          let M = unit(minus(h(c[b], 0.5, 0), h(c[b ? 0 : c.length - 1], 0.5, 0)));
          for (let T of [1, -1]) {
            for (let S = 0; S < d; S++) {
              let w = h(c[b], CHORD[S], T);
              y.P.push(...w);
              y.N.push(...M);
              y.U.push(...r(h(c[b], CHORD[S], 1), true));
            }
          }
          let g = [0, 1, d + 1].map((T) => y.P.slice((v + 5 + T) * 3, (v + 6 + T) * 3));
          let E = cross(minus(g[1], g[0]), minus(g[2], g[0]));
          let _ = E[0] * M[0] + E[1] * M[1] + E[2] * M[2] > 0;
          for (let T = 0; T < d - 1; T++) {
            let S = v + T;
            let w = S + d;
            if (_) {
              y.I.push(S, S + 1, w + 1, S, w + 1, w);
            } else {
              y.I.push(S, w + 1, S + 1, S, w, w + 1);
            }
          }
        }
      }
      this.chunks.push(y);
      l.push(y);
    }
    return l;
  }
  duct(t, e, { parent: i, draw: n } = {}) {
    let r = (d) => {
      let u = [0];
      for (let m = 0; m < 4; m++) {
        u.push(u[m] + Math.hypot(...minus(d[(m + 1) % 4], d[m])));
      }
      return u;
    };
    let a = r(t);
    let o = r(e);
    let l = t.reduce((d, u) => d + u[2], 0) / 4;
    let c = e.reduce((d, u) => d + u[2], 0) / 4;
    let h = shell(
      this.island([0, 1], (d) =>
        n?.(d, (u, m) => {
          let x = clamp((u - l) / (c - l), 0, 1);
          let y = Math.min(3, m | 0);
          let f = m - y;
          return [
            mix(mix(a[y], a[y + 1], f), mix(o[y], o[y + 1], f), x),
            mix(mix(t[y][2], t[(y + 1) % 4][2], f), mix(e[y][2], e[(y + 1) % 4][2], f), x),
          ];
        }),
      ),
      i,
    );
    for (let d = 0; d < 4; d++) {
      let u = (d + 1) % 4;
      let m = [t[d], e[d], e[u], t[u]];
      let x = unit(cross(minus(m[2], m[0]), minus(m[3], m[1])));
      let y = h.P.length / 3;
      m.forEach((b, v) => {
        h.P.push(...b);
        h.N.push(...x);
        h.U.push(v == 0 ? a[d] : v == 1 ? o[d] : v == 2 ? o[d + 1] : a[d + 1], b[2]);
      });
      let f = cross(minus(m[1], m[0]), minus(m[2], m[0]));
      if (f[0] * x[0] + f[1] * x[1] + f[2] * x[2] > 0) {
        h.I.push(y, y + 1, y + 2, y, y + 2, y + 3);
      } else {
        h.I.push(y, y + 2, y + 1, y, y + 3, y + 2);
      }
    }
    this.chunks.push(h);
    return h;
  }
  plate(t, e, { parent: i, draw: n, isl: r, m: a } = {}) {
    if (t.index) {
      t = t.toNonIndexed();
    }
    let o = shell(r || this.island([0, 1], (c) => n?.(c)), i);
    let l = t.attributes.position;
    o.own = !r;
    for (let c = 0; c < l.count; c++) {
      o.U.push(...e([l.getX(c), l.getY(c), l.getZ(c)]));
    }
    if (a) {
      t = t.clone().applyMatrix4(a);
    }
    o.P = Array.from(t.attributes.position.array);
    o.N = Array.from(t.attributes.normal.array);
    o.I = o.P.slice(0, l.count).map((c, h) => h);
    this.chunks.push(o);
    return o;
  }
  mirror(t, e) {
    for (let i of [].concat(t)) {
      let n = {
        ...i,
        P: i.P.map((r, a) => (a % 3 ? r : -r)),
        N: i.N.map((r, a) => (a % 3 ? r : -r)),
        I: [],
        parent: e,
        own: false,
      };
      for (let r = 0; r < i.I.length; r += 3) {
        n.I.push(i.I[r], i.I[r + 2], i.I[r + 1]);
      }
      this.chunks.push(n);
    }
  }
  drop(t) {
    this.chunks.splice(this.chunks.indexOf(t), 1);
    this.isl.splice(this.isl.indexOf(t.isl), 1);
  }
  copy(t, e, i = 0) {
    for (let n of [].concat(t)) {
      this.chunks.push({
        ...n,
        P: i ? n.P.map((r, a) => (a % 3 ? r : r + i)) : n.P,
        parent: e,
        own: false,
      });
    }
  }
  finish(t) {
    for (let l of this.chunks) {
      if (l.own) {
        for (let c of l.I) {
          l.isl.tris.push(l.U[c * 2], l.U[c * 2 + 1]);
        }
      }
    }
    let e = this.look.sheet;
    for (; !this.pack(e);) {
      e *= 1.02;
    }
    this.W = e;
    let i = (l, c, h) => (l.rot ? [(l.x - h) / e, (l.y + c) / e] : [(l.x + c) / e, (l.y + h) / e]);
    let n = new Map();
    let r = {
      P: [],
      N: [],
      U: [],
      F: [],
      I: [],
    };
    t.updateMatrixWorld(true);
    let a = t.matrixWorld.clone().invert();
    for (let l of this.chunks) {
      let c = l.parent || t;
      let h = [];
      for (let d = 0; d < l.U.length; d += 2) {
        h.push(...i(l.isl, l.U[d], l.U[d + 1]));
      }
      if (!n.has(c)) {
        n.set(c, []);
      }
      n.get(c).push({
        ...l,
        U: h,
      });
      if (l.own) {
        let d = a.clone().multiply(c.matrixWorld);
        let u = new THREE.Vector3();
        let m = r.P.length / 3;
        let x = l.isl.rot ? [-l.isl.flow[1], l.isl.flow[0]] : l.isl.flow;
        for (let y = 0; y < l.P.length; y += 3) {
          u.set(l.P[y], l.P[y + 1], l.P[y + 2]).applyMatrix4(d);
          r.P.push(u.x, u.y, u.z);
          u.set(l.N[y], l.N[y + 1], l.N[y + 2]).transformDirection(d);
          r.N.push(u.x, u.y, u.z);
          r.F.push(x[0] / e, x[1] / e);
        }
        r.U.push(...h);
        for (let y of l.I) {
          r.I.push(y + m);
        }
      }
    }
    let o = (l) => {
      let c = new THREE.BufferGeometry();
      let h = [];
      let d = [];
      let u = [];
      let m = [];
      for (let x of l) {
        let y = h.length / 3;
        for (let f of x.P) {
          h.push(f);
        }
        for (let f of x.N) {
          d.push(f);
        }
        for (let f of x.U) {
          u.push(f);
        }
        for (let f of x.I) {
          m.push(f + y);
        }
      }
      c.setAttribute('position', new THREE.Float32BufferAttribute(h, 3));
      c.setAttribute('normal', new THREE.Float32BufferAttribute(d, 3));
      c.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
      c.setIndex(m);
      return c;
    };
    for (let [l, c] of n) {
      let h = new THREE.Mesh(o(c), this.mat);
      h.castShadow = h.receiveShadow = true;
      l.add(h);
    }
    makeSolid(t, this.mat);
    this.flat = o([r]);
    this.flat.setAttribute('flow', new THREE.Float32BufferAttribute(r.F, 2));
    this.chunks = null;
  }
  pack(t) {
    let i = 128 / t;
    let n = new Uint8Array(16384);
    let r = 0.06;
    let a = (l, c) => {
      let h = 1000000000;
      let d = 1000000000;
      let u = -1000000000;
      let m = -1000000000;
      let x = [];
      for (let M = 0; M < l.length; M += 2) {
        let g = c ? -l[M + 1] : l[M];
        let E = c ? l[M] : l[M + 1];
        x.push(g, E);
        h = Math.min(h, g);
        d = Math.min(d, E);
        u = Math.max(u, g);
        m = Math.max(m, E);
      }
      h -= r;
      d -= r;
      let y = Math.ceil((u + r - h) * i);
      let f = Math.ceil((m + r - d) * i);
      let b = new Array(f).fill(1000000000);
      let v = new Array(f).fill(-1);
      for (let M = 0; M < x.length; M += 6) {
        for (let g = 0; g < 3; g++) {
          let E = M + g * 2;
          let _ = M + ((g + 1) % 3) * 2;
          let T = Math.ceil(Math.hypot(x[_] - x[E], x[_ + 1] - x[E + 1]) * i * 2) + 1;
          for (let S = 0; S <= T; S++) {
            let w = mix(x[E], x[_], S / T) - h;
            let p = mix(x[E + 1], x[_ + 1], S / T) - d;
            for (let [C, A] of [
              [-r, -r],
              [r, r],
              [-r, r],
              [r, -r],
            ]) {
              let N = clamp(((p + A) * i) | 0, 0, f - 1);
              let R = clamp(((w + C) * i) | 0, 0, y - 1);
              if (R < b[N]) {
                b[N] = R;
              }
              if (R > v[N]) {
                v[N] = R;
              }
            }
          }
        }
      }
      return {
        x0: h,
        y0: d,
        w: y,
        h: f,
        lo: b,
        hi: v,
      };
    };
    let o = (l) => {
      let c = 0;
      for (let h = 0; h < l.tris.length; h += 6) {
        let d = l.tris;
        c += Math.abs((d[h + 2] - d[h]) * (d[h + 5] - d[h + 1]) - (d[h + 4] - d[h]) * (d[h + 3] - d[h + 1])) / 2;
      }
      return c;
    };
    for (let l of [...this.isl]
      .map((c) => [o(c), c])
      .sort((c, h) => h[0] - c[0])
      .map((c) => c[1])) {
      let c = null;
      for (let x of [0, 1]) {
        let y = a(l.tris, x);
        t: for (let f = 0; f + y.h <= 128 && !(c && f + y.h >= c.end); f++) {
          for (let b = 0; b + y.w <= 128; b++) {
            let v = true;
            for (let M = 0; M < y.h && v; M++) {
              for (let g = y.lo[M]; g <= y.hi[M]; g++) {
                if (n[(f + M) * 128 + b + g]) {
                  v = false;
                  break;
                }
              }
            }
            if (v) {
              c = {
                c: y,
                x: b,
                y: f,
                rot: x,
                end: f + y.h,
              };
              break t;
            }
          }
        }
      }
      if (!c) {
        return false;
      }
      let { c: h, x: d, y: u, rot: m } = c;
      for (let x = 0; x < h.h; x++) {
        for (let y = h.lo[x]; y <= h.hi[x]; y++) {
          n[(u + x) * 128 + d + y] = 1;
        }
      }
      l.rows = h.lo.map((x, y) => [d + x, u + y, h.hi[y] - x + 1]);
      l.rot = m;
      l.x = d / i - h.x0;
      l.y = u / i - h.y0;
    }
    return true;
  }
  bake(t, e) {
    e = Math.min(e, t.capabilities.maxTextureSize);
    if (this.size === e) {
      return;
    }
    this.free();
    this.size = e;
    let i = new SkinPainter(this.W, e, this.look.seed);
    for (let f of this.isl) {
      i.use(f);
      f.draw(i);
    }
    let n = (f, b, v) => {
      let M = new THREE.Texture(f);
      M.flipY = false;
      M.generateMipmaps = b;
      M.minFilter = b ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      if (v) {
        M.colorSpace = v;
      }
      M.needsUpdate = true;
      return M;
    };
    let r = this.look;
    let a = {
      tA: {
        value: n(i.a.canvas, true),
      },
      tB: {
        value: n(i.b.canvas, true),
      },
      tD: {
        value: n(i.d.canvas, false),
      },
      mode: {
        value: 0,
      },
      off: {
        value: new THREE.Vector2(),
      },
      cheap: {
        value: 0,
      },
      px: {
        value: 1 / e,
      },
      lod: {
        value: Math.log2(e / 2048),
      },
      W: {
        value: this.W,
      },
    };
    for (let f of ['c1', 'c2', 'c3']) {
      a[f] = {
        value: new THREE.Vector3(...[16, 8, 0].map((b) => ((r[f] >> b) & 255) / 255)),
      };
    }
    for (let f of ['camo', 'metal', 'rough', 'wear', 'dirt', 'dome']) {
      a[f] = {
        value: r[f],
      };
    }
    let o = new THREE.ShaderMaterial({
      vertexShader: SKIN_VERTEX,
      fragmentShader: SKIN_FRAGMENT,
      uniforms: a,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
    let l = new THREE.Scene();
    let c = new THREE.Camera();
    let h = [];
    for (let f of [7, 3]) {
      for (let [b, v] of [
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ]) {
        h.push([b * f, v * f, 1]);
      }
    }
    h.push([0, 0, 0]);
    h.forEach(([f, b, v], M) => {
      let g = new THREE.Mesh(this.flat, o);
      g.frustumCulled = false;
      g.renderOrder = M;
      g.onBeforeRender = () => {
        a.off.value.set((f * 2) / e, (b * 2) / e);
        a.cheap.value = v;
        o.uniformsNeedUpdate = true;
      };
      l.add(g);
    });
    let d = (f) =>
      new THREE.WebGLRenderTarget(e, e, {
        depthBuffer: false,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
        anisotropy: 8,
        colorSpace: f,
      });
    let u = t.getRenderTarget();
    let m = t.shadowMap.autoUpdate;
    let x = t.getClearColor(new THREE.Color());
    let y = t.getClearAlpha();
    t.shadowMap.autoUpdate = false;
    this.rt = [d(THREE.SRGBColorSpace), d(THREE.NoColorSpace)];
    this.rt.forEach((f, b) => {
      a.mode.value = b;
      t.setRenderTarget(f);
      if (b) {
        t.setClearColor(new THREE.Color().setRGB(0.5, 0.5, 0.5, THREE.LinearSRGBColorSpace), 0.3);
      } else {
        t.setClearColor(r.c1, 0);
      }
      t.clear();
      t.render(l, c);
    });
    t.setRenderTarget(u);
    t.setClearColor(x, y);
    t.shadowMap.autoUpdate = m;
    for (let f of ['tA', 'tB', 'tD']) {
      a[f].value.dispose();
    }
    o.dispose();
    i.close();
    this.mat.map = this.rt[0].texture;
    this.mat.normalMap = this.rt[1].texture;
  }
  free() {
    this.rt?.forEach((t) => t.dispose());
    this.rt = null;
    this.size = 0;
  }
}
export const normals2 = (s, t) =>
  s.map((e, i) => {
    let n = s[Math.max(0, i - 1)];
    let r = s[Math.min(s.length - 1, i + 1)];
    let a = r[0] - n[0];
    let o = r[1] - n[1];
    let l = Math.hypot(a, o) || 1;
    return [e[0] - (o / l) * t, e[1] + (a / l) * t];
  });
export const resample = (s, t) => {
  if (s.reduce((r, a, o) => (o ? r + Math.hypot(a[0] - s[o - 1][0], a[1] - s[o - 1][1]) : 0), 0) < t * 2.6) {
    return null;
  }
  let i = (r, a) => {
    let o = Math.hypot(a[0] - r[0], a[1] - r[1]) || 1;
    let l = Math.min(0.9, t / o);
    return [mix(r[0], a[0], l), mix(r[1], a[1], l)];
  };
  let n = s.slice();
  n[0] = i(s[0], s[1]);
  n[n.length - 1] = i(s[s.length - 1], s[s.length - 2]);
  return n;
};
export const steps = (s, t) =>
  Array.from(
    {
      length: s + 1,
    },
    (e, i) => t(i / s),
  );
export class SkinPainter {
  constructor(t, e, i) {
    this.W = t;
    this.r = seeded(i);
    this.k = e / t;
    let n = (r, a) => {
      let o = new OffscreenCanvas(1, 1);
      o.width = o.height = r;
      let l = o.getContext('2d', {
        alpha: a,
      });
      l.lineCap = 'round';
      l.lineJoin = 'round';
      l.textAlign = 'center';
      l.textBaseline = 'middle';
      return l;
    };
    this.a = n(e, false);
    this.b = n(e / 2, false);
    this.d = n(e, true);
    this.a.fillStyle = '#000080';
    this.a.fillRect(0, 0, e, e);
    this.b.fillStyle = '#000';
    this.b.fillRect(0, 0, e, e);
  }
  use(t) {
    for (let [e, i] of [
      [this.a, this.k],
      [this.b, this.k / 2],
      [this.d, this.k],
    ]) {
      e.restore();
      e.save();
      let n = e.canvas.width / 128;
      e.beginPath();
      for (let [r, a, o] of t.rows) {
        e.rect(r * n, a * n, o * n, n);
      }
      e.clip();
      if (t.rot) {
        e.setTransform(0, i, -i, 0, t.x * i, t.y * i);
      } else {
        e.setTransform(i, 0, 0, i, t.x * i, t.y * i);
      }
    }
  }
  close() {
    for (let t of [this.a, this.b, this.d]) {
      t.canvas.width = t.canvas.height = 1;
    }
  }
  path(t, e, i) {
    t.beginPath();
    e.forEach((n, r) => (r ? t.lineTo(n[0], n[1]) : t.moveTo(n[0], n[1])));
    if (i) {
      t.closePath();
    }
  }
  add(t, e, i, n, r, a) {
    t.globalCompositeOperation = 'lighter';
    t.strokeStyle = e;
    t.lineWidth = i;
    t.setLineDash(r || []);
    this.path(t, n, a);
    t.stroke();
    t.setLineDash([]);
    t.globalCompositeOperation = 'source-over';
  }
  gap(t, e = 0.017, i = 255, n) {
    this.add(this.a, `rgb(${i},0,0)`, e, t, null, n);
  }
  rivets(t, e = 0.075, i = 0.018, n = 255, r) {
    if (t) {
      this.add(this.a, `rgb(0,${n},0)`, i, t, [0.0001, e], r);
    }
  }
  tone(t, e = this.r()) {
    this.a.fillStyle = `rgb(0,0,${(40 + e * 175) | 0})`;
    this.path(this.a, t, true);
    this.a.fill();
  }
  soft(t, e, i, n) {
    for (let r = 0; r < 12; r++) {
      let a = [0, 0, 0];
      a[t] = Math.round((255 * n * 1.08) / 12);
      this.add(this.b, `rgb(${a})`, i * (1.12 - (r / 11) * 1.02), e);
    }
  }
  wear(t, e = 0.1, i = 1) {
    this.soft(0, t, e, i);
  }
  soot(t, e = 0.3, i = 1) {
    this.soft(1, t, e, i);
  }
  heat(t, e = 1) {
    let i = this.b;
    i.globalCompositeOperation = 'lighter';
    i.fillStyle = `rgb(0,0,${(255 * e) | 0})`;
    this.path(i, t, true);
    i.fill();
    i.globalCompositeOperation = 'source-over';
  }
  fill(t, e) {
    this.d.fillStyle = t;
    this.path(this.d, e, true);
    this.d.fill();
  }
  mark(t, e, i, n, r) {
    let a = this.d;
    a.strokeStyle = t;
    a.lineWidth = e;
    a.lineCap = 'butt';
    a.setLineDash(n || []);
    this.path(a, i, r);
    a.stroke();
    a.setLineDash([]);
  }
  text(t, e, i, n, r = INK, a = 0, o = 700) {
    let l = this.d;
    l.save();
    l.translate(e, i);
    l.rotate((-a * Math.PI) / 2);
    l.scale(n / 100, n / 100);
    l.fillStyle = r;
    l.font = `${o} 138px ${FONT}`;
    String(t)
      .split(
        `
`,
      )
      .forEach((c, h) => l.fillText(c, 0, h * 140));
    l.restore();
  }
  rect(t, e, i, n, r = 0.03) {
    let a = [];
    for (let [o, l, c] of [
      [t + i - r, e + r, -1],
      [t + i - r, e + n - r, 0],
      [t + r, e + n - r, 1],
      [t + r, e + r, 2],
    ]) {
      for (let h = 0; h <= 4; h++) {
        let d = ((c + h / 4) * Math.PI) / 2;
        a.push([o + Math.cos(d) * r, l + Math.sin(d) * r]);
      }
    }
    return a;
  }
  hatch(t, e, i, n, { r = 0.04, n: a = 0.062, v: o } = {}) {
    let l = this.rect(t - i / 2, e - n / 2, i, n, r);
    this.tone(l, o);
    this.gap(l, 0.013, 230, true);
    let c = 0.032;
    if (a && i > 0.14 && n > 0.14) {
      this.rivets(this.rect(t - i / 2 + c, e - n / 2 + c, i - 2 * c, n - 2 * c, Math.max(0.01, r - 0.02)), a, 0.015, 255, true);
    }
  }
  port(t, e, i, n = 10) {
    let r = (a) => steps(24, (o) => [t + Math.cos(o * 6.2832) * a, e + Math.sin(o * 6.2832) * a]);
    this.tone(r(i));
    this.gap(r(i), 0.012, 230, true);
    if (n) {
      for (let a = 0; a < n; a++) {
        let o = (a / n) * 6.2832;
        let l = [t + Math.cos(o) * (i - 0.032), e + Math.sin(o) * (i - 0.032)];
        this.rivets([l, [l[0] + 0.0005, l[1]]], 1, 0.016);
      }
    }
  }
  vent(t, e, i, n, r, a = false) {
    this.gap(this.rect(t - i / 2 - 0.02, e - n / 2 - 0.02, i + 0.04, n + 0.04, 0.02), 0.013, 220, true);
    for (let o = 0; o < r; o++) {
      let l = (o + 0.5) / r;
      let c = a
        ? [
            [t - i / 2 + 0.02, e - n / 2 + l * n],
            [t + i / 2 - 0.02, e - n / 2 + l * n],
          ]
        : [
            [t - i / 2 + l * i, e - n / 2 + 0.02],
            [t - i / 2 + l * i, e + n / 2 - 0.02],
          ];
      let h = ((a ? n : i) / r) * 0.55;
      this.mark('rgba(10,11,12,.95)', h, c);
      this.gap(c, h, 200);
    }
    this.soot(
      [
        [t, e],
        [t, e + n * 1.6],
      ],
      i * 1.1,
      0.28,
    );
  }
  lamp(t, e = 0.085) {
    this.mark('rgba(40,44,46,.8)', e + 0.025, t);
    this.mark('#8fd06a', e, t);
  }
  star(t, e, i, n = 'rgba(44,50,57,.86)', r = 'rgba(158,166,173,.9)', a = true) {
    let o = this.d;
    o.save();
    o.translate(t, e);
    o.fillStyle = n;
    o.beginPath();
    o.arc(0, 0, i, 0, 7);
    o.fill();
    if (a) {
      for (let l of [-1, 1]) {
        o.fillRect(l > 0 ? i * 0.9 : -i * 1.95, -i * 0.28, i * 1.05, i * 0.56);
      }
      o.fillStyle = r;
      for (let l of [-1, 1]) {
        o.fillRect(l > 0 ? i * 1.02 : -i * 1.86, -i * 0.17, i * 0.84, i * 0.34);
      }
    }
    o.fillStyle = r;
    o.beginPath();
    for (let l = 0; l < 10; l++) {
      let c = (l * Math.PI) / 5 - Math.PI / 2;
      let h = l & 1 ? i * 0.37 : i * 0.94;
      o.lineTo(Math.cos(c) * h, Math.sin(c) * h);
    }
    o.fill();
    o.restore();
  }
  zig(t, e, i, n) {
    let r = Math.hypot(e[0] - t[0], e[1] - t[1]);
    let a = Math.max(1, Math.round(r / i));
    let o = (-(e[1] - t[1]) / r) * n;
    let l = ((e[0] - t[0]) / r) * n;
    let c = [t];
    for (let h = 0; h < a; h++) {
      let d = (h + 0.5) / a;
      let u = (h + 1) / a;
      c.push([mix(t[0], e[0], d) + o, mix(t[1], e[1], d) + l], [mix(t[0], e[0], u), mix(t[1], e[1], u)]);
    }
    return c;
  }
  panels(
    t,
    e,
    i,
    { both: n = false, rivet: r = 0.072, dot: a = 0.0135, v: o = 215, rows: l = 0.42, saw: c = 0, seg: h = 1, skip: d = 0.22 } = {},
  ) {
    let u = [];
    let m = (x, y, f) => steps(h, (b) => t(mix(x, y, b), f));
    for (let x = 0; x < e.length - 1; x++) {
      let y = e[x];
      let f = e[x + 1];
      let b = i[x % i.length];
      let v = b.filter((g, E) => !E || E === b.length - 1 || this.r() > d);
      let M = [];
      for (let g = 0; g < v.length - 1; g++) {
        let E = g === v.length - 2;
        if (n) {
          if (!g && !v[0]) {
            M.push([-v[1], v[1], E]);
          } else {
            M.push([v[g], v[g + 1], E], [-v[g], -v[g + 1], E]);
          }
        } else {
          M.push([v[g], v[g + 1], E]);
        }
      }
      for (let [g, E, _] of M) {
        let T = m(y, f, g);
        let S = m(y, f, E);
        this.tone([...T, ...S.slice().reverse()]);
        u.push([T, S, g, E, _, y, f, x]);
      }
    }
    for (let [x, y, f, b, v, M, g, E] of u) {
      let _ = y.length - 1;
      let T = Math.min(Math.hypot(x[0][0] - y[0][0], x[0][1] - y[0][1]), Math.hypot(x[_][0] - y[_][0], x[_][1] - y[_][1]));
      let S = Math.hypot(y[_][0] - y[0][0], y[_][1] - y[0][1]);
      let w = E % 3 === 2;
      let p = this.r() < 0.3;
      for (let N of f === -b && !v ? [x, y] : v && !n ? [] : [y]) {
        this.gap(N, 0.011, p ? 95 : 165);
        if (o) {
          this.rivets(resample(normals2(N, 0.03), 0.045), r, a, o);
          this.rivets(resample(normals2(N, -0.03), 0.045), r, a, o);
        }
      }
      let C = c && w && T > 0.35 ? this.zig(x[_], y[_], 0.46, c) : [x[_], y[_]];
      let A = c && w ? c : 0;
      this.gap(C, w ? 0.015 : 0.011, w ? 235 : 150);
      if (o) {
        let N = [x[_], y[_]];
        this.rivets(resample(normals2(N, 0.03 + A), 0.045), r, a, o);
        this.rivets(resample(normals2(N, -0.03), 0.045), r, a, o);
        if (w) {
          this.rivets(resample(normals2(N, -0.062), 0.045), r, a, o * 0.8);
        }
      }
      if (l && o) {
        let N = Math.floor(T / l);
        for (let L = 1; L <= N; L++) {
          this.rivets(resample(m(M, g, mix(f, b, L / (N + 1))), 0.08), r * 1.1, a * 0.9, o * 0.6);
        }
        let R = Math.floor(S / (l * 1.5));
        for (let L = 1; L <= R; L++) {
          let P = mix(M, g, L / (R + 1));
          this.rivets(resample([t(P, f), t(P, b)], 0.08), r * 1.1, a * 0.9, o * 0.6);
        }
      }
    }
  }
  flap(t, e, i, n, r, a = {}) {
    let o = [t(e, n), t(i, n), t(i, r), t(e, r)];
    this.tone(o);
    let l = Math.max(1, Math.round(Math.abs(i - e) / 1.1));
    this.panels(
      t,
      steps(l, (c) => mix(e, i, c)),
      [[n, r]],
      {
        rows: 0.3,
        ...a,
        saw: 0,
      },
    );
    this.gap(o, 0.026, 255, true);
    this.mark('rgba(12,14,16,.7)', 0.016, o, null, true);
  }
  notes(t, e, i = 0) {
    for (let [n, r, a, o = 0.045, l = 'rgba(30,34,38,.8)'] of e) {
      let [c, h] = t(n, r);
      this.text(a, c, h, o, l, i, 600);
    }
  }
}
export const INK = 'rgba(38,44,50,.86)';
export const SKIN_VERTEX =
  'attribute vec2 flow; varying vec3 p,nn; varying vec2 u,fl; uniform vec2 off; void main(){ p=position; nn=normal; u=uv; fl=flow; gl_Position=vec4(uv*2.-1.+off,0.,1.); }';
export const SKIN_FRAGMENT = `precision highp float; precision highp sampler2D; varying vec3 p,nn; varying vec2 u,fl; uniform sampler2D tA,tB,tD; uniform int mode; uniform float cheap,px,lod,W,camo,metal,rough,wear,dirt,dome; uniform vec3 c1,c2,c3;
float h3(vec3 q){ q=fract(q*.1031); q+=dot(q,q.zyx+31.32); return fract((q.x+q.y)*q.z); }
float ns(vec3 x){ vec3 i=floor(x)+64.,f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fb(vec3 x){ return ns(x)*.5+ns(x*2.03+3.1)*.26+ns(x*4.1+7.7)*.15+ns(x*8.3+1.9)*.09; }
float rn(float t,float k){ return fract(sin(floor(t*255.+.5)*k)*4375.85); }
void main(){
  vec3 dx=dFdx(p),dy=dFdy(p); vec4 A=textureLod(tA,u,0.),B=textureLod(tB,u,0.),D=textureLod(tD,u,0.); float gap=A.r,riv=A.g,t=A.b; vec3 n=normalize(nn);
  float n1=fb(p*.6+2.),n2=fb(p*2.4+9.),n3=fb(p*9.),g3=textureLod(tA,u,3.+lod).r,g5=textureLod(tA,u,4.6+lod).r,r3=textureLod(tA,u,3.+lod).g;
  float t1=rn(t,12.9898)-.5,t2=rn(t,78.233)-.5,t3=rn(t,37.719)-.5;
  // dirt drawn back from gaps and rivets by the air, in thin uneven streaks
  float st=0.; if(cheap<.5){ float lane=smoothstep(.42,.8,ns(vec3(p.x*17.+n1*2.,p.y*17.,p.z*.8)))*.75+.25*ns(vec3(p.x*60.,p.y*60.,p.z*2.)); float j=h3(vec3(gl_FragCoord.xy,3.)); for(int i=0;i<14;i++){ float k=(float(i)+j)/14.; vec4 q=textureLod(tA,u-fl*k*(.30+.55*n1),1.5+lod); st+=(q.r+q.g*.55)*(1.-k); } st=clamp(st*.31,0.,1.)*lane; }
  // where paint has chipped down to metal: along edges, around rivets, on leading edges
  float chip=ns(p*38.)*.42+ns(p*13.+5.)*.36+n3*.22, w=smoothstep(.0,.09,chip-1.+B.r*.72+wear*(g3*.62+r3*.30+.06*n2))*(1.-gap); float soot=clamp(B.g*(.55+.8*n2),0.,1.),heat=B.b;
  if(mode==0){
    float e=ns(p*vec3(.40,.40,.27)+vec3(4.,0.,1.))*.72+ns(p*vec3(.95,.95,.7)+9.)*.28+(ns(p*19.)-.5)*.012; vec3 c=mix(c1,c2,smoothstep(-.03,.03,e-camo));
    c=mix(c,c3,smoothstep(.16,-.22,n.y+(n1-.5)*.5)); c*=1.+t1*.16; c+=vec3(.010,.001,-.010)*t2; c*=.91+.18*n1; c*=.975+.05*ns(p*55.);
    c=mix(c,c*1.10+.012,smoothstep(.5,.75,n2)*.5);                                                     // sun-faded patches
    c=mix(c,D.rgb*(.93+.14*n2),D.a*(1.-.16*smoothstep(.55,.72,chip)));
    vec3 bare=vec3(.70,.705,.70)*(.86+.24*n2); c=mix(c,vec3(.36,.39,.30),smoothstep(-.05,.03,chip-1.+B.r*.72+wear*(g3*.62+r3*.30+.06*n2))*.45); c=mix(c,bare,w);
    c=mix(c,vec3(.115,.105,.095),clamp(dirt*(g3*.62*(.3+n2)+g5*.75*n2+st*1.05),0.,.7)*(1.-w*.6));
    float dot2=smoothstep(.35,.9,riv); c=mix(c,rn(t+floor(p.z*3.)*.01,9.7)>.78?bare*.88:c*.72,dot2*.6); c*=1.-.22*r3*(1.-dot2);
    // bare, heat-stained titanium: straw, then violet, then blue
    vec3 ti=mix(vec3(.50,.48,.45),vec3(.60,.46,.27),smoothstep(.25,.45,n1+t1*.25)); ti=mix(ti,vec3(.40,.29,.40),smoothstep(.45,.58,n1+t1*.3)); ti=mix(ti,vec3(.27,.34,.46),smoothstep(.56,.70,n1+t1*.3)); ti=mix(vec3(dot(ti,vec3(.33))),ti,.55)*(.60+.46*n2+t2*.22); c=mix(c,ti,heat);
    c=mix(c,vec3(.055,.050,.046),soot*.9); c*=1.-.80*gap;
    float glow=D.a*smoothstep(.10,.16,min(D.g-D.r,D.g-D.b))*(1.-.5*soot); c=mix(c,vec3(.70,.73,.57)*(.86+.2*n2),glow);
    gl_FragColor=vec4(pow(max(c,0.),vec3(2.2)),glow);
  } else {
    vec2 e=vec2(px,0.); vec4 x=textureLod(tA,u+e.xy,0.)-textureLod(tA,u-e.xy,0.),y=textureLod(tA,u+e.yx,0.)-textureLod(tA,u-e.yx,0.);
    vec2 s=vec2(x.r,y.r)*.46-vec2(x.g,y.g)*dome*.24;
    // panels are never quite level with each other, and thin metal is never quite flat between its frames
    s+=vec2(t2,t3)*.034; float L=3.6+lod,f=exp2(L)*px*.8; vec2 b=vec2(textureLod(tA,u+vec2(f,0.),L).r-textureLod(tA,u-vec2(f,0.),L).r,textureLod(tA,u+vec2(0.,f),L).r-textureLod(tA,u-vec2(0.,f),L).r); s+=b*.13;
    float k=.03/(px*W); s-=vec2(ns((p+dx*k)*3.1)-ns((p-dx*k)*3.1),ns((p+dy*k)*3.1)-ns((p-dy*k)*3.1))*(.13+.16*(t1+.5)); s-=vec2(ns((p+dx*k)*8.)-ns((p-dx*k)*8.),ns((p+dy*k)*8.)-ns((p-dy*k)*8.))*.022;
    float ro=rough+t3*.12+(n2-.5)*.18+.04*ns(p*30.); float gr=clamp(dirt*(g3*.9*(.4+n2)+st),0.,1.); ro=mix(ro,.82,gr*.75); ro=mix(ro,ro+.10,D.a); ro=mix(ro,.30+.22*n2,w); ro=mix(ro,.30+.24*n2+t1*.1,heat); ro=mix(ro,.92,soot); ro=mix(ro,.95,gap);
    float me=metal*(1.+t1*.35); me=mix(me,me*.4,gr*.8); me=mix(me,me*.6,D.a); me=mix(me,1.,w); me=mix(me,.95,heat); me=mix(me,.05,soot); me=mix(me,.1,gap); me=mix(me,.8,smoothstep(.5,.9,riv)*.4);
    float g=(h3(vec3(gl_FragCoord.xy,1.))-.5)/255.,g2=(h3(vec3(gl_FragCoord.yx,7.))-.5)/255.;
    gl_FragColor=vec4(clamp(s,-.8,.8)*.5+.5+vec2(g,g2),clamp(ro,.16,1.),clamp(me,0.,1.));
  }
}`;
