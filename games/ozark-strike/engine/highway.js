// I-49 and the other big roads, with their bridges (a jet can fly under and hit them).

import { LAND_GLSL, shared } from './light.js';
import { MAP, clamp, mix } from './maths.js';
import { THREE } from './three.js';

export const LANE = 3.66;
export const PULL_GLSL = 'float pull(float d){ return .0005+.0105*smoothstep(1100.,4200.,d); }';
export const ROAD_FAR = 7600;
export const ROAD_NEAR = 3000;
export const runningSum = (s, t) => {
  let e = new Float64Array(s.length);
  let i = 0;
  for (let n = 0; n < s.length; n++) {
    i += s[n];
    e[n] = i * t;
  }
  return e;
};
export const CONCRETE = [0.4, 0.39, 0.365];
export const ASPHALT = [0.23, 0.225, 0.21];
export const STEEL = [0.34, 0.36, 0.37];
export const GRASS = [0.118, 0.16, 0.06];
export const SIGN_GREEN = [0.004, 0.115, 0.05];
export const SIGN_WHITE = [0.8, 0.82, 0.8];
export const WOOD = [0.17, 0.115, 0.08];
export class Boxes {
  constructor() {
    this.P = [];
    this.N = [];
    this.C = [];
    this.F = [];
  }
  quad(t, e, i, n, r, a, o, l = 1) {
    for (let c of [t, e, i, t, i, n]) {
      this.P.push(c[0], c[1], c[2]);
      this.N.push(r[0], r[1], r[2]);
      this.C.push(a[0], a[1], a[2]);
      this.F.push(o, l);
    }
  }
  box(t, e, i, n, r, a, o, l, c, h = 1, d = true) {
    let u = (m, x, y) => [t[0] + e[0] * m + a[0] * y, x, t[1] + e[1] * m + a[1] * y];
    for (let m of [1, -1]) {
      this.quad(u(-i, n, m * o), u(i, n, m * o), u(i, r, m * o), u(-i, r, m * o), [a[0] * m, 0, a[1] * m], l, c, h);
      if (d) {
        this.quad(u(m * i, n, -o), u(m * i, n, o), u(m * i, r, o), u(m * i, r, -o), [e[0] * m, 0, e[1] * m], l, c, h);
      }
    }
    this.quad(u(-i, r, -o), u(i, r, -o), u(i, r, o), u(-i, r, o), [0, 1, 0], l, c, h);
    if (d) {
      this.quad(u(-i, n, -o), u(i, n, -o), u(i, n, o), u(-i, n, o), [0, -1, 0], l, c, h);
    }
  }
  post(t, e, i, n, r, a, o, l, c = 0, h = r) {
    for (let d = 0; d < a; d++) {
      let u = (d / a) * 6.2832;
      let m = ((d + 1) / a) * 6.2832;
      let x = (u + m) / 2;
      this.quad(
        [t + Math.cos(u) * r, i, e + Math.sin(u) * r],
        [t + Math.cos(m) * r, i, e + Math.sin(m) * r],
        [t + Math.cos(m) * h, n, e + Math.sin(m) * h],
        [t + Math.cos(u) * h, n, e + Math.sin(u) * h],
        [Math.cos(x), 0, Math.sin(x)],
        o,
        l,
        c,
      );
    }
  }
}
export class Highway {
  constructor(t, e) {
    this.w = e;
    this.J = t;
    this.cells = new Map();
    this.decks = new Map();
    this.posts = new Map();
    this.over = new Map();
    this.solids = [];
    this.S = t.s.map((i) => {
      let n = runningSum(i.x, 0.1);
      let r = runningSum(i.z, 0.1);
      let a = runningSum(i.y, 0.05);
      let o = runningSum(i.w, 0.1);
      let l = runningSum(i.l, 0.1);
      let c = runningSum(i.r, 0.1);
      let h = n.length;
      let d = new Float64Array(h);
      let u = new Float64Array(h);
      let m = new Float64Array(h);
      for (let y = 1; y < h; y++) {
        d[y] = d[y - 1] + Math.hypot(n[y] - n[y - 1], r[y] - r[y - 1]);
      }
      for (let y = 0; y < h; y++) {
        let f = Math.max(0, y - 1);
        let b = Math.min(h - 1, y + 1);
        let v = Math.hypot(n[b] - n[f], r[b] - r[f]) || 1;
        u[y] = (n[b] - n[f]) / v;
        m[y] = (r[b] - r[f]) / v;
      }
      let x = Uint8Array.from(i.f, (y) => +y);
      return {
        k: i.k,
        x: n,
        z: r,
        y: a,
        w: o,
        l: l,
        r: c,
        n: h,
        s: d,
        tx: u,
        tz: m,
        f: x,
        L: d[h - 1],
      };
    });
    this.main = this.S.filter((i) => i.k === 0);
    this.clearTrees();
  }
  at(t, e, i, n = 0) {
    return [t.x[e] - t.tz[e] * i, t.y[e] + n, t.z[e] + t.tx[e] * i];
  }
  pile(t, e) {
    let i = Math.floor((t - MAP.x0) / ROAD_NEAR) * 100 + Math.floor((e - MAP.z0) / ROAD_NEAR);
    let n = this.cells.get(i);
    if (!n) {
      this.cells.set(i, (n = new Boxes()));
    }
    return n;
  }
  clearTrees() {
    let t = this.w;
    let e = 3072;
    let i = 4608;
    let n = e / MAP.w;
    let r = i / MAP.h;
    this.paved = new Uint8Array(e * i);
    for (let a of this.S) {
      for (let o = 0; o < a.n - 1; o++) {
        let l = a.s[o + 1] - a.s[o];
        let c = Math.max(1, Math.ceil(l / 8));
        for (let h = 0; h < c; h++) {
          let d = h / c;
          let u = mix(a.x[o], a.x[o + 1], d);
          let m = mix(a.z[o], a.z[o + 1], d);
          for (let x = -a.l[o] - 5; x <= a.w[o] + a.r[o] + 5; x += 6) {
            let y = ((u - a.tz[o] * x - MAP.x0) * n) | 0;
            let f = ((m + a.tx[o] * x - MAP.z0) * r) | 0;
            if (y >= 0 && f >= 0 && y < e && f < i) {
              this.paved[f * e + y] = 1;
              t.tree[f * e + y] = 0;
            }
          }
        }
      }
    }
  }
  onPaved(t, e) {
    return (
      this.paved[((((e - MAP.z0) / MAP.h) * 4608) | 0) * 3072 + ((((t - MAP.x0) / MAP.w) * 3072) | 0)] === 1 &&
      this.S.some((i) => {
        for (let n = 0; n < i.n - 1; n++) {
          let r = t - i.x[n];
          let a = e - i.z[n];
          let o = i.s[n + 1] - i.s[n];
          if (Math.abs(r) > o + 60 || Math.abs(a) > o + 60) {
            continue;
          }
          let l = r * i.tx[n] + a * i.tz[n];
          let c = -r * i.tz[n] + a * i.tx[n];
          if (l > -2 && l < o + 2 && c > -i.l[n] - 2 && c < i.w[n] + i.r[n] + 2) {
            return true;
          }
        }
        return false;
      })
    );
  }
  build(t) {
    this.scene = t;
    this.pavement();
    this.edges();
    this.bridges();
    this.median();
    this.signs();
    this.poles();
    this.finish();
  }
  pavement() {
    let t = [];
    let e = [];
    let i = [];
    let n = [];
    let r = 0;
    for (let l of this.S) {
      for (let c = 0; c < l.n; c++) {
        for (let h of [0, 1]) {
          let d = h ? l.w[c] + l.r[c] : -l.l[c];
          let u = this.at(l, c, d);
          t.push(u[0], u[1], u[2]);
          e.push(d, l.s[c], l.w[c], l.k);
          i.push(l.l[c], l.r[c], l.f[c] & 1, (l.f[c] >> 1) & 1);
        }
        if (c < l.n - 1) {
          n.push(r, r + 1, r + 2, r + 2, r + 1, r + 3);
        }
        r += 2;
      }
    }
    let a = new THREE.BufferGeometry();
    a.setAttribute('position', new THREE.Float32BufferAttribute(t, 3));
    a.setAttribute('a', new THREE.Float32BufferAttribute(e, 4));
    a.setAttribute('b', new THREE.Float32BufferAttribute(i, 4));
    a.setIndex(n);
    let o = (this.road = new THREE.Mesh(
      a,
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: shared,
        vertexShader: `${PULL_GLSL} attribute vec4 a,b; varying vec4 vA,vB; varying vec3 vR; void main(){ vA=a; vB=b; vR=position-cameraPosition; vec4 p=viewMatrix*vec4(position,1.); float k=pull(length(vR))*(a.w>.5&&a.w<1.5&&b.z<.5?.86:1.); p.xyz*=1.-k; gl_Position=projectionMatrix*p; }`,
        fragmentShader: `${LAND_GLSL} uniform sampler2D uDet; varying vec4 vA,vB; varying vec3 vR;
        // how much of this pixel a painted line covers: h is half its width, d the distance from its middle, f the size of a pixel
        float ln(float d,float h,float f){ return clamp((h+f*.5-abs(d))/f,0.,1.)*min(1.,2.*h/f); }
        void main(){ float v=vA.x,s=vA.y,W=vA.z,K=vA.w,dist=length(vR),f=max(fwidth(v),.004),fs=max(fwidth(s),.01); vec3 wp=vR+cameraPosition; float nr=1.-smoothstep(250.,1400.,dist);
        vec4 n=texture2D(uNoise,vec2(v/9.,s/95.)),n2=texture2D(uNoise,wp.xz/4.3),n3=texture2D(uNoise,wp.xz/61.); bool inn=v>0.&&v<W; float lane=fract(v/${LANE})-.5;
        float mainK=step(K,.5),shoulder=1.-smoothstep(-.12,.12,min(v,W-v)); if(K>1.5)shoulder=0.;
        vec3 al=mix(vec3(.215,.213,.207),vec3(.335,.328,.310),shoulder); al=mix(al,vec3(.300,.296,.284),vB.z*(1.-shoulder)*.75);              // lanes, paler shoulders, concrete decks
        al*=(.80+.40*n.r)*(.90+.20*n3.g)*(.92+.16*mix(.5,n2.g,nr)); if(inn){ float w=abs(abs(lane)-.24); al*=1.-.13*exp(-w*w*160.)*(.5+n.g); al*=1.-.16*exp(-lane*lane*90.)*(.4+n.b); }       // worn wheel tracks and the oil line between them
        al*=1.-.16*nr*(1.-smoothstep(.02,.05+fs,abs(fract(s/4.57+.5)-.5)*4.57))*(.3+.7*vB.z+.4*shoulder);                                   // joints
        al*=mix(1.,.55+.9*texture2D(uDet,vec2(v,s)/5.1).b,nr*.8);
        float y=0.,w=0.,on=mix(smoothstep(3.05+fs*.5,3.05-fs*.5,mod(s,12.19)),.25,smoothstep(3.,9.,fs));
        if(K<1.5){ y=ln(v,.085,f); w=ln(v-W,.085,f); float k=floor(v/${LANE}+.5); if(K<.5&&k>.5&&k*${LANE}<W-2.2)w=max(w,ln(v-k*${LANE},.075,f)*on); if(K>.5&&W>6.4)w=max(w,ln(v-W*.5,.07,f)*on); }
        else { float c=v-W*.5,sw=W>14.?1.7:.35; y=max(ln(abs(c)-.16,.06,f),0.); float h=W*.5-sw,m=floor(max(1.,h/3.7)),q=h/m,k=floor(abs(c)/q+.5); if(k>.5&&k<m-.1)w=ln(abs(c)-k*q,.06,f)*on; w=max(w,ln(abs(c)-h+.15,.06,f)); float walk=smoothstep(h-.02,h+.02,abs(c)); al=mix(al,vec3(.40,.39,.37)*(.85+.3*n.r),walk); }
        al=mix(al,vec3(.70,.40,.035),y*(.72+.28*n2.g)); al=mix(al,vec3(.78,.78,.75),w*(.70+.30*n2.g)); al=mix(al,vec3(.026,.023,.021),burnt(wp.xz)*.9);
        vec3 up=vec3(0.,1.,0.); float gs=dist<4300.?groundShade(wp,up):1.; vec3 c=al*(ambient(up)*(.70+.30*gs)+uSunC*uSun.y*cloudShade(wp.xz)*gs+blastLight(wp,up)); if(uNight>0.)c+=(vec3(.55,.42,.10)*y+vec3(.5)*w)*.030*uNight*(1.-smoothstep(60.,700.,dist));
        if(uRain>0.){ vec3 e=normalize(vR),rn=normalize(vec3((n2.b-.5)*.10,1.,(n2.a-.5)*.10)); float pud=smoothstep(.40,.66,n.r*.6+n.g*.4); c*=1.-.36*uRain; c+=skyCol(reflect(e,rn))*(.02+.98*pow(1.-max(dot(-e,rn),0.),5.))*mix(.45,1.,pud)*uRain; }
        gl_FragColor=vec4(applyHaze(c,vR,cameraPosition.y),1.-smoothstep(6400.,7400.,dist)); }`,
        transparent: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      }),
    ));
    o.frustumCulled = false;
    o.matrixAutoUpdate = false;
    o.renderOrder = 1;
    this.scene.add(o);
  }
  edges() {
    let t = this.w;
    for (let e of this.S) {
      for (let i of [0, 1]) {
        let n = [];
        for (let a = 0; a < e.n; a++) {
          let o = i ? e.w[a] + e.r[a] : -e.l[a];
          let l = this.at(e, a, o);
          let c = l[1] - t.heightAt(l[0], l[2]);
          let h = clamp(c * 1.1 + 0.8, 1, 7);
          let d = this.at(e, a, o + (i ? h : -h));
          d[1] = Math.min(l[1] - 0.15, t.heightAt(d[0], d[2]) - 0.35);
          n.push([l, d, c]);
        }
        let r = 0;
        for (let a = 0; a < e.n - 1; a++) {
          if ((e.f[a] & 1 && e.f[a + 1] & 1) || (!i && e.f[a] & 2 && e.f[a + 1] & 2)) {
            r = 0;
            continue;
          }
          let [o, l, c] = n[a];
          let [h, d, u] = n[a + 1];
          let m = this.pile(o[0], o[2]);
          let x = i ? 1 : -1;
          let y = -e.tz[a] * x;
          let f = e.tx[a] * x;
          let b = Math.max(c, u);
          let v = Math.max(0.2, o[1] - l[1]);
          let M = Math.hypot(l[0] - o[0], l[2] - o[2]);
          let g = Math.hypot(v, M);
          m.quad(o, h, d, l, [(y * v) / g, M / g, (f * v) / g], b > 4.5 ? CONCRETE : GRASS, ROAD_FAR, b > 4.5 ? 1 : 2);
          let E = [a - 2, a - 1, a + 2, a + 3].some((_) => _ >= 0 && _ < e.n && e.f[_] & 1);
          if ((b > 2.2 || (E && e.k < 2)) && e.s[a + 1] - e.s[a] > 1) {
            this.rail(m, e, a, i);
          }
        }
      }
    }
  }
  rail(t, e, i, n) {
    let r = n ? e.w[i] + e.r[i] - 0.15 : -e.l[i] + 0.15;
    let a = n ? e.w[i + 1] + e.r[i + 1] - 0.15 : -e.l[i + 1] + 0.15;
    let o = this.at(e, i, r);
    let l = this.at(e, i + 1, a);
    let c = n ? 1 : -1;
    let h = [-e.tz[i] * c, 0, e.tx[i] * c];
    let d = (m, x) => [m[0], m[1] + x, m[2]];
    let u = e.s[i + 1] - e.s[i];
    t.quad(d(o, 0.48), d(l, 0.48), d(l, 0.64), d(o, 0.64), [h[0] * 0.9, -0.4, h[2] * 0.9], STEEL, 900, 0);
    t.quad(d(o, 0.64), d(l, 0.64), d(l, 0.8), d(o, 0.8), [h[0] * 0.9, 0.4, h[2] * 0.9], STEEL, 900, 0);
    for (let m = 1; m < u; m += 3.8) {
      let x = m / u;
      let y = mix(o[0], l[0], x);
      let f = mix(o[1], l[1], x);
      let b = mix(o[2], l[2], x);
      t.box([y + h[0] * 0.1, b + h[2] * 0.1], [e.tx[i], e.tz[i]], 0.06, f - 0.6, f + 0.76, [h[0], h[2]], 0.07, WOOD, 420, 0, false);
    }
  }
  bridges() {
    for (let i of this.S) {
      for (let n = 0; n < i.n - 1; n++) {
        if (i.k === 2) {
          let v = i.s[n + 1] - i.s[n];
          let M = {
            x: i.x[n],
            z: i.z[n],
            tx: i.tx[n],
            tz: i.tz[n],
            L: v,
            w: i.w[n],
            y0: i.y[n],
            y1: i.y[n + 1],
          };
          let g = new Set();
          for (let E = 0; E <= 2; E++) {
            for (let _ of [0, i.w[n]]) {
              let T = M.x + (M.tx * v * E) / 2 - M.tz * _;
              let S = M.z + (M.tz * v * E) / 2 + M.tx * _;
              let w = Math.floor(T / 64) * 4096 + Math.floor(S / 64);
              if (!g.has(w)) {
                g.add(w);
                (this.over.get(w) || this.over.set(w, []).get(w)).push(M);
              }
            }
          }
        }
        if (!(i.f[n] & 1 && i.f[n + 1] & 1)) {
          continue;
        }
        let r = this.pile(i.x[n], i.z[n]);
        let a = i.f[n] & 2 && i.f[n + 1] & 2;
        let o = [-i.l[n], i.w[n] + i.r[n]];
        let l = [-i.l[n + 1], i.w[n + 1] + i.r[n + 1]];
        let c = [i.tx[n], i.tz[n]];
        let h = [-c[1], c[0]];
        let d = (v, M, g, E, _, T, S, w, p = ROAD_FAR) =>
          r.quad(
            this.at(i, n, mix(o[0], o[1], v) + M, g),
            this.at(i, n + 1, mix(l[0], l[1], v) + M, g),
            this.at(i, n + 1, mix(l[0], l[1], E) + _, T),
            this.at(i, n, mix(o[0], o[1], E) + _, T),
            S,
            w,
            p,
          );
        d(0, 0, -0.5, 1, 0, -0.5, [0, -1, 0], ASPHALT);
        for (let v of [0, 1]) {
          let M = v ? 1 : -1;
          let g = [h[0] * M, 0, h[1] * M];
          if (!(!v && a)) {
            d(v, 0, -0.5, v, 0, 1, g, CONCRETE);
            d(v, -0.32 * M, 0, v, -0.24 * M, 1, [-g[0], 0.1, -g[2]], CONCRETE);
            d(v, 0, 1, v, -0.24 * M, 1, [0, 1, 0], CONCRETE);
          }
        }
        let u = o[1] - o[0];
        let m = Math.max(3, Math.round(u / 2.7));
        for (let v = 0; v < m; v++) {
          let M = (v + 0.5) / m;
          let g = i.k === 2 ? [0.3, 0.27, 0.22] : [0.26, 0.3, 0.29];
          d(M, -0.24, -0.5, M, -0.24, -1.9, [-h[0], 0, -h[1]], g);
          d(M, 0.24, -0.5, M, 0.24, -1.9, [h[0], 0, h[1]], g);
          d(M, -0.24, -1.9, M, 0.24, -1.9, [0, -1, 0], g);
        }
        for (let [v, M] of [
          [n, -1],
          [n + 1, 1],
        ]) {
          let g = v + M;
          if (g >= 0 && g < i.n && i.f[g] & 1) {
            continue;
          }
          let E = this.at(i, v, (o[0] + o[1]) / 2);
          let _ = Math.min(this.w.heightAt(E[0], E[2]), this.w.heightAt(E[0] - M * c[0] * 6, E[2] - M * c[1] * 6));
          r.box([E[0], E[2]], h, u / 2 + 0.3, Math.min(_, E[1] - 3) - 1.5, E[1] - 0.12, c, 0.7, CONCRETE, ROAD_FAR);
        }
        let x = i.s[n + 1] - i.s[n];
        let y = {
          x: i.x[n],
          z: i.z[n],
          tx: c[0],
          tz: c[1],
          L: x,
          u0: Math.min(o[0], l[0]),
          u1: Math.max(o[1], l[1]),
          y0: i.y[n],
          y1: i.y[n + 1],
          k: i.k,
        };
        let f = Math.ceil(x / 32);
        let b = new Set();
        for (let v = 0; v <= f; v++) {
          for (let M of [y.u0, (y.u0 + y.u1) / 2, y.u1]) {
            let g = y.x + (c[0] * x * v) / f - c[1] * M;
            let E = y.z + (c[1] * x * v) / f + c[0] * M;
            let _ = Math.floor(g / 64) * 4096 + Math.floor(E / 64);
            if (!b.has(_)) {
              b.add(_);
              (this.decks.get(_) || this.decks.set(_, []).get(_)).push(y);
            }
          }
        }
      }
    }
    for (let [i, n, r, a, o, l, c] of this.J.p) {
      let h = this.pile(i, n);
      let d = Math.max(1, Math.round((o * 2) / 5.5));
      h.box([i, n], [r, a], o, l - 1.15, l, [-a, r], 0.65, CONCRETE, ROAD_FAR);
      for (let u = 0; u < d; u++) {
        let m = d < 2 ? 0 : mix(-o + 1, o - 1, u / (d - 1));
        let x = i + r * m;
        let y = n + a * m;
        h.post(x, y, c - 2, l - 1.1, 0.52, 10, CONCRETE, ROAD_FAR, 1);
        this.block(x, y, 0.6, 0.6, l, c);
      }
    }
  }
  block(t, e, i, n, r, a) {
    let o = Math.floor(t / 64) * 4096 + Math.floor(e / 64);
    (this.posts.get(o) || this.posts.set(o, []).get(o)).push([t, e, i, r, a]);
  }
  median() {
    for (let t of this.J.m) {
      let e = runningSum(t.x, 0.1);
      let i = runningSum(t.z, 0.1);
      let n = runningSum(t.y, 0.05);
      let r = 0;
      for (let a = 0; a < e.length - 1; a++) {
        let o = Math.hypot(e[a + 1] - e[a], i[a + 1] - i[a]) || 1;
        let l = [(e[a + 1] - e[a]) / o, (i[a + 1] - i[a]) / o];
        let c = [-l[1], l[0]];
        let h = this.pile(e[a], i[a]);
        let d = (u, m, x) => [e[a + u] + c[0] * m, n[a + u] + x, i[a + u] + c[1] * m];
        if (t.t === 1) {
          for (let u of [1, -1]) {
            let m = [c[0] * u, 0.12, c[1] * u];
            h.quad(d(0, 0.36 * u, -0.3), d(1, 0.36 * u, -0.3), d(1, 0.34 * u, 0.1), d(0, 0.34 * u, 0.1), m, CONCRETE, 5200);
            h.quad(
              d(0, 0.34 * u, 0.1),
              d(1, 0.34 * u, 0.1),
              d(1, 0.17 * u, 0.36),
              d(0, 0.17 * u, 0.36),
              [c[0] * u * 0.8, 0.6, c[1] * u * 0.8],
              CONCRETE,
              5200,
            );
            h.quad(d(0, 0.17 * u, 0.36), d(1, 0.17 * u, 0.36), d(1, 0.11 * u, 1.12), d(0, 0.11 * u, 1.12), m, CONCRETE, 5200);
            if (u > 0) {
              h.quad(d(0, 0.11, 1.12), d(1, 0.11, 1.12), d(1, -0.11, 1.12), d(0, -0.11, 1.12), [0, 1, 0], CONCRETE, 5200);
            }
          }
        } else {
          for (let m of [0.52, 0.66, 0.8, 0.94]) {
            for (let x of [0, 1]) {
              h.quad(
                d(0, x * 0.02, m - x * 0.02),
                d(1, x * 0.02, m - x * 0.02),
                d(1, x * 0.02, m + 0.02),
                d(0, x * 0.02, m + 0.02),
                x ? [c[0], 0.3, c[1]] : [0, 1, 0],
                STEEL,
                260,
                0,
              );
            }
          }
          let u = (4.9 - (r % 4.9)) % 4.9;
          for (; u < o; u += 4.9) {
            let m = u / o;
            h.box(
              [mix(e[a], e[a + 1], m), mix(i[a], i[a + 1], m)],
              l,
              0.045,
              mix(n[a], n[a + 1], m) - 0.5,
              mix(n[a], n[a + 1], m) + 1,
              c,
              0.05,
              STEEL,
              480,
              0,
              false,
            );
          }
          r += o;
        }
      }
    }
  }
  signs() {
    let t = (e, i, n, r, a, o, l, c = 2600) => {
      let h = (m, x, y) => [i[0] + n[0] * m + r[0] * y, x, i[1] + n[1] * m + r[1] * y];
      let d = [-r[0], 0, -r[1]];
      let u = 0.09;
      e.quad(h(-a, o, -0.06), h(a, o, -0.06), h(a, o + l, -0.06), h(-a, o + l, -0.06), d, SIGN_GREEN, c, 3);
      e.quad(h(-a, o, 0.06), h(a, o, 0.06), h(a, o + l, 0.06), h(-a, o + l, 0.06), [r[0], 0, r[1]], [0.3, 0.31, 0.32], c, 0);
      for (let [m, x, y, f] of [
        [-a + 0.1, a - 0.1, o + 0.1, o + 0.1 + u],
        [-a + 0.1, a - 0.1, o + l - 0.1 - u, o + l - 0.1],
        [-a + 0.1, -a + 0.1 + u, o + 0.1, o + l - 0.1],
        [a - 0.1 - u, a - 0.1, o + 0.1, o + l - 0.1],
      ]) {
        e.quad(h(m, y, -0.075), h(x, y, -0.075), h(x, f, -0.075), h(m, f, -0.075), d, SIGN_WHITE, 1300, 3);
      }
    };
    for (let [e, i, n, r, a, o, l, c] of this.J.g) {
      let h = this.pile(e, i);
      let d = [r, a];
      let u = [-a, r];
      let m = (x) => [e + u[0] * x, i + u[1] * x];
      if (o === 1) {
        let x = -c + 0.55;
        let y = l + 1.1;
        let f = n + 8.6;
        for (let E of [x, y]) {
          let _ = m(E);
          h.post(_[0], _[1], n - 2, f + 1.6, 0.23, 8, STEEL, 3600, 0);
          this.block(_[0], _[1], 0.4, 0.4, f + 1.6, n - 2);
        }
        let b = (y - x) / 2;
        let v = m((x + y) / 2);
        for (let [E, _] of [
          [0, -0.45],
          [0, 0.45],
          [1.45, -0.45],
          [1.45, 0.45],
        ]) {
          h.box([v[0] + d[0] * _, v[1] + d[1] * _], u, b, f + E - 0.07, f + E + 0.07, d, 0.07, STEEL, 2600, 0);
        }
        let M = Math.round((b * 2) / 1.7);
        for (let E = 0; E < M; E++) {
          let _ = m(x + ((E + 0.5) / M) * b * 2);
          for (let T of [-0.45, 0.45]) {
            h.box([_[0] + d[0] * T, _[1] + d[1] * T], u, 0.04, f, f + 1.45, d, 0.04, STEEL, 900, 0, false);
          }
        }
        let g = (E, _, T) => {
          let S = m(E);
          t(h, [S[0] - d[0] * 0.62, S[1] - d[1] * 0.62], u, d, _, f + 0.72 - T / 2, T);
        };
        g(l - 1.9, 2.7, 3.1);
        g(l * 0.4, 2.9, 2.5);
        this.gantry(m(x), m(y), f - 0.9, f + 2.4);
      } else if (o === 2) {
        let x = m(0);
        for (let y of [-1.7, 1.7]) {
          let f = m(y);
          h.box(f, u, 0.09, n - 1, n + 5.2, d, 0.12, STEEL, 1500, 0, false);
        }
        t(h, [x[0] - d[0] * 0.2, x[1] - d[1] * 0.2], u, d, 2.9, n + 2.3, 3);
      } else {
        let x = m(0);
        for (let y of [-0.5, 0.5]) {
          h.box(m(y), u, 0.05, n - 1, n + 2.9, d, 0.05, STEEL, 700, 0, false);
        }
        t(h, [x[0] - d[0] * 0.1, x[1] - d[1] * 0.1], u, d, 0.95, n + 1.7, 1.2, 1200);
      }
    }
  }
  gantry(t, e, i, n) {
    (this.beams ||= []).push([t[0], t[1], e[0], e[1], i, n]);
  }
  poles() {
    this.lamps = [];
    for (let [t, e, i, n, r, a, o] of this.J.l) {
      let l = this.pile(t, e);
      let c = [-r, n];
      l.post(t, e, i - 0.4, i + o, 0.12, 6, STEEL, 1500, 0, 0.07);
      if (a === 2) {
        l.box([t, e], [n, r], 0.3, i, i + 1.2, c, 0.3, CONCRETE, 1500);
      }
      for (let h of a === 2 ? [1, -1] : [1]) {
        let d = a === 2 ? 2.6 : 2.2;
        let u = [t + (n * h * d) / 2, e + (r * h * d) / 2];
        let m = [t + n * h * (d + 0.35), e + r * h * (d + 0.35)];
        l.box(u, [n, r], d / 2, i + o - 0.1, i + o - 0.02, c, 0.035, STEEL, 1200, 0, false);
        l.box(m, [n, r], 0.42, i + o - 0.16, i + o - 0.02, c, 0.16, [0.42, 0.43, 0.43], 1500, 0);
        this.lamps.push([m[0], i + o - 0.25, m[1]]);
      }
    }
  }
  finish() {
    let t = `${PULL_GLSL} attribute vec3 c; attribute vec2 f; uniform vec3 uEye; varying vec3 vR,vC,vN; varying float vM; void main(){ vec3 p=position; vM=f.y; vC=c; vN=normal; float d=distance(p,EYE); vR=p-cameraPosition; vec4 q=viewMatrix*vec4(p,1.); PULLS gl_Position=projectionMatrix*q; if(d>f.x)gl_Position=vec4(2.,2.,2.,1.); }`;
    let e = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        ...shared,
        low: this.w.lowTex,
      },
      vertexShader: t.replace('EYE', 'cameraPosition').replace('uniform vec3 uEye;', '').replace('PULLS', 'q.xyz*=1.-pull(d);'),
      fragmentShader: `${LAND_GLSL} uniform sampler2D low; varying vec3 vR,vC,vN; varying float vM; void main(){ vec3 N=normalize(vN),wp=vR+cameraPosition,al=vC; float d=length(vR),nr=1.-smoothstep(200.,1100.,d); vec4 n=texture2D(uNoise,vec2(wp.x+wp.z,wp.y*1.7)/7.),n2=texture2D(uNoise,wp.xz/33.);
        if(vM>.5&&vM<1.5){ al*=(.74+.46*mix(.5,n.r,.4+.6*nr))*(.88+.24*n2.g); al*=1.-.30*nr*smoothstep(.52,.80,texture2D(uNoise,vec2((wp.x+wp.z)/3.1,wp.y/26.)).g)*(1.-abs(N.y)); } else if(vM>1.5&&vM<2.5){ al=pow(textureLod(low,MUV(wp.xz),0.).rgb,vec3(2.2)); al=mix(al,vC,.35); al=mix(vec3(dot(al,vec3(.32,.58,.10))),al,.84)*vec3(.80,.83,.90); al*=1.-.42*smoothstep(.20,.72,dot(al,vec3(.33))); al*=(.60+.8*n2.g)*(.75+.5*n.g); } al=mix(al,vec3(.024,.021,.019),burnt(wp.xz)*.9*(vM>2.5?.5:1.));
        float sh=cloudShade(wp.xz)*(d<4300.?groundShade(wp,N):1.); vec3 c=al*(ambient(N)*(N.y<-.5?.62:1.)+uSunC*max(dot(N,uSun),0.)*sh+blastLight(wp,N)); if(vM>2.5)c+=al*(uNight*(.55+1.4*exp(-d/260.))); if(uRain>0.)c*=1.-.22*uRain; gl_FragColor=vec4(applyHaze(c,vR,cameraPosition.y),1.); }`,
    });
    this.dMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      colorWrite: false,
      uniforms: {
        uEye: this.w.eye,
      },
      vertexShader: t.replace('EYE', 'uEye').replace('PULLS', ''),
      fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }',
    });
    for (let i of this.cells.values()) {
      let n = new THREE.BufferGeometry();
      for (let [a, o, l] of [
        ['position', i.P, 3],
        ['normal', i.N, 3],
        ['c', i.C, 3],
        ['f', i.F, 2],
      ]) {
        n.setAttribute(a, new THREE.Float32BufferAttribute(o, l));
      }
      n.computeBoundingSphere();
      let r = new THREE.Mesh(n, e);
      r.matrixAutoUpdate = false;
      r.userData.cast = true;
      this.scene.add(r);
      this.solids.push(r);
    }
    this.cells.clear();
  }
  deck(t, e) {
    let i = this.decks.get(Math.floor(t / 64) * 4096 + Math.floor(e / 64));
    let n = null;
    if (!i) {
      return null;
    }
    for (let r of i) {
      let a = t - r.x;
      let o = e - r.z;
      let l = a * r.tx + o * r.tz;
      if (l < -0.6 || l > r.L + 0.6) {
        continue;
      }
      let c = -a * r.tz + o * r.tx;
      if (c < r.u0 - 0.3 || c > r.u1 + 0.3) {
        continue;
      }
      let h = mix(r.y0, r.y1, clamp(l / r.L, 0, 1));
      (n ||= []).push(h);
    }
    return n;
  }
  street(t, e) {
    let i = this.over.get(Math.floor(t / 64) * 4096 + Math.floor(e / 64));
    if (i) {
      for (let n of i) {
        let r = t - n.x;
        let a = e - n.z;
        let o = r * n.tx + a * n.tz;
        let l = -r * n.tz + a * n.tx;
        if (o >= -0.5 && o <= n.L + 0.5 && l > -3 && l < n.w + 3) {
          return mix(n.y0, n.y1, clamp(o / n.L, 0, 1));
        }
      }
    }
    return null;
  }
  hits(t, e, i, n = 0) {
    let r = this.deck(t, i);
    if (r) {
      for (let o of r) {
        if (e > o - 1.9 - n && e < o + 0.5) {
          return true;
        }
      }
    }
    let a = this.posts.get(Math.floor(t / 64) * 4096 + Math.floor(i / 64));
    if (a) {
      for (let o of a) {
        if (e < o[3] && e > o[4] && Math.hypot(t - o[0], i - o[1]) < o[2] + n) {
          return true;
        }
      }
    }
    if (this.beams) {
      for (let o of this.beams) {
        if (e < o[4] - n || e > o[5] + n || Math.abs(t - o[0]) > 60 || Math.abs(i - o[1]) > 60) {
          continue;
        }
        let l = o[2] - o[0];
        let c = o[3] - o[1];
        let h = Math.hypot(l, c);
        let d = ((t - o[0]) * l + (i - o[1]) * c) / h;
        let u = Math.abs((t - o[0]) * c - (i - o[1]) * l) / h;
        if (d > 0 && d < h && u < 1 + n) {
          return true;
        }
      }
    }
    return false;
  }
  topBelow(t, e, i) {
    let n = this.deck(t, e);
    let r = -1 / 0;
    if (n) {
      for (let a of n) {
        if (i > a - 1.2 && a > r) {
          r = a;
        }
      }
    }
    return r;
  }
  update(t) {
    for (let e of this.solids) {
      let i = e.geometry.boundingSphere;
      e.visible = Math.hypot(i.center.x - t.x, i.center.z - t.z, t.y - i.center.y) - i.radius < ROAD_FAR;
    }
  }
}
