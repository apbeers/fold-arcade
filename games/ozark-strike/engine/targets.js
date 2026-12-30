// What there is to shoot: balloons, vehicles, launchers. Where they are and what they do.

import { LANE, PULL_GLSL } from './highway.js';
import { lampMaterial } from './land.js';
import { LAND_GLSL, pick, shared } from './light.js';
import { MAP, clamp, mix, rand, vec } from './maths.js';
import { merge, tint } from './mesh.js';
import { FIELD_SPOTS, OPEN_SPOTS, TOWNS, TOWN_SPOTS, WATER_SPOTS } from './places.js';
import { THREE } from './three.js';
import { CAR_MODELS, Traffic } from './traffic.js';

export const keepX = (s) => clamp(s, MAP.x0 + 1100, MAP.x1 - 1100);
export const keepZ = (s) => clamp(s, MAP.z0 + 1100, MAP.z1 - 1100);
export const SPREAD_NEAR = 9000;
export const SPREAD_FAR = 16000;
export const RESPAWN_REACH = 9500;
export const SPLASH_MAX = 26;
export const BALLOON_LOW = 130;
export const BALLOON_PAINTS = [
  [14826286, 16183780],
  [15763997, 16643036],
  [2060246, 15922939],
  [13904491, 16771542],
  [1348478, 16050632],
  [8011712, 15979083],
  [15909403, 14169119],
];
export const RAINBOW = [15216682, 16091676, 16175646, 4175172, 1619384, 2648032, 6960580, 14694044];
export const TARGET_KINDS = {
  rainbow: {
    name: 'Rainbow balloon',
    r: 15,
    hp: 60,
    pts: 200,
  },
  std: {
    name: 'Balloon',
    r: 13,
    hp: 48,
    pts: 100,
  },
  gold: {
    name: 'Gold balloon',
    r: 8,
    hp: 24,
    pts: 250,
  },
  heavy: {
    name: 'Heavy balloon',
    r: 24,
    hp: 384,
    pts: 500,
  },
  truck: {
    name: 'Supply truck',
    r: 5,
    hp: 50,
    pts: 100,
  },
  tank: {
    name: 'Target tank',
    r: 6,
    hp: 150,
    pts: 200,
  },
  sam: {
    name: 'SAM launcher',
    r: 6,
    hp: 90,
    pts: 250,
  },
  barge: {
    name: 'Target barge',
    r: 11,
    hp: 170,
    pts: 250,
  },
  etruck: {
    name: 'Enemy truck',
    r: 6.5,
    hp: 50,
    pts: 150,
  },
  eapc: {
    name: 'Enemy APC',
    r: 6.5,
    hp: 90,
    pts: 200,
  },
  etank: {
    name: 'Enemy tank',
    r: 7,
    hp: 150,
    pts: 300,
  },
  esemi: {
    name: 'Enemy semi',
    r: 9,
    hp: 80,
    pts: 250,
  },
};
export function balloonModel() {
  let s = [];
  for (let l = 0; l <= 20; l++) {
    let c = (l / 20) * 2.25;
    s.push(new THREE.Vector2(Math.sin(c) + 0.0001, Math.cos(c)));
  }
  let t = s[20];
  for (let l = 1; l <= 5; l++) {
    let c = l / 5;
    s.push(new THREE.Vector2(t.x * (1 - c) ** 1.15 + 0.09, t.y - c * 0.72));
  }
  let e = new THREE.LatheGeometry(s.reverse(), 32);
  let i = (l, c) => {
    l = l.index ? l.toNonIndexed() : l;
    let h = new Float32Array(l.attributes.position.count).fill(c);
    l.setAttribute('pt', new THREE.BufferAttribute(h, 1));
    return l;
  };
  let n = [
    i(e, 0),
    i(new THREE.CylinderGeometry(0.008, 0.008, 1.1, 4).translate(0, -1.85, 0), 1),
    i(new THREE.BoxGeometry(0.24, 0.2, 0.24).translate(0, -2.45, 0), 1),
    i(new THREE.BoxGeometry(0.5, 0.03, 0.5).translate(0, -2.33, 0), 1),
    i(new THREE.SphereGeometry(0.05, 8, 6).translate(0, -2.6, 0), 2),
  ];
  let r = merge(n);
  let a = new Float32Array(r.attributes.position.count);
  let o = 0;
  for (let l of n) {
    a.set(l.attributes.pt.array, o);
    o += l.attributes.pt.array.length;
  }
  r.setAttribute('pt', new THREE.BufferAttribute(a, 1));
  r.deleteAttribute('uv');
  r.deleteAttribute('color');
  return r;
}
export class Targets {
  constructor(t, e, i) {
    this.w = e;
    this.fx = i;
    this.scene = t;
    this.list = [];
    this.air = [];
    this.gnd = [];
    this.road = [];
    this.sams = false;
    this.max = 900;
    this.tick = 0;
    this.home = null;
    let n = (this.bg = new THREE.InstancedBufferGeometry());
    let r = balloonModel();
    for (let a in r.attributes) {
      n.setAttribute(a, r.attributes[a]);
    }
    this.A = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4);
    this.B = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4);
    this.C = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 3), 3);
    n.setAttribute('a', this.A);
    n.setAttribute('b', this.B);
    n.setAttribute('c2', this.C);
    this.bm = new THREE.Mesh(
      n,
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: shared,
        vertexShader: `attribute float pt; attribute vec4 a,b; attribute vec3 c2; varying vec3 vR,vN,vP,vA,vB; varying float vT,vF,vRb;
        void main(){ float an=b.w; vRb=step(1.5,c2.x); float c=cos(an),s=sin(an); mat2 m=mat2(c,s,-s,c); vec3 p=position; vP=p; if(pt<.5)p*=1.+.012*sin(uT0()*3.+p.y*5.+an*7.); p.xz=m*p.xz; p.x+=(1.-p.y)*sin(uT0()*.7+an*9.)*.03; p*=a.w; vN=normal; vN.xz=m*vN.xz; vA=pow(b.rgb,vec3(2.2)); vB=pow(c2,vec3(2.2)); vT=pt; vF=an; vR=p+a.xyz-cameraPosition; gl_Position=projectionMatrix*viewMatrix*vec4(p+a.xyz,1.); }`.replace(
          'void main',
          'uniform float uT; float uT0(){return uT;} void main',
        ),
        fragmentShader: `${LAND_GLSL} varying vec3 vR,vN,vP,vA,vB; varying float vT,vF,vRb;
        void main(){ vec3 N=normalize(vN),V=normalize(vR); if(dot(N,V)>0.)N=-N; vec3 c; float sh=.82+.18*cloudShade(vR.xz+cameraPosition.xz);
        if(vT<.5){ float an=atan(vP.x,vP.z)/6.28318*16.; float f=fract(an),band=step(.5,fract(an*.5)); vec3 al=mix(vA,vB,band); if(abs(vP.y+.02)<.17)al=mix(vB,vA,step(abs(vP.y+.02),.11)*.9);
          if(vRb>.5){ float i=mod(floor(an)+floor((vP.y+1.4)*3.4),8.); al=i<1.?vec3(.80,.03,.02):i<2.?vec3(.95,.25,.01):i<3.?vec3(.95,.66,.02):i<4.?vec3(.06,.45,.06):i<5.?vec3(.01,.46,.48):i<6.?vec3(.02,.14,.75):i<7.?vec3(.14,.04,.55):vec3(.74,.03,.36); } float seam=smoothstep(.0,.07,f)*smoothstep(1.,.93,f); vec3 t=normalize(vec3(N.z,0.,-N.x)); N=normalize(N+t*(f-.5)*.55); al*=.72+.28*seam;
          float d=dot(N,uSun); c=al*(uAmb*(.9+.25*N.y)+uSunC*(max(d,0.)*.95+.22*pow(max(dot(V,uSun),0.),3.)+max(.35+d,0.)*.12)*sh); vec3 H=normalize(uSun-V); c+=uSunC*pow(max(dot(N,H),0.),46.)*.5; float fr=pow(1.-abs(dot(N,V)),4.); c+=skyCol(reflect(V,N))*fr*.35; }
        if(vT<.5&&uNight>0.){ float an=atan(vP.x,vP.z)/6.28318*16.; vec3 al=mix(vA,vB,step(.5,fract(an*.5))); if(vRb>.5){ float i=mod(floor(an)+floor((vP.y+1.4)*3.4),8.); al=i<1.?vec3(.80,.03,.02):i<2.?vec3(.95,.25,.01):i<3.?vec3(.95,.66,.02):i<4.?vec3(.06,.45,.06):i<5.?vec3(.01,.46,.48):i<6.?vec3(.02,.14,.75):i<7.?vec3(.14,.04,.55):vec3(.74,.03,.36); } c+=(al*.92+.02)*vec3(1.12,.98,.80)*uNight*(.34+.95*exp(-max(vP.y+.95,0.)*1.25))*(.80+.20*sin(uT*1.7+vF*11.)*sin(uT*.9+vF*5.)); }        // burner light glowing through the fabric
        else if(vT<1.5&&vT>=.5){ c=vec3(.10,.10,.11)*(uAmb+uSunC*max(dot(N,uSun),0.)); }
        if(vT>=1.5)c=vec3(7.,.5,.2)*step(.82,fract(uT*.9+vF));
        gl_FragColor=vec4(mix(c,hazeCol(V),hazeAmt(vR,cameraPosition.y)*.72),1.); }`,
      }),
    );
    this.bm.frustumCulled = false;
    t.add(this.bm);
    this.traffic = new Traffic(t, e.hwy, i);
    this.hit = [];
    this.buildGround();
  }
  spot0(t, e) {
    let i = this.home;
    let n = Math.random() < t && pick(i ? TOWNS.filter((r) => Math.hypot(r[1] - i.x, r[2] - i.z) < 12000) : TOWNS);
    return n
      ? [n[1] + rand(-e, e), n[2] + rand(-e, e)]
      : i
        ? [i.x + rand(-10500, 10500), i.z + rand(-10500, 10500)]
        : [rand(MAP.x0 + 1600, MAP.x1 - 1600), rand(MAP.z0 + 1600, MAP.z1 - 1600)];
  }
  place(t, e) {
    let i;
    let n;
    let r = this.jp || vec(0, 0, 0);
    let a = 0;
    do {
      if (e) {
        i = e[0] + rand(-450, 450);
        n = e[1] + rand(-450, 450);
      } else {
        [i, n] = this.spot0(0.5, 1400);
      }
    } while (!e && Math.hypot(i - r.x, n - r.z) < 1700 && ++a < 20);
    i = keepX(i);
    n = keepZ(n);
    let o = t.r;
    let l = Math.random() < 0.7 ? rand(150, 620) : rand(620, 1500);
    t.o = vec(i, Math.max(this.w.heightAt(i, n), 60) + l + o * 2, n);
    t.p.copy(t.o);
    t.ph = rand(6.28);
    t.dr = t.kind === 'gold' ? rand(60, 130) : rand(10, 45);
    t.ws = t.kind === 'gold' ? rand(0.12, 0.2) : rand(0.03, 0.08);
    t.hp = TARGET_KINDS[t.kind].hp;
    t.alive = true;
    t.born = shared.uT.value;
  }
  floor(t, e, i, n = 0) {
    let r = -1000000000;
    for (let [a, o] of [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      r = Math.max(r, this.w.surfaceAt(t + a * n, e + o * n));
    }
    return r + i * 2.65 + 20;
  }
  placeLow(t) {
    let e;
    let i;
    let n = this.jp || vec(0, 0, 0);
    let r = 0;
    do {
      [e, i] = this.spot0(0.65, 1700);
    } while (Math.hypot(e - n.x, i - n.z) < 1200 && ++r < 20);
    e = keepX(e);
    i = keepZ(i);
    t.dr = rand(8, 26);
    t.o = vec(e, this.floor(e, i, t.r, t.dr + t.r) + rand(4, 85), i);
    t.p.copy(t.o);
    t.ph = rand(6.28);
    t.ws = rand(0.04, 0.1);
    t.hp = TARGET_KINDS[t.kind].hp;
    t.alive = true;
    t.born = shared.uT.value;
  }
  setPace(t) {
    this.avg = t / 3.6;
    for (let e of this.air) {
      if (e.kind === 'rainbow') {
        e.sp = e.sf * this.avg;
      }
    }
  }
  placeDrift(t, e = (Math.random() * 1000) | 0) {
    let i = this.home;
    let n = i ? TOWNS.filter((l) => Math.hypot(l[1] - i.x, l[2] - i.z) < 12000) : TOWNS;
    let r = n[e % n.length];
    let a = keepX(r[1] + rand(-1500, 1500));
    let o = keepZ(r[2] + rand(-1500, 1500));
    t.sf = rand(0.6, 1.4);
    t.sp = t.sf * (this.avg ?? 35);
    t.hd = rand(6.28);
    t.alt = rand(0, 620);
    t.p.set(a, this.floor(a, o, t.r) + t.alt, o);
    t.ph = rand(6.28);
    t.hp = TARGET_KINDS.rainbow.hp;
    t.alive = true;
    t.born = shared.uT.value;
    this.aim(t);
  }
  reach(t) {
    return Math.max(450, t.sp * 7.4);
  }
  aim(t) {
    let e = this.home;
    let i = this.reach(t);
    let n = i > 450 ? i : 0;
    let r;
    let a;
    let o = 0;
    do {
      r = pick(TOWNS);
      a = Math.hypot(r[1] - t.p.x, r[2] - t.p.z);
    } while ((a < Math.max(1800, i * 1.5) || a > 11000 || (e && Math.hypot(r[1] - e.x, r[2] - e.z) > 12000)) && ++o < 60);
    t.to = [
      clamp(r[1] + rand(-900, 900), MAP.x0 + 1100 + n, MAP.x1 - 1100 - n),
      clamp(r[2] + rand(-900, 900), MAP.z0 + 1100 + n, MAP.z1 - 1100 - n),
    ];
    t.alt = Math.random() < 0.4 ? rand(0, 110) : rand(110, 700);
  }
  drift(t, e) {
    let i = t.to[0] - t.p.x;
    let n = t.to[1] - t.p.z;
    if (Math.hypot(i, n) < this.reach(t)) {
      this.aim(t);
    }
    let r = Math.atan2(n, i) - t.hd;
    r = Math.atan2(Math.sin(r), Math.cos(r));
    t.hd += clamp(r, -0.17 * e, 0.17 * e);
    let a = Math.cos(t.hd) * t.sp;
    let o = Math.sin(t.hd) * t.sp;
    let l = -1000000000;
    for (let d of t.sp > 60 ? [0, 1.2, 2.4, 3.6, 5] : [0, 5]) {
      l = Math.max(l, this.w.surfaceAt(t.p.x + a * d, t.p.z + o * d));
    }
    l += t.r * 2.65 + 20;
    let c = Math.max(1, t.sp / 45);
    let h = l + t.alt + Math.sin(shared.uT.value * 0.35 + t.ph) * 14;
    t.v.set(a, clamp((h - t.p.y) * 0.39 * Math.min(c, 2), -9 * c, 14.5 * c), o);
    t.p.addScaledVector(t.v, e);
  }
  setBalloons(t, e = 0, i = 0, n = null) {
    this.list.length = 0;
    this.home = n;
    if (n) {
      t *= 0.42;
      e *= 0.42;
      i *= 0.42;
    }
    this.air.length = 0;
    let r = n ? TOWN_SPOTS.filter((a) => Math.hypot(a[0] - n.x, a[1] - n.z) < 12500) : TOWN_SPOTS;
    for (let a = 0; a < t; a++) {
      let o = a % 9 === 4 ? 'gold' : a % 11 === 7 ? 'heavy' : 'std';
      let l = o === 'gold' ? [16105514, 16773296] : o === 'heavy' ? [3817544, 14698543] : pick(BALLOON_PAINTS);
      let c = {
        air: true,
        kind: o,
        name: TARGET_KINDS[o].name,
        r: TARGET_KINDS[o].r,
        pts: TARGET_KINDS[o].pts,
        p: vec(0, 0, 0),
        v: vec(0, 0, 0),
        c1: l[0],
        c2: l[1],
        sc: 1,
      };
      this.place(c, r.length && a < t * 0.42 ? r[((a / 4) | 0) % r.length] : null);
      this.air.push(c);
    }
    for (let a = 0; a < e; a++) {
      let o = a % 8 === 5 ? 'gold' : 'std';
      let l = o === 'gold' ? [16105514, 16773296] : pick(BALLOON_PAINTS);
      let c = {
        air: true,
        low: true,
        kind: o,
        name: TARGET_KINDS[o].name,
        r: TARGET_KINDS[o].r,
        pts: TARGET_KINDS[o].pts,
        p: vec(0, 0, 0),
        v: vec(0, 0, 0),
        c1: l[0],
        c2: l[1],
      };
      this.placeLow(c);
      this.air.push(c);
    }
    for (let a = 0; a < i; a++) {
      let o = TARGET_KINDS.rainbow;
      let l = {
        air: true,
        kind: 'rainbow',
        name: o.name,
        r: o.r,
        pts: o.pts,
        p: vec(0, 0, 0),
        v: vec(0, 0, 0),
        c1: RAINBOW,
        c2: null,
      };
      this.placeDrift(l, a);
      this.air.push(l);
    }
  }
  buildGround() {
    let t = (x, y, f, b, v, M, g) => tint(new THREE.BoxGeometry(x, y, f).translate(b, v, M), g);
    let e = (x, y, f, b, v, M) => tint(new THREE.CylinderGeometry(x, x, y, 14).rotateZ(Math.PI / 2).translate(f, b, v), M);
    let i = (x, y = 1.25, f = 0.55) => x.flatMap((b) => [e(f, 0.4, y, f, b, 1315860), e(f, 0.4, -y, f, b, 1315860)]);
    let n = {
      truck: merge([
        t(2.5, 0.4, 7.4, 0, 1, 0, 2763814),
        t(2.4, 1.7, 1.9, 0, 2, -2.7, 7170632),
        t(2.2, 0.7, 0.08, 0, 2.35, -3.67, 1054234),
        t(2.6, 1.9, 4.8, 0, 2.3, 0.95, 8091216),
        ...i([-2.6, 1.2, 2.6]),
      ]),
      tank: merge([
        t(3.4, 0.9, 7.2, 0, 1.15, 0, 6972741),
        t(3, 0.5, 6, 0, 1.75, 0.3, 7499083),
        t(0.75, 1.1, 7.4, 1.6, 0.65, 0, 2303007),
        t(0.75, 1.1, 7.4, -1.6, 0.65, 0, 2303007),
        t(2.6, 0.95, 3.6, 0, 2.4, 0.3, 6775359),
        tint(new THREE.CylinderGeometry(0.12, 0.15, 5.2, 10).rotateX(Math.PI / 2).translate(0, 2.5, -4), 4868147),
        t(2.62, 0.1, 1.4, 0, 2.9, 0.4, 14173231),
      ]),
      sam: merge([
        t(2.8, 0.6, 7.6, 0, 1.1, 0, 3355948),
        t(2.6, 1.6, 1.8, 0, 2.1, -2.8, 6053702),
        t(2.3, 0.6, 0.08, 0, 2.4, -3.72, 1054234),
        ...i([-2.7, 0.6, 2.5]),
        ...[-0.75, 0, 0.75].map((x) =>
          tint(new THREE.CylinderGeometry(0.3, 0.3, 4.4, 12).rotateX(Math.PI / 2 - 0.55).translate(x, 3.1, 1.3), 9277308),
        ),
        t(1.6, 0.9, 0.15, 0, 4.2, -2.3, 7830374),
      ]),
      barge: merge([
        t(8, 1.6, 19, 0, 0.5, 0, 5910311),
        t(7.4, 0.3, 18.4, 0, 1.4, 0, 9211791),
        t(3.4, 3, 3, 0, 3, 6.6, 14146006),
        t(3.2, 0.8, 0.1, 0, 3.7, 5.05, 1054234),
        t(2.4, 2.4, 5.6, -2, 2.7, -4, 12731695),
        t(2.4, 2.4, 5.6, 2, 2.7, -4, 3104655),
        t(2.4, 2.4, 5.6, 0, 5.1, -4, 12165690),
      ]),
    };
    let r = 4014646;
    let a = 2830119;
    let o = 14168604;
    let l = [-2.7, -1, 0.9, 2.6];
    let c = {
      etruck: [
        t(2.5, 0.4, 7.8, 0, 1, 0, 1776921),
        t(2.45, 1.5, 1.9, 0, 1.95, -2.9, r),
        t(2.2, 0.65, 0.08, 0, 2.3, -3.87, 659218),
        t(2.5, 0.5, 0.3, 0, 1.2, -3.95, a),
        t(2.6, 1.7, 5, 0, 2.2, 1.2, 4868920),
        t(2.2, 0.35, 4.9, 0, 3.15, 1.2, 5263680),
        t(1.5, 0.06, 2.6, 0, 3.35, 1.2, o),
        ...i([-2.8, 1.3, 2.7]),
      ],
      eapc: [
        t(2.7, 0.9, 7, 0, 1.25, 0.1, r),
        t(2.3, 0.7, 5.6, 0, 1.95, 0.5, r),
        t(2.5, 0.5, 1.6, 0, 1.6, -3.3, a),
        t(1.4, 0.55, 1.6, 0, 2.55, 0.2, a),
        tint(new THREE.CylinderGeometry(0.07, 0.08, 2.6, 8).rotateX(Math.PI / 2).translate(0, 2.6, -1.8), 1447957),
        t(1.5, 0.06, 1.7, 0, 2.34, 2.3, o),
        ...i(l, 1.3, 0.58),
      ],
      etank: [
        t(3.5, 0.8, 7.4, 0, 1.15, 0, r),
        t(3, 0.4, 5.6, 0, 1.7, 0.5, r),
        t(0.75, 1.1, 7.6, 1.6, 0.65, 0, 1645079),
        t(0.75, 1.1, 7.6, -1.6, 0.65, 0, 1645079),
        t(2.7, 0.85, 3.7, 0, 2.3, 0.4, a),
        tint(new THREE.CylinderGeometry(0.13, 0.16, 5.4, 10).rotateX(Math.PI / 2).translate(0, 2.4, -4), 1908507),
        t(1.7, 0.06, 1.8, 0, 2.76, 0.9, o),
      ],
    };
    {
      let x = merge(CAR_MODELS.semi());
      let y = x.attributes.color;
      let f = x.attributes.uv;
      let b = y.count;
      for (let v = 0; v < b; v++) {
        let M = f.getX(v);
        if (M > 0.5 && M < 1.5) {
          y.setXYZ(v, 0.04, 0.046, 0.032);
        } else {
          if (M > 4.5) {
            y.setXYZ(v, 0.075, 0.078, 0.052);
          }
        }
      }
      x.scale(0.86, 0.86, 0.86);
      x.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(b * 2), 2));
      c.esemi = [x, t(1.5, 0.06, 4.2, 0, 3.56, 2.4, o)];
    }
    this.gm = {};
    let h = [];
    for (let x of FIELD_SPOTS) {
      h.push(['truck', ...x], ['truck', ...x], ['tank', ...x], ['tank', ...x], ['sam', ...x], ['truck', ...x]);
    }
    for (let x of WATER_SPOTS) {
      h.push(['barge', ...x]);
    }
    let d = new THREE.ShaderMaterial({
      uniforms: shared,
      vertexColors: true,
      vertexShader: `${PULL_GLSL} attribute float burnt; varying vec3 vR,vC; varying vec3 vN; void main(){ vec4 p=instanceMatrix*vec4(position,1.); vN=mat3(instanceMatrix)*normal; vC=mix(color,vec3(.018,.016,.015),burnt); vR=p.xyz-cameraPosition; vec4 q=viewMatrix*p; q.xyz*=1.-pull(length(vR))-.0007; gl_Position=projectionMatrix*q; }`,
      fragmentShader: `${LAND_GLSL} varying vec3 vR,vC,vN; void main(){ vec3 N=normalize(vN); vec3 wp=vR+cameraPosition; vec3 c=vC*(ambient(N)+uSunC*max(dot(N,uSun),0.)*groundShade(wp,N)+blastLight(wp,N)); gl_FragColor=vec4(applyHaze(c,vR,cameraPosition.y),1.); }`,
    });
    let u = (x, y) => {
      y.setAttribute('burnt', new THREE.InstancedBufferAttribute(new Float32Array(BALLOON_LOW), 1));
      let f = (this.gm[x] = new THREE.InstancedMesh(y, d, BALLOON_LOW));
      f.count = 0;
      f.frustumCulled = false;
      this.scene.add(f);
    };
    for (let x in n) {
      u(x, n[x]);
    }
    let m = (x, y) => t(x, 0.02, y, -0.7, 0.1, -0.7, 197379);
    c.etruck.push(m(3.6, 8.8));
    c.eapc.push(m(3.7, 8));
    c.etank.push(m(4.4, 8.6));
    for (let x in c) {
      u(x, merge(c[x]).scale(1.3, 1.3, 1.3));
    }
    this.buildRoads(this.w.roads);
    h.forEach((x, y) => {
      let [f, b, v] = x;
      let M = y * 2.4;
      let g = f === 'barge' ? 0 : 34 + (y % 5) * 17;
      this.gnd.push({
        air: false,
        kind: f,
        name: TARGET_KINDS[f].name,
        r: TARGET_KINDS[f].r,
        pts: TARGET_KINDS[f].pts,
        hp: TARGET_KINDS[f].hp,
        alive: true,
        p: vec(b + Math.cos(M) * g, 0, v + Math.sin(M) * g),
        v: vec(0, 0, 0),
        c: [b, v],
        R: g,
        a: M,
        ws: f === 'truck' ? 0.07 * (y & 1 ? 1 : -1) : f === 'barge' ? 0.02 : 0,
        h: rand(6.28),
        cool: rand(3, 9),
        smoke: 0,
      });
    });
  }
  buildRoads(t) {
    let e = (i) => {
      let n = [];
      let r = [0];
      for (let a = 0; a < i.length; a += 2) {
        n.push([i[a] / 2, i[a + 1] / 2]);
      }
      for (let a = 1; a < n.length; a++) {
        r.push(r[a - 1] + Math.hypot(n[a][0] - n[a - 1][0], n[a][1] - n[a - 1][1]));
      }
      return {
        p: n,
        c: r,
        L: r[r.length - 1],
      };
    };
    this.inter = this.w.hwy.main;
    this.edges = t.e.map((i) => ({
      a: i[0],
      b: i[1],
      ...e(i.slice(2)),
    }));
    this.at = Array.from(
      {
        length: t.n,
      },
      () => [],
    );
    for (let i of this.edges) {
      this.at[i.a].push([i, 1]);
      this.at[i.b].push([i, -1]);
    }
  }
  setRoad(t) {
    this.list.length = 0;
    this.road.length = 0;
    let e = Math.round((t * 0.4) / 3) * 3;
    let i = null;
    for (let n = 0; n < SPLASH_MAX; n++) {
      let r = ['etank', 'eapc', 'etruck'][n % 3];
      let a = TARGET_KINDS[r];
      let o = {
        air: false,
        road: true,
        field: true,
        kind: r,
        name: a.name,
        r: a.r,
        pts: a.pts,
        p: vec(0, 0, 0),
        v: vec(0, 0, 0),
        h: 0,
        smoke: 0,
        fi: -1,
      };
      this.placeField(o);
      this.road.push(o);
    }
    for (let n = 0; n < t; n++) {
      let r = n < e;
      let a = r ? ['eapc', 'etruck', 'esemi'][n % 3] : ['etruck', 'eapc', 'etank', 'etruck', 'eapc'][n % 5];
      let o = TARGET_KINDS[a];
      let l = {
        air: false,
        road: true,
        kind: a,
        name: o.name,
        r: o.r,
        pts: o.pts,
        hw: r,
        len: a === 'esemi' ? 23 : 11,
        p: vec(0, 0, 0),
        v: vec(0, 0, 0),
        h: 0,
        smoke: 0,
      };
      this.placeRoad(l, r && n % 3 ? i : null, n % 3);
      if (r && n % 3 === 0) {
        i = l;
      }
      this.road.push(l);
    }
  }
  placeRoad(t, e, i = 0) {
    let n = this.jp || vec(0, 0, 0);
    let r = 0;
    do {
      if (t.hw) {
        t.path = e ? e.path : pick(this.inter);
        t.dir = 1;
        t.s = e ? Math.max(5, e.s - i * 56) : rand(200, t.path.L - 60);
        t.v0 = t.sp = e ? e.v0 : rand(25, 30);
        t.i = e ? e.i : 0;
        if (!e) {
          let o = 0;
          for (; o < t.path.n - 2 && t.path.s[o + 1] < t.s;) {
            o++;
          }
          t.i = o;
        }
        let a = Math.max(1, Math.round(t.path.w[t.i] / LANE));
        t.lane = e ? e.lane : Math.max(0, a - 1 - ((Math.random() * 2) | 0));
        t.off = (t.lane + 0.5) * LANE;
        t.yaw = 0;
        t.fear = 0;
      } else {
        let a = Math.random() * this.edges.reduce((l, c) => l + c.L, 0);
        let o;
        for (o of this.edges) {
          if ((a -= o.L) < 0) {
            break;
          }
        }
        t.path = o;
        t.dir = Math.random() < 0.5 ? 1 : -1;
        t.s = Math.random() * o.L;
        t.sp = t.kind === 'etank' ? rand(9, 12) : rand(13, 18);
        t.lane = 2.7;
      }
      if (t.hw) {
        this.traffic.lay(t);
        this.sx = t.p.x;
        this.sz = t.p.z;
      } else {
        this.spot(t);
        t.h = Math.atan2(-this.tx, -this.tz);
      }
    } while (
      !e &&
      (Math.hypot(this.sx - n.x, this.sz - n.z) < 1300 ||
        (t.hw &&
          (!this.traffic.free(t.path, t.s, t.off, 70) ||
            this.road.some(
              (a) => a !== t && a.hw && a.alive && a.path === t.path && a.lane === t.lane && Math.abs(a.s - t.s + 56) < 150,
            )))) &&
      ++r < 14
    );
    t.p.x = this.sx;
    t.p.z = this.sz;
    t.v.set(0, 0, 0);
    t.hp = TARGET_KINDS[t.kind].hp;
    t.alive = true;
    t.fresh = true;
  }
  headlights() {
    if (!(shared.uNight.value > 0)) {
      if (this.hl) {
        this.hl.visible = false;
      }
      return;
    }
    if (!this.hl) {
      let l = new THREE.BufferGeometry();
      let c = 900;
      for (let [h, d] of [
        ['position', 3],
        ['c', 4],
        ['d', 3],
      ]) {
        l.setAttribute(h, new THREE.BufferAttribute(new Float32Array(c * d), d));
      }
      this.hl = new THREE.Points(l, lampMaterial(true));
      this.hl.frustumCulled = false;
      this.hl.renderOrder = 4;
      this.scene.add(this.hl);
    }
    this.hl.visible = true;
    let { position: e, c: i, d: n } = this.hl.geometry.attributes;
    let r = 0;
    let a = (l, c, h, d, u, m, x, y, f) => {
      let b = Math.sin(l.h);
      let v = Math.cos(l.h);
      e.setXYZ(r, l.p.x - b * c + v * h, l.p.y + d, l.p.z - v * c - b * h);
      i.setXYZW(r, u, m, x, y);
      n.setXYZ(r++, -b * f, 0, -v * f);
    };
    let o = (l, c, h, d) => {
      a(l, c, h, d, 1, 0.95, 0.82, 0.95, 1);
      a(l, c, -h, d, 1, 0.95, 0.82, 0.95, 1);
      let u = l.brake ? 1.25 : 0.7;
      a(l, -c + 0.1, h, d + 0.1, 1, 0.06, 0.03, u, -1);
      a(l, -c + 0.1, -h, d + 0.1, 1, 0.06, 0.03, u, -1);
      a(l, c + 12, 0, 1.4, 0.16, 0.15, 0.125, 5.5, 0);
    };
    for (let l of this.road) {
      if (l.alive && r < 890 && l.seen) {
        o(l, l.kind === 'esemi' ? 11.2 : 5.4, 1.2, 1.6);
      }
    }
    for (let l of this.traffic.cars) {
      if (l.alive && !l.out && r < 890) {
        o(l, l.len * 0.53, 0.72, 0.85);
      }
    }
    e.needsUpdate = i.needsUpdate = n.needsUpdate = true;
    this.hl.geometry.setDrawRange(0, r);
  }
  placeField(t) {
    let e = this.jp || vec(0, 0, 0);
    let i = new Set(this.road.filter((a) => a.field && a !== t).map((a) => a.fi));
    let n;
    let r = 0;
    do {
      n = (Math.random() * OPEN_SPOTS.length) | 0;
    } while ((i.has(n) || n === t.fi || (r < 40 && Math.hypot(OPEN_SPOTS[n][0] - e.x, OPEN_SPOTS[n][1] - e.z) < 1300)) && ++r < 80);
    t.fi = n;
    t.a = rand(6.28);
    t.tw = rand(6.28);
    t.R = rand(38, 56);
    t.sp = (t.kind === 'etank' ? rand(4.5, 6) : rand(6, 8.5)) * (Math.random() < 0.5 ? 1 : -1);
    this.roam(t, 0);
    t.v.set(0, 0, 0);
    t.hp = TARGET_KINDS[t.kind].hp;
    t.alive = true;
  }
  roam(t, e) {
    let [i, n] = OPEN_SPOTS[t.fi];
    let r = 0.62;
    let a = Math.cos(t.tw);
    let o = Math.sin(t.tw);
    let l = -Math.sin(t.a) * t.R;
    let c = Math.cos(t.a) * t.R * r;
    let h = Math.hypot(l, c);
    let d = t.sp / h;
    t.a += d * e;
    let u = Math.cos(t.a) * t.R;
    let m = Math.sin(t.a) * t.R * r;
    t.p.x = i + u * a - m * o;
    t.p.z = n + u * o + m * a;
    t.v.set((l * a - c * o) * d, 0, (l * o + c * a) * d);
    t.h = Math.atan2(-t.v.x, -t.v.z);
  }
  spot(t) {
    let { p: e, c: i, L: n } = t.path;
    let r = clamp(t.dir > 0 ? t.s : n - t.s, 0, n);
    let a = 0;
    let o = i.length - 1;
    for (; o - a > 1;) {
      let h = (a + o) >> 1;
      if (i[h] <= r) {
        a = h;
      } else {
        o = h;
      }
    }
    let l = i[o] - i[a] || 1;
    let c = (r - i[a]) / l;
    this.sx = mix(e[a][0], e[o][0], c);
    this.sz = mix(e[a][1], e[o][1], c);
    this.tx = ((e[o][0] - e[a][0]) / l) * t.dir;
    this.tz = ((e[o][1] - e[a][1]) / l) * t.dir;
  }
  turn(t) {
    t.s -= t.path.L;
    let e = t.dir > 0 ? t.path.b : t.path.a;
    let i = this.at[e];
    let n = -Math.sin(t.h);
    let r = -Math.cos(t.h);
    let a = null;
    let o = -9;
    for (let [l, c] of i) {
      if (l === t.path && i.length > 1) {
        continue;
      }
      let h = l.p;
      let d = c > 0 ? [h[0], h[1]] : [h[h.length - 1], h[h.length - 2]];
      let u = Math.hypot(d[1][0] - d[0][0], d[1][1] - d[0][1]) || 1;
      let m = ((d[1][0] - d[0][0]) * n + (d[1][1] - d[0][1]) * r) / u + rand(0, 1.3);
      if (m > o) {
        o = m;
        a = [l, c];
      }
    }
    t.path = a[0];
    t.dir = a[1];
  }
  drive(t, e) {
    if (t.hw) {
      t.s += t.sp * e;
      if (t.s > t.path.L - 30) {
        t.path = this.inter[(this.inter.indexOf(t.path) + 1) % this.inter.length];
        t.s = 40;
        t.i = 0;
      }
      if (!this.traffic.flow?.includes(t)) {
        t.sp = t.v0;
        t.yaw = 0;
      }
      this.traffic.lay(t);
      return;
    }
    this.spot(t);
    let i = Math.atan2(-this.tx, -this.tz) - t.h;
    i = Math.atan2(Math.sin(i), Math.cos(i));
    if (t.fresh) {
      t.h += i;
      i = 0;
    }
    t.h += clamp(i * 3.2 * e, -Math.abs(i), Math.abs(i));
    t.s += t.sp * (1 - 0.62 * Math.min(1, Math.abs(i))) * e;
    let n = 0;
    for (; t.s > t.path.L && n++ < 4;) {
      this.turn(t);
    }
    this.spot(t);
    let r = t.p.x;
    let a = t.p.z;
    t.p.x = this.sx + Math.cos(t.h) * t.lane;
    t.p.z = this.sz - Math.sin(t.h) * t.lane;
    if (e > 0 && !t.fresh) {
      let o = Math.min(1, e * 6);
      t.v.x += ((t.p.x - r) / e - t.v.x) * o;
      t.v.z += ((t.p.z - a) / e - t.v.z) * o;
    }
    t.fresh = false;
  }
  burn(t, e) {
    if (!(t.smoke <= 0)) {
      t.smoke -= e;
      if (Math.random() < e * 9) {
        this.fx.puff(
          t.p.clone().add(vec(0, 3, 0)),
          vec(rand(1, 4), rand(7, 12), rand(-2, 2)),
          rand(4, 7),
          2.5,
          rand(11, 18),
          2367775,
          0.65,
          0.2,
          -0.4,
        );
        if (t.smoke > 14) {
          this.fx.fire(t.p.clone().add(vec(rand(-1, 1), 2, rand(-1, 1))), vec(0, 6, 0), 0.8, 2.4, 4.6, 0.9);
        }
      }
    }
  }
  all() {
    return this.list;
  }
  damage(t, e, i) {
    return t.alive
      ? t.civ
        ? this.traffic.damage(t, e)
          ? (this.onkill?.(t, i), true)
          : false
        : ((t.hp -= e),
          t.hp > 0
            ? false
            : ((t.alive = false),
              (t.dead = shared.uT.value),
              t.air
                ? (this.fx.pop(t.p, t.r, t.c1, t.c2, t.v, t.kind === 'heavy' || i !== 'gun'), (t.back = rand(14, 26)))
                : (this.fx.boom(t.p.clone().add(vec(0, 2, 0)), 1.7, false),
                  (t.back = t.road ? rand(28, 40) : 45),
                  (t.smoke = 26),
                  this.traffic.scare(t.p, 170)),
              this.onkill?.(t, i),
              true))
      : false;
  }
  blast(t, e, i, n) {
    let r = 0;
    this.traffic.scare(t, e * 1.5 + 130);
    for (let a of this.hit) {
      let o = Math.max(0, a.p.distanceTo(t) - a.r);
      if (o < e) {
        this.damage(a, i * (1 - (o / e) ** 2 * 0.75), n);
        r++;
      }
    }
    return r;
  }
  splash(t, e, i, n) {
    let r = 0;
    this.traffic.scare(t, 45);
    for (let a of this.hit) {
      if (a === n || !a.alive) {
        continue;
      }
      let o = e + a.r;
      let l = a.p.x - t.x;
      let c = a.p.z - t.z;
      if (Math.abs(l) > o || Math.abs(c) > o) {
        continue;
      }
      let h = Math.max(0, Math.hypot(l, a.p.y + (a.air ? 0 : 1.5) - t.y, c) - a.r);
      if (h < e) {
        this.damage(a, i * (1 - (h / e) * 0.7), 'gun');
        r++;
      }
    }
    return r;
  }
  update(t, e, i) {
    this.jp = e.p;
    let n = shared.uT.value;
    let r = e.p;
    let a = (this.tick = (this.tick + 1) & 7);
    let o = 0;
    let l = 0;
    let c = (this.q ||= new THREE.Quaternion());
    let h = (this.m ||= new THREE.Matrix4());
    let d = (this.up ||= vec(0, 1, 0));
    let u = (this.one ||= vec(1, 1, 1));
    let m = (this.col ||= new THREE.Color());
    let x = (g) => (Math.abs(g.x - r.x) < SPREAD_NEAR && Math.abs(g.z - r.z) < SPREAD_NEAR ? 1 : (l++ & 7) === a ? 8 : 0);
    let y = (g, E) => Math.abs(g.x - r.x) < E && Math.abs(g.z - r.z) < E;
    this.list.length = 0;
    for (let g of this.air) {
      if (!g.alive) {
        if (n - g.dead > g.back) {
          if (g.kind === 'rainbow') {
            this.placeDrift(g);
          } else {
            if (g.low) {
              this.placeLow(g);
            } else {
              this.place(g);
            }
          }
        }
        continue;
      }
      let E = t * x(g.p);
      this.list.push(g);
      if (g.kind === 'rainbow') {
        if (E > 0) {
          this.drift(g, E);
        }
        if (!y(g.p, SPREAD_FAR)) {
          continue;
        }
        let T = g.r * Math.min(1, 0.2 + (n - g.born) * 1.2);
        this.A.setXYZW(o, g.p.x, g.p.y, g.p.z, T);
        this.B.setXYZW(o, 1, 1, 1, g.ph + n * 0.16);
        this.C.setXYZ(o++, 2, 0, 0);
        continue;
      }
      if (E > 0) {
        let T = g.ph + n * g.ws;
        let S = g.p.x;
        let w = g.p.y;
        let p = g.p.z;
        g.p.set(g.o.x + Math.cos(T) * g.dr, g.o.y + Math.sin(n * 0.5 + g.ph) * 3.5, g.o.z + Math.sin(T) * g.dr);
        g.v.set((g.p.x - S) / E, (g.p.y - w) / E, (g.p.z - p) / E);
        if (g.v.lengthSq() > 2500) {
          g.v.set(0, 0, 0);
        }
      }
      if (!y(g.p, SPREAD_FAR)) {
        continue;
      }
      let _ = g.r * Math.min(1, 0.2 + (n - g.born) * 1.2);
      this.A.setXYZW(o, g.p.x, g.p.y, g.p.z, _);
      m.setHex(g.c1, THREE.LinearSRGBColorSpace);
      this.B.setXYZW(o, m.r, m.g, m.b, g.ph + n * 0.05);
      m.setHex(g.c2, THREE.LinearSRGBColorSpace);
      this.C.setXYZ(o, m.r, m.g, m.b);
      o++;
    }
    this.bg.instanceCount = o;
    this.A.needsUpdate = this.B.needsUpdate = this.C.needsUpdate = true;
    for (let g in this.gm) {
      this.gm[g].count = 0;
    }
    let f = (g) => {
      let E = this.gm[g.kind];
      let _ = E.count;
      if (!(_ >= BALLOON_LOW)) {
        E.setMatrixAt(_, h);
        E.geometry.attributes.burnt.setX(_, g.alive ? 0 : 1);
        E.count = _ + 1;
      }
    };
    for (let g of this.gnd) {
      if (!g.alive) {
        this.burn(g, t);
        if (n - g.dead > g.back) {
          g.alive = true;
          g.hp = TARGET_KINDS[g.kind].hp;
        }
      }
      let E = t * x(g.p);
      if (g.alive && g.ws && E > 0) {
        g.a += g.ws * E;
        let _ = g.R || 55;
        let T = g.c[0] + Math.cos(g.a) * _;
        let S = g.c[1] + Math.sin(g.a) * _;
        g.v.set(-Math.sin(g.a) * _ * g.ws, 0, Math.cos(g.a) * _ * g.ws);
        g.p.x = T;
        g.p.z = S;
        g.h = Math.atan2(-g.v.x, -g.v.z);
        g.set = 0;
      }
      if (!g.set) {
        g.p.y = this.w.heightAt(g.p.x, g.p.z);
        g.set = 1;
      }
      if (y(g.p, RESPAWN_REACH)) {
        h.compose(g.p, c.setFromAxisAngle(d, g.h), u);
        f(g);
      }
      if (g.alive) {
        this.list.push(g);
      }
      if (g.alive && g.kind === 'sam' && this.sams && i) {
        let _ = g.p.distanceTo(e.p);
        if (_ < 3600 && _ > 350 && e.agl > 30 && !e.ground) {
          g.cool -= t;
          g.track = Math.min(1, (g.track || 0) + t / 2.6);
          if (g.track >= 1 && g.cool <= 0) {
            g.cool = rand(9, 15);
            g.track = 0;
            this.onsam?.(g);
          }
        } else {
          g.track = Math.max(0, (g.track || 0) - t);
        }
      }
    }
    let b = (this.tilt ||= new THREE.Quaternion());
    let v = (this.ax ||= vec(1, 0, 0));
    this.traffic.update(
      t,
      e,
      (this.hwv =
        this.hwv?.at === this.road.length
          ? this.hwv
          : Object.assign(
              this.road.filter((g) => g.hw),
              {
                at: this.road.length,
              },
            )),
    );
    for (let g of this.road) {
      let E = t * x(g.p);
      if (g.alive) {
        if (E > 0) {
          if (g.field) {
            this.roam(g, E);
          } else {
            this.drive(g, E);
          }
        }
        this.list.push(g);
      } else {
        this.burn(g, t);
        if (n - g.dead > g.back) {
          if (g.field) {
            this.placeField(g);
          } else {
            this.placeRoad(g);
          }
        }
      }
      g.seen = y(g.p, RESPAWN_REACH);
      if (g.hw) {
        if (g.seen) {
          h.compose(g.p, c.setFromAxisAngle(d, g.h).multiply(b.setFromAxisAngle(v, g.slope || 0)), u);
          f(g);
        }
        continue;
      }
      if (!g.seen) {
        if (E > 0) {
          g.p.y = this.w.heightAt(g.p.x, g.p.z) + 0.12;
        }
        continue;
      }
      let _ = g.field ? (C, A) => this.w.heightAt(C, A) + 0.12 : (C, A) => this.w.hwy.street(C, A) ?? this.w.heightAt(C, A) + 0.12;
      let T = -Math.sin(g.h) * 4;
      let S = -Math.cos(g.h) * 4;
      let w = _(g.p.x + T, g.p.z + S);
      let p = _(g.p.x - T, g.p.z - S);
      g.p.y = Math.max((w + p) / 2, _(g.p.x, g.p.z));
      h.compose(g.p, c.setFromAxisAngle(d, g.h).multiply(b.setFromAxisAngle(v, Math.atan2(w - p, 8))), u);
      f(g);
    }
    for (let g in this.gm) {
      let E = this.gm[g];
      E.instanceMatrix.needsUpdate = E.geometry.attributes.burnt.needsUpdate = true;
    }
    this.headlights();
    let M = this.hit;
    M.length = 0;
    for (let g of this.list) {
      M.push(g);
    }
    for (let g of this.traffic.cars) {
      if (g.alive && !g.out) {
        M.push(g);
      }
    }
  }
}
