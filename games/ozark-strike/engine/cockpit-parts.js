// Parts every cockpit is made of: screens, switches, frames.

import { FONT } from './font.js';
import { boxAt } from './jets.js';
import { LAND_GLSL, hash, shared } from './light.js';
import { DEG, clamp, mix, vec } from './maths.js';
import { GLASS_BLEND, makeSolid, merge, tint } from './mesh.js';
import { strap } from './pilot.js';
import { THREE } from './three.js';

export const unusedA = vec(1, 0, 0);
export const unusedB = Math.PI / 180;
export const panelFont = (s) => `600 ${s}px ${FONT}`;
export const placed = (s, t, e, i = 0, n = 0) =>
  new THREE.Matrix4().compose(vec(s, t, e), new THREE.Quaternion().setFromEuler(new THREE.Euler(i, 0, n)), vec(1, 1, 1));
export function canopyGlass(s) {
  s.onBeforeCompile = (t) => {
    t.uniforms.uNoise = shared.uNoise;
    t.vertexShader = t.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vCp,vCn;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vCp=position;vCn=normal;`,
      );
    t.fragmentShader = t.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uNoise; varying vec3 vCp,vCn; vec2 cq; float cg;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 an=abs(vCn); cq=an.z>an.x&&an.z>an.y?vCp.xy:an.y>an.x?vCp.xz:vCp.zy; float n1=texture2D(uNoise,cq*1.9).r; cg=texture2D(uNoise,cq*46.).g; float n2=texture2D(uNoise,cq*11.).g;
        diffuseColor.rgb*=(.82+.32*n1)*(.86+.28*cg)*(.93+.14*n2); float sc=smoothstep(.72,.90,texture2D(uNoise,cq*vec2(3.7,41.)).g)*smoothstep(.45,.8,n1); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.21,.21),sc*.18);
        diffuseColor.rgb*=mix(.26,1.,smoothstep(-.88,-.34,vCp.y));`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor=clamp(roughnessFactor+(n2-.5)*.45-sc*.25,.22,1.);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
normal=normalize(normal+vec3(texture2D(uNoise,cq*33.).ba-.5,0.)*.34);`,
      );
  };
  return s;
}
export let smudges;
export function smudgePicture() {
  if (smudges) {
    return smudges;
  }
  let s = 1024;
  let t = new OffscreenCanvas(1, 1);
  t.width = t.height = s;
  let e = t.getContext('2d');
  e.fillStyle = '#000';
  e.fillRect(0, 0, s, s);
  e.globalCompositeOperation = 'lighter';
  e.lineCap = 'round';
  let i = 0;
  let n = () => hash(++i * 0.73, 17.3);
  let r = (a, o, l, c, h, d, u = 0) => {
    let m = d * 255;
    let x = Math.cos(2 * l) * 0.5 + 0.5;
    let y = Math.sin(2 * l) * 0.5 + 0.5;
    e.strokeStyle = `rgb(${m | 0},${(m * x) | 0},${(m * y) | 0})`;
    e.lineWidth = h;
    let f = (Math.cos(l) * c) / 2;
    let b = (Math.sin(l) * c) / 2;
    for (let v of [0, s, -s]) {
      for (let M of [0, s, -s]) {
        if (!(Math.abs(a + v - s / 2) > s / 2 + c || Math.abs(o + M - s / 2) > s / 2 + c)) {
          e.beginPath();
          e.moveTo(a + v - f, o + M - b);
          e.quadraticCurveTo(a + v - b * u, o + M + f * u, a + v + f, o + M + b);
          e.stroke();
        }
      }
    }
  };
  for (let a = 0; a < 190; a++) {
    r(n() * s, n() * s, n() * Math.PI, 60 + n() ** 2 * 420, 0.55 + n() * 0.35, 0.1 + n() * 0.2, (n() - 0.5) * 0.5);
  }
  for (let a = 0; a < 26; a++) {
    let o = n() * s;
    let l = n() * s;
    let c = n() * Math.PI;
    let h = 5 + n() * 9;
    for (let d = 0; d < h; d++) {
      r(o + (n() - 0.5) * 60, l + (n() - 0.5) * 60, c + (n() - 0.5) * 0.1, 40 + n() * 130, 0.5, 0.08 + n() * 0.12, 0.15);
    }
  }
  for (let a = 0; a < 150; a++) {
    r(n() * s, n() * s, n() * Math.PI, 3 + n() ** 2 * 22, 0.8 + n() * 1, 0.3 + n() * 0.6);
  }
  for (let a = 0; a < 520; a++) {
    r(n() * s, n() * s, n() * Math.PI, 0.4 + n() * 1.4, 0.7 + n() ** 3 * 1.8, 0.16 + n() * 0.6);
  }
  smudges = new THREE.CanvasTexture(t);
  smudges.wrapS = smudges.wrapT = THREE.RepeatWrapping;
  smudges.anisotropy = 4;
  smudges.colorSpace = THREE.NoColorSpace;
  return smudges;
}
export function canopyShine(s = new THREE.Vector4(0, 0, 9, 0.8)) {
  let t = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 32).scale(0.8, 0.88, 1.8).translate(0, -0.24, -0.2),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      ...GLASS_BLEND,
      uniforms: {
        ...shared,
        uJ: {
          value: new THREE.Matrix3(),
        },
        uMarks: {
          value: smudgePicture(),
        },
        uRing: {
          value: s,
        },
      },
      vertexShader:
        'varying vec3 vP,vN; void main(){ vP=position; vN=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `${LAND_GLSL} uniform mat3 uJ; uniform sampler2D uMarks; uniform vec4 uRing; varying vec3 vP,vN; void main(){ vec3 V=normalize(vP-cameraPosition),N=normalize(vN); float f=pow(1.-abs(dot(N,V)),3.2); vec3 R=normalize(uJ*reflect(V,N)+vec3(0.,.2,0.)); vec3 c=skyCol(R)*(.010+.17*f);
      vec3 sj=normalize(uSun*uJ); float s=max(dot(V,sj),0.); vec2 q=V.xy/(1.02-V.z),ds=normalize(sj.xy/(1.02-sj.z)-q+1e-4); vec2 d2=vec2(ds.x*ds.x-ds.y*ds.y,2.*ds.x*ds.y);
      vec4 a=texture2D(uMarks,q*2.9),b=texture2D(uMarks,vec2(-q.y,q.x)*1.7+.37); vec2 da=a.gb/max(a.r,.02)*2.-1.,db=-(b.gb/max(b.r,.02)*2.-1.);
      float in0=V.z<0.?smoothstep(uRing.z*1.01,uRing.z*.97,length(V.xy/-V.z*.64-uRing.xy)):0.,k=mix(1.,uRing.w,in0); float ga=smoothstep(.0,1.,-dot(da,d2)),gb=smoothstep(.0,1.,-dot(db,d2)),I=a.r*.95+b.r*.6,G=a.r*ga+b.r*gb*.7;
      vec3 amb=uHaze*.20+uAmb*.05; c+=k*(I*amb+uSunC*(1.-.9*uRain)*(I*(.010+.05*pow(s,4.))+G*(.05*pow(s,3.)+.34*pow(s,12.)+1.2*pow(s,80.))));
      float sm=smoothstep(.42,.8,texture2D(uNoise,vec2(atan(vP.x,-vP.z)*1.3,vP.y)*1.6).r); c+=uSunC*(1.-uRain)*sm*(pow(s,5.)*.022+pow(s,26.)*.07)*smoothstep(.45,.6,s); gl_FragColor=vec4(c,1.); }`,
    }),
  );
  t.renderOrder = -1;
  return t;
}
export function cockpitKit() {
  let s = new THREE.Group();
  let t = [];
  let e = [];
  let i = [];
  let n = (b, v, M) => {
    b = tint(b, v);
    if (M) {
      b.applyMatrix4(M);
    }
    t.push(b);
  };
  let r = (b, v, M, g = 1) => {
    b = tint(b, v);
    let E = b.attributes.color.array;
    for (let _ = 0; _ < E.length; _++) {
      E[_] *= g;
    }
    if (M) {
      b.applyMatrix4(M);
    }
    e.push(b);
  };
  let a = (b, v, M) => {
    let g = new OffscreenCanvas(1, 1);
    g.width = M;
    g.height = Math.round((M * v) / b);
    let E = new THREE.CanvasTexture(g);
    E.colorSpace = THREE.SRGBColorSpace;
    E.anisotropy = 8;
    return {
      c: g,
      g: g.getContext('2d'),
      t: E,
    };
  };
  let o = (b, v, M, g, E, _, T) => {
    let S = a(b, v, _);
    let w = new THREE.Mesh(
      new THREE.PlaneGeometry(b, v),
      new THREE.MeshBasicMaterial({
        map: S.t,
      }),
    );
    w.position.set(M, g, E);
    T.add(w);
    return {
      ...S,
      q: w,
    };
  };
  let l = (b, v, M, g, E, _ = 0.75) => {
    let T = a(b, v, g);
    E(T.g, T.c.width, T.c.height);
    let S = new THREE.Mesh(
      new THREE.PlaneGeometry(b, v),
      new THREE.MeshBasicMaterial({
        map: T.t,
        transparent: true,
        depthWrite: false,
      }),
    );
    S.material.color.setScalar(_);
    i.push([S.material, _]);
    S.applyMatrix4(M);
    s.add(S);
    return S;
  };
  let c = (b, v, M, g, E, _ = t) => {
    let T = v.clone().sub(b);
    let S = T.length();
    let w = new THREE.Quaternion().setFromUnitVectors(vec(0, 1, 0), T.normalize());
    _.push(
      tint(
        new THREE.CylinderGeometry(g, M, S, 16, 3)
          .translate(0, S / 2, 0)
          .applyQuaternion(w)
          .translate(b.x, b.y, b.z),
        E,
      ),
      tint(new THREE.SphereGeometry(g, 14, 10).translate(v.x, v.y, v.z), E),
      tint(new THREE.SphereGeometry(M, 14, 10).translate(b.x, b.y, b.z), E),
    );
  };
  let h = (b, v, M, g, E, _) => {
    let T = new THREE.Mesh(
      new THREE.PlaneGeometry(b, v),
      new THREE.MeshStandardMaterial({
        color: 0,
        roughness: 0.09,
        metalness: 0,
        transparent: true,
        depthWrite: false,
        ...GLASS_BLEND,
        envMapIntensity: 5,
      }),
    );
    T.position.set(M, g, E);
    _.add(T);
  };
  let d = (b, v, M, g = 0) => b.clone().multiply(placed(v, M, g));
  return {
    g: s,
    solid: t,
    glow: e,
    ink: i,
    put: n,
    lit: r,
    canvas: a,
    screen: o,
    decal: l,
    limb: c,
    shine: h,
    at: d,
    button: (b, v, M, g, E, _ = 1711392) => n(boxAt(g, E, 0.009, v, M, 0.0045), _, b),
    toggle: (b, v, M, g = true, E = 13028302) => {
      n(new THREE.CylinderGeometry(0.0085, 0.0095, 0.006, 12).rotateX(Math.PI / 2), 5659487, d(b, v, M, 0.003));
      n(new THREE.CylinderGeometry(0.0048, 0.003, 0.028, 8).translate(0, 0.014, 0).rotateX(g ? 0.95 : 2.2), E, d(b, v, M, 0.005));
    },
    knob: (b, v, M, g = 0.014, E = 0.6) => {
      n(new THREE.CylinderGeometry(g * 0.82, g, 0.016, 16).rotateX(Math.PI / 2), 1184790, d(b, v, M, 0.008));
      r(boxAt(0.0022, g * 0.8, 0.001, 0, g * 0.42, 0.0168), 15791346, d(b, v, M).multiply(placed(0, 0, 0, 0, E)), 0.7);
    },
    led: (b, v, M, g, E = 1.6, _ = 0.0035) => r(new THREE.CylinderGeometry(_, _, 0.004, 10).rotateX(Math.PI / 2), g, d(b, v, M, 0.002), E),
    screw: (b, v, M) => n(new THREE.CylinderGeometry(0.0042, 0.0042, 0.002, 8).rotateX(Math.PI / 2), 9146772, d(b, v, M, 0.001)),
  };
}
export function weaponKeys(s, t, e, i, n, r, a = -0.045) {
  let { canvas: o } = cockpitKit();
  let l = new THREE.Group();
  let c = [];
  l.position.set(i, n, 0);
  l.rotation.z = a;
  l.visible = false;
  s.add(l);
  let h = false;
  let d = false;
  let u = 0;
  let m = (v, M, g = 0, E = 0, _ = 0) => {
    let T = v.attributes.position;
    let S = Math.cos(_);
    let w = Math.sin(_);
    for (let p = 0; p < T.count; p++) {
      let C = T.getX(p);
      let A = T.getY(p);
      let N = g + C * S - A * w;
      let R = E + C * w + A * S;
      let L = Math.max(0, Math.abs(N) - t / 2, Math.abs(R) - e / 2);
      T.setXYZ(p, N, R, r + 0.0022 * ((2 * N) / t) ** 2 * (R < 0 ? 1 : 0.3) + M - L * 0.3);
    }
    v.computeVertexNormals();
    return v;
  };
  let x = new THREE.MeshStandardMaterial({
    roughness: 0.38,
    metalness: 0,
    emissive: 16777215,
    emissiveIntensity: 0,
    side: THREE.DoubleSide,
  });
  let y = (v) => {
    let M = o(t, e, 720);
    let g = M.g;
    let E = M.c.width;
    let _ = M.c.height;
    let T = E * 0.055;
    let S = E - 2 * T;
    g.fillStyle = '#efe9db';
    g.fillRect(0, 0, E, _);
    let w = g.createLinearGradient(0, 0, E, _);
    w.addColorStop(0, 'rgba(150,120,70,.16)');
    w.addColorStop(0.3, 'rgba(150,120,70,0)');
    w.addColorStop(0.75, 'rgba(150,120,70,0)');
    w.addColorStop(1, 'rgba(150,120,70,.22)');
    g.fillStyle = w;
    g.fillRect(0, 0, E, _);
    g.imageSmoothingQuality = 'high';
    g.drawImage(v, T, T, S, S);
    g.strokeStyle = 'rgba(40,30,20,.35)';
    g.lineWidth = 2;
    g.strokeRect(T, T, S, S);
    for (let L = 0; L < 260; L++) {
      let P = hash(L, 3);
      let F = (hash(L, 5) * 4) | 0;
      let I = hash(L, 9) * 7;
      let V = F === 0 ? I : F === 1 ? E - I : P * E;
      let O = F === 2 ? I : F === 3 ? _ - I : P * _;
      g.fillStyle = `rgba(${hash(L, 2) < 0.5 ? '120,100,70' : '255,252,244'},.35)`;
      g.fillRect(V, O, 2 + hash(L, 7) * 5, 2 + hash(L, 8) * 3);
    }
    g.strokeStyle = 'rgba(110,92,64,.55)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(E - 44, _);
    g.lineTo(E, _ - 58);
    g.stroke();
    g.strokeStyle = 'rgba(255,253,246,.8)';
    g.beginPath();
    g.moveTo(E - 47, _);
    g.lineTo(E, _ - 62);
    g.stroke();
    x.map = x.emissiveMap = M.t;
    x.needsUpdate = true;
    let p = o(1, 1, 128);
    p.g.filter = 'blur(9px)';
    p.g.fillStyle = 'rgba(0,0,0,.85)';
    p.g.fillRect(20, 20, 88, 88);
    let C = new THREE.Mesh(
      new THREE.PlaneGeometry(t * 1.42, e * 1.42).translate(0.004, -0.005, r - 0.0011),
      new THREE.MeshBasicMaterial({
        map: p.t,
        transparent: true,
        depthWrite: false,
      }),
    );
    let A = new THREE.Mesh(m(new THREE.PlaneGeometry(t, e, 10, 14), 0), x);
    A.receiveShadow = true;
    l.add(C, A);
    makeSolid(l);
    let N = 0.0165;
    let R = (L, P, F, I, V) => {
      let O = o(I, N, 320);
      let z = O.g;
      let q = O.c.width;
      let X = O.c.height;
      z.beginPath();
      z.moveTo(4, 0);
      for (let it = 0; it <= 9; it++) {
        z.lineTo(q - hash(it, V) * 13, (it / 9) * X);
      }
      for (let it = 9; it >= 0; it--) {
        z.lineTo(hash(it, V + 4) * 13, (it / 9) * X);
      }
      z.closePath();
      z.clip();
      z.fillStyle = 'rgba(222,203,152,.93)';
      z.fillRect(0, 0, q, X);
      for (let it = 0; it < 90; it++) {
        z.fillStyle = `rgba(${it & 1 ? '255,244,212' : '120,98,58'},${0.05 + hash(it, V + 1) * 0.13})`;
        z.fillRect(hash(it, V + 2) * q, 0, 1 + hash(it, V + 3) * 5, X);
      }
      z.fillStyle = 'rgba(90,70,40,.16)';
      z.fillRect(0, 0, q, 3);
      z.fillRect(0, X - 3, q, 3);
      let et = new THREE.Mesh(
        m(new THREE.PlaneGeometry(I, N, 12, 3), 0.0009, L, P, F),
        new THREE.MeshStandardMaterial({
          map: O.t,
          emissiveMap: O.t,
          emissive: 16777215,
          emissiveIntensity: 0,
          transparent: true,
          depthWrite: false,
          roughness: 0.85,
          side: THREE.DoubleSide,
        }),
      );
      et.receiveShadow = true;
      et.renderOrder = 1;
      l.add(et);
      c.push(et.material);
    };
    R(-t / 2 + 0.003, e / 2 - 0.005, 0.74, 0.044, 11);
    R(t / 2 - 0.003, e / 2 - 0.004, -0.66, 0.047, 23);
    R(-t / 2 + 0.001, -e / 2 + 0.026, 0.1, 0.031, 37);
    h = true;
    f(d);
    b(u);
  };
  let f = (v) => {
    d = v;
    l.visible = h && d;
  };
  let b = (v) => {
    u = v;
    x.emissiveIntensity = v;
    for (let M of c) {
      M.emissiveIntensity = v * 0.7;
    }
  };
  return {
    hang: y,
    show: f,
    light: b,
  };
}
export function showArms(s, t, e) {
  if (s.was !== t.cur) {
    let n = s.was && s.keyAt(t.cur, t);
    s.was = t.cur;
    if (n) {
      s.arms.press(n, s.face);
      s.spot = n;
      s.glint = 0;
    }
  }
  let i = s.arms.update(e);
  if (s.arms.tap) {
    s.arms.tap = false;
    s.glint = 1;
    s.tapSound = true;
  }
  s.glint = Math.max(0, (s.glint || 0) - e * 2.4);
  if (s.spot) {
    s.tapped(s.spot, s.glint, i);
  }
  return i;
}
export const BLACK_PAINT = 1053461;
export const DARK_PAINT = 1514269;
export const PANEL_PAINT = 2764852;
export const EDGE_PAINT = 5858151;
export const LIGHT_PAINT = 9279387;
export const BRIGHT_PAINT = 10134438;
export const addTriangle = (s, t, e, i, n, r) => {
  s.push(...e, ...i, ...n);
  for (let a = 0; a < 3; a++) {
    t.push(r.r, r.g, r.b);
  }
};
export const addQuad = (s, t, e, i, n, r, a) => {
  addTriangle(s, t, e, i, n, a);
  addTriangle(s, t, e, n, r, a);
};
export const meshOf = (s, t) => {
  let e = new THREE.BufferGeometry();
  e.setAttribute('position', new THREE.Float32BufferAttribute(s, 3));
  e.setAttribute('color', new THREE.Float32BufferAttribute(t, 3));
  e.computeVertexNormals();
  return e;
};
export const inset = (s, t) =>
  s.map((e, i) => {
    let n = s[(i + s.length - 1) % s.length];
    let r = s[(i + 1) % s.length];
    let a = [e[0] - n[0], e[1] - n[1]];
    let o = [r[0] - e[0], r[1] - e[1]];
    let l = Math.hypot(...a);
    let c = Math.hypot(...o);
    let h = [-a[1] / l, a[0] / l];
    let d = [-o[1] / c, o[0] / c];
    let u = 1 + h[0] * d[0] + h[1] * d[1];
    return [e[0] + ((h[0] + d[0]) / u) * t, e[1] + ((h[1] + d[1]) / u) * t];
  });
export const cutCorners = (s, t, e) => [
  [s / 2, -t / 2 + e],
  [s / 2, t / 2 - e],
  [s / 2 - e, t / 2],
  [-s / 2 + e, t / 2],
  [-s / 2, t / 2 - e],
  [-s / 2, -t / 2 + e],
  [-s / 2 + e, -t / 2],
  [s / 2 - e, -t / 2],
];
export const rectShape = (s, t) => [
  [s / 2, -t / 2],
  [s / 2, t / 2],
  [-s / 2, t / 2],
  [-s / 2, -t / 2],
];
export const plate = (s, t, e, i, n = EDGE_PAINT, r = 0) => {
  let a = [];
  let o = [];
  let l = new THREE.Color(i);
  let c = new THREE.Color(n);
  let h = inset(s, e);
  let d = s.length;
  for (let u = 0; u < d; u++) {
    let m = s[u];
    let x = s[(u + 1) % d];
    let y = h[u];
    let f = h[(u + 1) % d];
    addQuad(a, o, [...m, r], [...x, r], [...x, r + t - e], [...m, r + t - e], l);
    addQuad(a, o, [...m, r + t - e], [...x, r + t - e], [...f, r + t], [...y, r + t], c);
    if (u > 1) {
      addTriangle(a, o, [...h[0], r + t], [...h[u - 1], r + t], [...h[u], r + t], l);
    }
  }
  return meshOf(a, o);
};
export const frame = (s, t, e, i, n, r, a = EDGE_PAINT, o = 0) => {
  let l = [];
  let c = [];
  let h = new THREE.Color(r);
  let d = new THREE.Color(a);
  let u = new THREE.Color(329223);
  let m = inset(s, i);
  let x = inset(t, -i * 0.8);
  let y = s.length;
  for (let f = 0; f < y; f++) {
    let b = (f + 1) % y;
    let v = o + e;
    addQuad(l, c, [...s[f], o], [...s[b], o], [...s[b], v - i], [...s[f], v - i], h);
    addQuad(l, c, [...s[f], v - i], [...s[b], v - i], [...m[b], v], [...m[f], v], d);
    addQuad(l, c, [...m[f], v], [...m[b], v], [...x[b], v], [...x[f], v], h);
    addQuad(l, c, [...x[f], v], [...x[b], v], [...t[b], v - i * 0.8], [...t[f], v - i * 0.8], d);
    addQuad(l, c, [...t[f], v - i * 0.8], [...t[b], v - i * 0.8], [...t[b], v - n], [...t[f], v - n], u);
  }
  return meshOf(l, c);
};
export function shapes(s) {
  let { solid: t, put: e, lit: i, decal: n, at: r, toggle: a } = s;
  let o = (b, v) => {
    if (v) {
      b.applyMatrix4(v);
    }
    t.push(b);
  };
  return {
    add: o,
    block: (b, v, M, g, E, _, T) => o(plate(rectShape(b, v), M, g, E, T), _),
    tube: (b, v, M, g = 10, E = 60) => e(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(b), E, v, g), M),
    screw: (b, v, M, g = 0.004) => {
      e(new THREE.CylinderGeometry(g, g * 1.1, 0.0016, 12).rotateX(Math.PI / 2), 5857898, r(b, v, M, 0.0008));
      e(boxAt(g * 1.3, 0.0009, 0.0004, 0, 0, 0.0017), 658188, r(b, v, M).multiply(placed(0, 0, 0, 0, hash(v * 90, M * 70) * 3)));
    },
    square: (b, v, M, g = 0.017, E = BRIGHT_PAINT) => {
      o(plate(rectShape(g + 0.006, g + 0.006), 0.0022, 0.0008, BLACK_PAINT, 3356988), r(b, v, M));
      o(plate(rectShape(g, g), 0.0075, 0.0016, E, 13226194), r(b, v, M, 0.0012));
    },
    dial: (b, v, M, g = 0.0135, E = 0.6, _ = 0.02) => {
      e(new THREE.CylinderGeometry(g * 1.28, g * 1.38, 0.004, 28).rotateX(Math.PI / 2), BLACK_PAINT, r(b, v, M, 0.002));
      let T = 40;
      let S = [];
      let w = [];
      let p = new THREE.Color(2764594);
      let C = new THREE.Color(7634562);
      let A = new THREE.Color(10989747);
      let N = new THREE.Color(3817797);
      let R = 0.004;
      let L = _ - 0.003;
      for (let P = 0; P < T; P++) {
        let F = (P / T) * Math.PI * 2;
        let I = ((P + 1) / T) * Math.PI * 2;
        let V = P & 1 ? g : g * 0.93;
        let O = P & 1 ? g * 0.93 : g;
        let z = [Math.cos(F) * V, Math.sin(F) * V];
        let q = [Math.cos(I) * O, Math.sin(I) * O];
        let X = 0.86;
        addQuad(S, w, [...z, R], [...q, R], [...q, L], [...z, L], P % 4 < 2 ? p : C);
        addQuad(S, w, [...z, L], [...q, L], [q[0] * X, q[1] * X, _], [z[0] * X, z[1] * X, _], A);
        addTriangle(S, w, [0, 0, _], [z[0] * X, z[1] * X, _], [q[0] * X, q[1] * X, _], N);
      }
      o(meshOf(S, w), r(b, v, M));
      i(boxAt(0.002, g * 0.72, 0.0008, 0, g * 0.42, _ + 0.0002), 15922926, r(b, v, M).multiply(placed(0, 0, 0, 0, E)), 0.75);
    },
    guard: (b, v, M, g = 11019802) => {
      a(b, v, M, true);
      for (let E of [1, -1]) {
        e(boxAt(0.0022, 0.03, 0.016, v + E * 0.0105, M + 0.004, 0.009), g, b);
      }
      e(boxAt(0.023, 0.01, 0.0022, v, M + 0.016, 0.0165), g, b);
    },
    cap: (b, v, M, g, E, _, T = 0) => {
      o(plate(rectShape(g, E), 0.008, 0.0014, BLACK_PAINT, 3883590), r(b, v, M));
      if (T) {
        i(boxAt(g * 0.62, E * 0.16, 0.0006, v, M - E * 0.16, 0.0083), _, b, T);
      }
    },
    painted: (b, v, M, g, E, _ = [], T = [], S = 0.85) =>
      n(
        b,
        v,
        M,
        g,
        (w, p, C) => {
          let A = p / b;
          let N = (L) => (L + b / 2) * A;
          let R = (L) => (v / 2 - L) * A;
          w.filter = `blur(${0.006 * A}px)`;
          w.fillStyle = 'rgba(0,0,0,.62)';
          for (let [L, P, F, I] of T) {
            w.fillRect(N(L - F / 2) - 0.003 * A, R(P + I / 2) - 0.001 * A, (F + 0.006) * A, (I + 0.009) * A);
          }
          w.filter = 'none';
          w.strokeStyle = 'rgba(224,232,226,.62)';
          w.lineWidth = 0.0008 * A;
          for (let L of _) {
            w.beginPath();
            L.forEach(([P, F], I) => (I ? w.lineTo(N(P), R(F)) : w.moveTo(N(P), R(F))));
            w.stroke();
          }
          w.textBaseline = 'middle';
          for (let [L, P, F, I = 4.6, V = 'center'] of E.map((O) => [O[0], O[1], O[2], (O[3] || 4.6) * 1.14, O[4]])) {
            w.font = `600 ${(I / 1000) * A * 1.36}px ${FONT}`;
            w.textAlign = V;
            let O = w.measureText(L).width;
            let z = N(P) - (V === 'center' ? O / 2 : V === 'right' ? O : 0);
            w.globalCompositeOperation = 'destination-out';
            if (_.length) {
              w.clearRect(z - 3, R(F) - (I / 1000) * A * 0.62, O + 6, (I / 1000) * A * 1.24);
            }
            w.globalCompositeOperation = 'source-over';
            w.fillStyle = 'rgba(232,240,234,.92)';
            w.fillText(L, N(P), R(F));
          }
        },
        S,
      ),
    ring: (b, v, M, g, E = 96) => {
      for (let _ = 0; _ < v.length - 1; _++) {
        let [T, S, w] = v[_];
        let [p, C] = v[_ + 1];
        let A = [];
        let N = [];
        let R = [];
        let L = new THREE.Color(w);
        let P = Math.hypot(p - T, C - S);
        let F = -(C - S) / P;
        let I = (p - T) / P;
        let V = (z, q, X) => [b.x + Math.cos(X) * z, b.y + Math.sin(X) * z, b.z + q];
        for (let z = 0; z < E; z++) {
          let q = mix(M, g, z / E);
          let X = mix(M, g, (z + 1) / E);
          for (let [et, it, bt] of [
            [T, S, q],
            [p, C, q],
            [p, C, X],
            [T, S, q],
            [p, C, X],
            [T, S, X],
          ]) {
            A.push(...V(et, it, bt));
            N.push(Math.cos(bt) * F, Math.sin(bt) * F, I);
            let It = 0.82 + 0.36 * hash(Math.round(bt * 60), _ + 3);
            R.push(L.r * It, L.g * It, L.b * It);
          }
        }
        let O = new THREE.BufferGeometry();
        O.setAttribute('position', new THREE.Float32BufferAttribute(A, 3));
        O.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
        O.setAttribute('color', new THREE.Float32BufferAttribute(R, 3));
        t.push(O);
      }
    },
  };
}
export function ejectionSeat(s, t, { fleece: e = false, grips: i = false } = {}) {
  let { canvas: n } = t;
  let r = [];
  let a = [];
  let o = (g, E, _) => r.push(strap(g, E, 5065784, 0.004, (T, S, w) => _ - w));
  let l = (g, E, _) => {
    g = tint(g, E);
    if (_) {
      g.applyMatrix4(_);
    }
    r.push(g);
  };
  let c = (g, E) => {
    if (E) {
      g.applyMatrix4(E);
    }
    r.push(g);
  };
  let h = (g, E, _, T = 0) => placed(g, E, _, T);
  let d = (g, E, _, T, S, w, p) => {
    if (e) {
      w = p = 0;
    }
    let C = 28;
    let A = new THREE.PlaneGeometry(g, E, C, C);
    let N = A.attributes.position;
    for (let P = 0; P < N.count; P++) {
      let F = N.getX(P) / g + 0.5;
      let I = N.getY(P) / E + 0.5;
      let V = Math.min(F, 1 - F) * g;
      let O = e ? 0.55 + 0.5 * hash(P, 7) + 0.25 * Math.sin(F * 9 + I * 7) : 0;
      let z = Math.min(I, 1 - I) * E;
      let q = Math.abs(Math.sin(F * p * Math.PI));
      let X = Math.abs(Math.sin(I * w * Math.PI));
      N.setZ(
        P,
        _ * Math.min(1, Math.pow(clamp(Math.min(V, z) / 0.028, 0, 1), 0.5)) * (e ? O : 0.72 + 0.28 * Math.pow(Math.min(q, X), 0.35)),
      );
    }
    A.computeVertexNormals();
    let R = A.attributes.uv;
    for (let P = 0; P < R.count; P++) {
      if (e) {
        R.setXY(P, (R.getX(P) * g) / 0.11, (R.getY(P) * E) / 0.11);
      } else {
        R.setXY(P, R.getX(P) * p, R.getY(P) * w);
      }
    }
    let L = tint(A, 16777215);
    if (T) {
      L.applyMatrix4(T);
    }
    a.push(L);
    c(plate(rectShape(g, E), 0.012, 0.002, 1316890, 2830901, -0.012), T);
  };
  let u = -0.24;
  let m = placed(0, -0.36, 0.365, u);
  let x = new THREE.Matrix4().makeRotationY(Math.PI);
  let y = m.clone().multiply(x);
  d(0.36, 0.5, 0.03, y.clone().multiply(placed(0, -0.05, 0)), 2896423, 5, 3);
  c(plate(cutCorners(0.44, 0.74, 0.02), 0.05, 0.004, 1711905, 4410705, -0.07), y.clone().multiply(placed(0, 0.03, 0)));
  let f = placed(0, 0.035, 0.3, u * 0.4).multiply(x);
  c(plate(cutCorners(0.3, 0.23, 0.03), 0.13, 0.01, 2106922, 4147533, -0.13), f.clone().multiply(placed(0, 0.02, 0)));
  d(0.2, 0.15, 0.028, f.clone().multiply(placed(0, -0.005, 0.004)), 3422764, 3, 2);
  for (let g of [1, -1]) {
    c(plate(cutCorners(0.045, 0.17, 0.008), 0.055, 0.004, 2106922, 4608084), f.clone().multiply(placed(0.128 * g, 0, 0)));
    d(0.034, 0.13, 0.012, f.clone().multiply(placed(0.128 * g, 0, 0.056)), 3422764, 2, 1);
    l(new THREE.CylinderGeometry(0.011, 0.011, 0.2, 14), 7174268, f.clone().multiply(placed(0.168 * g, 0.09, -0.05)));
    l(new THREE.CylinderGeometry(0.006, 0.01, 0.05, 12), 12010794, f.clone().multiply(placed(0.168 * g, 0.215, -0.05)));
  }
  let b = (g, E, _) => l(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(g.map((T) => vec(...T))), 24, E, 8), _, f);
  o(
    [
      [-0.1, 0.108, 0.27],
      [0, 0.112, 0.27],
      [0.1, 0.108, 0.27],
    ],
    0.03,
    0.27,
  );
  for (let g of [1, -1]) {
    c(plate(rectShape(0.036, 1.1), 0.03, 0.003, 3423296, 7371648, -0.015), placed(0.232 * g, -0.36, 0.43, u));
    for (let _ = 0; _ < 9; _++) {
      l(
        new THREE.CylinderGeometry(0.005, 0.005, 0.004, 6).rotateX(Math.PI / 2),
        10134953,
        placed(0.232 * g, -0.36, 0.43, u).multiply(placed(0, -0.48 + _ * 0.12, 0.017)),
      );
    }
    let E = new THREE.Matrix4().makeRotationY((-Math.PI / 2) * g).setPosition(0.232 * g, -0.625, 0.1);
    c(
      plate(
        g > 0
          ? [
              [0.27, -0.16],
              [0.27, 0.1],
              [0.05, 0.085],
              [-0.18, 0.03],
              [-0.24, -0.03],
              [-0.24, -0.16],
            ]
          : [
              [0.24, -0.16],
              [0.24, -0.03],
              [0.18, 0.03],
              [-0.05, 0.085],
              [-0.27, 0.1],
              [-0.27, -0.16],
            ],
        0.02,
        0.004,
        2765108,
        8095627,
      ),
      E,
    );
    for (let _ = 0; _ < 4; _++) {
      l(
        new THREE.CylinderGeometry(0.0055, 0.0055, 0.004, 6).rotateZ(Math.PI / 2),
        10134953,
        placed(0.21 * g, -0.575 - (_ & 1) * 0.1, -0.05 + (_ >> 1) * 0.24),
      );
    }
    if (!i) {
      let _ = [
        vec(0.236 * g, -0.56, -0.02),
        vec(0.236 * g, -0.515, -0.05),
        vec(0.236 * g, -0.505, -0.11),
        vec(0.236 * g, -0.545, -0.135),
        vec(0.236 * g, -0.59, -0.12),
      ];
      let T = new THREE.CatmullRomCurve3(_);
      for (let S = 0; S < 16; S++) {
        let w = T.getPoint(S / 16);
        let p = T.getPoint((S + 1.02) / 16 > 1 ? 1 : (S + 1.02) / 16);
        let C = p.clone().sub(w);
        let A = C.length();
        l(
          new THREE.CylinderGeometry(0.0082, 0.0082, A, 10).translate(0, A / 2, 0),
          S & 1 ? 1315338 : 14727198,
          new THREE.Matrix4().compose(w, new THREE.Quaternion().setFromUnitVectors(vec(0, 1, 0), C.normalize()), vec(1, 1, 1)),
        );
      }
    }
    o(
      [
        [0.118 * g, 0.02, 0.272],
        [0.118 * g, -0.06, 0.272],
        [0.116 * g, -0.13, 0.272],
        [0.114 * g, -0.2, 0.272],
      ],
      0.046,
      0.272,
    );
    {
      let _ = placed(0.118 * g, -0.055, 0.262).multiply(x);
      c(plate(cutCorners(0.06, 0.034, 0.006), 0.008, 0.002, 5858154, 11121590), _);
      c(plate(rectShape(0.046, 0.008), 0.012, 0.002, 2304300, 7174011), _);
      for (let T of [-0.022, 0.022]) {
        l(new THREE.CylinderGeometry(0.0034, 0.0034, 0.003, 6).rotateX(Math.PI / 2), 10134953, _.clone().multiply(placed(T, 0.011, 0.009)));
      }
    }
    for (let _ = 0; _ < 6; _++) {
      l(
        new THREE.CylinderGeometry(0.0036, 0.004, 0.003, 12).rotateX(Math.PI / 2),
        5858154,
        f.clone().multiply(placed(0.14 * g, 0.118 - _ * 0.045, 0.0015)),
      );
    }
    l(new THREE.TorusGeometry(0.011, 0.0024, 8, 20), 10069160, f.clone().multiply(placed(0.07 * g, 0.102, 0.004)));
    b(
      [
        [0.15 * g, -0.1, 0.004],
        [0.158 * g, -0.02, 0.012],
        [0.15 * g, 0.07, 0.006],
      ],
      0.0036,
      9056026,
    );
  }
  if (i) {
    for (let g of [1, -1]) {
      let E = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0.262 * g, -0.5, -0.15);
      let _ = [
        [-0.052, -0.075],
        [-0.056, 0.01],
        [-0.044, 0.048],
        [-0.016, 0.066],
        [0.014, 0.064],
        [0.04, 0.044],
        [0.052, 0.01],
        [0.054, -0.075],
      ].map((F) => vec(...F, 0));
      let T = [
        [-0.034, -0.05],
        [-0.037, 0.006],
        [-0.029, 0.032],
        [-0.011, 0.046],
        [0.01, 0.044],
        [0.026, 0.03],
        [0.034, 0.004],
        [0.035, -0.05],
      ].map((F) => vec(...F, 0));
      let S = [];
      let w = [];
      let p = new THREE.Color(14856986);
      let C = new THREE.Color(15911482);
      let A = 41;
      let N = (F) => new THREE.CatmullRomCurve3(F, false, 'centripetal').getPoints(A - 1).map((I) => [I.x, I.y]);
      let R = N(_);
      let L = N(T);
      for (let F of [0.01, -0.01]) {
        for (let I = 0; I < A - 1; I++) {
          addQuad(S, w, [...R[I], F], [...R[I + 1], F], [...L[I + 1], F], [...L[I], F], p);
        }
      }
      for (let F = 0; F < A - 1; F++) {
        addQuad(S, w, [...R[F], 0.01], [...R[F + 1], 0.01], [...R[F + 1], -0.01], [...R[F], -0.01], C);
        addQuad(S, w, [...L[F], 0.01], [...L[F + 1], 0.01], [...L[F + 1], -0.01], [...L[F], -0.01], p);
      }
      c(meshOf(S, w), E);
      c(
        plate(
          [
            [0.062, -0.11],
            [0.06, -0.04],
            [-0.06, -0.04],
            [-0.062, -0.11],
          ],
          0.01,
          0.002,
          9147801,
          13226450,
          -0.005,
        ),
        E,
      );
      let P = n(0.074, 0.018, 320);
      P.g.fillStyle = '#15130c';
      P.g.fillRect(0, 0, 320, 78);
      P.g.fillStyle = '#f0cf3c';
      P.g.textAlign = 'center';
      P.g.textBaseline = 'middle';
      P.g.font = panelFont(50);
      P.g.fillText('PULL TO EJECT', 160, 42);
      for (let F of [1, -1]) {
        let I = new THREE.Mesh(
          new THREE.PlaneGeometry(0.06, 0.0125),
          new THREE.MeshStandardMaterial({
            map: P.t,
            roughness: 0.7,
          }),
        );
        I.applyMatrix4(E.clone().multiply(new THREE.Matrix4().makeRotationY(F > 0 ? 0 : Math.PI).setPosition(0, 0.0555, 0.0106 * F)));
        I.scale.set(0.8, 0.8, 1);
        I.updateMatrix();
        s.add(I);
      }
    }
  } else if (e) {
    let g = (E, _) => l(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(E.map((T) => vec(...T))), 40, _, 10), 14265114);
    g(
      [
        [-0.052, -0.66, -0.12],
        [-0.054, -0.6, -0.15],
        [-0.04, -0.548, -0.172],
        [0, -0.54, -0.176],
        [0.04, -0.548, -0.172],
        [0.054, -0.6, -0.15],
        [0.052, -0.66, -0.12],
      ],
      0.0082,
    );
    g(
      [
        [-0.012, -0.655, -0.125],
        [-0.012, -0.542, -0.174],
      ],
      0.0062,
    );
    g(
      [
        [0.03, -0.655, -0.125],
        [0.03, -0.545, -0.172],
      ],
      0.0062,
    );
    c(plate(cutCorners(0.14, 0.06, 0.01), 0.02, 0.003, 2106922, 7042939), placed(0, -0.67, -0.14, -0.5));
  } else {
    let g = new THREE.CatmullRomCurve3([
      vec(-0.03, -0.64, -0.13),
      vec(-0.038, -0.59, -0.15),
      vec(-0.022, -0.556, -0.16),
      vec(0.022, -0.556, -0.16),
      vec(0.038, -0.59, -0.15),
      vec(0.03, -0.64, -0.13),
    ]);
    for (let E = 0; E < 18; E++) {
      let _ = g.getPoint(E / 18);
      let T = g.getPoint(Math.min(1, (E + 1.03) / 18)).sub(_);
      let S = T.length();
      l(
        new THREE.CylinderGeometry(0.0095, 0.0095, S, 12).translate(0, S / 2, 0),
        E & 1 ? 1315338 : 14727198,
        new THREE.Matrix4().compose(_, new THREE.Quaternion().setFromUnitVectors(vec(0, 1, 0), T.normalize()), vec(1, 1, 1)),
      );
    }
    c(plate(cutCorners(0.12, 0.06, 0.01), 0.02, 0.003, 2106922, 7042939), placed(0, -0.66, -0.145, -0.5));
  }
  d(0.38, 0.42, 0.035, placed(0, -0.7, 0.11, -Math.PI / 2), 2896423, 4, 3);
  c(plate(rectShape(0.44, 0.4), 0.02, 0.004, 2106922, 7042939, -0.02), placed(0, -0.8, -0.135));
  let v = (g, E, _, T) => {
    let S = n(g, g * 0.5, 512);
    let w = S.g;
    let p = S.c.height;
    w.fillStyle = 'rgba(24,28,30,.0)';
    w.clearRect(0, 0, 512, p);
    w.fillStyle = '#b3221a';
    w.beginPath();
    w.moveTo(20, 40);
    w.lineTo(200, 40);
    w.lineTo(110, 200);
    w.fill();
    w.strokeStyle = '#eee';
    w.lineWidth = 6;
    w.stroke();
    w.fillStyle = '#eee';
    w.textAlign = 'center';
    w.font = panelFont(30);
    w.fillText('DANGER', 110, 78);
    w.font = panelFont(22);
    w.fillText('EJECTION', 110, 106);
    w.fillText('SEAT', 110, 130);
    w.textAlign = 'left';
    w.fillStyle = '#e7c832';
    w.font = panelFont(52);
    w.fillText(_, 226, 92);
    w.font = panelFont(36);
    w.fillText(T, 226, 144);
    let C = new THREE.Mesh(
      new THREE.PlaneGeometry(g, g * 0.5),
      new THREE.MeshStandardMaterial({
        map: S.t,
        transparent: true,
        roughness: 0.7,
        depthWrite: false,
      }),
    );
    C.applyMatrix4(E);
    s.add(C);
  };
  v(0.12, placed(0, -0.735, -0.1335), 'ACES II', 'ZERO ZERO');
  v(0.15, f.clone().multiply(placed(0, 0.108, 0.0008)), 'DISARM', 'BEFORE SERVICE');
  let M = canopyGlass(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.7,
      metalness: 0.12,
      side: THREE.DoubleSide,
    }),
  );
  s.add(new THREE.Mesh(merge(r), M), new THREE.Mesh(merge(a), e ? seatLabel(n) : seatCloth(n)));
  if (i) {
    s.children.at(-1).material.color.setRGB(1.9, 1.9, 1.95);
  }
}
export function seatLabel(s) {
  let e = s(1, 1, 256);
  let i = s(1, 1, 256);
  let n = e.g;
  let r = i.g;
  n.fillStyle = '#0c0d0e';
  n.fillRect(0, 0, 256, 256);
  r.fillStyle = '#000';
  r.fillRect(0, 0, 256, 256);
  n.lineCap = r.lineCap = 'round';
  for (let a = 0; a < 9000; a++) {
    let o = hash(a, 1) * 256;
    let l = hash(a, 2) * 256;
    let c = 1 + hash(a, 3) * 1.6;
    let h = hash(a, 4) * 6.3;
    let d = a / 9000;
    let u = 0.6 + 0.4 * Math.sin((o / 256) * 12.566 + 1.3) * Math.sin((l / 256) * 12.566);
    let m = (12 + (d * 62 + hash(a, 5) * 40) * u) | 0;
    let x = (40 + d * 190 * u) | 0;
    n.strokeStyle = `rgb(${m},${m + 1},${m + 3})`;
    r.strokeStyle = `rgb(${x},${x},${x})`;
    for (let y of [n, r]) {
      y.lineWidth = 1.1;
      y.beginPath();
      y.arc(o, l, c, h, h + 2.2);
      y.stroke();
    }
  }
  for (let a of [e.t, i.t]) {
    a.wrapS = a.wrapT = THREE.RepeatWrapping;
  }
  i.t.colorSpace = THREE.NoColorSpace;
  return new THREE.MeshStandardMaterial({
    map: e.t,
    bumpMap: i.t,
    bumpScale: 3,
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide,
  });
}
export function seatHandle(s, t, e, i, n, r, a = 1) {
  let o = placed(0.17 * a, -0.448, -0.115, -Math.PI / 2 + 0.3);
  e(plate(cutCorners(0.128, 0.186, 0.008), 0.008, 0.0016, BLACK_PAINT, 5858666, -0.004), o);
  t.put(boxAt(0.05, 0.014, 0.012, 0, 0.088, 0.006), 11449527, o);
  let l = t.canvas(0.114, 0.165, 512);
  let c = l.g;
  let h = l.c.width;
  let d = l.c.height;
  c.fillStyle = '#e4e1d3';
  c.fillRect(0, 0, h, d);
  c.fillStyle = '#20231f';
  c.textAlign = 'left';
  c.font = panelFont(50);
  c.fillText(i, 26, 74);
  c.font = panelFont(38);
  n.forEach((m, x) => c.fillText(m, 30, 146 + x * 62));
  c.strokeStyle = 'rgba(32,35,31,.35)';
  c.lineWidth = 2;
  for (let m = 0; m < 9; m++) {
    c.beginPath();
    c.moveTo(24, 98 + m * 62);
    c.lineTo(h - 24, 98 + m * 62);
    c.stroke();
  }
  c.strokeStyle = 'rgba(40,60,140,.7)';
  c.lineWidth = 4;
  c.beginPath();
  c.ellipse(170, 134 + r * 62, 150, 30, -0.04, 0, 7);
  c.stroke();
  let u = new THREE.Mesh(
    new THREE.PlaneGeometry(0.114, 0.165),
    new THREE.MeshStandardMaterial({
      map: l.t,
      roughness: 0.9,
    }),
  );
  u.applyMatrix4(o.clone().multiply(placed(0, -0.004, 0.0046)));
  u.receiveShadow = true;
  s.add(u);
  return u;
}
export function seatCloth(s) {
  let e = s(1, 1, 256);
  let i = s(1, 1, 256);
  let n = e.g;
  let r = i.g;
  n.fillStyle = '#3a4030';
  n.fillRect(0, 0, 256, 256);
  r.fillStyle = '#808080';
  r.fillRect(0, 0, 256, 256);
  for (let a = 0; a < 256; a += 2) {
    for (let o = 0; o < 256; o += 2) {
      let l = hash(o * 1.3, a * 2.1);
      let c = ((o + a) / 2) & 1;
      n.fillStyle = `rgba(${c ? '255,255,235' : '0,0,0'},${0.03 + l * 0.07})`;
      n.fillRect(o, a, 2, 2);
      r.fillStyle = c ? '#8a8a8a' : '#767676';
      r.fillRect(o, a, 2, 2);
    }
  }
  for (let a = 0; a < 26; a++) {
    let o = hash(a, 1) * 256;
    let l = hash(a, 2) * 256;
    let c = 14 + hash(a, 3) * 44;
    let h = n.createRadialGradient(o, l, 0, o, l, c);
    h.addColorStop(0, `rgba(${a & 1 ? '190,186,150' : '10,12,8'},${0.05 + hash(a, 4) * 0.08})`);
    h.addColorStop(1, 'rgba(0,0,0,0)');
    n.fillStyle = h;
    n.fillRect(0, 0, 256, 256);
  }
  for (let [a, o, l] of [
    [n, 'rgba(6,8,5,.85)', '#8f8d6c'],
    [r, '#101010', '#f0f0f0'],
  ]) {
    for (let c = 0; c < 2; c++) {
      for (let h of [0, 256]) {
        a.save();
        if (c) {
          a.translate(256, 0);
          a.rotate(Math.PI / 2);
        }
        a.fillStyle = o;
        a.fillRect(0, h - 3, 256, 6);
        a.fillStyle = l;
        for (let d = 4; d < 256; d += 16) {
          for (let u of [-9, 7]) {
            a.fillRect(d, h + u, 9, 2.4);
          }
        }
        a.restore();
      }
    }
  }
  for (let a of [e.t, i.t]) {
    a.wrapS = a.wrapT = THREE.RepeatWrapping;
  }
  i.t.colorSpace = THREE.NoColorSpace;
  return new THREE.MeshStandardMaterial({
    map: e.t,
    bumpMap: i.t,
    bumpScale: 1.6,
    roughness: 0.88,
    metalness: 0,
    side: THREE.DoubleSide,
  });
}
export const THROTTLES = {
  f22: {
    half: [
      [0, 0],
      [10, 26],
      [17, 62],
      [30, 92],
      [38, 122],
      [150, 214],
      [150, 238],
      [66, 262],
      [62, 286],
      [112, 330],
      [112, 348],
      [48, 352],
      [40, 336],
      [30, 356],
      [6, 356],
    ],
    more: [
      [
        [44, 262],
        [74, 322],
      ],
      [
        [16, 356],
        [16, 300],
      ],
    ],
    at: {
      aam: [
        [-54, 150],
        [54, 150],
        [-34, 146],
        [34, 146],
        [-74, 176],
        [74, 176],
      ],
      carpet: [
        [-26, 226],
        [-13, 260],
        [0, 226],
        [13, 260],
        [26, 226],
      ],
    },
  },
  vector: {
    half: [
      [0, 0],
      [7, 14],
      [15, 49],
      [21, 78],
      [24, 107],
      [44, 117],
      [41, 138],
      [148, 241],
      [148, 268],
      [42, 283],
      [100, 327],
      [100, 351],
      [30, 354],
      [26, 360],
      [6, 360],
    ],
    more: [
      [
        [38, 262],
        [66, 334],
      ],
      [
        [24, 107],
        [22, 170],
      ],
      [
        [14, 360],
        [14, 312],
      ],
    ],
    at: {
      ir: [
        [-132, 206],
        [132, 206],
        [-118, 206],
        [118, 206],
      ],
      aam: [
        [-34, 176],
        [34, 176],
        [-22, 176],
        [22, 176],
      ],
      agm: [
        [-98, 212],
        [98, 212],
        [-84, 212],
        [84, 212],
      ],
      jdam: [
        [-60, 216],
        [60, 216],
      ],
    },
  },
};
export const THROTTLE_GREY = 11450040;
export function stickAndThrottle(s, t, { add: e, painted: i }, n = 2) {
  let { put: r, canvas: a, at: o, ink: l } = t;
  let c = [];
  let h = (T, S) => {
    if (S) {
      T.applyMatrix4(S);
    }
    c.push(tint(T, 16777215));
  };
  let d = (T, S, w, p = 0.0125, C = 0.6, A = 0.018, N = false) => {
    r(new THREE.CylinderGeometry(p * 1.2, p * 1.3, 0.003, 26).rotateX(Math.PI / 2), BLACK_PAINT, o(T, S, w, 0.0015));
    let R = 28;
    let L = [];
    let P = [];
    let F = new THREE.Color(N ? 2567215 : 11121075);
    let I = new THREE.Color(N ? 4937049 : 8358284);
    let V = new THREE.Color(N ? 7897991 : 14541538);
    let O = new THREE.Color(N ? 3356988 : 12370884);
    let z = 0.003;
    let q = A - 0.003;
    for (let X = 0; X < R; X++) {
      let et = (X / R) * Math.PI * 2;
      let it = ((X + 1) / R) * Math.PI * 2;
      let bt = X & 1 ? p : p * 0.92;
      let It = X & 1 ? p * 0.92 : p;
      let k = [Math.cos(et) * bt, Math.sin(et) * bt];
      let U = [Math.cos(it) * It, Math.sin(it) * It];
      let Y = 0.82;
      addQuad(L, P, [...k, z], [...U, z], [...U, q], [...k, q], X & 1 ? F : I);
      addQuad(L, P, [...k, q], [...U, q], [U[0] * Y, U[1] * Y, A], [k[0] * Y, k[1] * Y, A], V);
      addTriangle(L, P, [0, 0, A], [k[0] * Y, k[1] * Y, A], [U[0] * Y, U[1] * Y, A], O);
    }
    e(meshOf(L, P), o(T, S, w));
    r(boxAt(0.002, p * 0.8, 0.0008, 0, p * 0.4, A + 0.0002), N ? 15791342 : 1119254, o(T, S, w).multiply(placed(0, 0, 0, 0, C)));
  };
  let u = (T, S, w, p = 0.024, C = p, A = THROTTLE_GREY) => {
    e(plate(rectShape(p + 0.004, C + 0.004), 0.0018, 0.0006, 329223, 2106922), o(T, S, w));
    e(plate(rectShape(p, C), 0.0075, 0.0017, A, 14673382), o(T, S, w, 0.001));
  };
  let m = 256;
  let x = m * n;
  let y = a(8, n, m * 8);
  let f = [];
  let b = [];
  y.g.fillStyle = '#0b0d0e';
  y.g.fillRect(0, 0, 2048, x);
  let v = 0;
  let M = (
    T,
    S,
    w,
    p,
    {
      max: C,
      step: A,
      minor: N = 2,
      t1: R = '',
      t2: L = '',
      a0: P = -225,
      sweep: F = 270,
      div: I = 1,
      start: V = 0,
      white: O = false,
      red: z,
      arcs: q = [],
      abs: X = false,
      rim: et = 5068635,
      back: it,
    },
    bt = true,
  ) => {
    let It = v++;
    let k = ((It % 8) + 0.5) * m;
    let U = (((It / 8) | 0) + 0.5) * m;
    let Y = y.g;
    Y.save();
    Y.translate(k, U);
    Y.beginPath();
    Y.arc(0, 0, 126, 0, 7);
    Y.fillStyle = it || (O ? '#d9ddd6' : '#0c0f10');
    Y.fill();
    let j = O ? '#15181a' : '#eef3ec';
    Y.strokeStyle = Y.fillStyle = j;
    Y.textAlign = 'center';
    Y.textBaseline = 'middle';
    for (let Z = V, xt = 0; Z <= C + 0.000001; Z += A / N, xt++) {
      let Rt = (P + ((Z - V) / (C - V)) * F) * DEG;
      let vt = xt % N === 0;
      if (F >= 360 && Z >= C - 0.000001) {
        break;
      }
      Y.lineWidth = vt ? 6 : 3;
      Y.beginPath();
      Y.moveTo(Math.cos(Rt) * 118, Math.sin(Rt) * 118);
      Y.lineTo(Math.cos(Rt) * (vt ? 98 : 107), Math.sin(Rt) * (vt ? 98 : 107));
      Y.stroke();
      if (vt) {
        Y.font = panelFont(p > 0.035 ? 32 : 40);
        Y.fillText(+(X ? Math.abs(Z / I) : Z / I).toFixed(1), Math.cos(Rt) * (p > 0.035 ? 80 : 74), Math.sin(Rt) * (p > 0.035 ? 80 : 74));
      }
    }
    for (let [Z, xt, Rt] of q) {
      Y.strokeStyle = Rt;
      Y.lineWidth = 11;
      Y.beginPath();
      Y.arc(0, 0, 119, (P + ((Z - V) / (C - V)) * F) * DEG, (P + ((xt - V) / (C - V)) * F) * DEG);
      Y.stroke();
    }
    if (z) {
      Y.strokeStyle = '#ff3a22';
      Y.lineWidth = 9;
      Y.beginPath();
      Y.arc(0, 0, 113, (P + ((z[0] - V) / (C - V)) * F) * DEG, (P + ((z[1] - V) / (C - V)) * F) * DEG);
      Y.stroke();
    }
    Y.fillStyle = j;
    Y.font = panelFont(p > 0.035 ? 23 : 30);
    Y.fillText(R, 0, p > 0.035 ? -44 : 40);
    Y.font = panelFont(p > 0.035 ? 19 : 24);
    Y.fillText(L, 0, p > 0.035 ? 48 : 66);
    Y.restore();
    if (bt) {
      r(new THREE.CylinderGeometry(p + 0.0045, p + 0.0065, 0.009, 40).rotateX(Math.PI / 2), BLACK_PAINT, o(T, S, w, 0.0045));
      r(new THREE.TorusGeometry(p + 0.0022, 0.0018, 6, 44), et, o(T, S, w, 0.0092));
    }
    let D = new THREE.CircleGeometry(p, 40);
    let G = D.attributes.uv;
    for (let Z = 0; Z < G.count; Z++) {
      G.setXY(Z, (k + (G.getX(Z) - 0.5) * 248) / 2048, 1 - (U - (G.getY(Z) - 0.5) * 248) / x);
    }
    f.push(tint(D, 16777215).applyMatrix4(o(T, S, w, 0.0098)));
    h(new THREE.CircleGeometry(p, 32), o(T, S, w, 0.0145));
    let Q = p > 0.035 ? 0.0024 : 0.002;
    let K = new THREE.Mesh(
      merge([
        tint(boxAt(Q, p * 0.8, 0.0008, 0, p * 0.3, 0), O ? 1053460 : 16054255),
        tint(new THREE.CylinderGeometry(p * 0.11, p * 0.11, 0.0016, 16).rotateX(Math.PI / 2), 2304299),
      ]),
      g,
    );
    let ot = new THREE.Group();
    ot.applyMatrix4(o(T, S, w, 0.0118));
    ot.add(K);
    s.add(ot);
    b.push(K);
    let rt = 9;
    return (Z) => {
      Z = clamp((Z - V) / (C - V), 0, 1.02);
      if (Math.abs(Z - rt) > 0.0015) {
        rt = Z;
        K.rotation.z = (-90 - P - F * Z) * DEG;
      }
    };
  };
  let g = new THREE.MeshBasicMaterial({
    vertexColors: true,
    color: 14211288,
  });
  l.push([g, 0.85]);
  return {
    cover: h,
    knob: d,
    key: u,
    gauge: M,
    lampStrip: (T, S, w, p) => {
      let C = a(S, w, p);
      let A = new THREE.Mesh(
        new THREE.PlaneGeometry(S, w),
        new THREE.MeshBasicMaterial({
          map: C.t,
        }),
      );
      A.applyMatrix4(T.clone().multiply(placed(0, 0, 0.0052)));
      s.add(A);
      e(plate(rectShape(S + 0.008, w + 0.008), 0.005, 0.0014, BLACK_PAINT, 4015947), T);
      return {
        ...C,
        q: A,
      };
    },
    needleM: g,
    mount: () => {
      let T = new THREE.MeshStandardMaterial({
        map: y.t,
        vertexColors: true,
        roughness: 0.55,
        metalness: 0,
        emissiveMap: y.t,
        emissive: 16777215,
        emissiveIntensity: 0.1,
      });
      let S = new THREE.MeshStandardMaterial({
        color: 0,
        roughness: 0.1,
        metalness: 0,
        transparent: true,
        depthWrite: false,
        ...GLASS_BLEND,
        envMapIntensity: 3.2,
      });
      s.add(new THREE.Mesh(merge(f), T), new THREE.Mesh(merge(c), S));
      return T;
    },
  };
}
export function sideTubes(s, { add: t, tube: e }, i = [1119254, 3950154, 3883589, 1909284]) {
  {
    let n = new THREE.CatmullRomCurve3([
      vec(0.7 * s, -0.262, 1.05),
      vec(0.7 * s, -0.262, 0.4),
      vec(0.7 * s, -0.262, -0.2),
      vec(0.682 * s, -0.266, -0.44),
      vec(0.61 * s, -0.284, -0.66),
      vec(0.5 * s, -0.312, -0.83),
      vec(0.36 * s, -0.345, -1.02),
    ]);
    let r = 60;
    let a = [
      [0.04, -0.03],
      [0.04, 0.012],
      [0.02, 0.032],
      [-0.018, 0.032],
      [-0.036, 0.014],
      [-0.036, -0.03],
    ];
    let o = [];
    let l = [];
    let c = new THREE.Color(i[0]);
    let h = new THREE.Color(i[1]);
    let d = new THREE.Color(i[2]);
    let u = (x, y) => {
      let f = n.getPointAt(x);
      let b = n.getTangentAt(x);
      let v = Math.hypot(b.x, b.z);
      let M = (-b.z / v) * s * (b.z > 0 ? -1 : 1);
      let g = (b.x / v) * s * (b.z > 0 ? -1 : 1);
      return [f.x + M * y[0], f.y + y[1], f.z + g * y[0]];
    };
    for (let x = 0; x < r; x++) {
      let y = x / r;
      let f = (x + 1) / r;
      for (let b = 0; b < a.length - 1; b++) {
        addQuad(o, l, u(y, a[b]), u(f, a[b]), u(f, a[b + 1]), u(y, a[b + 1]), b === 1 || b === 3 ? h : c);
      }
      addQuad(o, l, u(y, [-0.03, -0.028]), u(f, [-0.03, -0.028]), u(f, [-0.01, -0.66]), u(y, [-0.01, -0.66]), d);
    }
    t(meshOf(o, l));
    let m = [];
    for (let x = 0; x <= 40; x++) {
      m.push(vec(...u(x / 40, [-0.008, 0.034])));
    }
    e(m, 0.0062, 329223, 8, 160);
    for (let x = 0; x < 27; x++) {
      let y = 0.04 + x * 0.034;
      let f = u(y, [-0.0365, -0.006]);
      let b = n.getTangentAt(y);
      t(
        plate(rectShape(0.014, 0.014), 0.006, 0.0016, i[3], 6713718),
        new THREE.Matrix4().makeRotationY(Math.atan2(-b.x, -b.z) - (Math.PI / 2) * s).setPosition(...f),
      );
    }
  }
}
export const textStyle = (s, t, e = 'left') => {
  s.font = `600 ${t}px ${FONT}`;
  s.textAlign = e;
};
export const padded = (s, t = 3) => String(Math.round(s)).padStart(t, '0');
export const KEY_GREEN = '#dff7e4';
export const cautionPanel = (s, t, e, i, n) => {
  let r = s.g;
  let a = s.c.width / e;
  let o = s.c.height / Math.ceil(t.length / e);
  r.fillStyle = '#050606';
  r.fillRect(0, 0, s.c.width, s.c.height);
  r.textBaseline = 'middle';
  t.forEach(([l, c], h) => {
    let d = (h % e) * a;
    let u = ((h / e) | 0) * o;
    let m = {
      r: '#ff4a30',
      a: '#ffb52e',
      g: '#7dff9a',
    }[c];
    r.fillStyle = i[h] ? m : '#15191a';
    r.fillRect(d + 4, u + 4, a - 8, o - 8);
    r.fillStyle = i[h] ? '#0a0c0b' : c === 'r' ? '#8a4335' : '#7b7a5c';
    let x = l.split('|');
    textStyle(r, n / (x.length > 1 ? 1.25 : 1), 'center');
    x.forEach((y, f) => r.fillText(y, d + a / 2, u + o / 2 + (f - (x.length - 1) / 2) * n * 0.82 + 2));
  });
  s.t.needsUpdate = true;
};
export const keyFrame = (s, t, e, i, n, r, a) => {
  let o = (c) => t / 2 + (c - 2) * t * 0.18;
  let l = (c, h, d, u) => {
    if (!c) {
      return;
    }
    textStyle(s, 30, u);
    let m = s.measureText(c).width;
    let x = u === 'center' ? h - m / 2 : u === 'right' ? h - m : h;
    if (a === c) {
      s.fillStyle = KEY_GREEN;
      s.fillRect(x - 5, d - 17, m + 10, 33);
      s.fillStyle = '#050706';
    } else {
      s.fillStyle = KEY_GREEN;
    }
    s.fillText(c, h, d + 1);
  };
  e.forEach((c, h) => l(c, o(h), 20, 'center'));
  n.forEach((c, h) => l(c, o(h), t - 19, 'center'));
  i.forEach((c, h) => l(c, t - 7, o(h), 'right'));
  r.forEach((c, h) => l(c, 7, o(h), 'left'));
};
