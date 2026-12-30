// The land: heights, the photos taken from the air (nearest ones first), water, trees and buildings.

import { FONT } from './font.js';
import { Highway } from './highway.js';
import { LAND_GLSL, hash, shared } from './light.js';
import { BASE_HEIGHT, HILLS, MAP, MAP_MIDDLE, clamp, mix, onMap, rand } from './maths.js';
import { BLEND, fromBase64 } from './mesh.js';
import { RUNWAYS } from './places.js';
import { THREE } from './three.js';

export const scratchV = new THREE.Vector3();
export const PHOTO_SIZE = {
  c: 6000,
  n: 3000,
  h: 1500,
};
export const PHOTO_REACH = {
  c: 24000,
  n: 6500,
  h: 3400,
};
export const HEIGHT_STEP = 23.4375;
export const HEIGHTS_W = 1537;
export const HEIGHTS_H = 2305;
export const MASK_W = 3072;
export const MASK_H = 4608;
export const LAND_VERTEX = `
varying vec3 vW; uniform float uHole;
void main(){ vec3 p=position; vec2 a=abs(p.xz-vec2(-6000.,15000.)); if(uHole>0.&&a.x<17900.&&a.y<26900.)p.y-=400.; vW=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
export const LAND_FRAGMENT = `
${LAND_GLSL}
varying vec3 vW; uniform sampler2D map,nrm,mask; uniform sampler2D uDet; uniform vec4 tile,ntile; uniform float uHole,uDetK; uniform vec3 uJet;
void main(){
  vec3 rel=vW-cameraPosition; float dist=length(rel); vec3 V=rel/dist;
  vec3 al=pow(texture2D(map,(vW.xz-tile.xy)*tile.zw).rgb,vec3(2.2));
  vec3 N=normalize(texture2D(nrm,(vW.xz-ntile.xy)*ntile.zw).xyz*2.-1.);
  float w=0.,mk=0.; vec2 cuv=MUV(vW.xz);
  if(uHole<.5){
    mk=texture2D(mask,cuv).r; w=smoothstep(.35,.62,mk);
    float f=1.-smoothstep(150.,1700.,dist);
    if(f>0.&&w<1.){
      vec4 n1=texture2D(uNoise,vW.xz/23.);
      if(uDetK>.5){
        // pick grass, bare ground or pavement from the photo's own colour and lay that surface's real pattern over it
        float mx=max(al.r,max(al.g,al.b)),mn=min(al.r,min(al.g,al.b)),sat=(mx-mn)/max(mx,.004),gr=smoothstep(-.10,.10,(al.g-max(al.r*.98,al.b))/max(mx,.004)),gy=(1.-gr)*(1.-smoothstep(.10,.26,sat)); vec3 k=vec3(gr,1.-gr-gy,gy);
        float fine=1.-smoothstep(90.,620.,dist),d2=dot(texture2D(uDet,vW.zx/19.3+.37).rgb,k)*2.,d1=fine>0.?dot(texture2D(uDet,vW.xz/4.7).rgb,k)*2.:1.;
        al*=mix(1.,d2*(.72+.56*n1.g),f*.80)*mix(1.,d1,fine*.92); al*=mix(vec3(1.),mix(vec3(1.10,1.02,.80),vec3(.90,1.02,1.02),n1.r),gr*f*.55);
        N=normalize(N+vec3(n1.b-.5+(d1-1.)*.62,0.,n1.a-.5+(d1-1.)*.62)*f*1.05);
      } else { al*=mix(1.,.55+.9*n1.g,f*.6); }
    }
  }
  al=mix(vec3(dot(al,vec3(.32,.58,.10))),al,.84)*vec3(.80,.83,.90); al*=1.-.42*smoothstep(.20,.72,dot(al,vec3(.33))); float sh=cloudShade(vW.xz),gs=uHole<.5?groundShade(vW,N):1.;
  vec2 jd=vW.xz-(uJet.xz-uSun.xz/max(uSun.y,.12)*(uJet.y-vW.y)); float jh=max(uJet.y-vW.y,0.);
  sh*=1.-.88*exp(-dot(jd,jd)/(42.+jh*1.2))*smoothstep(720.,24.,jh);
  float bn=uHole<.5?burnt(vW.xz):0.,em=0.; if(bn>0.){ float n1=texture2D(uNoise,vW.xz/211.).g,n2=texture2D(uNoise,mat2(.8,.6,-.6,.8)*vW.xz/53.).r*.55+texture2D(uNoise,vW.zx/19.+n1*.6).b*.45; bn=clamp(bn*1.35-(1.-bn)*n1*.9,0.,1.)*(1.-w); al=mix(al,vec3(.030,.026,.024)*(.45+1.3*n2),bn*.94); em=bn*smoothstep(.52,.66,n2)*smoothstep(.35,.60,n1)*exp(-(uT-uBurn[0].w)/7.); }
  vec3 c=al*(ambient(N)*(.64+.36*gs)+uSunC*max(dot(N,uSun),0.)*1.16*sh*gs+blastLight(vW,N))+vec3(2.4,.46,.05)*em;
  if(w>0.){
    float k=1.-smoothstep(1500.,9000.,dist),nr=1.-smoothstep(120.,900.,dist),sm=textureLod(mask,cuv,2.6).r,deepness=smoothstep(.58,.985,sm);
    float gust=.65+.7*texture2D(uNoise,vW.xz/1900.+uT*.0011).r; vec4 a=texture2D(uNoise,vW.xz/95.+uT*vec2(.013,.009)),b=texture2D(uNoise,vW.zx/31.-uT*vec2(.021,.017)),d=texture2D(uNoise,vW.xz/8.3+uT*vec2(.05,-.043));
    vec2 sl=((a.ba-.5)*.30+(b.ba-.5)*.24+(d.ba-.5)*(.26+.5*uRain)*nr)*gust; vec3 n=normalize(vec3(sl.x,1.,sl.y)*vec3(.35+k*.65,1.,.35+k*.65));
    float fr=.022+.978*pow(1.-max(dot(-V,n),0.),5.); vec3 R=reflect(V,n); R.y=abs(R.y);
    // the far shore's wooded hills show in the reflection at low angles
    vec3 hill=vec3(.022,.046,.020)*(uAmb*1.3+uSunC*.7),sky=mix(skyCol(R),hill,smoothstep(.15,.015,R.y)*.6*smoothstep(300.,1600.,dist)*(1.-smoothstep(9000.,16000.,dist)));
    vec3 body=vec3(.008,.044,.054)*(uAmb*1.25+uSunC*.55*sh)+uSunC*vec3(.002,.018,.013)*max(.4+sl.x*3.,0.)*sh; vec3 shoal=al*vec3(.62,.86,.74)*(uAmb*.9+uSunC*.55*sh);
    vec3 wc=mix(mix(shoal,body,.35+.65*deepness),sky,clamp(fr,0.,1.));
    float sp=max(dot(R,uSun),0.); wc+=uSunC*(pow(sp,140.)*11.+pow(sp,16.)*.42+pow(sp,520.)*step(.62,d.g)*nr*36.)*sh; wc=mix(wc,sky,clamp(fr,0.,1.)*.18);
    // foam lapping at the bank, and a few whitecaps in the gusts
    float lap=.5+.5*sin(uT*.55+a.r*14.),foam=smoothstep(.36,.50,mk)*(1.-smoothstep(.56+.10*lap,.74+.12*lap,mk))*smoothstep(.34,.64,b.g*.45+d.g*.6)*(1.-smoothstep(400.,1900.,dist))*.72; foam+=smoothstep(.84,.98,b.g*.55+d.g*.40+gust*.18)*nr*deepness*.38;
    wc=mix(wc,vec3(.80,.84,.84)*(uAmb+uSunC*.62*sh),clamp(foam,0.,1.)); wc+=blastLight(vW,vec3(0.,1.,0.))*.10;
    c=mix(c,wc,w);
  }
  if(uRain>0.&&w<1.){ float mx=max(al.r,max(al.g,al.b)),pv=smoothstep(.06,.20,al.g)*(1.-smoothstep(.10,.34,(mx-min(al.r,min(al.g,al.b)))/max(mx,.01))); vec3 n=normalize(N+vec3(texture2D(uNoise,vW.xz/37.).ba-.5,0.).xzy*.10); c*=1.-.20*uRain; c+=skyCol(reflect(V,n))*(.02+.98*pow(1.-max(dot(-V,n),0.),5.))*(.10+.62*pv)*uRain*(1.-w); }
  if(uNight>0.&&uHole>.5){ float mx=max(al.r,max(al.g,al.b)),pv=smoothstep(.10,.24,al.g)*(1.-smoothstep(.10,.34,(mx-min(al.r,min(al.g,al.b)))/max(mx,.01))); c+=vec3(1.,.66,.34)*pv*smoothstep(.45,.85,texture2D(uNoise,vW.xz/900.).g)*.35; }
  gl_FragColor=vec4(applyHaze(c,rel,cameraPosition.y),1.);
}`;
export const lampMaterial = (s) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    ...BLEND,
    uniforms: shared,
    vertexShader: `${LAND_GLSL} uniform float uPx; attribute vec4 c; ${s ? 'attribute vec3 d;' : ''} varying vec3 vC; varying float vB;
    void main(){ vec3 r=position-cameraPosition; float l=length(r),px=uPx*c.a*2100./max(l,20.),s=clamp(px,1.6*uPx,34.*uPx); gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); gl_PointSize=s; vB=smoothstep(4.,16.,s/uPx);
    float k=pow(min(1.,px/s),.72)*1.25*(1.-hazeAmt(r,cameraPosition.y))*(1.-smoothstep(17000.,24000.,l)); ${s ? 'k*=dot(d,d)<.1?1.:smoothstep(-.05,.55,dot(-r/l,d));' : ''} vC=c.rgb*k; if(k<.004||burnt(position.xz)>.12)gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader:
      'varying vec3 vC; varying float vB; void main(){ if(gl_FragCoord.z<.031)discard; vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); if(r>1.)discard; float a=mix(1.-r*.6,exp(-r*7.)*(1.-r)*.62,vB); gl_FragColor=vec4(vC*a+(vC*1.5+.5*max(vC.r,vC.g))*exp(-r*60.)*vB,1.); }',
  });
const fileAt = (name) => new URL(`../assets/${name}`, import.meta.url).href;
function readFile(name) {
  const l = new THREE.FileLoader();
  l.setResponseType('arraybuffer');
  return l.loadAsync(fileAt(name));
}
export class Land {
  constructor(t, e, i) {
    this.scene = t;
    this.r = e;
    this.q = i;
    this.jetPos = {
      value: new THREE.Vector3(),
    };
    this.loaded = 0;
    this.total = 14000000;
    this.eye = {
      value: new THREE.Vector3(),
    };
    this.bigs = [];
    this.burns = [];
    this.undo = [];
  }
  // one of the land's files, whole; 'json' reads it
  async get(name, kind) {
    const buf = await readFile(name);
    this.tick(buf.byteLength);
    return kind === 'json' ? JSON.parse(new TextDecoder().decode(buf)) : buf;
  }
  tick(t) {
    this.loaded += t;
    this.onprogress?.(Math.min(1, this.loaded / this.total));
  }
  async load(t, e) {
    this.onprogress = t;
    let i = await this.get('t/tiles.json', 'json');
    this.initPhotos(i.photos);
    this.total = i.base + this.wanted(e, 0.55).reduce((_, T) => _ + T.bytes, 0);
    let n = [
      this.get('t/height.json', 'json'),
      this.get('t/mask.png'),
      this.get('t/low.webp'),
      this.get('t/far.webp'),
      this.get('t/bld.json', 'json'),
      this.get('t/big.json', 'json'),
      this.get('t/roads.json', 'json'),
      this.get('t/i49.json', 'json'),
      this.get('t/det.jpg'),
      this.get('t/bld.jpg'),
    ];
    let r = this.settle(e);
    let [a, o, l, c, h, d, u, m, x, y] = await Promise.all(n);
    this.roads = u;
    this.decodeHeights(fromBase64(a.d));
    let f = (_) =>
      createImageBitmap(new Blob([_]), {
        colorSpaceConversion: 'none',
      });
    let [b, v, M] = await Promise.all([f(o), f(l), f(c)]);
    this.lowImg = v;
    {
      let _ = new OffscreenCanvas(1, 1);
      _.width = MASK_W;
      _.height = MASK_H;
      let T = _.getContext('2d', {
        willReadFrequently: true,
      });
      T.drawImage(b, 0, 0);
      b.close();
      this.water = new Uint8Array(MASK_W * MASK_H);
      this.tree = new Uint8Array(MASK_W * MASK_H);
      for (let S = 0; S < MASK_H; S += 512) {
        let w = T.getImageData(0, S, MASK_W, 512).data;
        let p = S * MASK_W;
        for (let C = 0, A = MASK_W * 512; C < A; C++) {
          this.water[p + C] = w[C * 4];
          this.tree[p + C] = w[C * 4 + 1];
        }
      }
      _.width = _.height = 1;
    }
    let g = (_) => {
      _.flipY = false;
      _.generateMipmaps = true;
      _.magFilter = THREE.LinearFilter;
      _.minFilter = THREE.LinearMipmapLinearFilter;
      _.anisotropy = 4;
      _.needsUpdate = true;
      return _;
    };
    let E = (_) => g(new THREE.Texture(_));
    this.maskTex.value = g(new THREE.DataTexture(this.water, MASK_W, MASK_H, THREE.RedFormat));
    this.lowTex.value = E(v);
    this.farTex = E(M);
    this.farImg = M;
    for (let [_, T] of [
      ['uDet', x],
      ['uBld', y],
    ]) {
      let S = E(
        await createImageBitmap(new Blob([T]), {
          colorSpaceConversion: 'none',
        }),
      );
      S.wrapS = S.wrapT = THREE.RepeatWrapping;
      S.anisotropy = 8;
      shared[_].value = S;
    }
    await r;
    this.show();
    this.hwy = new Highway(m, this);
    this.buildTerrain();
    this.buildRunway();
    this.hwy.build(this.scene);
    this.buildSky();
    this.buildClouds();
    this.buildBuildings(fromBase64(h.d), d);
    this.buildTrees();
  }
  initPhotos(t) {
    this.maskTex = {
      value: null,
    };
    this.lowTex = {
      value: null,
    };
    this.photos = {};
    this.faces = {};
    this.busy = 0;
    this.arrived = [];
    this.cb = {};
    this.turn = 0;
    this.pt = 0;
    for (let n in t) {
      let r = n[0];
      if (r === 'h' && !this.q.hi) {
        continue;
      }
      let [a, o] = n.slice(1).split('_').map(Number);
      let l = PHOTO_SIZE[r];
      this.photos[n] = {
        n: n,
        k: r,
        s: l,
        x: MAP.x0 + a * l,
        z: MAP.z0 + o * l,
        bytes: t[n],
        state: 0,
        tex: null,
      };
    }
    let e = (n, r, a) => this.photos[n + Math.floor((r - MAP.x0) / PHOTO_SIZE[n]) + '_' + Math.floor((a - MAP.z0) / PHOTO_SIZE[n])];
    this.tileOf = (n, r) => {
      n = clamp(n, MAP.x0, MAP.x1 - 1);
      r = clamp(r, MAP.z0, MAP.z1 - 1);
      return (e('h', n, r) || e('n', n, r) || e('c', n, r)).n;
    };
    for (let n in this.photos) {
      let r = this.photos[n];
      let a = r.x + 9;
      let o = r.z + 9;
      this.faces[n] = {
        n: n,
        map: {
          value: null,
        },
        tile: {
          value: new THREE.Vector4(),
        },
        chain: ['h', 'n', 'c']
          .slice(['h', 'n', 'c'].indexOf(r.k))
          .map((l) => e(l, a, o))
          .filter(Boolean),
      };
    }
    let i = this.r.getContext();
    this.aniso = Math.min(this.q.aniso, this.r.capabilities.getMaxAnisotropy());
    this.ws = [];
    if (i.getExtension('WEBGL_compressed_texture_s3tc') && typeof OffscreenCanvas !== 'undefined') {
      for (let r = 0; r < clamp((navigator.hardwareConcurrency || 4) - 1, 1, 4); r++) {
        try {
          let a = new Worker(new URL('./photo-worker.js', import.meta.url));
          a.onmessage = (o) => {
            this.cb[o.data.id]?.(o.data);
            delete this.cb[o.data.id];
          };
          a.onerror = () => {
            for (let o in this.cb) {
              this.cb[o]({
                err: 1,
              });
            }
            this.cb = {};
            this.ws = [];
          };
          this.ws.push(a);
        } catch {}
      }
    }
  }
  reach(t) {
    return PHOTO_REACH[t] * (t === 'c' ? 1 : clamp(this.q.lod, 0.6, 1.15));
  }
  far(t, e) {
    return Math.hypot(Math.max(t.x - e.x, 0, e.x - t.x - t.s), Math.max(t.z - e.z, 0, e.z - t.z - t.s), Math.max(0, e.y - 300) * 0.7);
  }
  wanted(t, e = 1) {
    let i = [];
    for (let n in this.photos) {
      let r = this.photos[n];
      let a = this.far(r, t) / this.reach(r.k);
      if (a < e) {
        r.d = a + (r.k === 'c' ? 0 : r.k === 'n' ? 0.12 : 0.24);
        i.push(r);
      }
    }
    return i.sort((n, r) => n.d - r.d);
  }
  async file(t) {
    return new Blob([await readFile('t/' + t.n + '.webp')], { type: 'image/webp' });
  }
  async fetchPhoto(t) {
    t.state = 1;
    this.busy++;
    try {
      let e = await this.file(t);
      let i;
      if (this.first) {
        this.tick(t.bytes);
      }
      if (this.ws.length) {
        let n = await new Promise((r) => {
          this.cb[t.n] = r;
          this.ws[this.turn++ % this.ws.length].postMessage({
            id: t.n,
            buf: e,
            max: this.q.tex,
          });
        });
        if (!n.err) {
          i = new THREE.CompressedTexture(n.mips, n.size, n.size, THREE.RGB_S3TC_DXT1_Format);
          i.onUpdate = () => {
            i.mipmaps = [];
            i.onUpdate = null;
          };
        }
      }
      if (!i) {
        let n = Math.min(this.q.tex, 1024);
        i = new THREE.Texture(
          await createImageBitmap(e, {
            resizeWidth: n,
            resizeHeight: n,
          }),
        );
        i.generateMipmaps = true;
      }
      i.minFilter = THREE.LinearMipmapLinearFilter;
      i.magFilter = THREE.LinearFilter;
      i.flipY = false;
      i.anisotropy = this.aniso;
      i.needsUpdate = true;
      t.tex = i;
      this.arrived.push(t);
    } catch (e) {
      t.state = 0;
      t.wait = performance.now() + 4000;
      if (this.first) {
        throw e;
      }
    }
    this.busy--;
  }
  land(t) {
    this.r.initTexture(t.tex);
    t.state = 2;
  }
  show() {
    for (let t in this.faces) {
      let e = this.faces[t];
      let i = e.chain.find((n) => n.state === 2);
      if (i) {
        e.map.value = i.tex;
        e.tile.value.set(i.x, i.z, 1 / i.s, 1 / i.s);
      } else {
        e.map.value = this.lowTex.value;
        e.tile.value.set(MAP.x0, MAP.z0, 1 / MAP.w, 1 / MAP.h);
      }
    }
  }
  async settle(t) {
    this.first = true;
    let e = this.wanted(t, 0.55);
    await Promise.all(
      Array.from(
        {
          length: 6,
        },
        async () => {
          for (; e.length;) {
            await this.fetchPhoto(e.shift());
          }
        },
      ),
    );
    this.first = false;
    for (let i of this.arrived.splice(0)) {
      this.land(i);
    }
  }
  ready(t) {
    return this.wanted(t, 0.4).every((e) => e.state === 2);
  }
  stream(t, e, i) {
    if (this.arrived.length) {
      this.land(this.arrived.shift());
      this.show();
    }
    if ((this.pt -= i) > 0) {
      return;
    }
    this.pt = 0.2;
    let n = performance.now();
    let r = scratchV.copy(t).addScaledVector(e, 5);
    let a = 5 - this.busy - this.arrived.length;
    let o = 0;
    let l = false;
    for (let c of this.wanted(r)) {
      if (o >= a) {
        break;
      }
      if (c.state === 0 && !(c.wait > n)) {
        this.fetchPhoto(c);
        o++;
      }
    }
    for (let c in this.photos) {
      let h = this.photos[c];
      if (h.state === 2 && Math.min(this.far(h, t), this.far(h, r)) > this.reach(h.k) * 1.25 + 1200) {
        h.state = 0;
        h.old = h.tex;
        l = true;
      }
    }
    if (l) {
      this.show();
      for (let c in this.photos) {
        let h = this.photos[c];
        if (h.old) {
          h.old.dispose();
          h.old = null;
          if (h.state === 0) {
            h.tex = null;
          }
        }
      }
    }
  }
  decodeHeights(t) {
    let e = 0;
    let i = (n, r) => {
      let a = new Int32Array(n * r);
      let o = new Float32Array(n * r);
      for (let l = 0, c = 0; l < r; l++) {
        for (let h = 0; h < n; h++, c++) {
          let d = 0;
          let u = 0;
          let m;
          do {
            m = t[e++];
            d |= (m & 127) << u;
            u += 7;
          } while (m & 128);
          let x = h && l ? a[c - 1] + a[c - n] - a[c - n - 1] : h ? a[c - 1] : l ? a[c - n] : 0;
          a[c] = x + (d & 1 ? -(d + 1) / 2 : d / 2);
          o[c] = (a[c] * 0.1 + 200 - BASE_HEIGHT) * HILLS;
        }
      }
      return o;
    };
    this.h = i(HEIGHTS_W, HEIGHTS_H);
    this.hf = i(513, 513);
  }
  heightAt(t, e) {
    if (!onMap(t, e)) {
      let d = clamp((t - MAP_MIDDLE.x + MAP_MIDDLE.r) / 187.5, 0, 511.99);
      let u = clamp((e - MAP_MIDDLE.z + MAP_MIDDLE.r) / 187.5, 0, 511.99);
      let m = d | 0;
      let x = u | 0;
      let y = x * 513 + m;
      let f = d - m;
      let b = u - x;
      let v = this.hf;
      return mix(mix(v[y], v[y + 1], f), mix(v[y + 513], v[y + 514], f), b);
    }
    let i = clamp((t - MAP.x0) / HEIGHT_STEP, 0, HEIGHTS_W - 1.01);
    let n = clamp((e - MAP.z0) / HEIGHT_STEP, 0, HEIGHTS_H - 1.01);
    let r = i | 0;
    let a = n | 0;
    let o = a * HEIGHTS_W + r;
    let l = i - r;
    let c = n - a;
    let h = this.h;
    return mix(mix(h[o], h[o + 1], l), mix(h[o + HEIGHTS_W], h[o + HEIGHTS_W + 1], l), c);
  }
  isWater(t, e) {
    return onMap(t, e, 1) && this.water[((((e - MAP.z0) / MAP.h) * MASK_H) | 0) * MASK_W + ((((t - MAP.x0) / MAP.w) * MASK_W) | 0)] > 128;
  }
  radarMap(t, e, i, n, r) {
    let a = this.lowImg;
    let o = a.width / MAP.w;
    let l = n / r;
    t.drawImage(a, (e - l - MAP.x0) * o, (i - l - MAP.z0) * o, 2 * l * o, 2 * l * o, -n, -n, 2 * n, 2 * n);
  }
  normalTex(t, e, i, n) {
    let r = new Uint8Array(e * i * 4);
    for (let o = 0; o < i; o++) {
      for (let l = 0; l < e; l++) {
        let c = t[o * e + Math.max(0, l - 1)];
        let h = t[o * e + Math.min(e - 1, l + 1)];
        let d = t[Math.max(0, o - 1) * e + l];
        let u = t[Math.min(i - 1, o + 1) * e + l];
        let m = ((c - h) / (2 * n)) * 1.25;
        let x = ((d - u) / (2 * n)) * 1.25;
        let y = 1 / Math.sqrt(m * m + 1 + x * x);
        let f = (o * e + l) * 4;
        r[f] = (m * y * 0.5 + 0.5) * 255;
        r[f + 1] = (y * 0.5 + 0.5) * 255;
        r[f + 2] = (x * y * 0.5 + 0.5) * 255;
        r[f + 3] = 255;
      }
    }
    let a = new THREE.DataTexture(r, e, i);
    a.magFilter = THREE.LinearFilter;
    a.minFilter = THREE.LinearMipmapLinearFilter;
    a.generateMipmaps = true;
    a.anisotropy = 4;
    a.needsUpdate = true;
    return a;
  }
  terrainMat(t, e) {
    return new THREE.ShaderMaterial({
      vertexShader: LAND_VERTEX,
      fragmentShader: LAND_FRAGMENT,
      side: THREE.DoubleSide,
      uniforms: {
        ...shared,
        map: t.map,
        tile: t.tile,
        nrm: {
          value: e ? this.nrmF : this.nrm,
        },
        mask: this.maskTex,
        uJet: this.jetPos,
        uHole: {
          value: e ? 1 : 0,
        },
        ntile: {
          value: e
            ? new THREE.Vector4(
                MAP_MIDDLE.x - MAP_MIDDLE.r - 93.75,
                MAP_MIDDLE.z - MAP_MIDDLE.r - 93.75,
                1 / (513 * 187.5),
                1 / (513 * 187.5),
              )
            : new THREE.Vector4(
                MAP.x0 - HEIGHT_STEP / 2,
                MAP.z0 - HEIGHT_STEP / 2,
                1 / (HEIGHTS_W * HEIGHT_STEP),
                1 / (HEIGHTS_H * HEIGHT_STEP),
              ),
        },
      },
    });
  }
  buildTerrain() {
    this.nrm = this.normalTex(this.h, HEIGHTS_W, HEIGHTS_H, HEIGHT_STEP);
    this.nrmF = this.normalTex(this.hf, 513, 513, 187.5);
    this.mats = {};
    this.idx = {};
    for (let o of [64, 32, 16, 8]) {
      let l = o + 1;
      let c = [];
      for (let u = 0; u < o; u++) {
        for (let m = 0; m < o; m++) {
          let x = u * l + m;
          c.push(x, x + l, x + 1, x + 1, x + l, x + l + 1);
        }
      }
      let h = l * l;
      let d = [(u) => u, (u) => o * l + u, (u) => u * l, (u) => u * l + o];
      for (let u of d) {
        for (let m = 0; m < o; m++) {
          c.push(u(m), u(m + 1), h + m, h + m, u(m + 1), h + m + 1);
        }
        h += l;
      }
      this.idx[o] = new THREE.BufferAttribute(new Uint16Array(c), 1);
    }
    this.squares = [];
    let t = (this.terrain = new THREE.Group());
    this.scene.add(t);
    for (let o = 0; o < 9; o++) {
      for (let l = 0; l < 6; l++) {
        let c = {
          i: l,
          j: o,
          x: MAP.x0 + l * 6000,
          z: MAP.z0 + o * 6000,
          s: 6000,
          lod: 8,
          geo: {
            8: this.sheet(l * 256, o * 256, 256, 8),
          },
          parts: null,
          near: false,
        };
        c.m = new THREE.Mesh(c.geo[8], this.ground('c' + l + '_' + o));
        c.m.matrixAutoUpdate = false;
        t.add(c.m);
        this.squares.push(c);
      }
    }
    let e = 257;
    let i = new Float32Array(e * e * 3);
    let n = [];
    for (let o = 0; o < e; o++) {
      for (let l = 0; l < e; l++) {
        let c = (o * e + l) * 3;
        i[c] = MAP_MIDDLE.x - MAP_MIDDLE.r + l * 375;
        i[c + 1] = this.hf[o * 2 * 513 + l * 2];
        i[c + 2] = MAP_MIDDLE.z - MAP_MIDDLE.r + o * 375;
        if (l < e - 1 && o < e - 1) {
          let h = o * e + l;
          n.push(h, h + e, h + 1, h + 1, h + e, h + e + 1);
        }
      }
    }
    let r = new THREE.BufferGeometry();
    r.setAttribute('position', new THREE.BufferAttribute(i, 3));
    r.setIndex(n);
    let a = new THREE.Mesh(
      r,
      this.terrainMat(
        {
          map: {
            value: this.farTex,
          },
          tile: {
            value: new THREE.Vector4(MAP_MIDDLE.x - MAP_MIDDLE.r, MAP_MIDDLE.z - MAP_MIDDLE.r, 0.5 / MAP_MIDDLE.r, 0.5 / MAP_MIDDLE.r),
          },
        },
        true,
      ),
    );
    a.frustumCulled = false;
    this.scene.add(a);
  }
  ground(t) {
    return (this.mats[t] ||= this.terrainMat(this.faces[t]));
  }
  sheet(t, e, i, n) {
    let r = i / n;
    let a = r + 1;
    let o = new Float32Array((a * a + 4 * a) * 3);
    let l = this.h;
    let c = 0;
    let h = 1000000000;
    let d = -1000000000;
    let u = (f, b, v) => {
      let M = t + f * n;
      let g = e + b * n;
      let E = l[g * HEIGHTS_W + M];
      o[c++] = MAP.x0 + M * HEIGHT_STEP;
      o[c++] = E - v;
      o[c++] = MAP.z0 + g * HEIGHT_STEP;
      if (E < h) {
        h = E;
      }
      if (E > d) {
        d = E;
      }
    };
    for (let f = 0; f < a; f++) {
      for (let b = 0; b < a; b++) {
        u(b, f, 0);
      }
    }
    let m = 40 + n * 14;
    for (let f = 0; f < a; f++) {
      u(f, 0, m);
    }
    for (let f = 0; f < a; f++) {
      u(f, r, m);
    }
    for (let f = 0; f < a; f++) {
      u(0, f, m);
    }
    for (let f = 0; f < a; f++) {
      u(r, f, m);
    }
    let x = new THREE.BufferGeometry();
    let y = (i * HEIGHT_STEP) / 2;
    x.setAttribute('position', new THREE.BufferAttribute(o, 3));
    x.setIndex(this.idx[r]);
    x.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(MAP.x0 + t * HEIGHT_STEP + y, (h + d) / 2, MAP.z0 + e * HEIGHT_STEP + y),
      y * 1.427 + (d - h) / 2,
    );
    return x;
  }
  split(t) {
    t.parts = [];
    for (let e = 0; e < 4; e++) {
      for (let i = 0; i < 4; i++) {
        let n = t.i * 256 + i * 64;
        let r = t.j * 256 + e * 64;
        let a = t.x + (i + 0.5) * 1500;
        let o = t.z + (e + 0.5) * 1500;
        let l = {
          4: this.sheet(n, r, 64, 4),
        };
        let c = new THREE.Mesh(l[4], this.ground(this.tileOf(a, o)));
        c.matrixAutoUpdate = false;
        c.visible = false;
        this.terrain.add(c);
        t.parts.push({
          gx: n,
          gy: r,
          cx: a,
          cz: o,
          m: c,
          lod: 4,
          geo: l,
        });
      }
    }
  }
  shape(t) {
    let e = this.q.lod;
    let i = 0;
    for (let n of this.squares) {
      let r = Math.hypot(Math.max(n.x - t.x, 0, t.x - n.x - 6000), Math.max(n.z - t.z, 0, t.z - n.z - 6000), (t.y - 100) * 0.8);
      let a = r < (n.near ? 6300 : 5700) * e;
      if (a !== n.near) {
        if (a && !n.parts) {
          if (i > 0 && r > 2500) {
            continue;
          }
          this.split(n);
          i += 4;
        }
        n.near = a;
        n.m.visible = !a;
        for (let o of n.parts) {
          o.m.visible = a;
        }
        if (!a) {
          for (let o of n.parts) {
            for (let l of [1, 2]) {
              if (o.geo[l]) {
                o.geo[l].dispose();
                delete o.geo[l];
              }
            }
            o.lod = 4;
            o.m.geometry = o.geo[4];
          }
        }
      }
      if (!a) {
        let o = r < 11500 * e ? 4 : 8;
        if (o !== n.lod) {
          if (!n.geo[o]) {
            if (i >= 4) {
              continue;
            }
            n.geo[o] = this.sheet(n.i * 256, n.j * 256, 256, o);
            i += 4;
          }
          n.m.geometry = n.geo[o];
          n.lod = o;
        }
        continue;
      }
      for (let o of n.parts) {
        let l = Math.hypot(o.cx - t.x, o.cz - t.z, (t.y - 100) * 0.8) - 700;
        let c = l < 2600 * e ? 1 : l < 5600 * e ? 2 : 4;
        if (c !== o.lod && (i < 4 || o.geo[c])) {
          if (!o.geo[c]) {
            o.geo[c] = this.sheet(o.gx, o.gy, 64, c);
            i++;
          }
          o.m.geometry = o.geo[c];
          o.lod = c;
        }
      }
    }
  }
  buildRunway() {
    for (let t of RUNWAYS) {
      if (t.paint) {
        this.paintRunway(t);
      }
    }
  }
  paintRunway(t) {
    let [e, i] = t.n;
    let [n, r] = t.s;
    let a = t.half;
    let o = Math.hypot(n - e, r - i);
    let l = (n - e) / o;
    let c = (r - i) / o;
    let h = Math.round(o / 20);
    let d = [];
    let u = [];
    let m = [];
    for (let M = 0; M <= h; M++) {
      for (let g of [-1, 1]) {
        let E = (M / h) * o;
        let _ = e + l * E - c * g * a;
        let T = i + c * E + l * g * a;
        d.push(_, this.heightAt(_, T) + 0.16, T);
        u.push(g * a, E);
        if (M < h && g > 0) {
          let S = M * 2;
          m.push(S, S + 1, S + 2, S + 2, S + 1, S + 3);
        }
      }
    }
    let x = new OffscreenCanvas(1, 1);
    x.width = 512;
    x.height = 256;
    let y = x.getContext('2d');
    y.fillStyle = '#000';
    y.fillRect(0, 0, 512, 256);
    y.fillStyle = '#fff';
    y.font = `700 250px ${FONT}`;
    y.textAlign = 'center';
    y.textBaseline = 'middle';
    y.fillText(t.no[0], 128, 138);
    y.fillText(t.no[1], 384, 138);
    let f = new THREE.BufferGeometry();
    f.setAttribute('position', new THREE.Float32BufferAttribute(d, 3));
    f.setAttribute('f', new THREE.Float32BufferAttribute(u, 2));
    f.setIndex(m);
    let b = new THREE.CanvasTexture(x);
    b.anisotropy = 8;
    let v = new THREE.Mesh(
      f,
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -12,
        uniforms: {
          ...shared,
          num: {
            value: b,
          },
          L: {
            value: o,
          },
          B: {
            value: a,
          },
        },
        vertexShader:
          'attribute vec2 f; varying vec2 vF; varying vec3 vR; void main(){ vF=f; vR=position-cameraPosition; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
        fragmentShader: `${LAND_GLSL} uniform sampler2D num,uDet; uniform float L,B; varying vec2 vF; varying vec3 vR;
        void main(){ float a=vF.y,e=min(a,L-a),x=vF.x,ax=abs(x); vec4 n=texture2D(uNoise,vF/vec2(13.,60.)),n2=texture2D(uNoise,vF/5.); vec3 al=vec3(.36,.355,.335)*(.72+.4*n.r)*(.86+.28*n2.g);
        al*=1.-.55*exp(-pow((ax-3.2)/2.6,2.))*smoothstep(90.,200.,e)*smoothstep(760.,330.,e)*(.5+n.g); al*=.90+.10*step(.012,fract(a/7.6))*step(.04,abs(fract(x/7.6)-.5));
        float w=0.; w=max(w,step(ax,.45)*step(fract((a-110.)/60.),.6)*step(110.,e)); w=max(w,step(6.,e)*step(e,51.)*step(1.8,ax)*step(ax,B>20.?19.8:min(13.8,B-1.5))*step(fract((ax-1.8)/3.),.58)); w=max(w,step(300.,e)*step(e,346.)*step(5.4,ax)*step(ax,min(11.,B-1.8))); w=max(w,step(B-1.2,ax)*step(ax,B-.4)); w=max(w,step(152.,e)*step(e,175.)*step(5.4,ax)*step(ax,min(11.,B-1.8))*step(fract((ax-5.4)/2.1),.8));
        if(e>62.&&e<82.&&ax<8.){ bool N=a<L*.5; vec2 u=vec2((N?x:-x)/-16.+.5,1.-(82.-e)/20.); u.x=clamp(u.x,0.,1.)*.5+(N?0.:.5); w=max(w,texture2D(num,vec2(u.x,1.-u.y)).r); }
        al=mix(al,vec3(.86),w*(.72+.28*n2.g)); al*=.75+.5*texture2D(uDet,vF/5.3).b; vec3 wp=vR+cameraPosition,up=vec3(0.,1.,0.); float gs=groundShade(wp,up); vec3 c=al*(ambient(up)*(.74+.26*gs)+uSunC*uSun.y*cloudShade(wp.xz)*gs+blastLight(wp,up)); if(uRain>0.){ vec3 V=normalize(vR),rn=normalize(vec3((n2.b-.5)*.10,1.,(n2.a-.5)*.10)); float pud=smoothstep(.42,.66,n.r*.6+n.g*.4); c*=1.-.34*uRain; c+=skyCol(reflect(V,rn))*(.02+.98*pow(1.-max(dot(-V,rn),0.),5.))*mix(.45,1.,pud)*uRain; } gl_FragColor=vec4(applyHaze(c,vR,cameraPosition.y),1.); }`,
      }),
    );
    v.frustumCulled = false;
    this.scene.add(v);
  }
  buildSky() {
    let t = new THREE.ShaderMaterial({
      uniforms: shared,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww; }',
      fragmentShader: `${LAND_GLSL} varying vec3 vD; void main(){ vec3 d=normalize(vD); vec3 c=d.y<0.?hazeCol(d):skyCol(d);
        if(uRain>0.){ if(d.y>.0){ vec2 p=d.xz/(d.y+.16); float n=texture2D(uNoise,p*.075+uT*.0011).r*.6+texture2D(uNoise,p.yx*.21-uT*.0017).g*.4,m=texture2D(uNoise,p*.023+.4).r; c*=mix(1.,.72+.62*n,smoothstep(.0,.22,d.y))*mix(1.12,.80,smoothstep(.35,.7,m)*smoothstep(.02,.3,d.y)); } c=mix(c,hazeCol(d),smoothstep(.24,-.02,d.y)*.7); gl_FragColor=vec4(c,1.); return; }
        float sd=dot(d,uSun); if(uNight<.5){c+=uSunC*smoothstep(.99985,.99993,sd)*28.; c+=uSunC*pow(max(sd,0.),14.)*exp(-max(d.y,0.)*1.7)*.22;}
        else {
          vec3 q=d*175.,i=floor(q),f=fract(q)-.5; float h=fract(sin(dot(i,vec3(12.9898,78.233,37.719)))*43758.5453),h2=fract(h*917.3),up=smoothstep(.03,.30,d.y);
          float st=step(.984,h)*smoothstep(.40,.05,length(f-(vec3(h2,fract(h*331.7),fract(h*77.9))-.5)*.4)); c+=mix(vec3(1.,.82,.62),vec3(.70,.84,1.),h2)*st*(.18+1.5*pow(h2,5.))*(.82+.18*sin(uT*(2.+h2*5.)+h*600.))*up;
          float mw=dot(d,normalize(vec3(.62,.34,-.71))),dust=texture2D(uNoise,d.xz*.9+d.y*.4).r; c+=vec3(.020,.022,.034)*exp(-mw*mw*22.)*smoothstep(.30,.80,dust)*up;
          float m=smoothstep(.99958,.99966,sd); vec3 mc=vec3(1.30,1.26,1.12)*(.62+.55*texture2D(uNoise,(d.xy-uSun.xy)*13.+.2).r); c=mix(c,mc,m); c+=vec3(.10,.12,.17)*pow(max(sd,0.),900.);
        }
        if(d.y>.02){ vec2 p=d.xz/(d.y+.12); float n=texture2D(uNoise,p*.045+uT*.0004).r*.6+texture2D(uNoise,p.yx*vec2(.17,.09)).g*.4;
          c=mix(c,uHaze*.7+uSunC*.42,smoothstep(.5,.85,n)*.5*smoothstep(.02,.3,d.y)); } c=mix(c,hazeCol(d),smoothstep(.28,-.04,d.y)*.34);
        gl_FragColor=vec4(c,1.); }`,
    });
    let e = (this.sky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 20), t));
    e.frustumCulled = false;
    e.renderOrder = 50;
    this.scene.add(e);
  }
  buildClouds() {
    let t = new OffscreenCanvas(1, 1);
    t.width = t.height = 256;
    let e = t.getContext('2d');
    let i = e.createImageData(256, 256);
    let n = shared.uNoise.value.image.data;
    for (let h = 0; h < 256; h++) {
      for (let d = 0; d < 256; d++) {
        let u = Math.hypot(d - 128, h - 128) / 128;
        let m = (n[(h * 256 + d) * 4] / 255) * 0.6 + (n[(((h * 2) & 255) * 256 + ((d * 2 + 90) & 255)) * 4 + 1] / 255) * 0.4;
        let x = clamp((1 - u) * 2.1 - (1 - m) * 1.35 + 0.12, 0, 1);
        let y = (h * 256 + d) * 4;
        i.data[y] = i.data[y + 1] = i.data[y + 2] = 130 + m * 125;
        i.data[y + 3] = x * 255 * clamp((1 - u) * 6, 0, 1);
      }
    }
    e.putImageData(i, 0, 0);
    let r = (this.puffTex = new THREE.CanvasTexture(t));
    r.generateMipmaps = true;
    r.minFilter = THREE.LinearMipmapLinearFilter;
    let a = [];
    let o = 0;
    for (let h = 0; h < this.q.clouds && o < 900; o++) {
      let d = rand(-30000, 30000);
      let u = rand(-30000, 30000);
      let m = 2100 + rand(900);
      let x = rand(0.6, 1.5);
      h++;
      let y = (7 + rand(9)) | 0;
      for (let f = 0; f < y; f++) {
        let b = rand(6.28);
        let v = Math.sqrt(Math.random()) * 900 * x;
        let M = Math.random() ** 1.6 * 420 * x * (1 - v / (1500 * x));
        a.push([d + Math.cos(b) * v, m + M, u + Math.sin(b) * v * 0.75, rand(420, 820) * x * (1 - M / 2200), M / (420 * x), rand(6.28)]);
      }
    }
    this.cl = a;
    let l = new THREE.InstancedBufferGeometry();
    l.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    l.setIndex([0, 1, 2, 0, 2, 3]);
    l.setAttribute('a', new THREE.InstancedBufferAttribute(new Float32Array(a.length * 4), 4));
    l.setAttribute('b', new THREE.InstancedBufferAttribute(new Float32Array(a.length * 2), 2));
    l.instanceCount = a.length;
    let c = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        ...shared,
        puff: {
          value: r,
        },
      },
      vertexShader: `attribute vec4 a; attribute vec2 b; varying vec2 vU; varying vec3 vR; varying float vH; varying vec2 vS;
        void main(){ vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),Up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
        float s=sin(b.y),c=cos(b.y); vec2 q=mat2(c,s,-s,c)*position.xy; vec3 p=a.xyz+(R*q.x+Up*q.y*.78)*a.w; vU=position.xy*.5+.5; vS=q; vH=b.x; vR=p-cameraPosition; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `${LAND_GLSL} uniform sampler2D puff; varying vec2 vU,vS; varying vec3 vR; varying float vH;
        void main(){ vec4 t=texture2D(puff,vU); float d=length(vR); vec3 V=vR/d; float s=pow(max(dot(V,uSun),0.),6.);
        float l=clamp(.42+vH*.45+vS.y*.28,0.,1.); vec3 c=mix(uAmb*.95+uHaze*.18,uAmb*.55+uSunC*.74,l)*(.62+.45*t.r)+uSunC*s*.35*(1.-t.a*.6);
        if(uRain>0.)c=mix(c,vec3(dot(c,vec3(.33)))*vec3(.60,.64,.69),uRain*.8+.1); if(gl_FragCoord.z<.031)discard; float a=t.a*(.8-.42*uRain)*smoothstep(60.,620.,d)*(1.-smoothstep(20000.,28500.,d)); if(a<.01)discard; gl_FragColor=vec4(mix(c,hazeCol(V),hazeAmt(vR,cameraPosition.y)*.75),a); }`,
    });
    this.clouds = new THREE.Mesh(l, c);
    this.clouds.frustumCulled = false;
    this.clouds.renderOrder = 5;
    this.scene.add(this.clouds);
    this.clT = 0;
  }
  sortClouds(t) {
    let e = t.position;
    let i = 60000;
    for (let a of this.cl) {
      a[0] -= Math.round((a[0] - e.x) / i) * i;
      a[2] -= Math.round((a[2] - e.z) / i) * i;
    }
    for (let a of this.cl) {
      a[6] = (a[0] - e.x) ** 2 + (a[1] - e.y) ** 2 + (a[2] - e.z) ** 2;
    }
    this.cl.sort((a, o) => o[6] - a[6]);
    let n = this.clouds.geometry.attributes.a;
    let r = this.clouds.geometry.attributes.b;
    this.cl.forEach((a, o) => {
      n.setXYZW(o, a[0], a[1], a[2], a[3]);
      r.setXY(o, a[4], a[5]);
    });
    n.needsUpdate = r.needsUpdate = true;
  }
  buildBuildings(t, e) {
    let i = new DataView(t.buffer, t.byteOffset);
    let n = 12;
    let r = 18;
    let a = 0;
    for (let R = 0; R < n * r; R++) {
      a += i.getUint32(R * 4, true);
    }
    let o = (this.hs = new Float32Array(a * 7));
    this.grid = new Map();
    let l = (R, L, P, F) => {
      for (let I = Math.floor((R - P) / 64); I <= Math.floor((R + P) / 64); I++) {
        for (let V = Math.floor((L - P) / 64); V <= Math.floor((L + P) / 64); V++) {
          let O = I * 4096 + V;
          let z = this.grid.get(O);
          if (!z) {
            this.grid.set(O, (z = []));
          }
          z.push(F);
        }
      }
    };
    let c = [];
    let h = [];
    let d = [];
    let u = (R, L, P, F, I) => {
      let V = c.length / 3;
      c.push(...R, ...L, ...P, ...F);
      h.push(I, I, I, I);
      d.push(V, V + 1, V + 2, V, V + 2, V + 3);
    };
    let m = 0.5;
    u([-m, 0, m], [m, 0, m], [m, 1, m], [-m, 1, m], 1);
    u([m, 0, -m], [-m, 0, -m], [-m, 1, -m], [m, 1, -m], 1);
    u([m, 0, m], [m, 0, -m], [m, 1, -m], [m, 1, m], 2);
    u([-m, 0, -m], [-m, 0, m], [-m, 1, m], [-m, 1, -m], 2);
    u([m, 1, m], [m, 1, -m], [0, 2, -m], [0, 2, m], 0);
    u([-m, 1, -m], [-m, 1, m], [0, 2, m], [0, 2, -m], 0);
    let x = c.length / 3;
    c.push(-m, 1, m, m, 1, m, 0, 2, m, m, 1, -m, -m, 1, -m, 0, 2, -m);
    h.push(0, 0, 0, 0, 0, 0);
    d.push(x, x + 1, x + 2, x + 3, x + 4, x + 5);
    let y = new THREE.BufferAttribute(new Float32Array(c), 3);
    let f = new THREE.BufferAttribute(new Float32Array(h), 1);
    let b = `vec3 p=position; float w=b.x,l=b.y,h=b.z,rf=c.w>.5?w*.30:.35; float e=fract(a.x*.137+a.z*.071); if(p.y>1.5)p.z*=1.-(e<.45?.92:.0)*min(1.,w/l);
        vec3 q=vec3(p.x*w,p.y<.5?-3.:p.y<1.5?h:h+rf,p.z*l); if(wal<.5&&p.y<1.5&&c.w>.5)q.xz*=vec2(1.+.7/w,1.+.7/l); float s=sin(b.w),k=cos(b.w); q=vec3(k*q.x-s*q.z,q.y,s*q.x+k*q.z)+a.xyz;`;
    let v = 'void main(){ gl_FragColor=vec4(1.); }';
    this.dHouse = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      colorWrite: false,
      vertexShader: `attribute float wal; attribute vec4 a,b,c; void main(){ ${b} gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
      fragmentShader: v,
    });
    this.dBig = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      colorWrite: false,
      vertexShader: 'void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
      fragmentShader: v,
    });
    let M = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: shared,
      vertexShader: `attribute float wal; attribute vec4 a,b; attribute vec4 c; varying vec3 vR,vC; varying vec4 vF; varying vec3 vWl;
        void main(){ ${b} vF=wal<.5?vec4(p.z*l,p.x*w*1.12,h,e):vec4((abs(wal-1.)<.5?p.x*w:p.z*l),p.y<.5?0.:h,h,e); vWl=vec3(wal,c.w,(abs(wal-1.)<.5?w:l)*.5);
        vC=pow(c.rgb,vec3(2.2)); vR=q-cameraPosition; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
      fragmentShader: `${LAND_GLSL} uniform sampler2D uBld; varying vec3 vR,vC; varying vec4 vF; varying vec3 vWl;
        float box2(vec2 p,vec2 c,vec2 h){ vec2 d=abs(p-c)-h; return step(max(d.x,d.y),0.); }
        void main(){ vec3 N=normalize(cross(dFdx(vR),dFdy(vR))); if(dot(N,vR)>0.)N=-N; float d=length(vR),e=vF.w,e2=fract(e*57.3),e3=fract(e*191.7),gl=0.,on=0.,e2x=0.; vec3 al,wp=vR+cameraPosition;
        if(vWl.x>.5){
          // brick, lap siding or stucco, in ordinary Arkansas house colours
          vec2 q=vF.xy/1.25; vec3 t=texture2D(uBld,q).rgb; bool brick=e<.44,side=e>=.44&&e<.88;
          if(brick){ al=e2<.35?vec3(.30,.135,.09):e2<.6?vec3(.36,.20,.13):e2<.8?vec3(.24,.13,.10):vec3(.42,.33,.25); al*=t.r*2.; } else if(side){ al=e2<.30?vec3(.62,.61,.57):e2<.48?vec3(.50,.46,.37):e2<.64?vec3(.34,.38,.38):e2<.80?vec3(.40,.42,.33):vec3(.23,.29,.35); al*=t.g*2.; } else al=mix(vec3(.55,.49,.39),vec3(.46,.42,.38),e2)*(.9+.2*texture2D(uNoise,vF.xy/3.).g);
          float nr=1.-smoothstep(750.,2100.,d),y=vF.y,bay=3.3,ix=floor(vF.x/bay+.5),lx=vF.x-ix*bay,r=fract(sin(ix*12.7+e*311.+vWl.x*4.1)*437.5),fl=floor(y/2.75),ly=y-fl*2.75,room=step(abs(ix*bay)+.95,vWl.z);
          if(nr>0.&&y>0.){
            float door=step(r,.16)*step(fl,.5)*vWl.y,gar=step(.84,r)*step(fl,.5)*vWl.y; vec2 p=vec2(lx,ly);
            if(door>.5){ float o=box2(p,vec2(0.,1.08),vec2(.62,1.16)),i=box2(p,vec2(0.,1.03),vec2(.48,1.03)); al=mix(al,vec3(.70),o*room*nr); al=mix(al,e3<.4?vec3(.22,.05,.04):e3<.7?vec3(.05,.08,.12):vec3(.16,.10,.06),i*room*nr); }
            else if(gar>.5){ float i=box2(p,vec2(0.,1.08),vec2(1.35,1.08)); vec3 gc=vec3(.60,.59,.56)*(.80+.20*step(.09,fract(ly/.54)))*(.92+.08*step(.05,fract((lx+1.35)/.675))); al=mix(al,gc,i*room*nr); }
            else { float o=box2(p,vec2(0.,1.52),vec2(.66,.80)),i=box2(p,vec2(0.,1.52),vec2(.54,.68)); float mull=step(.035,abs(lx))*step(.035,abs(ly-1.52)); al=mix(al,vec3(.68,.68,.66),o*room*nr); al=mix(al,vec3(.030,.038,.046),i*mull*room*nr); gl=i*mull*room*nr; e2x=fract(r*37.7); on=gl*step(.52,fract(r*13.7+e*5.3)); }
            al*=mix(1.,.62,step(y,.32)*nr); }
          al*=(.66+.34*smoothstep(-.2,1.7,y))*(1.-.42*smoothstep(vF.z-.75,vF.z-.02,y));              // grime at the footing, shade under the eaves
        } else { al=vC*(vWl.y>.5?.55+.9*texture2D(uBld,vF.xy/2.9).b:.85+.3*texture2D(uNoise,vF.xy/6.).g); if(vWl.y>.5)al*=1.-.28*smoothstep(.22,.0,abs(vF.y)); }
        float bn=burnt(wp.xz); al=mix(al,vec3(.028,.025,.023),bn*.93); on*=step(bn,.1); float sh=cloudShade(wp.xz)*(d<2600.?groundShade(wp,N):1.); vec3 c=al*(ambient(N)+uSunC*max(dot(N,uSun),0.)*1.06*sh+blastLight(wp,N)); if(gl>0.){ vec3 V=vR/d; c+=skyCol(reflect(V,N))*(.10+.75*pow(1.-abs(dot(N,V)),4.))*gl; if(uNight>0.)c+=(e2x<.86?vec3(1.,.58,.24):vec3(.62,.78,1.))*on*(.75+.7*fract(e2x*9.1)); } gl_FragColor=vec4(applyHaze(c,vR,cameraPosition.y),1.); }`,
    });
    let g = new Map();
    let E = 0;
    let _ = n * r * 4;
    for (let R = 0; R < n * r; R++) {
      for (let L = i.getUint32(R * 4, true); L > 0; L--, E++, _ += 12) {
        let P = MAP.x0 + ((R % n) + i.getUint16(_, true) / 65535) * 3000;
        let F = MAP.z0 + (((R / n) | 0) + i.getUint16(_ + 2, true) / 65535) * 3000;
        let I = t[_ + 4] / 4;
        let V = t[_ + 5] / 4;
        let O = (t[_ + 6] / 255) * Math.PI;
        let z = this.hwy.onPaved(P, F);
        let q = z ? 0.1 : t[_ + 7] / 10;
        let X = this.heightAt(P, F) - (z ? 6 : 0);
        let et = Math.floor((P - MAP.x0) / 2000) + ',' + Math.floor((F - MAP.z0) / 2000);
        let it = g.get(et);
        if (!it) {
          g.set(
            et,
            (it = {
              a: [],
              b: [],
              c: [],
            }),
          );
        }
        it.a.push(P, X, F, 0);
        it.b.push(I, V, q, O);
        it.c.push(t[_ + 8], t[_ + 9], t[_ + 10], t[_ + 11] ? 255 : 0);
        o.set([P, F, I / 2, V / 2, Math.sin(O), Math.cos(O), X + q + (t[_ + 11] ? I * 0.2 : 0)], E * 7);
      }
    }
    let T = (this.gw = Math.ceil(MAP.w / 64));
    let S = Math.ceil(MAP.h / 64);
    let w = (this.gAt = new Uint32Array(T * S + 1));
    let p = (R) => {
      for (let L = 0; L < a; L++) {
        let P = o[L * 7] - MAP.x0;
        let F = o[L * 7 + 1] - MAP.z0;
        let I = Math.max(o[L * 7 + 2], o[L * 7 + 3]) * 1.2;
        for (let V = Math.max(0, ((F - I) / 64) | 0), O = Math.min(S - 1, ((F + I) / 64) | 0); V <= O; V++) {
          for (let z = Math.max(0, ((P - I) / 64) | 0), q = Math.min(T - 1, ((P + I) / 64) | 0); z <= q; z++) {
            R(V * T + z, L);
          }
        }
      }
    };
    p((R) => {
      w[R + 1]++;
    });
    for (let R = 0; R < T * S; R++) {
      w[R + 1] += w[R];
    }
    let C = w.slice();
    let A = (this.gIt = new Uint32Array(w[T * S]));
    p((R, L) => {
      A[C[R]++] = L;
    });
    this.houses = [];
    for (let [R, L] of g) {
      let P = new THREE.InstancedBufferGeometry();
      P.setAttribute('position', y);
      P.setAttribute('wal', f);
      P.setIndex(d);
      P.setAttribute('a', new THREE.InstancedBufferAttribute(new Float32Array(L.a), 4));
      P.setAttribute('b', new THREE.InstancedBufferAttribute(new Float32Array(L.b), 4));
      P.setAttribute('c', new THREE.InstancedBufferAttribute(new Uint8Array(L.c), 4, true));
      P.instanceCount = L.a.length / 4;
      let [F, I] = R.split(',').map(Number);
      let V = MAP.x0 + F * 2000 + 1000;
      let O = MAP.z0 + I * 2000 + 1000;
      P.boundingSphere = new THREE.Sphere(new THREE.Vector3(V, this.heightAt(V, O), O), 1500);
      let z = new THREE.Mesh(P, M);
      z.matrixAutoUpdate = false;
      z.userData = {
        cx: V,
        cz: O,
        cast: true,
      };
      this.scene.add(z);
      this.houses.push(z);
    }
    let N = {};
    this.lots = e;
    this.gone = 0;
    {
      let R = e.length;
      e = e.filter((L) => {
        let P = 0;
        let F = 0;
        let I = (L.length / 2) | 0;
        for (let O = 0; O < I; O++) {
          P += L[1 + O * 2] / 2 / I;
          F += L[2 + O * 2] / 2 / I;
        }
        if (this.hwy.onPaved(P, F)) {
          return false;
        }
        let V = 0;
        for (let O = 0; O < I; O++) {
          if (this.hwy.onPaved((L[1 + O * 2] / 2) * 0.85 + P * 0.15, (L[2 + O * 2] / 2) * 0.85 + F * 0.15)) {
            V++;
          }
        }
        return V < 2;
      });
      this.gone = R - e.length;
      this.lots = e;
    }
    for (let R of e) {
      let L = R[0];
      let P = [];
      let F = 0;
      let I = 0;
      for (let k = 1; k < R.length; k += 2) {
        P.push(new THREE.Vector2(R[k] / 2, R[k + 1] / 2));
        F += R[k] / 2;
        I += R[k + 1] / 2;
      }
      F /= P.length;
      I /= P.length;
      if (THREE.ShapeUtils.isClockWise(P)) {
        P.reverse();
      }
      let V = 1000000000;
      let O = 0;
      for (let k of P) {
        V = Math.min(V, this.heightAt(k.x, k.y));
        O = Math.max(O, Math.hypot(k.x - F, k.y - I));
      }
      let z = Math.max(V + L, this.heightAt(F, I) + L * 0.75);
      let q = this.tileOf(F, I);
      let X = new Set([q]);
      for (let k of P) {
        X.add(this.tileOf(k.x, k.y));
      }
      let et = THREE.ShapeUtils.triangulateShape(P, []);
      for (let k of X) {
        let U = (N[k] ||= {
          P: [],
          F: [],
          I: [],
        });
        let Y = U.P.length / 3;
        for (let j of P) {
          U.P.push(j.x, z, j.y);
          U.F.push(0, 0, 0);
        }
        for (let j of et) {
          U.I.push(Y + j[0], Y + j[2], Y + j[1]);
        }
      }
      let it = N[q];
      let bt;
      let It = 0;
      for (let k = 0; k < P.length; k++) {
        let U = P[k];
        let Y = P[(k + 1) % P.length];
        let j = U.distanceTo(Y);
        bt = it.P.length / 3;
        let D = 1 + Math.round((z - V) * 4) + hash(F, I) * 0.998;
        it.P.push(U.x, V - 4, U.y, Y.x, V - 4, Y.y, Y.x, z + 0.8, Y.y, U.x, z + 0.8, U.y);
        it.F.push(It, -4, D, It + j, -4, D, It + j, z - V, D, It, z - V, D);
        it.I.push(bt, bt + 2, bt + 1, bt, bt + 3, bt + 2);
        It += j;
      }
      l(F, I, O, {
        x: F,
        z: I,
        poly: P,
        top: z,
      });
    }
    for (let R in N) {
      let L = N[R];
      let P = new THREE.BufferGeometry();
      P.setAttribute('position', new THREE.BufferAttribute(new Float32Array(L.P), 3));
      P.setAttribute('f', new THREE.BufferAttribute(new Float32Array(L.F), 3));
      P.setIndex(L.I);
      P.computeBoundingSphere();
      let F = this.faces[R];
      let I = new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: {
          ...shared,
          map: F.map,
          tile: F.tile,
        },
        vertexShader:
          'attribute vec3 f; varying vec3 vR,vF; varying vec2 vX; void main(){ vF=f; vX=position.xz; vR=position-cameraPosition; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
        fragmentShader: `${LAND_GLSL} uniform sampler2D map,uBld,uDet; uniform vec4 tile; varying vec3 vR,vF; varying vec2 vX; float nr1(float d){ return 1.-smoothstep(1400.,3000.,d); }
          void main(){ vec3 N=normalize(cross(dFdx(vR),dFdy(vR))); if(dot(N,vR)>0.)N=-N; float d=length(vR),gl=0.,on=0.,e2x=0.; vec3 al,wp=vR+cameraPosition,sg=vec3(0.);
          if(vF.z<.5){ vec2 u=(vX-tile.xy)*tile.zw; if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)discard; al=pow(texture2D(map,u).rgb,vec3(2.2))*(.80+.40*texture2D(uDet,vX/7.).b); al*=1.-.38*smoothstep(.22,.75,dot(al,vec3(.33))); }
          else { float e=fract(vF.z)/.998,H=(floor(vF.z)-1.)/4.,x=vF.x,y=vF.y,nr=1.-smoothstep(1000.,3000.,d),e2=fract(e*43.7),e3=fract(e*131.3); vec3 t=texture2D(uBld,vF.xy/1.25).rgb; float shop=step(e,.40),tall=step(9.5,H);
            // concrete tilt-up, painted panel, brick or ribbed metal
            if(e<.34)al=mix(vec3(.50,.47,.41),vec3(.56,.55,.52),e2)*(.90+.20*texture2D(uNoise,vF.xy/5.).g)*(.84+.16*step(.012,fract(x/7.5))); else if(e<.60)al=(e2<.5?vec3(.30,.15,.10):vec3(.38,.27,.20))*t.r*2.; else if(e<.82)al=mix(vec3(.60,.60,.58),vec3(.34,.40,.45),e2)*(.90+.20*abs(fract(x/.45)-.5)*2.*(1.-smoothstep(150.,500.,d))); else al=mix(vec3(.26,.28,.30),vec3(.46,.40,.33),e2)*(.90+.10*step(.02,fract(y/1.2)));
            float bay=mix(4.6,3.4,tall),fh=3.6,ix=floor(x/bay),lx=fract(x/bay)*bay,fl=floor(y/fh),ly=y-fl*fh,g=0.,fr=0.;
            if(y>0.&&nr>0.){
              if(tall>.5||e>.60){ float up=step(y,H-1.1),z=step(.42,lx)*step(lx,bay-.42)*step(1.0,ly)*step(ly,2.95); fr=step(.30,lx)*step(lx,bay-.30)*step(.88,ly)*step(ly,3.07)*up; g=z*step(.05,abs(lx-bay*.5))*up; if(tall<.5&&e2<.55){ float few=step(.55,fract(sin(ix*7.3+e*91.)*51.7)); g*=few; fr*=few; } e2x=fract(sin(ix*7.7+fl*31.3+e*91.)*437.5); on=g*step(.58,e2x)*.9; e2x=fract(e2x*17.); }
              if(shop>.5&&tall<.5){ float z=step(.25,lx)*step(lx,bay-.18)*step(.35,y)*step(y,2.9)*step(fract(sin(floor(ix/3.)*5.1+e*33.)*91.7),.55); fr=max(fr,z); g=max(g,z*step(.05,abs(lx-bay*.5))*step(.04,abs(y-2.3))); float band=step(3.1,y)*step(y,4.1)*step(.35,e3); vec3 sc=e3<.55?vec3(.42,.07,.05):e3<.75?vec3(.05,.13,.28):vec3(.07,.23,.14); al=mix(al,sc,band*.85*nr); sg=sc*band*3.2*nr; on=max(on,z*1.7); }
              al=mix(al,vec3(.24,.25,.26),fr*nr); al=mix(al,vec3(.022,.032,.042),g*nr); gl=g*nr; }
            al*=(.64+.36*smoothstep(-.3,2.4,y)); al*=1.+.30*step(H+.42,y); al=mix(al,al*.55,step(y,.5)*nr*(1.-gl)); }
          float bn=burnt(vX); al=mix(al,vec3(.028,.025,.023),bn*.93); on*=step(bn,.1); sg*=step(bn,.1); float sh=cloudShade(vX)*(d<3200.?groundShade(wp,N):1.); vec3 c=al*(ambient(N)+uSunC*max(dot(N,uSun),0.)*1.04*sh+blastLight(wp,N)); if(gl>0.){ vec3 V=vR/d; c+=skyCol(reflect(V,N))*(.16+.80*pow(1.-abs(dot(N,V)),4.))*gl; } if(uNight>0.)c+=(e2x<.5?vec3(1.,.74,.44):vec3(.82,.92,1.))*on*nr1(d)*.95+sg;
          gl_FragColor=vec4(applyHaze(c,vR,cameraPosition.y),1.); }`,
      });
      let V = new THREE.Mesh(P, I);
      V.userData.cast = true;
      V.matrixAutoUpdate = false;
      this.scene.add(V);
      this.bigs.push(V);
    }
  }
  scar(t, e) {
    let i = [
      {
        x: t,
        z: e,
        t: shared.uT.value,
      },
      ...this.burns,
    ].slice(0, 3);
    if (this.burns.length === 3) {
      this.heal();
    }
    this.burns = i;
    for (let n of i) {
      this.raze(n);
    }
    i.forEach((n, r) => shared.uBurn.value[r].set(n.x, n.z, 430, n.t));
  }
  razed(t, e, i = 255) {
    for (let n of this.burns) {
      if ((t - n.x) ** 2 + (e - n.z) ** 2 < i * i) {
        return true;
      }
    }
    return false;
  }
  raze(t) {
    let e = (n, r, a) => {
      this.undo.push([n, r, n.array[r]]);
      n.array[r] = a;
      n.needsUpdate = true;
    };
    let i = (n, r, a) => (n - t.x) ** 2 + (r - t.z) ** 2 < a * a;
    for (let n of this.houses) {
      if (Math.abs(n.userData.cx - t.x) > 1300 || Math.abs(n.userData.cz - t.z) > 1300) {
        continue;
      }
      let { a: r, b: a, c: o } = n.geometry.attributes;
      for (let l = 0; l < r.array.length; l += 4) {
        if (i(r.array[l], r.array[l + 2], 255) && a.array[l + 2] > 2) {
          e(a, l + 2, 0.5 + hash(l, t.x) * 1.3);
          e(o, l + 3, 0);
        }
      }
    }
    for (let n of this.bigs) {
      let r = n.geometry.boundingSphere;
      if (!i(r.center.x, r.center.z, r.radius + 260)) {
        continue;
      }
      let a = n.geometry.attributes.position;
      let o = a.array;
      for (let l = 0; l < o.length; l += 3) {
        if (i(o[l], o[l + 2], 255)) {
          let c = this.heightAt(o[l], o[l + 2]) + 0.6 + hash(o[l], o[l + 2]) * 2.6;
          if (o[l + 1] > c) {
            e(a, l + 1, c);
          }
        }
      }
    }
    for (let [n, r] of this.cells) {
      let { i: a, j: o } = r.userData;
      if (Math.abs(a * 500 + 250 - t.x) > 520 || Math.abs(o * 500 + 250 - t.z) > 520) {
        continue;
      }
      let l = r.geometry.attributes.a;
      for (let c = 0; c < r.geometry.instanceCount * 4; c += 4) {
        if (i(l.array[c], l.array[c + 2], 235)) {
          l.array[c + 3] = 0;
        }
      }
      l.clearUpdateRanges();
      l.needsUpdate = true;
    }
  }
  heal() {
    if (this.burns.length) {
      for (let t = this.undo.length - 1; t >= 0; t--) {
        let [e, i, n] = this.undo[t];
        e.array[i] = n;
        e.needsUpdate = true;
      }
      this.undo = [];
      for (let [t, e] of [...this.cells]) {
        if (this.razed(e.userData.i * 500 + 250, e.userData.j * 500 + 250, 600)) {
          e.visible = false;
          this.free.push(e);
          this.cells.delete(t);
        }
      }
      this.burns = [];
      for (let t of shared.uBurn.value) {
        t.set(0, 0, 0, 0);
      }
    }
  }
  surfaceAt(t, e, i) {
    let n = this.heightAt(t, e);
    this.hitBuilding = this.hitBridge = false;
    if (!onMap(t, e)) {
      return n;
    }
    if (i !== undefined) {
      let l = this.hwy.topBelow(t, e, i);
      if (l > n) {
        n = l;
        this.hitBuilding = this.hitBridge = true;
      }
    }
    if (this.burns.length && this.razed(t, e)) {
      return n;
    }
    let r = (((e - MAP.z0) / 64) | 0) * this.gw + (((t - MAP.x0) / 64) | 0);
    let a = this.hs;
    for (let l = this.gAt[r]; l < this.gAt[r + 1]; l++) {
      let c = this.gIt[l] * 7;
      let h = a[c + 6];
      if (h <= n) {
        continue;
      }
      let d = t - a[c];
      let u = e - a[c + 1];
      let m = a[c + 4];
      let x = a[c + 5];
      if (Math.abs(d * x + u * m) < a[c + 2] && Math.abs(-d * m + u * x) < a[c + 3]) {
        n = h;
        this.hitBuilding = true;
      }
    }
    let o = this.grid.get(Math.floor(t / 64) * 4096 + Math.floor(e / 64));
    if (!o) {
      return n;
    }
    for (let l of o) {
      if (l.top <= n) {
        continue;
      }
      let c = false;
      let h = l.poly;
      for (let d = 0, u = h.length - 1; d < h.length; u = d++) {
        if (h[d].y > e != h[u].y > e && t < ((h[u].x - h[d].x) * (e - h[d].y)) / (h[u].y - h[d].y) + h[d].x) {
          c = !c;
        }
      }
      if (c) {
        n = l.top;
        this.hitBuilding = true;
      }
    }
    return n;
  }
  buildTrees() {
    let e = [];
    let i = [];
    let n = [];
    let r = (a, o, l) => {
      for (let c = 0; c < 6; c++) {
        let h = ((c + (o > 0.5 ? 0.5 : 0)) / 6) * 6.2832;
        e.push(Math.cos(h) * a, o, Math.sin(h) * a);
        let d = Math.hypot(1, l);
        i.push(Math.cos(h) / d, l / d, Math.sin(h) / d);
      }
    };
    e.push(0, 0, 0);
    i.push(0, -1, 0);
    r(1, 0.38, 0.15);
    r(0.68, 0.8, 1.1);
    e.push(0, 1, 0);
    i.push(0, 1, 0);
    for (let a = 0; a < 6; a++) {
      let o = (a + 1) % 6;
      n.push(0, 1 + a, 1 + o, 1 + a, 7 + a, 1 + o, 1 + o, 7 + a, 7 + o, 7 + a, 13, 7 + o);
    }
    this.tg = {
      p: new THREE.BufferAttribute(new Float32Array(e), 3),
      n: new THREE.BufferAttribute(new Float32Array(i), 3),
      i: new THREE.BufferAttribute(new Uint16Array(n), 1),
    };
    this.tR = {
      value: this.q.trees,
    };
    this.tm = new THREE.ShaderMaterial({
      uniforms: {
        ...shared,
        low: this.lowTex,
        uR: this.tR,
      },
      vertexShader: `#define MUV(p) (((p)-vec2(-24000.,-12000.))/vec2(36000.,54000.))
        attribute vec4 a; uniform sampler2D low; uniform float uR; varying vec3 vR,vN,vC; varying float vY;
        void main(){ float h=fract(a.x*.317+a.z*.193),h2=fract(a.x*.071+a.z*.531); float d=distance(a.xyz,cameraPosition); float k=1.-smoothstep(uR*.72,uR*.98,d);
        vec3 s=vec3(a.w*(.36+.12*h2),a.w,a.w*(.36+.12*h)); float an=h*6.28,sn=sin(an),cs=cos(an); vec3 p=position; p.xz*=1.+.22*sin(p.x*5.+h*20.)+.15*cos(p.z*6.+h2*20.); p*=s*k; p.xz=mat2(cs,sn,-sn,cs)*p.xz; p+=a.xyz; p.y-=a.w*.14;
        vN=normal; vN.xz=mat2(cs,sn,-sn,cs)*vN.xz; vC=pow(textureLod(low,MUV(a.xz),0.).rgb,vec3(2.2))*(.78+.55*h2)*mix(vec3(1.),vec3(1.25,1.02,.7),step(.93,h)); vY=position.y; vR=p-cameraPosition; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `${LAND_GLSL} varying vec3 vR,vN,vC; varying float vY;
        void main(){ vec3 N=normalize(vN); float d=length(vR); vec2 q=vR.xz+cameraPosition.xz; float n=texture2D(uNoise,(q+vR.y+cameraPosition.y)/9.).g; float nr=1.-smoothstep(150.,900.,d);
        vec3 al=vC*mix(1.,.45+1.1*n,nr); al=mix(al,vec3(.020,.017,.015),burnt(q)*.95); float dl=max(dot(N,uSun)*.75+.25,0.); vec3 wp=vR+cameraPosition; float back=pow(max(dot(vR/d,uSun),0.),3.)*smoothstep(.3,1.,vY),gs=d<1500.?groundShade(wp+vec3(0.,1.2,0.),N):1.; vec3 c=al*(ambient(N)*1.12+(uSunC*(dl*1.12+back*.75)*vec3(1.,1.02,.86))*cloudShade(q)*mix(.42,1.,gs)+blastLight(wp,N))*mix(.34,1.12,smoothstep(.05,.85,vY)); gl_FragColor=vec4(applyHaze(c,vR,cameraPosition.y),1.); }`,
    });
    this.dTree = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      colorWrite: false,
      uniforms: {
        uR: this.tR,
        uEye: this.eye,
      },
      vertexShader: `attribute vec4 a; uniform float uR; uniform vec3 uEye;
        void main(){ float h=fract(a.x*.317+a.z*.193),h2=fract(a.x*.071+a.z*.531),k=1.-smoothstep(uR*.72,uR*.98,distance(a.xyz,uEye)); vec3 s=vec3(a.w*(.36+.12*h2),a.w,a.w*(.36+.12*h)); float an=h*6.28,sn=sin(an),cs=cos(an); vec3 p=position; p.xz*=1.+.22*sin(p.x*5.+h*20.)+.15*cos(p.z*6.+h2*20.); p*=s*k*.94; p.xz=mat2(cs,sn,-sn,cs)*p.xz; p+=a.xyz; p.y-=a.w*.14; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }',
    });
    this.cells = new Map();
    this.free = [];
  }
  growCell(t, e) {
    let n = t * 500;
    let r = e * 500;
    let a = this.q.spacing;
    let o = Math.floor(500 / a);
    let l = this.free.pop();
    if (!l) {
      let d = new THREE.InstancedBufferGeometry();
      d.setAttribute('position', this.tg.p);
      d.setAttribute('normal', this.tg.n);
      d.setIndex(this.tg.i);
      d.setAttribute('a', new THREE.InstancedBufferAttribute(new Float32Array(o * o * 4), 4));
      d.boundingSphere = new THREE.Sphere();
      l = new THREE.Mesh(d, this.tm);
      l.matrixAutoUpdate = false;
      l.userData.cast = true;
      this.scene.add(l);
    }
    let c = l.geometry.attributes.a;
    let h = 0;
    for (let d = 0; d < o; d++) {
      for (let u = 0; u < o; u++) {
        let m = hash(n + d * 3.1, r + u * 7.7);
        let x = hash(n + d * 5.3 + 9, r + u * 2.9);
        let y = n + (d + m) * a;
        let f = r + (u + x) * a;
        if (!onMap(y, f, 10)) {
          continue;
        }
        let b = this.tree[((((f - MAP.z0) / MAP.h) * MASK_H) | 0) * MASK_W + ((((y - MAP.x0) / MAP.w) * MASK_W) | 0)];
        if (!(b < 40 || b < m * x * 330 || (this.burns.length && this.razed(y, f, 235)))) {
          c.setXYZW(h++, y, this.heightAt(y, f), f, 9 + m * 8);
        }
      }
    }
    c.needsUpdate = true;
    c.clearUpdateRanges();
    c.addUpdateRange(0, h * 4);
    l.geometry.instanceCount = h;
    l.visible = h > 0;
    l.geometry.boundingSphere.set(new THREE.Vector3(n + 250, this.heightAt(n + 250, r + 250), r + 250), 400);
    l.userData = {
      i: t,
      j: e,
      cast: true,
    };
    return l;
  }
  updateTrees(t, e) {
    let n = this.q.trees;
    if (!n) {
      return;
    }
    for (let [c, h] of this.cells) {
      if (Math.hypot((h.userData.i + 0.5) * 500 - t.x, (h.userData.j + 0.5) * 500 - t.z) > n + 700) {
        this.cells.delete(c);
        h.visible = false;
        this.free.push(h);
      }
    }
    if (t.y - this.heightAt(t.x, t.z) > n) {
      return;
    }
    let r = Math.floor(t.x / 500);
    let a = Math.floor(t.z / 500);
    let o = Math.ceil(n / 500);
    let l = [];
    for (let c = -o; c <= o; c++) {
      for (let h = -o; h <= o; h++) {
        let d = Math.hypot((r + c + 0.5) * 500 - t.x, (a + h + 0.5) * 500 - t.z);
        if (d < n + 250 && !this.cells.has((r + c) * 512 + a + h)) {
          l.push([d, r + c, a + h]);
        }
      }
    }
    l.sort((c, h) => c[0] - h[0]);
    for (let c of l.slice(0, e)) {
      this.cells.set(c[1] * 512 + c[2], this.growCell(c[1], c[2]));
    }
  }
  night(t) {
    if (t && !this.lamps) {
      this.buildLamps();
    }
    if (this.lamps) {
      this.lamps.visible = t;
    }
  }
  buildLamps() {
    let t = Array.from(
      {
        length: 54,
      },
      () => ({
        P: [],
        C: [],
      }),
    );
    let e = 2048;
    let i = 3072;
    let n = e / MAP.w;
    let r = new OffscreenCanvas(1, 1);
    r.width = e;
    r.height = i;
    let a = r.getContext('2d');
    a.fillStyle = '#000';
    a.fillRect(0, 0, e, i);
    a.globalCompositeOperation = 'lighter';
    let o = [
      [1, 0.6, 0.28],
      [1, 0.84, 0.62],
      [1, 0.46, 0.13],
      [0.15, 1, 0.4],
      [1, 0.1, 0.06],
    ];
    let l = o.map((m) => {
      let x = new OffscreenCanvas(1, 1);
      x.width = x.height = 32;
      let y = x.getContext('2d');
      let f = y.createRadialGradient(16, 16, 0, 16, 16, 16);
      let b = m.map((v) => Math.round(Math.sqrt(v) * 255)).join();
      f.addColorStop(0, `rgba(${b},1)`);
      f.addColorStop(0.35, `rgba(${b},.5)`);
      f.addColorStop(1, `rgba(${b},0)`);
      y.fillStyle = f;
      y.fillRect(0, 0, 32, 32);
      return x;
    });
    let c = (m, x, y, f, b, v = 0, M = 3, g) => {
      if (!onMap(m, x, 50) || this.isWater(m, x)) {
        return;
      }
      let E = t[(((x - MAP.z0) / 6000) | 0) * 6 + (((m - MAP.x0) / 6000) | 0)];
      let _ = o[f];
      E.P.push(m, g ?? this.heightAt(m, x) + y, x);
      E.C.push(_[0], _[1], _[2], b);
      if (v) {
        M *= 0.72;
        a.globalAlpha = v;
        a.drawImage(l[f], (m - MAP.x0) * n - M, (x - MAP.z0) * n - M, M * 2, M * 2);
      }
    };
    let h = (m, x, y, f, b, v, M) => {
      let g = x * 0.5;
      let E = 1;
      for (let _ = 2; _ < m.length; _ += 2) {
        let T = m[_ - 2] / 2;
        let S = m[_ - 1] / 2;
        let w = m[_] / 2 - T;
        let p = m[_ + 1] / 2 - S;
        let C = Math.hypot(w, p);
        for (; g < C;) {
          let A = g / C;
          c(T + w * A - (p / C) * y * E, S + p * A + (w / C) * y * E, 8.5, f, b, v, M);
          E = -E;
          g += x;
        }
        g -= C;
      }
    };
    for (let m of this.roads.e) {
      h(m.slice(2), 60, 8.5, hash(m[0], m[1]) < 0.55 ? 2 : 1, 1.15, 0.42, 3.4);
    }
    for (let [m, x, y] of this.hwy.lamps) {
      c(m, y, 0, 1, 1.5, 0.4, 2.9, x);
    }
    for (let m of this.houses) {
      let x = m.geometry.attributes.a.array;
      let y = m.geometry.attributes.b.array;
      for (let f = 0; f < x.length; f += 4) {
        let b = x[f];
        let v = x[f + 2];
        let M = hash(b * 0.13, v * 0.17);
        let g = y[f + 1] / 2 + 1;
        let E = y[f] / 2 + 8;
        let _ = Math.sin(y[f + 3]);
        let T = Math.cos(y[f + 3]);
        if (M < 0.55) {
          c(b - _ * g, v + T * g, 2.6, 0, 0.55, 0.16, 1.9);
        }
        if (M > 0.84) {
          c(b + T * E, v + _ * E, 7, M > 0.93 ? 2 : 1, 0.95, 0.34, 3);
        }
      }
    }
    for (let m of this.lots) {
      let x = 12;
      let y = (m.length / 2) | 0;
      let f = 0;
      let b = 0;
      for (let v = 0; v < y; v++) {
        f += m[1 + v * 2] / 2 / y;
        b += m[2 + v * 2] / 2 / y;
      }
      for (let v = 0; v < y; v++) {
        let M = (v + 1) % y;
        let g = m[1 + v * 2] / 2;
        let E = m[2 + v * 2] / 2;
        let _ = m[1 + M * 2] / 2 - g;
        let T = m[2 + M * 2] / 2 - E;
        let S = Math.hypot(_, T) || 1;
        for (; x < S;) {
          let w = g + (_ * x) / S;
          let p = E + (T * x) / S;
          let C = Math.hypot(w - f, p - b) || 1;
          c(w + ((w - f) / C) * 13, p + ((p - b) / C) * 13, 9, 1, 1.25, 0.36, 3.6);
          x += 44;
        }
        x -= S;
      }
    }
    for (let m of RUNWAYS) {
      if (m.paint) {
        let [x, y] = m.n;
        let [f, b] = m.s;
        let v = m.half + 1.3;
        let M = Math.hypot(f - x, b - y);
        let g = (f - x) / M;
        let E = (b - y) / M;
        let _ = (T, S, w, p, C, A = 0) => c(x + g * T - E * S, y + E * T + g * S, w, p, C, A, 2);
        for (let T = 0; T <= M; T += 60) {
          for (let S of [-v, v]) {
            _(T, S, 0.6, T > M - 620 ? 0 : 1, 0.8, 0.2);
          }
        }
        for (let T = (4 - v) | 0; T <= v - 2; T += 4) {
          _(-3, T, 0.5, 3, 0.8);
          _(M + 3, T, 0.5, 4, 0.8);
        }
        for (let T = 1; T < 9; T++) {
          for (let S = -8; S <= 8; S += 4) {
            _(-T * 45, S, 1.2, 1, 0.8);
            _(M + T * 45, S, 1.2, 1, 0.8);
          }
        }
        for (let T = 0; T < 4; T++) {
          _(300, v + 9 + T * 6, 0.8, T < 2 ? 1 : 4, 1);
        }
      }
    }
    this.lamps = new THREE.Group();
    let d = lampMaterial();
    for (let m of t) {
      if (!m.P.length) {
        continue;
      }
      let x = new THREE.BufferGeometry();
      x.setAttribute('position', new THREE.Float32BufferAttribute(m.P, 3));
      x.setAttribute('c', new THREE.Float32BufferAttribute(m.C, 4));
      x.computeBoundingSphere();
      let y = new THREE.Points(x, d);
      y.matrixAutoUpdate = false;
      y.renderOrder = 4;
      this.lamps.add(y);
    }
    this.scene.add(this.lamps);
    let u = new THREE.CanvasTexture(r);
    u.flipY = false;
    u.minFilter = THREE.LinearMipmapLinearFilter;
    u.anisotropy = 4;
    shared.uCity.value = u;
  }
  update(t, e, i, n) {
    let r = t.position;
    this.jetPos.value.copy(i);
    this.stream(i, n, e);
    this.shape(r);
    let a = this.q.houses * (1 - 0.36 * shared.uRain.value);
    let o = a * 1.9;
    for (let l of this.houses) {
      l.visible = Math.hypot(l.userData.cx - r.x, l.userData.cz - r.z, r.y) < a;
    }
    for (let l of this.bigs) {
      let c = l.geometry.boundingSphere;
      l.visible = Math.hypot(c.center.x - r.x, c.center.z - r.z, r.y) - c.radius < o;
    }
    this.hwy.update(r);
    if (this.lamps?.visible) {
      for (let l of this.lamps.children) {
        let c = l.geometry.boundingSphere;
        l.visible = Math.hypot(c.center.x - r.x, c.center.z - r.z) - c.radius < 23500;
      }
    }
    this.updateTrees(r, 2);
    this.clT -= e;
    if (this.clT < 0) {
      this.clT = 0.7;
      this.sortClouds(t);
    }
  }
}
