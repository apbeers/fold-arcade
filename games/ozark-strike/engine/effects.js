// Smoke, fire, sparks, shockwaves and wing trails.

import { LAND_GLSL, shared } from './light.js';
import { clamp, rand, vec } from './maths.js';
import { BLEND } from './mesh.js';
import { THREE } from './three.js';

export const ZERO = vec(0, 0, 0);
export class Particles {
  constructor(t, e, i) {
    this.n = e;
    this.i = 0;
    this.lo = e;
    this.hi = 0;
    this.wrap = false;
    let n = (this.g = new THREE.InstancedBufferGeometry());
    n.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    n.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = [0, 1, 2, 3].map((o) => {
      let l = new THREE.InstancedBufferAttribute(new Float32Array(e * 4), 4);
      l.setUsage(THREE.DynamicDrawUsage);
      n.setAttribute('p' + o, l);
      return l;
    });
    for (let o = 0; o < e; o++) {
      this.at[0].array[o * 4 + 3] = -10000;
    }
    n.instanceCount = e;
    let r = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        ...shared,
        puff: {
          value: i,
        },
      },
      vertexShader: `attribute vec4 p0,p1,p2,p3; uniform float uT; varying vec2 vU,vS; varying vec4 vC; varying vec3 vR,vL; varying float vA,vT,vSd; uniform vec3 uSun;
        void main(){ float t=uT-p0.w,a=t/p1.w; if(a<0.||a>1.){gl_Position=vec4(2.,2.,2.,1.);return;} float k=p2.z>0.?(1.-exp(-p2.z*t))/p2.z:t; vec3 p=p0.xyz+p1.xyz*k; p.y-=.5*p2.w*t*t;
        float ty=p3.z,s=mix(p2.x,p2.y,ty<.5||ty>2.5?1.-pow(1.-a,2.2):pow(a,.45)); vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),Up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
        float an=p3.w*6.283+t*(p3.w-.5)*(ty>2.5?14.:.5),c=cos(an),n=sin(an); vec2 q=mat2(c,n,-n,c)*position.xy; if(ty>2.5)q.x*=cos(t*9.+p3.w*40.); p+=(R*q.x+Up*q.y)*s;
        float rgb=p3.x; vC=vec4(floor(rgb/65536.),floor(mod(rgb,65536.)/256.),mod(rgb,256.),0.)/255.; vC.rgb=pow(vC.rgb,vec3(2.2)); vC.a=p3.y; vU=position.xy*.5+.5; vS=q; vA=a; vT=ty; vSd=p3.w; vL=vec3(dot(uSun,R),dot(uSun,Up),dot(uSun,vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]))); vR=p-cameraPosition; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `${LAND_GLSL} uniform sampler2D puff; varying vec2 vU,vS; varying vec4 vC; varying vec3 vR,vL; varying float vA,vT,vSd;
        void main(){ if(gl_FragCoord.z<.031)discard; float r=length(vU-.5)*2.; if(vT<2.5&&r>1.)discard; vec4 t=texture2D(puff,vU); float nr=smoothstep(2.,14.,length(vR)); vec4 o;
        if(vT<1.5){
          vec4 n=texture2D(uNoise,vU*.55+vec2(vSd*7.3,vSd*3.1-vA*.16)),n2=texture2D(uNoise,vU*1.35+vec2(vSd*2.7,vSd*9.1-vA*.30)); float lump=n.r*.62+n2.g*.48;
          // lit like a lumpy ball, so puffs have a bright side and a shaded side
          vec3 nm=normalize(vec3(vS*1.05+((n.ba-.5)*1.3+(n2.ba-.5)*.9),sqrt(max(1.-r*r,.04)))); float lit=clamp(dot(nm,vL)*.5+.5,0.,1.); lit*=lit; vec3 day=ambient(vec3(0.,nm.y,0.))*.95+uSunC*.86*lit; float edge=clamp((1.-r)*2.6,0.,1.);
          if(vT<.5){ float a=smoothstep(.10+vA*.30,.62+vA*.34,t.a*.55+lump*.62*edge)*edge*vC.a*pow(1.-vA,1.55)*smoothstep(0.,.04,vA)*nr*1.12; vec3 c=vC.rgb*day*(.72+.45*lump); o=vec4(mix(c,hazeCol(normalize(vR)),hazeAmt(vR,cameraPosition.y)*.8)*a,a); }
          else { float body=smoothstep(.06+vA*.44,.50+vA*.46,t.a*.42+lump*.72*edge)*edge,T=clamp((1.-vA*1.55)*1.25*(lump*1.05+.22)+(edge-.7)*.25*(1.-vA*2.),0.,1.),hot=smoothstep(.10,.42,T); float a=body*vC.a*(1.-smoothstep(.55,1.,vA));
            vec3 f=mix(vec3(1.5,.13,.012),mix(vec3(4.6,1.30,.14),vec3(9.,5.4,2.2),smoothstep(.52,.95,T)),smoothstep(.14,.56,T))*vC.rgb; vec3 s=vec3(.115,.104,.095)*day*(.6+lump)+vec3(.9,.16,.02)*smoothstep(.10,.30,T)*.35; o=vec4(mix(s,f,hot)*a,a*mix(1.,.55,hot)); }
        }
        else if(vT<2.5){ float a=pow(max(1.-r,0.),2.4)*vC.a*(1.-vA); o=vec4(vC.rgb*a*6.,0.); }
        else { if(max(abs(vU.x-.5),abs(vU.y-.5))>.42)discard; float a=1.-smoothstep(.75,1.,vA); o=vec4(vC.rgb*(ambient(vec3(0.,1.,0.))+uSunC*.7)*a,a); }
        if(o.a+o.r+o.b<.002)discard; gl_FragColor=o; }`,
    });
    let a = (this.mesh = new THREE.Mesh(n, r));
    a.frustumCulled = false;
    a.renderOrder = 10;
    t.add(a);
  }
  add(t, e, i, n, r, a, o, l, c, h) {
    let d = this.i * 4;
    let [u, m, x, y] = this.at;
    u.array[d] = t.x;
    u.array[d + 1] = t.y;
    u.array[d + 2] = t.z;
    u.array[d + 3] = shared.uT.value;
    m.array[d] = e.x;
    m.array[d + 1] = e.y;
    m.array[d + 2] = e.z;
    m.array[d + 3] = i;
    x.array[d] = n;
    x.array[d + 1] = r;
    x.array[d + 2] = a;
    x.array[d + 3] = o;
    y.array[d] = l;
    y.array[d + 1] = c;
    y.array[d + 2] = h;
    y.array[d + 3] = Math.random();
    this.lo = Math.min(this.lo, this.i);
    this.hi = Math.max(this.hi, this.i + 1);
    if (++this.i >= this.n) {
      this.i = 0;
      this.lo = 0;
      this.hi = this.n;
    }
  }
  flush() {
    if (!(this.hi <= this.lo)) {
      for (let t of this.at) {
        if (t.updateRanges.length > 40) {
          t.clearUpdateRanges();
          t.addUpdateRange(0, this.n * 4);
        } else {
          t.addUpdateRange(this.lo * 4, (this.hi - this.lo) * 4);
        }
        t.needsUpdate = true;
      }
      this.lo = this.n;
      this.hi = 0;
    }
  }
}
export class Solids {
  constructor(t, e) {
    this.n = e;
    let i = (this.g = new THREE.InstancedBufferGeometry());
    i.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
    i.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(e * 4), 4);
    this.b = new THREE.InstancedBufferAttribute(new Float32Array(e * 4), 4);
    i.setAttribute('a', this.a);
    i.setAttribute('b', this.b);
    i.instanceCount = 0;
    let n = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      ...BLEND,
      side: THREE.DoubleSide,
      uniforms: {
        uPx: shared.uPx,
      },
      vertexShader: `attribute vec4 a,b; uniform float uPx; varying vec2 vP; varying vec4 vS; varying vec3 vK; void main(){
        vec4 A=viewMatrix*vec4(a.xyz,1.),B=viewMatrix*vec4(b.xyz,1.); float n=.35,u0=0.; if(-B.z<n){ gl_Position=vec4(2.,2.,2.,1.); return; } if(-A.z<n){ u0=(n+A.z)/(A.z-B.z); A=mix(A,B,u0); }
        vec4 p=projectionMatrix*A,q=projectionMatrix*B; float asp=projectionMatrix[1][1]/projectionMatrix[0][0],px=1./(360.*uPx),k=a.w*projectionMatrix[1][1]; vec2 s=p.xy/p.w*vec2(asp,1.),e=q.xy/q.w*vec2(asp,1.),d=e-s; float L=length(d); vec2 t=L>1e-5?d/L:vec2(0.,1.);
        float ra=max(k/p.w,px*.78)*5.+px,rb=max(k/q.w,px*.78)*5.+px; vec2 v=position.y<.5?s-t*ra+vec2(-t.y,t.x)*position.x*ra:e+t*rb+vec2(-t.y,t.x)*position.x*rb;
        vP=vec2(dot(v-s,t),dot(v-s,vec2(-t.y,t.x))); vS=vec4(L,p.w,q.w,u0); vK=vec3(k,px*.78,b.w); vec4 c=position.y<.5?p:q; gl_Position=vec4(v/vec2(asp,1.),c.z/c.w,1.); }`,
      fragmentShader: `varying vec2 vP; varying vec4 vS; varying vec3 vK; void main(){ if(gl_FragCoord.z<.031)discard;
        float L=vS.x,t=clamp(vP.x/max(L,1e-5),0.,1.),s=t*vS.y/max((1.-t)*vS.z+t*vS.y,1e-6),w=mix(vS.y,vS.z,s); s=mix(vS.w,1.,s);      // s: 0 tail, 1 nose, true to perspective
        float d=length(vec2(vP.x-t*L,vP.y)),r0=vK.x/w*mix(.30,1.,s),r=max(r0,vK.y),x=d/r; if(x>5.)discard;
        float fade=s*mix(s,1.,.30)*1.25*clamp(w/13.,.10,1.)*min(1.,.50+.50*r0/r),core=1.-smoothstep(.55,1.25,x),halo=pow(1.-x/5.,3.);      // whatever is close sweeps past faster, so it burns in less
        vec3 hot=mix(mix(vec3(2.4,.34,.05),vec3(7.,2.5,.45),smoothstep(.0,.55,s)),vec3(11.,8.6,5.2),smoothstep(.62,1.,s)),c=(hot*core+vec3(2.3,.72,.13)*halo*.85)*fade*vK.z; float m=max(c.r,1e-4),al=clamp(m*1.5,0.,1.); if(m<.004)discard; gl_FragColor=vec4(c/al,al); }`,
    });
    let r = new THREE.Mesh(i, n);
    r.frustumCulled = false;
    r.renderOrder = 11;
    t.add(r);
    this.k = 0;
  }
  begin() {
    this.k = 0;
  }
  put(t, e, i, n) {
    if (!(this.k >= this.n)) {
      this.a.setXYZW(this.k, t.x, t.y, t.z, i);
      this.b.setXYZW(this.k++, e.x, e.y, e.z, n);
    }
  }
  end() {
    this.g.instanceCount = this.k;
    this.a.needsUpdate = this.b.needsUpdate = true;
  }
}
export class WingTrail {
  constructor(t, e = 40, i = 0.09) {
    this.n = e;
    this.w = i;
    this.pts = Array.from(
      {
        length: e,
      },
      () => ({
        p: vec(0, 0, 0),
        a: 0,
      }),
    );
    let n = new THREE.BufferGeometry();
    let r = [];
    for (let o = 0; o < e - 1; o++) {
      r.push(o * 2, o * 2 + 1, o * 2 + 2, o * 2 + 2, o * 2 + 1, o * 2 + 3);
    }
    this.P = new THREE.BufferAttribute(new Float32Array(e * 6), 3);
    this.A = new THREE.BufferAttribute(new Float32Array(e * 2), 1);
    n.setAttribute('position', this.P);
    n.setAttribute('al', this.A);
    n.setIndex(r);
    let a = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: shared,
      vertexShader:
        'attribute float al; varying float vA; void main(){ vA=al; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
      fragmentShader:
        'uniform vec3 uAmb,uSunC; varying float vA; void main(){ if(gl_FragCoord.z<.031)discard;  gl_FragColor=vec4(uAmb*.8+uSunC*.6,vA); }',
    });
    this.m = new THREE.Mesh(n, a);
    this.m.frustumCulled = false;
    this.m.renderOrder = 9;
    t.add(this.m);
    this.t = 0;
  }
  reset(t) {
    for (let e of this.pts) {
      e.p.copy(t);
      e.a = 0;
    }
  }
  update(t, e, i, n) {
    this.t += n;
    if (this.t > 0.022) {
      this.t = 0;
      let l = this.pts.pop();
      l.p.copy(t);
      l.a = e;
      this.pts.unshift(l);
    } else {
      this.pts[0].p.copy(t);
      this.pts[0].a = e;
    }
    let r = vec(0, 0, 0);
    let a = vec(0, 0, 0);
    let o = vec(0, 0, 0);
    for (let l = 0; l < this.n; l++) {
      let c = this.pts[l];
      let h = this.pts[Math.min(l + 1, this.n - 1)];
      let d = this.pts[Math.max(l - 1, 0)];
      a.copy(d.p).sub(h.p);
      o.copy(i).sub(c.p);
      r.crossVectors(a, o)
        .normalize()
        .multiplyScalar(this.w * (1 + l * 0.07));
      if (!isFinite(r.x)) {
        r.set(0, 0, 0);
      }
      this.P.setXYZ(l * 2, c.p.x + r.x, c.p.y + r.y, c.p.z + r.z);
      this.P.setXYZ(l * 2 + 1, c.p.x - r.x, c.p.y - r.y, c.p.z - r.z);
      let u = c.a * (1 - l / (this.n - 1));
      this.A.setX(l * 2, u);
      this.A.setX(l * 2 + 1, u);
    }
    this.P.needsUpdate = this.A.needsUpdate = true;
  }
}
export const scratchM = new THREE.Matrix4();
export const scratchQ = new THREE.Quaternion();
export const scratchP = vec(0, 0, 0);
export const ONES = vec(1, 1, 1);
export const UP = vec(0, 1, 0);
export class Effects {
  constructor(t, e, i) {
    this.shock = {
      p: vec(0, 0, 0),
      t: 9,
      k: 0,
    };
    this.scene = t;
    this.w = e;
    this.p = new Particles(t, i.particles, e.puffTex);
    this.s = new Solids(t, 700);
    this.sparks = [];
    this.em = [];
    this.rings = [];
    this.shake = 0;
    let n = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    for (let l = 0; l < 6; l++) {
      let c = new THREE.Mesh(
        n,
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          ...BLEND,
          side: THREE.DoubleSide,
          uniforms: {
            a: {
              value: 0,
            },
          },
          vertexShader:
            'varying vec2 u; void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=-.93*gl_Position.w;}',
          fragmentShader:
            'uniform float a; varying vec2 u; void main(){float r=length(u);float k=smoothstep(.80,.97,r)*(1.-smoothstep(.97,1.,r)); gl_FragColor=vec4(vec3(1.,.95,.88)*k*a,1.);}',
        }),
      );
      c.visible = false;
      c.frustumCulled = false;
      t.add(c);
      this.rings.push({
        m: c,
        t: 9,
        d: 1,
        R: 1,
        y: 0,
      });
    }
    let r = new OffscreenCanvas(1, 1);
    r.width = r.height = 128;
    let a = r.getContext('2d');
    for (let l = 0; l < 240; l++) {
      let c = rand(6.28);
      let h = Math.random() ** 1.5 * 56;
      a.fillStyle = `rgba(14,11,9,${rand(0.05, 0.22)})`;
      a.beginPath();
      a.arc(64 + Math.cos(c) * h, 64 + Math.sin(c) * h, rand(4, 15) * (1 - h / 90), 0, 7);
      a.fill();
    }
    let o = new THREE.CanvasTexture(r);
    this.dec = [];
    for (let l = 0; l < 40; l++) {
      let c = new THREE.Mesh(
        n,
        new THREE.MeshBasicMaterial({
          map: o,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -40,
          color: 2236962,
        }),
      );
      c.visible = false;
      c.renderOrder = 1;
      t.add(c);
      this.dec.push(c);
    }
    this.di = 0;
    this.pk = new THREE.InstancedMesh(
      n,
      new THREE.MeshBasicMaterial({
        map: o,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -40,
        color: 2236962,
      }),
      90,
    );
    this.pk.count = 0;
    this.pk.frustumCulled = false;
    this.pk.renderOrder = 1;
    this.pi = 0;
    this.sn = 0;
    t.add(this.pk);
  }
  puff(t, e, i, n, r, a = 16777215, o = 0.5, l = 1, c = 0) {
    this.p.add(t, e, i, n, r, l, c, a, o, 0);
  }
  fire(t, e, i, n, r, a = 1, o = 2, l = -3) {
    this.p.add(t, e, i, n, r, o, l, 16777215, a, 1);
  }
  glow(t, e, i, n = 16763024, r = 1, a = ZERO) {
    this.p.add(t, a, e, i, i * 0.6, 0, 0, n, r, 2);
  }
  spark(t, e, i, n = 0.12) {
    if (this.sparks.length < 420) {
      this.sparks.push({
        p: t.clone(),
        v: e,
        t: i,
        l: i,
        w: n,
      });
    }
  }
  burst(t, e, i, n, r) {
    for (let a = 0; a < e; a++) {
      this.spark(
        t,
        vec(rand(-1, 1), rand(-0.5, 1.3), rand(-1, 1))
          .normalize()
          .multiplyScalar(rand(i * 0.3, i)),
        rand(n * 0.5, n),
        r,
      );
    }
  }
  emitter(t, e, i, n) {
    this.em.push({
      p: t.clone(),
      t: e,
      d: e,
      e: i,
      a: 0,
      fn: n,
    });
    if (this.em.length > 60) {
      this.em.shift();
    }
  }
  ring(t, e, i, n = 0.5) {
    let r = this.rings.reduce((a, o) => (a.t / a.d > o.t / o.d ? a : o));
    r.t = 0;
    r.d = i;
    r.R = e;
    r.a = n;
    r.m.position.copy(t);
    r.m.visible = true;
  }
  scorch(t, e) {
    if (this.w.isWater(t.x, t.z)) {
      return;
    }
    let i = this.dec[this.di++ % 40];
    let n = this.w;
    let r = e * 0.5;
    i.position.set(t.x, n.heightAt(t.x, t.z) + 0.5, t.z);
    let a = vec(
      -(n.heightAt(t.x + r, t.z) - n.heightAt(t.x - r, t.z)) / (2 * r),
      1,
      -(n.heightAt(t.x, t.z + r) - n.heightAt(t.x, t.z - r)) / (2 * r),
    ).normalize();
    i.quaternion.setFromUnitVectors(vec(0, 1, 0), a);
    i.scale.setScalar(e);
    i.visible = true;
  }
  flash(t, e) {
    let i = shared.uBlast.value;
    if (e > i.w) {
      i.set(t.x, t.y + 6, t.z, e);
    }
  }
  wave(t, e) {
    this.shock.p.copy(t);
    this.shock.t = 0;
    this.shock.k = e;
  }
  impact(t, e) {
    if (e) {
      this.puff(t, vec(rand(-2, 2), 16, rand(-2, 2)), 0.9, 0.6, 3.2, 16777215, 0.8, 1.5, 14);
      return;
    }
    this.p.add(t, ZERO, 0.12, 1.6, 1.2, 0, 0, 16756832, 1, 2);
    this.puff(t, vec(rand(-2, 2), 7, rand(-2, 2)), 1.1, 0.5, 4, 10127984, 0.6, 2);
    if (Math.random() < 0.5) {
      this.burst(t, 2, 40, 0.4, 0.05);
    }
  }
  shell(t, e, i, n, r) {
    if (r && !i) {
      this.fire(t, vec(rand(-9, 9), rand(2, 14), rand(-9, 9)).add(e || ZERO), rand(0.35, 0.6), 2.4, rand(8, 11), 1, 2.4, -2);
      if (!n) {
        this.puff(t, vec(rand(-6, 6), rand(18, 34), rand(-6, 6)), rand(1.4, 2.4), 2, rand(9, 14), 9075298, 0.7, 1.6, 10);
      }
    }
    if (i) {
      for (let o = 0; o < 2; o++) {
        this.puff(t, vec(rand(-3, 3), rand(14, 26), rand(-3, 3)), rand(0.8, 1.3), 0.9, rand(4, 6.5), 16777215, 0.8, 1.4, 16);
      }
      this.glow(t, 0.06, 5, 16767392, 0.7);
      return;
    }
    let a = e || ZERO;
    this.glow(t, 0.08, 13, 16768170, 1, a);
    this.fire(t, vec(rand(-7, 7), rand(0, 9), rand(-7, 7)).add(a), rand(0.28, 0.5), 1.8, rand(5.5, 8.5), 1, 2.4, -2);
    this.puff(
      t,
      vec(rand(-3, 3), rand(3, 8), rand(-3, 3)).addScaledVector(a, 0.6),
      rand(1.1, 2.1),
      2.2,
      rand(8, 13),
      5919824,
      0.6,
      1.8,
      -0.8,
    );
    this.burst(t, 2, 75, 0.35, 0.07);
    this.flash(t, 0.45);
    if (
      !n &&
      (this.puff(t, vec(rand(-5, 5), rand(14, 27), rand(-5, 5)), rand(1, 1.8), 1.6, rand(6.5, 10.5), 9732970, 0.7, 1.7, 11),
      this.sn++ % 2 === 0)
    ) {
      let o = this.pi++ % 90;
      let l = this.w;
      scratchM.makeScale(1, 1, 1);
      scratchQ.setFromUnitVectors(
        UP,
        scratchP
          .set(l.heightAt(t.x - 2, t.z) - l.heightAt(t.x + 2, t.z), 4, l.heightAt(t.x, t.z - 2) - l.heightAt(t.x, t.z + 2))
          .normalize(),
      );
      scratchM.compose(scratchP.set(t.x, l.heightAt(t.x, t.z) + 0.35, t.z), scratchQ, ONES.setScalar(rand(1.8, 2.8)));
      this.pk.setMatrixAt(o, scratchM);
      this.pk.count = Math.min(90, this.pi);
      this.pk.instanceMatrix.needsUpdate = true;
    }
  }
  hit(t, e) {
    this.p.add(t, e, 0.13, 2.2, 1.6, 0, 0, 16767136, 1, 2);
    this.burst(t, 3, 60, 0.35, 0.06);
  }
  boom(t, e = 1, i = false) {
    this.flash(t, 5 * e);
    if (e > 0.9) {
      this.wave(t, 0.35 * e);
    }
    for (let r = 0; r < 10 * e; r++) {
      this.fire(
        t.clone(),
        vec(rand(-1, 1), rand(-0.3, 1), rand(-1, 1))
          .normalize()
          .multiplyScalar(rand(26, 62) * e),
        rand(0.35, 0.8),
        1.2 * e,
        rand(3, 5.5) * e,
        0.9,
        2.8,
        6,
      );
    }
    this.glow(t, 0.32, 42 * e, 16761466, 1.1);
    this.glow(t, 0.1, 80 * e, 16777215, 0.8);
    let n = (12 * Math.min(2, e) + 4) | 0;
    for (let r = 0; r < n; r++) {
      let a = vec(rand(-1, 1), rand(i ? -1 : -0.1, 1), rand(-1, 1)).normalize();
      this.fire(
        t.clone().addScaledVector(a, rand(3) * e),
        a.multiplyScalar(rand(8, 30) * e),
        rand(0.7, 1.5) * Math.sqrt(e),
        3 * e,
        rand(8, 14) * e,
        0.95,
        2.4,
        -5 * e,
      );
    }
    for (let r = 0; r < 7; r++) {
      this.puff(
        t,
        vec(rand(-9, 9), rand(2, 14), rand(-9, 9)).multiplyScalar(e),
        rand(2.5, 5),
        4 * e,
        rand(14, 24) * e,
        4867651,
        0.55,
        1.4,
        -1.2,
      );
    }
    this.burst(t, 16 + 8 * e, 90 * Math.sqrt(e), 1.1, 0.14);
    this.burst(t, 12 * e, 38 * Math.sqrt(e), 2.4, 0.06);
    if (!i) {
      this.scorch(t, 11 * e);
      for (let r = 0; r < 9; r++) {
        let a = rand(6.28);
        this.puff(t, vec(Math.cos(a) * 26, rand(3), Math.sin(a) * 26).multiplyScalar(e), rand(1.5, 3), 3 * e, 13 * e, 10522484, 0.45, 1.8);
      }
    }
  }
  jdam(t, e) {
    this.flash(t, 60);
    this.wave(t, 1);
    this.burst(t, 60, 95, 4.2, 0.12);
    for (let i = 0; i < 16; i++) {
      let n = rand(6.28);
      let r = rand(0.5, 1.25);
      let a = vec(Math.cos(n) * Math.cos(r), Math.sin(r), Math.sin(n) * Math.cos(r)).multiplyScalar(rand(70, 130));
      for (let o = 0; o < 6; o++) {
        this.puff(
          t,
          a.clone().multiplyScalar(1 - o * 0.13),
          rand(2.2, 3.6),
          2.5,
          rand(8, 13) * (1 - o * 0.08),
          e ? 16777215 : 5720378,
          0.62,
          0.55,
          26,
        );
      }
    }
    this.glow(t, 0.5, 260, 16763274, 0.8);
    this.glow(t, 0.12, 480, 16777215, 0.55);
    this.ring(t.clone().add(vec(0, 4, 0)), 300, 1.05, 0.75);
    this.ring(t.clone().add(vec(0, 4, 0)), 150, 0.7, 0.8);
    if (e) {
      for (let i = 0; i < 46; i++) {
        let n = rand(6.28);
        let r = rand(22);
        this.puff(
          t.clone().add(vec(Math.cos(n) * r, 0, Math.sin(n) * r)),
          vec(Math.cos(n) * rand(14), rand(60, 135), Math.sin(n) * rand(14)),
          rand(3, 5.5),
          8,
          rand(26, 44),
          16777215,
          0.75,
          0.7,
          24,
        );
      }
    }
    for (let i = 0; i < 62; i++) {
      let n = vec(rand(-1, 1), rand(-0.05, 1.25), rand(-1, 1)).normalize();
      this.fire(t.clone().addScaledVector(n, rand(24)), n.multiplyScalar(rand(26, 150)), rand(1.7, 3.9), 20, rand(44, 84), 1, 1.7, -11);
    }
    for (let i = 0; i < 40; i++) {
      let n = (i / 40) * 6.283 + rand(0.1);
      this.puff(
        t,
        vec(Math.cos(n) * rand(110, 160), rand(2, 10), Math.sin(n) * rand(110, 160)),
        rand(4, 6.5),
        12,
        rand(34, 50),
        e ? 16777215 : 11048570,
        0.5,
        1.35,
      );
    }
    for (let i = 0; i < 22; i++) {
      this.puff(t, vec(rand(-16, 16), rand(24, 120), rand(-16, 16)), rand(8, 13), 22, rand(80, 135), 6116944, 0.7, 0.75, -1.5);
    }
    this.burst(t, 90, 210, 2.6, 0.35);
    this.scorch(t, 46);
    this.emitter(t, 11, 0.16, (i, n) =>
      this.puff(
        i.clone().add(vec(rand(-10, 10), 2, rand(-10, 10))),
        vec(rand(-3, 3) + 4, rand(13, 21), rand(-3, 3)),
        rand(6, 10),
        9,
        rand(38, 60),
        5590858,
        0.5 * n,
        0.25,
        -0.4,
      ),
    );
  }
  gbu(t, e) {
    this.flash(t, 26);
    this.wave(t, 0.55);
    this.glow(t, 0.34, 120, 16763274, 0.8);
    this.glow(t, 0.1, 210, 16777215, 0.6);
    this.ring(t.clone().add(vec(0, 3, 0)), 135, 0.75, 0.6);
    if (e) {
      for (let i = 0; i < 18; i++) {
        let n = rand(6.28);
        this.puff(
          t,
          vec(Math.cos(n) * rand(10), rand(45, 95), Math.sin(n) * rand(10)),
          rand(2.4, 4),
          6,
          rand(17, 27),
          16777215,
          0.75,
          0.7,
          24,
        );
      }
    }
    for (let i = 0; i < 24; i++) {
      let n = vec(rand(-1, 1), rand(0, 1.3), rand(-1, 1)).normalize();
      this.fire(t.clone().addScaledVector(n, rand(10)), n.multiplyScalar(rand(18, 88)), rand(1.1, 2.5), 10, rand(24, 44), 1, 1.8, -10);
    }
    for (let i = 0; i < 14; i++) {
      let n = (i / 14) * 6.283;
      this.puff(
        t,
        vec(Math.cos(n) * rand(60, 90), rand(2, 8), Math.sin(n) * rand(60, 90)),
        rand(2.6, 4.2),
        7,
        rand(19, 28),
        e ? 16777215 : 11048570,
        0.5,
        1.4,
      );
    }
    for (let i = 0; i < 9; i++) {
      this.puff(t, vec(rand(-9, 9), rand(18, 70), rand(-9, 9)), rand(6, 10), 12, rand(42, 70), 6116944, 0.7, 0.8, -1.4);
    }
    this.burst(t, 26, 130, 2, 0.2);
    this.scorch(t, 24);
    this.emitter(t, 6, 0.3, (i, n) =>
      this.puff(
        i.clone().add(vec(rand(-6, 6), 2, rand(-6, 6))),
        vec(rand(-2, 2) + 3, rand(10, 17), rand(-2, 2)),
        rand(4, 7),
        6,
        rand(22, 34),
        5590858,
        0.5 * n,
        0.3,
        -0.4,
      ),
    );
  }
  nuke(t, e) {
    let n = (a, o, l) => vec(a * 0.34, o * 0.34, l * 0.34);
    let r = t.clone().add(vec(0, 40, 0));
    this.white = 1;
    this.nk = {
      p: r.clone(),
      t: 0,
    };
    this.wave(r, 2.2);
    this.glow(r, 0.9, 620, 16773328, 1.4);
    this.glow(r, 2.6, 330, 16756832, 1.1);
    this.ring(t.clone().add(vec(0, 12, 0)), 1500, 3.4, 0.7);
    this.ring(t.clone().add(vec(0, 8, 0)), 620, 1.5, 0.9);
    for (let a = 0; a < 44; a++) {
      let o = rand(6.283);
      let l = rand(6.283);
      let c = 120 + Math.cos(l) * 78;
      this.fire(
        r.clone().add(vec(rand(-30, 30), rand(-20, 30), rand(-30, 30))),
        n(Math.cos(o) * c, 400 + Math.sin(l) * 80, Math.sin(o) * c),
        rand(5, 9),
        46,
        rand(95, 150),
        1,
        0.34,
        0,
      );
    }
    for (let a = 0; a < 16; a++) {
      this.fire(r, vec(rand(-60, 60), rand(-10, 80), rand(-60, 60)), rand(1.8, 3.4), 60, rand(120, 170), 1, 1.2, 0);
    }
    for (let a = 0; a < 92; a++) {
      let o = a * 2.399;
      let l = rand(6.283);
      let c = 168 + Math.cos(l) * 96;
      let h = rand(0.94, 1.06);
      this.puff(
        r.clone().add(vec(rand(-24, 24), rand(-10, 30), rand(-24, 24))),
        n(Math.cos(o) * c * h, 470 + Math.sin(l) * 88 * h, Math.sin(o) * c * h),
        rand(19, 30),
        40,
        rand(88, 132),
        e ? 15133678 : a % 3 ? 11902854 : 9271395,
        0.82,
        0.34,
        0,
      );
    }
    for (let a = 0; a < 54; a++) {
      let o = a / 54;
      let l = rand(6.283);
      let c = (34 + 44 * (o - 0.45) ** 2 * 4) * rand(0.3, 1);
      this.puff(
        t.clone().add(vec(Math.cos(l) * 22, 8, Math.sin(l) * 22)),
        n(Math.cos(l) * c, o * 440, Math.sin(l) * c),
        rand(17, 27),
        26,
        rand(52, 76),
        e ? 15791350 : a & 1 ? 9074273 : 7299155,
        0.85,
        0.34,
        0,
      );
    }
    for (let a = 0; a < 60; a++) {
      let o = (a / 60) * 6.283 + rand(0.1);
      let l = rand(300, 560);
      this.puff(
        t.clone().add(vec(Math.cos(o) * 30, 6, Math.sin(o) * 30)),
        vec(Math.cos(o) * l * 0.8, rand(6, 26), Math.sin(o) * l * 0.8),
        rand(7, 13),
        26,
        rand(62, 92),
        e ? 16777215 : 11114104,
        0.62,
        0.8,
        0,
      );
    }
    this.burst(t, 90, 300, 3, 0.5);
    this.emitter(t, 16, 0.22, (a, o) =>
      this.puff(
        a.clone().add(vec(rand(-60, 60), 4, rand(-60, 60))),
        vec(rand(-4, 4) + 4, rand(16, 34), rand(-4, 4)),
        rand(8, 13),
        16,
        rand(48, 78),
        e ? 15791350 : 5984328,
        0.6 * o,
        0.22,
        -0.3,
      ),
    );
  }
  pop(t, e, i, n, r, a) {
    this.glow(t, 0.12, e * 3.2, 16777215, 0.55);
    for (let o = 0; o < 34; o++) {
      let l = vec(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
      this.p.add(
        t.clone().addScaledVector(l, e * rand(0.5, 1)),
        l.multiplyScalar(rand(8, 34)).add(r),
        rand(2.2, 4.6),
        e * rand(0.08, 0.2),
        e * rand(0.08, 0.2),
        1.5,
        5,
        Array.isArray(i) ? i[o % i.length] : o & 1 ? i : n,
        1,
        3,
      );
    }
    for (let o = 0; o < 12; o++) {
      let l = vec(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
      this.puff(
        t.clone().addScaledVector(l, e * 0.4),
        l.multiplyScalar(rand(8, 24)),
        rand(0.8, 1.7),
        e * 0.35,
        e * 1.1,
        16777215,
        0.5,
        2.4,
      );
    }
    if (a) {
      this.boom(t, 1.25, true);
    }
  }
  update(t, e) {
    for (let n of this.em) {
      for (n.t -= t, n.a += t; n.a > n.e && n.t > 0;) {
        n.a -= n.e;
        n.fn(n.p, n.t / n.d);
      }
    }
    this.em = this.em.filter((n) => n.t > 0);
    for (let n of this.rings) {
      if (n.t < n.d) {
        n.t += t;
        let r = n.t / n.d;
        n.m.scale.setScalar(Math.max(1, n.R * (1 - (1 - r) ** 2.2)));
        n.m.material.uniforms.a.value = n.a * (1 - r) ** 1.6 * (1 - 0.72 * shared.uNight.value);
      } else {
        n.m.visible = false;
      }
    }
    let i = vec(0, 0, 0);
    for (let n of this.sparks) {
      n.t -= t;
      n.v.y -= 22 * t;
      n.v.multiplyScalar(1 - 0.9 * t);
      n.p.addScaledVector(n.v, t);
      i.copy(n.p).addScaledVector(n.v, -0.035);
      this.s.put(i, n.p, n.w * 0.4, clamp(n.t / n.l, 0, 1));
    }
    this.sparks = this.sparks.filter((n) => n.t > 0);
    this.shake = Math.max(0, this.shake - t * 1.9);
    shared.uBlast.value.w *= Math.exp(-t * (shared.uBlast.value.w > 8 ? 5.5 : 4));
    this.white = Math.max(0, (this.white || 0) - t / 2.4);
    if (this.nk) {
      let n = this.nk;
      n.t += t;
      shared.uBlast.value.set(n.p.x, n.p.y + 60 + n.t * 60, n.p.z, 3000 * Math.exp(-n.t * 1.05));
      if (n.t > 7) {
        this.nk = null;
      }
    }
    this.shock.t += t;
  }
}
