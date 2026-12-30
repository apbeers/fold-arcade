// Rain in the air and on the canopy.

import { shared } from './light.js';
import { clamp, mix, rand, smooth, vec } from './maths.js';
import { THREE } from './three.js';

export const RAIN_AMOUNT = {
  off: 0,
  light: 0.5,
  heavy: 1,
};
export const QUAD = new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3);
export const RAIN_BOX = 44;
export class Rain {
  constructor(t, e) {
    let i = new THREE.InstancedBufferGeometry();
    let n = new Float32Array(e * 4);
    for (let r = 0; r < n.length; r++) {
      n[r] = Math.random();
    }
    i.setAttribute('position', QUAD);
    i.setIndex([0, 1, 2, 0, 2, 3]);
    i.setAttribute('s', new THREE.InstancedBufferAttribute(n, 4));
    this.n = e;
    i.instanceCount = 0;
    this.u = {
      off: {
        value: vec(0, 0, 0),
      },
      box: {
        value: vec(0, 0, 0),
      },
      run: {
        value: vec(0, -1, 0),
      },
      amt: {
        value: 0,
      },
    };
    this.fall = vec(0, 0, 0);
    this.t = vec(0, 0, 0);
    this.m = new THREE.Mesh(
      i,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
        uniforms: {
          ...shared,
          ...this.u,
        },
        vertexShader: `attribute vec4 s; uniform vec3 off,box,run,uHaze,uAmb; uniform float uPx,amt,uNight; varying vec2 vP; varying vec4 vC; void main(){
        vec3 p=box+mod(s.xyz*${RAIN_BOX}.+off,${RAIN_BOX}.),q=p-run*(.6+.8*s.w); mat3 R=mat3(viewMatrix); vec4 A=projectionMatrix*vec4(R*p,1.),C=projectionMatrix*vec4(R*q,1.); if(A.w<2.1||C.w<2.1){ gl_Position=vec4(2.,2.,2.,1.); return; }
        float asp=projectionMatrix[1][1]/projectionMatrix[0][0],px=1./(360.*uPx); vec2 a=A.xy/A.w*vec2(asp,1.),b=C.xy/C.w*vec2(asp,1.),d=a-b; float L=length(d); vec2 t=L>1e-5?d/L:vec2(0.,1.);
        float w0=.0032*projectionMatrix[1][1]/min(A.w,C.w),w=max(w0,px*.85); vec2 v=mix(b,a,position.y)+vec2(-t.y,t.x)*position.x*w+t*(position.y*2.-1.)*w; vP=vec2(position.x,position.y);
        float dist=length(p); vC=vec4(uHaze*mix(1.55,3.2,uNight)+uAmb*.34,amt*min(1.,w0/w*1.6+.12)*(1.-smoothstep(${RAIN_BOX * 0.3},${RAIN_BOX * 0.62},dist))*smoothstep(2.,6.,A.w)); gl_Position=vec4(v/vec2(asp,1.),mix(C.z/C.w,A.z/A.w,position.y),1.); }`,
        fragmentShader:
          'varying vec2 vP; varying vec4 vC; void main(){ if(gl_FragCoord.z<.031)discard; float a=vC.a*(1.-vP.x*vP.x)*smoothstep(0.,.25,vP.y)*smoothstep(1.,.85,vP.y); if(a<.004)discard; gl_FragColor=vec4(vC.rgb,a); }',
      }),
    );
    this.m.frustumCulled = false;
    this.m.renderOrder = 12;
    this.m.visible = false;
    t.add(this.m);
  }
  update(t, e, i, n) {
    this.m.visible = n > 0;
    if (!n) {
      return;
    }
    this.m.geometry.instanceCount = Math.round(this.n * mix(0.35, 1, n));
    this.u.amt.value = mix(0.24, 0.38, n);
    let r = this.u;
    let a = this.t.set(0, 0, -1).applyQuaternion(e.quaternion);
    let o = 5.5;
    let l = r.box.value
      .copy(a)
      .multiplyScalar(17)
      .addScalar(-RAIN_BOX / 2);
    this.fall.x = (this.fall.x + o * t) % RAIN_BOX;
    this.fall.y = (this.fall.y - 8.8 * t) % RAIN_BOX;
    let c = (u, m) => (((u - m) % RAIN_BOX) + RAIN_BOX) % RAIN_BOX;
    r.off.value.set(c(this.fall.x, e.position.x + l.x), c(this.fall.y, e.position.y + l.y), c(this.fall.z, e.position.z + l.z));
    let h = r.run.value.set(o - i.x, -8.8 - i.y, -i.z);
    let d = h.length();
    h.multiplyScalar(clamp(d * 0.0135, 0.32, 5.5) / d);
  }
}
export const CANOPY_SIZE = vec(0.8, 0.88, 1.8);
export const CANOPY_AT = vec(0, -0.24, -0.2);
export const DROP_CELL = 0.05;
export const DROPS_MAX = 4096;
export const DROP_LIFE = 2.3;
export class WetCanopy {
  constructor(t, e) {
    this.r = t;
    this.n = e;
    let i = (l) => new Float32Array(e * l);
    this.s = i(3);
    this.d = i(3);
    this.rad = i(1);
    this.v = i(1);
    this.st = i(1);
    this.age = i(1);
    this.go = new Uint8Array(e);
    this.gap = i(1);
    this.big = i(1);
    this.top = 0;
    this.free = [];
    this.live = 0;
    this.acc = 0;
    this.head = new Int32Array(DROPS_MAX);
    this.next = new Int32Array(e);
    this.vp = vec(0, 0, 0);
    this.felt = vec(0, -9.8, 0);
    this.air = vec(0, 0, 0);
    this.q = new THREE.Quaternion();
    this.flow = 0;
    let n = (this.g = new THREE.InstancedBufferGeometry());
    n.setAttribute('position', QUAD);
    n.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(i(4), 4).setUsage(THREE.DynamicDrawUsage);
    this.b = new THREE.InstancedBufferAttribute(i(4), 4).setUsage(THREE.DynamicDrawUsage);
    n.setAttribute('a', this.a);
    n.setAttribute('b', this.b);
    n.instanceCount = 0;
    this.sc = new THREE.Scene();
    let r = {
      depthTest: false,
      depthWrite: false,
      transparent: true,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneFactor,
    };
    this.film = {
      uNoise: shared.uNoise,
      amt: {
        value: 0,
      },
      flow: {
        value: 0,
      },
    };
    let a = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 32)
        .scale(CANOPY_SIZE.x, CANOPY_SIZE.y, CANOPY_SIZE.z)
        .translate(CANOPY_AT.x, CANOPY_AT.y, CANOPY_AT.z),
      new THREE.ShaderMaterial({
        ...r,
        uniforms: this.film,
        vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
        fragmentShader: `uniform sampler2D uNoise; uniform float amt,flow; varying vec3 vP; void main(){ vec3 s=(vP-vec3(0.,-.24,-.2))/vec3(.80,.88,1.8); float an=atan(s.x,s.y),z=s.z+1.,pool=smoothstep(1.05,.05,z)*.85+.15;
        vec2 q=vec2(an*3.1,z*1.15-flow); vec4 a=texture2D(uNoise,q*vec2(1.,.42)),b=texture2D(uNoise,q*vec2(2.7,.9)+.37); vec2 n=(a.ba-.5)+(b.ba-.5)*.7; float sheet=smoothstep(.40,.72,a.r*.6+b.g*.5); vec2 o=vec2(cos(an),-sin(an)); gl_FragColor=vec4(0.,0.,(o*n.x+vec2(o.y,-o.x)*n.y*.5)*sheet*pool*amt); }`,
      }),
    );
    a.frustumCulled = false;
    this.sheet = a;
    this.sc.add(a);
    this.u = {
      H: {
        value: 540,
      },
    };
    let o = new THREE.Mesh(
      n,
      new THREE.ShaderMaterial({
        ...r,
        uniforms: this.u,
        vertexShader: `attribute vec4 a,b; uniform float H; varying vec2 vQ; varying vec2 vS; void main(){ if(a.w<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
        vec3 n=normalize((a.xyz-vec3(0.,-.24,-.2))/vec3(.64,.7744,3.24)),t=normalize(b.xyz-n*dot(b.xyz,n)),x=cross(n,t); float tail=(b.w-1.)*2.2,w=a.w*pow(b.w,-.38); vQ=vec2(position.x*1.5,mix(-tail-1.5,1.5,position.y));
        gl_Position=projectionMatrix*viewMatrix*vec4(a.xyz+(x*vQ.x+t*vQ.y)*w,1.); vS=vec2(tail,w*projectionMatrix[1][1]*H*.5/gl_Position.w); }`,
        fragmentShader:
          'varying vec2 vQ,vS; void main(){ float y=clamp(vQ.y,-vS.x,0.),k=-y/max(vS.x,1e-3),d=length(vec2(vQ.x,vQ.y-y))/mix(1.,.34,k),f=max(0.,1.-d*d/2.25); f*=f*mix(1.,.80,k); if(f<.002)discard; gl_FragColor=vec4(f,f*vS.y,0.,0.); }',
      }),
    );
    o.frustumCulled = false;
    o.renderOrder = 1;
    this.sc.add(o);
  }
  spot(t) {
    let e = this.s;
    let i = t * 3;
    return [e[i] * CANOPY_SIZE.x + CANOPY_AT.x, e[i + 1] * CANOPY_SIZE.y + CANOPY_AT.y, e[i + 2] * CANOPY_SIZE.z + CANOPY_AT.z];
  }
  key(t, e, i) {
    return (
      ((Math.floor(t / DROP_CELL) * 73856093) ^ (Math.floor(e / DROP_CELL) * 19349663) ^ (Math.floor(i / DROP_CELL) * 83492791)) &
      (DROPS_MAX - 1)
    );
  }
  kill(t) {
    if (this.rad[t] > 0) {
      this.rad[t] = 0;
      this.live--;
      this.free.push(t);
    }
  }
  put(t, e, i, n, r) {
    let a = this.free.pop();
    if (a === undefined) {
      if (this.top < this.n) {
        a = this.top++;
      } else {
        let c = -1;
        let h = 1000000000;
        for (let d = 0; d < 14; d++) {
          let u = (Math.random() * this.n) | 0;
          let m = this.rad[u] / this.big[u];
          if (!this.go[u] && m < h) {
            h = m;
            c = u;
          }
        }
        if (c < 0) {
          return -1;
        }
        a = c;
        this.live--;
      }
    }
    let o = a * 3;
    this.s[o] = t;
    this.s[o + 1] = e;
    this.s[o + 2] = i;
    let l = this.spot(a);
    this.big[a] = DROP_LIFE * Math.pow(Math.hypot(l[0], l[1], l[2]) / 0.85, 0.62);
    this.rad[a] = n * this.big[a];
    this.v[a] = 0;
    this.st[a] = 1;
    this.age[a] = 0;
    this.go[a] = r ? 1 : 0;
    this.gap[a] = 0;
    this.d[o] = 0;
    this.d[o + 1] = -1;
    this.d[o + 2] = 0;
    this.live++;
    return a;
  }
  near(t, e, i, n, r, a) {
    let { head: o, next: l, rad: c, s: h } = this;
    let d = n * 0.82 + 0.022;
    let u = Math.floor((t - d) / DROP_CELL);
    let m = Math.floor((t + d) / DROP_CELL);
    let x = Math.floor((e - d) / DROP_CELL);
    let y = Math.floor((e + d) / DROP_CELL);
    let f = Math.floor((i - d) / DROP_CELL);
    let b = Math.floor((i + d) / DROP_CELL);
    for (let v = u; v <= m; v++) {
      for (let M = x; M <= y; M++) {
        for (let g = f; g <= b; g++) {
          let E = o[((v * 73856093) ^ (M * 19349663) ^ (g * 83492791)) & (DROPS_MAX - 1)];
          for (; E >= 0;) {
            let _ = l[E];
            if (E !== r && c[E] > 0) {
              let T = E * 3;
              let S = h[T] * CANOPY_SIZE.x + CANOPY_AT.x - t;
              let w = h[T + 1] * CANOPY_SIZE.y + CANOPY_AT.y - e;
              let p = h[T + 2] * CANOPY_SIZE.z + CANOPY_AT.z - i;
              let C = (n + c[E]) * 0.82;
              if (S * S + w * w + p * p < C * C) {
                a(E);
              }
            }
            E = _;
          }
        }
      }
    }
  }
  step(t, e, i, n) {
    let { s: r, d: a, rad: o, v: l, st: c, age: h, go: d, gap: u, big: m, head: x, next: y } = this;
    let f = this.air;
    let b = this.felt;
    x.fill(-1);
    this.tick = ((this.tick || 0) + 1) & 1;
    this.flow = (this.flow + t * mix(0.02, 0.55, smooth(10, 170, e))) % 64;
    for (let g = 0; g < this.top; g++) {
      if (o[g] > 0) {
        let E = g * 3;
        let _ = this.key(
          r[E] * CANOPY_SIZE.x + CANOPY_AT.x,
          r[E + 1] * CANOPY_SIZE.y + CANOPY_AT.y,
          r[E + 2] * CANOPY_SIZE.z + CANOPY_AT.z,
        );
        y[g] = x[_];
        x[_] = g;
      }
    }
    if (i > 0) {
      let g = f.x + this.rainJ.x;
      let E = f.y + this.rainJ.y;
      let _ = f.z + this.rainJ.z;
      let T = Math.hypot(g, E, _) || 1;
      this.acc += t * i * mix(230, 880, smooth(5, 170, e));
      for (let S = 0; this.acc >= 1 && S < 220; S++) {
        let w = rand(-1, 1);
        let p = rand(-0.05, 1);
        let C = rand(-1, 0.45);
        let A = Math.hypot(w, p, C);
        if (A > 1 || A < 0.2) {
          continue;
        }
        w /= A;
        p /= A;
        C /= A;
        let N = w / CANOPY_SIZE.x;
        let R = p / CANOPY_SIZE.y;
        let L = C / CANOPY_SIZE.z;
        let P = Math.hypot(N, R, L);
        N /= P;
        R /= P;
        L /= P;
        let F = -(g * N + E * R + _ * L) / T;
        if (Math.random() > F + 0.03) {
          continue;
        }
        let I = w * CANOPY_SIZE.x + CANOPY_AT.x;
        let V = p * CANOPY_SIZE.y + CANOPY_AT.y;
        let O = C * CANOPY_SIZE.z + CANOPY_AT.z;
        if (n && (I * n.x + V * n.y + O * n.z) / Math.hypot(I, V, O) < 0.42 && Math.random() < 0.72) {
          continue;
        }
        this.acc--;
        let z = mix(0.0011, 0.006, Math.random() ** 2.4) * mix(1.12, 0.9, smooth(20, 150, e));
        let q = -1;
        this.near(I, V, O, z * DROP_LIFE, -1, (X) => {
          q = X;
        });
        if (q >= 0) {
          o[q] = Math.min(0.0105 * m[q], Math.cbrt(o[q] ** 3 + (z * m[q]) ** 3));
          h[q] = Math.min(h[q], 0.05);
        } else {
          this.put(w, p, C, z);
        }
      }
      if (this.acc > 40) {
        this.acc = 40;
      }
    }
    let v = smooth(18, 120, e);
    let M = 0.00006 + 0.0011 * v + (i ? 0 : 0.0002);
    for (let g = 0; g < this.top; g++) {
      if (o[g] <= 0) {
        continue;
      }
      let E = g * 3;
      h[g] += t;
      let _ = o[g] / m[g];
      let T = r[E];
      let S = r[E + 1];
      let w = r[E + 2];
      let p = T / CANOPY_SIZE.x;
      let C = S / CANOPY_SIZE.y;
      let A = w / CANOPY_SIZE.z;
      let N = Math.hypot(p, C, A);
      p /= N;
      C /= N;
      A /= N;
      let R = f.x * p + f.y * C + f.z * A;
      let L = f.x - R * p;
      let P = f.y - R * C;
      let F = f.z - R * A;
      let I = Math.hypot(L, P, F);
      let V = clamp(_ * 230, 0.08, 1);
      let O = 0.36 * 1.571 * _ * _ * I * V * V * 0.34;
      let z = b.x * p + b.y * C + b.z * A;
      let q = 1254 * _ * _ * _;
      let X = L * O + (b.x - z * p) * q;
      let et = P * O + (b.y - z * C) * q;
      let it = F * O + (b.z - z * A) * q;
      let bt = Math.hypot(X, et, it) || 1e-12;
      X /= bt;
      et /= bt;
      it /= bt;
      let It = Math.sin(T * 412.7 + S * 291.3) * Math.sin(w * 377.1 - S * 158.9);
      let k = 0.04 * _ * (d[g] ? 0.55 : 1.05) * (1 + 0.42 * It);
      if (bt > k) {
        d[g] = 1;
        let j = Math.min(3.1, 0.045 * (bt / k - 0.7) * Math.sqrt(_ / 0.002));
        l[g] += (j - l[g]) * Math.min(1, t * (j > l[g] ? 9 : 22));
        let D = 0.55 * It * (1 - smooth(0.4, 1.6, l[g]));
        let G = C * it - A * et;
        let Q = A * X - p * it;
        let K = p * et - C * X;
        let ot = Math.min(1, t * mix(5, 14, smooth(0, 1, l[g])));
        X += G * D;
        et += Q * D;
        it += K * D;
        if (l[g] < 0.004) {
          a[E] = X;
          a[E + 1] = et;
          a[E + 2] = it;
        } else {
          a[E] += (X - a[E]) * ot;
          a[E + 1] += (et - a[E + 1]) * ot;
          a[E + 2] += (it - a[E + 2]) * ot;
        }
      } else {
        l[g] *= Math.max(0, 1 - t * 26);
        if (l[g] < 0.003) {
          l[g] = 0;
          d[g] = 0;
        }
        if (!d[g]) {
          a[E] = X;
          a[E + 1] = et;
          a[E + 2] = it;
        }
      }
      if (l[g] > 0) {
        let j = l[g] * t;
        T += (a[E] * j) / CANOPY_SIZE.x;
        S += (a[E + 1] * j) / CANOPY_SIZE.y;
        w += (a[E + 2] * j) / CANOPY_SIZE.z;
        let D = Math.hypot(T, S, w);
        r[E] = T /= D;
        r[E + 1] = S /= D;
        r[E + 2] = w /= D;
        if (S < -0.12 || w > 0.62) {
          this.kill(g);
          continue;
        }
        let G = T * CANOPY_SIZE.x + CANOPY_AT.x;
        let Q = S * CANOPY_SIZE.y + CANOPY_AT.y;
        let K = w * CANOPY_SIZE.z + CANOPY_AT.z;
        if ((g + this.tick) & 1) {
          this.near(G, Q, K, o[g], g, (ot) => {
            if (!(o[ot] > o[g] * 1.15 && d[ot])) {
              o[g] = Math.min(0.0115 * m[g], Math.cbrt(o[g] ** 3 + o[ot] ** 3 * 0.9));
              this.kill(ot);
            }
          });
        }
        u[g] -= j;
        if (u[g] <= 0 && _ > 0.001) {
          u[g] = o[g] * rand(1.6, 5) * (1 + l[g] * 1.3);
          let ot = _ * rand(0.17, 0.36);
          let rt = rand(-0.35, 0.35) * o[g];
          let Z = C * a[E + 2] - A * a[E + 1];
          let xt = A * a[E] - p * a[E + 2];
          let Rt = p * a[E + 1] - C * a[E];
          let vt = o[g] * Math.pow(c[g], -0.38) * ((c[g] - 1) * 2.2 + 1.1);
          if (ot > 0.00032) {
            let Ft = T - (a[E] * vt - Z * rt) / CANOPY_SIZE.x;
            let zt = S - (a[E + 1] * vt - xt * rt) / CANOPY_SIZE.y;
            let qt = w - (a[E + 2] * vt - Rt * rt) / CANOPY_SIZE.z;
            let we = Math.hypot(Ft, zt, qt);
            this.put(Ft / we, zt / we, qt / we, ot);
            o[g] = Math.cbrt(Math.max(1e-12, o[g] ** 3 - (ot * m[g]) ** 3 * 1.3));
          }
        }
      }
      let U = 1 + Math.min(0.32, (bt / k) * 0.2);
      let Y = d[g] ? Math.max(U, 1 + Math.min(5.5, l[g] * 2.6)) : U;
      c[g] += (Y - c[g]) * Math.min(1, t * 12);
      o[g] -= M * m[g] * t * (d[g] ? 0.35 + v * 0.45 : 1) * clamp(0.0016 / _, 0.12, 1.6);
      if (o[g] < 0.0003 * m[g]) {
        this.kill(g);
      }
    }
  }
  update(t, e, i, n) {
    if (t <= 0) {
      return;
    }
    let r = shared.uT.value;
    let a = !(Math.abs(r - this.last) < 1.2);
    this.last = r;
    this.q.copy(e.q).invert();
    let o = this.felt;
    let l = (this.w ||= vec(0, 0, 0));
    l.copy(e.v).sub(this.vp).divideScalar(Math.max(t, 0.004));
    this.vp.copy(e.v);
    if (a || l.lengthSq() > 40000) {
      l.set(0, 0, 0);
    }
    l.multiplyScalar(-1);
    l.y -= 9.81;
    l.applyQuaternion(this.q).clampLength(0, 60);
    o.lerp(l, a ? 1 : Math.min(1, t * 7));
    this.air.copy(e.v).multiplyScalar(-1).applyQuaternion(this.q);
    (this.rainJ ||= vec(0, 0, 0)).set(3, -8.8, 0).applyQuaternion(this.q);
    let c = e.v.length();
    if (a && (this.clear(), i)) {
      for (let v = 0; v < 70; v++) {
        this.step(0.05, c, i, n);
      }
    }
    let h = t > 0.022 ? 2 : 1;
    for (let v = 0; v < h; v++) {
      this.step(t / h, c, i, n);
    }
    this.film.amt.value = i * mix(0.06, 0.85, smooth(25, 150, c));
    let { s: d, d: u, rad: m, st: x, age: y } = this;
    let f = this.a.array;
    let b = this.b.array;
    for (let v = 0; v < this.top; v++) {
      let M = v * 3;
      let g = v * 4;
      let E = y[v] < 0.12 ? 1 + 0.75 * (1 - y[v] / 0.12) * (1 - y[v] / 0.12) : 1;
      f[g] = d[M] * CANOPY_SIZE.x + CANOPY_AT.x;
      f[g + 1] = d[M + 1] * CANOPY_SIZE.y + CANOPY_AT.y;
      f[g + 2] = d[M + 2] * CANOPY_SIZE.z + CANOPY_AT.z;
      f[g + 3] = m[v] * E;
      b[g] = u[M];
      b[g + 1] = u[M + 1];
      b[g + 2] = u[M + 2];
      b[g + 3] = x[v];
    }
    for (let v of [this.a, this.b]) {
      v.clearUpdateRanges();
      v.addUpdateRange(0, this.top * 4);
      v.needsUpdate = true;
    }
    this.g.instanceCount = this.top;
  }
  clear() {
    this.top = 0;
    this.free = [];
    this.live = 0;
    this.rad.fill(0);
    this.acc = 0;
  }
  get wet() {
    return this.live > 0;
  }
  size(t, e, i) {
    t = Math.max(2, Math.round(t * i));
    e = Math.max(2, Math.round(e * i));
    if (!(this.rt?.width === t && this.rt.height === e)) {
      this.rt?.dispose();
      this.rt = new THREE.WebGLRenderTarget(t, e, {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
      });
    }
  }
  draw(t) {
    let e = this.r;
    let i = e.getClearColor((this.cc ||= new THREE.Color())).clone();
    let n = e.getClearAlpha();
    this.u.H.value = this.rt.height;
    this.film.flow.value = this.flow;
    this.sheet.visible = this.film.amt.value > 0.02;
    e.setRenderTarget(this.rt);
    e.setClearColor(0, 0);
    e.clear(true, false, false);
    e.render(this.sc, t);
    e.setClearColor(i, n);
  }
}
