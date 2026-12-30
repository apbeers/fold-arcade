// The sky, the sun and the haze: the times of day, and the shader pieces every material shares.

import { clamp, mix } from './maths.js';
import { THREE } from './three.js';

export const pick = (s) => s[(Math.random() * s.length) | 0];
export const hash = (s, t) => {
  let e = Math.sin(s * 127.1 + t * 311.7) * 43758.5453;
  return e - Math.floor(e);
};
export const shared = {
  uT: {
    value: 0,
  },
  uSun: {
    value: new THREE.Vector3(0, 1, 0),
  },
  uSunC: {
    value: new THREE.Color(),
  },
  uAmb: {
    value: new THREE.Color(),
  },
  uHaze: {
    value: new THREE.Color(),
  },
  uZen: {
    value: new THREE.Color(),
  },
  uHazeD: {
    value: 0.000042,
  },
  uNoise: {
    value: null,
  },
  uDet: {
    value: null,
  },
  uBld: {
    value: null,
  },
  uDetK: {
    value: 1,
  },
  uShN: {
    value: null,
  },
  uShF: {
    value: null,
  },
  uShNm: {
    value: new THREE.Matrix4(),
  },
  uShFm: {
    value: new THREE.Matrix4(),
  },
  uShK: {
    value: new THREE.Vector2(0, 0),
  },
  uNight: {
    value: 0,
  },
  uPx: {
    value: 1,
  },
  uCity: {
    value: new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1),
  },
  uBurn: {
    value: [0, 0, 0].map(() => new THREE.Vector4(0, 0, 0, 0)),
  },
  uRain: {
    value: 0,
  },
  uBlast: {
    value: new THREE.Vector4(0, 0, 0, 0),
  },
};
export const SKIES = {
  day: {
    name: 'Daytime',
    el: 33,
    az: 148,
    sun: [2.02, 1.8, 1.47],
    amb: [0.42, 0.5, 0.62],
    haze: [0.5, 0.64, 0.82],
    zen: [0.075, 0.2, 0.5],
  },
  golden: {
    name: 'Golden hour',
    el: 15,
    az: 255,
    sun: [3, 1.85, 0.95],
    amb: [0.42, 0.43, 0.5],
    haze: [0.95, 0.7, 0.45],
    zen: [0.1, 0.25, 0.46],
  },
  dusk: {
    name: 'Dusk',
    el: 4,
    az: 268,
    sun: [1.7, 0.66, 0.3],
    amb: [0.27, 0.29, 0.42],
    haze: [0.62, 0.34, 0.27],
    zen: [0.045, 0.075, 0.2],
  },
  night: {
    name: 'Night',
    el: 40,
    az: 196,
    sun: [0.135, 0.175, 0.27],
    amb: [0.052, 0.066, 0.108],
    haze: [0.036, 0.042, 0.064],
    zen: [0.005, 0.009, 0.024],
    night: 1,
    key: 0.16,
  },
};
export function skyFor(s, t = 0) {
  let e = SKIES[s] || SKIES.day;
  if (!t) {
    return e;
  }
  let i = 0.6 + 0.4 * t;
  let n = (c, h, d) => c.map((u, m) => mix(u, h[m], d));
  let r = (c, h) => {
    let d = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
    return h.map((u) => u * d);
  };
  let a = n(e.haze, r(e.haze, [0.95, 1, 1.05]), 0.8 * i).map((c) => c * mix(1, e.night ? 1.25 : 0.7, i));
  let o = n(
    e.zen,
    a.map((c) => c * 0.62),
    0.9 * i,
  );
  let l = n(e.amb, r(e.amb, [0.94, 1, 1.07]), 0.7 * i).map((c, h) => c * (1 + 0.12 * i) + e.sun[h] * 0.05 * i);
  return {
    ...e,
    sun: e.sun.map((c) => c * mix(1, e.night ? 0.35 : 0.15, i)),
    amb: l,
    haze: a,
    zen: o,
  };
}
export function setSky(s, t = 0) {
  let e = skyFor(s, t);
  let i = (e.el * Math.PI) / 180;
  let n = (e.az * Math.PI) / 180;
  shared.uSun.value.set(Math.sin(n) * Math.cos(i), Math.sin(i), -Math.cos(n) * Math.cos(i)).normalize();
  shared.uSunC.value.setRGB(...e.sun);
  shared.uAmb.value.setRGB(...e.amb);
  shared.uRain.value = t;
  shared.uNight.value = e.night || 0;
  shared.uHaze.value.setRGB(...e.haze);
  shared.uZen.value.setRGB(...e.zen);
}
shared.uCity.value.needsUpdate = true;
export const LAND_GLSL = `
// position on the map as 0 to 1, and whether a spot is on it
#define MUV(p) (((p)-vec2(-24000.,-12000.))/vec2(36000.,54000.))
bool onMap(vec2 p,float m){ vec2 a=abs(p-vec2(-6000.,15000.)); return a.x<18000.-m&&a.y<27000.-m; }
uniform sampler2D uCity; uniform float uNight; uniform vec4 uBurn[3];
// how burnt a spot is, 0 to 1
float burnt(vec2 p){ if(uBurn[0].z<=0.)return 0.; float b=0.; for(int i=0;i<3;i++)if(uBurn[i].z>0.)b=max(b,1.-smoothstep(uBurn[i].z*.32,uBurn[i].z,distance(p,uBurn[i].xy))); return b; }
uniform vec3 uSun,uSunC,uAmb,uHaze,uZen; uniform float uHazeD,uT,uRain; uniform sampler2D uNoise;
uniform highp sampler2DShadow uShN,uShF; uniform mat4 uShNm,uShFm; uniform vec2 uShK; uniform vec4 uBlast;
vec3 hazeCol(vec3 d){ float s=max(dot(d,uSun),0.); return uHaze+uSunC*(pow(s,5.)*.10+pow(s,36.)*.12); }
vec3 skyCol(vec3 d){
  float h=max(d.y,0.); vec3 c=mix(uHaze,uZen,1.-exp(-h*3.4));
  float s=max(dot(d,uSun),0.);
  return c+uSunC*(pow(s,5.)*.10*exp(-h*1.6)+pow(s,36.)*.12+pow(s,420.)*.55);
}
float hazeAmt(vec3 rel,float cy){
  float L=length(rel),k=rel.y*.0004,f=abs(k)>1e-3?(1.-exp(-k))/k:1.;
  float far=L/43000.; far*=far;
  return 1.-exp(-L*uHazeD*exp(-max(cy,0.)*.0007)*f*(1.+1.35*exp(-max(cy,20.)*.0035))-far*far*2.2);
}
vec3 applyHaze(vec3 c,vec3 rel,float cy){ return mix(c,hazeCol(normalize(rel)),hazeAmt(rel,cy)); }
// Light from the whole sky above and the sunlit ground below, instead of one flat tone.
vec3 ambient(vec3 n){ vec3 g=uAmb*.46+uSunC*max(uSun.y,.05)*vec3(.100,.108,.066); return mix(g,uAmb*1.10,n.y*.5+.5)+uSunC*.045*pow(max(dot(n,uSun)*.5+.5,0.),2.); }
// Light from things on the ground: street and porch lamps after dark, and the latest explosion.
vec3 blastLight(vec3 p,vec3 n){ vec3 L=vec3(0.); if(uNight>0.&&onMap(p.xz,10.)){ L=texture2D(uCity,MUV(p.xz)).rgb; L*=L*uNight*(2.35+.95*n.y)*(1.-burnt(p.xz)); } if(uBlast.w<.004)return L; vec3 d=uBlast.xyz-p; float r=dot(d,d); return L+vec3(1.,.52,.20)*uBlast.w*(.35+.65*max(dot(n,normalize(d)),0.))*2600./(700.+r); }
// Shadows of buildings and trees: a sharp map around the jet inside a wide soft one.
float tap4(highp sampler2DShadow s,vec3 q,float r){ return (texture(s,q+vec3(r,r*.4,0.))+texture(s,q+vec3(-r*.4,r,0.))+texture(s,q+vec3(-r,-r*.4,0.))+texture(s,q+vec3(r*.4,-r,0.)))*.25; }
float groundShade(vec3 p,vec3 n){
  if(uShK.y<=0.)return 1.; float f=1.; vec3 b=(uShFm*vec4(p+n*1.2,1.)).xyz; vec2 e=abs(b.xy-.5); float m=max(e.x,e.y); if(m<.5&&b.z<1.)f=mix(tap4(uShF,b,.00045),1.,smoothstep(.40,.495,m)); f=mix(1.,f,uShK.y);
  if(uShK.x>0.){ vec3 a=(uShNm*vec4(p+n*.35,1.)).xyz; e=abs(a.xy-.5); m=max(e.x,e.y); if(m<.5&&a.z<1.)f=mix(tap4(uShN,a,.00042),f,smoothstep(.42,.495,m)*uShK.x+1.-uShK.x); } return f;
}
float cloudShade(vec2 p){ return uRain>0.?1.:1.-.5*smoothstep(.52,.70,texture2D(uNoise,p/9500.+uT*.0006).r); }
`;
export function makeNoise() {
  let t = new Uint8Array(262144);
  let e = (a, o, l) => {
    let c = new Float32Array(65536);
    let h = 1;
    let d = 0;
    for (let u = 0; u < l; u++) {
      let m = o << u;
      let x = new Float32Array(m * m);
      for (let y = 0; y < x.length; y++) {
        x[y] = hash(y * 1.37 + a, u * 9.1 + a * 3.3);
      }
      for (let y = 0; y < 256; y++) {
        for (let f = 0; f < 256; f++) {
          let b = (f / 256) * m;
          let v = (y / 256) * m;
          let M = b | 0;
          let g = v | 0;
          let E = b - M;
          let _ = v - g;
          E = E * E * (3 - 2 * E);
          _ = _ * _ * (3 - 2 * _);
          let T = (M + 1) % m;
          let S = (g + 1) % m;
          c[y * 256 + f] += h * mix(mix(x[g * m + M], x[g * m + T], E), mix(x[S * m + M], x[S * m + T], E), _);
        }
      }
      d += h;
      h *= 0.55;
    }
    for (let u = 0; u < c.length; u++) {
      c[u] /= d;
    }
    return c;
  };
  let i = e(1, 4, 6);
  let n = e(7, 8, 5);
  for (let a = 0; a < 256; a++) {
    for (let o = 0; o < 256; o++) {
      let l = a * 256 + o;
      let c = n[a * 256 + ((o + 1) % 256)];
      let h = n[((a + 1) % 256) * 256 + o];
      t[l * 4] = clamp((i[l] - 0.5) * 1.9 + 0.5, 0, 1) * 255;
      t[l * 4 + 1] = clamp((n[l] - 0.5) * 1.7 + 0.5, 0, 1) * 255;
      t[l * 4 + 2] = clamp((n[l] - c) * 6 + 0.5, 0, 1) * 255;
      t[l * 4 + 3] = clamp((n[l] - h) * 6 + 0.5, 0, 1) * 255;
    }
  }
  let r = new THREE.DataTexture(t, 256, 256, THREE.RGBAFormat);
  r.wrapS = r.wrapT = THREE.RepeatWrapping;
  r.magFilter = THREE.LinearFilter;
  r.minFilter = THREE.LinearMipmapLinearFilter;
  r.generateMipmaps = true;
  r.anisotropy = 4;
  r.needsUpdate = true;
  shared.uNoise.value = r;
  return r;
}
