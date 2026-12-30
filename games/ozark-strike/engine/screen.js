// The finished picture: glow, sun rays, heat shimmer, rain on the glass, tone.

import { shared } from './light.js';
import { THREE } from './three.js';

export class Screen {
  constructor(t, e) {
    this.r = t;
    this.q = e;
    this.sc = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.sc.add(this.quad);
    let i = 'varying vec2 u; void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
    let n = (r, a) =>
      new THREE.ShaderMaterial({
        vertexShader: i,
        fragmentShader: r,
        uniforms: a,
        depthTest: false,
        depthWrite: false,
      });
    this.down = n(
      'uniform sampler2D t; uniform vec2 px; uniform float th; varying vec2 u; void main(){ vec3 c=texture2D(t,u+px*vec2(-1.,-1.)).rgb+texture2D(t,u+px*vec2(1.,-1.)).rgb+texture2D(t,u+px*vec2(-1.,1.)).rgb+texture2D(t,u+px).rgb; c=min(c*.25,vec3(28.)); if(th>0.){ float l=max(c.r,max(c.g,c.b)); float k=max(l-th,0.)/max(l,1e-3); c*=k; c*=vec3(1.04,1.0,.96); } gl_FragColor=vec4(c,1.); }',
      {
        t: {
          value: null,
        },
        px: {
          value: new THREE.Vector2(),
        },
        th: {
          value: 0,
        },
      },
    );
    this.upm = n(
      'uniform sampler2D t; uniform vec2 px; varying vec2 u; void main(){ vec3 c=texture2D(t,u).rgb*4.; c+=(texture2D(t,u+px*vec2(1.,0.)).rgb+texture2D(t,u-px*vec2(1.,0.)).rgb+texture2D(t,u+px*vec2(0.,1.)).rgb+texture2D(t,u-px*vec2(0.,1.)).rgb)*2.; c+=texture2D(t,u+px).rgb+texture2D(t,u-px).rgb+texture2D(t,u+px*vec2(1.,-1.)).rgb+texture2D(t,u+px*vec2(-1.,1.)).rgb; gl_FragColor=vec4(c/16.,1.); }',
      {
        t: {
          value: null,
        },
        px: {
          value: new THREE.Vector2(),
        },
      },
    );
    this.upm.blending = THREE.AdditiveBlending;
    this.upm.transparent = true;
    this.ray = n(
      `uniform sampler2D t; uniform vec2 sun; varying vec2 u;      // sun rays, at a quarter of the size: light gathered along the line to the sun, in fine steps that start at a different point in every pixel
      void main(){ float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); vec3 c=vec3(0.); for(int i=0;i<24;i++){ float k=(float(i)+j)/24.; vec4 s=texture2D(t,clamp(u+(sun-u)*.55*k,0.,1.)); c+=clamp(s.rgb,0.,1.6)*clamp(s.a,0.,1.)*exp(-1.744*k); } gl_FragColor=vec4(c*.0186,1.); }`,
      {
        t: {
          value: null,
        },
        sun: {
          value: new THREE.Vector2(),
        },
      },
    );
    this.small = n(
      'uniform sampler2D t; uniform vec2 px; varying vec2 u; void main(){ vec4 s=vec4(0.); for(int i=0;i<4;i++){ vec4 q=texture2D(t,u+px*(vec2(float(i&1),float(i>>1))*2.-1.)); float a=clamp(q.a,0.,1.); s+=vec4(min(q.rgb,vec3(14.))*a,a); } gl_FragColor=s*.25; }',
      {
        t: {
          value: null,
        },
        px: {
          value: new THREE.Vector2(),
        },
      },
    );
    this.out = n(
      `uniform sampler2D t,b,uNoise,rays,wet,lens; uniform vec4 wetK; uniform vec3 wetUp,wetLo,wetHi; uniform vec2 wetT;
      // What a drop of water does to the view behind it. f: how much water, from many round bumps added up, so drops that touch flow into one shape
      vec3 drop(vec3 c,vec4 w,vec2 u,float asp){
        vec2 e=wetK.xy; float f=w.r; vec2 g=vec2(texture2D(wet,u+vec2(e.x,0.)).r-texture2D(wet,u-vec2(e.x,0.)).r,texture2D(wet,u+vec2(0.,e.y)).r-texture2D(wet,u-vec2(0.,e.y)).r); float gl=length(g),aa=clamp(gl*.46,.012,.24),cov=smoothstep(.309-aa,.309+aa,f); if(cov<=0.)return c;
        float r=w.g/max(f,1e-3),x=clamp(1.5*sqrt(max(0.,1.-sqrt(min(f,1.)))),0.,1.); vec2 o=gl>1e-4?-g/gl:vec2(0.);      // x: 0 in the middle, 1 at the rim. o: the way out
        float be=1.12*pow(x,1.15); vec2 q=u-o*tan(be)*wetK.z/vec2(asp,1.);      // a bead is nearly half a ball: straight ahead in the middle, 60 degrees across to the other side at the rim, so the horizon in it is upside down
        vec3 ray=normalize(vec3((q*2.-1.)*wetT,-1.)); vec3 far=mix(wetLo,wetHi,smoothstep(-.05,.07,dot(ray,wetUp))); float lod=clamp(log2(wetK.w*1.9/max(r,1.)),0.,6.); vec4 s=textureLod(lens,clamp(q,0.,1.),lod);
        vec2 b=abs(q-.5); vec3 v=mix(far,s.rgb/max(s.a,1e-3),smoothstep(.10,.45,s.a)*smoothstep(.56,.47,max(b.x,b.y)));
        float dx=max(gl*.5,.02),b1=min(x+dx,1.),a1=max(b1-2.*dx,0.),fr=(pow(b1,10.)-pow(a1,10.))/(10.*(b1-a1))*mix(.35,.82,smoothstep(1.5,6.,r))+.02; v*=(1.-fr)*(1.10-.10*x); v+=wetHi*.55*smoothstep(.62-dx,.86,x)*smoothstep(1.+dx,.90,x)*smoothstep(.25,1.,dot(o,normalize(wetUp.xy+1e-4)))*.55;      // the rim passes less light; the sky glances off its upper edge
        return mix(c,v,cov*smoothstep(.55,1.5,r)); } uniform float white,bl,vig,mono,hurt,speed,time,asp,sharp,god; uniform vec2 res; uniform vec4 heat,shock; uniform vec2 heatK; varying vec2 u;
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
      void main(){ vec2 d=u-.5,q=u;
      if(heatK.y>.001){ vec2 A=heat.xy,B=heat.zw,ab=(B-A)*vec2(asp,1.),p=(u-A)*vec2(asp,1.); float h=clamp(dot(p,ab)/max(dot(ab,ab),1e-6),0.,1.),w=heatK.x*(.7+1.6*h),m=(1.-smoothstep(w*.25,w,length(p-ab*h)))*smoothstep(0.,.06,h)*(1.-h);        // hot exhaust bends the view behind the jet
        if(m>.002){ vec2 n=texture2D(uNoise,p*vec2(5.5,5.5)/max(heatK.x*9.,.2)-vec2(time*.31,time*1.43)).rg-.5; n*=(1.65+.55*m)*m*heatK.y*heatK.x*smoothstep(.6,1.,texture2D(t,u).a); if(texture2D(t,u+n).a>.6)q+=n; } }      // the jet itself (alpha 0) is never bent, only what lies behind it
      if(shock.w>.0005){ vec2 p=(u-shock.xy)*vec2(asp,1.); float l=length(p),k=(l-shock.z)/(shock.z*.16+.004); q-=p/max(l,1e-4)*exp(-k*k)*shock.w/vec2(asp,1.); }
      vec4 wt=vec4(0.); if(wetK.z>0.&&texture2D(t,u).a>.5){ wt=texture2D(wet,u); vec2 n=wt.ba*.085; if(dot(n,n)>1e-9&&texture2D(t,u+n).a>.5)q+=n; }      // rain on the canopy: only where the outside is seen through it
      vec3 c=texture2D(t,q).rgb;
      if(sharp>0.){ vec2 e=1./res; vec3 a=(texture2D(t,q+vec2(e.x,0.)).rgb+texture2D(t,q-vec2(e.x,0.)).rgb+texture2D(t,q+vec2(0.,e.y)).rgb+texture2D(t,q-vec2(0.,e.y)).rgb)*.25; c+=clamp(c-a,-.10*c,.16*c)*sharp; }
      if(speed>.01){ vec3 s=c; float k=dot(d,d)*speed*.05; for(int i=1;i<5;i++)s+=texture2D(t,q-d*k*float(i)).rgb; c=s*.2; }
      if(wetK.z>0.){ c*=1.+clamp((wt.a*1.5+wt.b*.5)*.85,-.28,.34); if(wt.r>.05)c=drop(c,wt,u,asp); }
      c+=texture2D(b,q).rgb*bl;
      if(god>.01){ vec2 e=2.6/res; c+=(texture2D(rays,q+e).rgb+texture2D(rays,q-e).rgb+texture2D(rays,q+vec2(e.x,-e.y)).rgb+texture2D(rays,q-vec2(e.x,-e.y)).rgb)*.25*god*vec3(1.08,.90,.62); }
      c*=.95;
      // film curve, part per channel and part by brightness, so greens and skies keep their true hue
      const vec3 L=vec3(.2627,.678,.0593); float l=max(dot(c,L),1e-4); vec3 h=c*(aces(vec3(l)).x/l); c=mix(aces(c),clamp(h,0.,1.),.38); c=pow(c,vec3(1./2.2)); float g0=dot(c,vec3(.3,.59,.11)); c=mix(vec3(g0),c,1.10); c+=vec3(.014,.006,-.012)*smoothstep(.45,1.,g0)+vec3(-.006,.001,.014)*(1.-smoothstep(0.,.42,g0));
      float r=dot(d*vec2(1.,.85),d*vec2(1.,.85))*2.; c*=1.-.24*r*r-.06*r; c*=1.-smoothstep(1.-vig*1.05,1.25-vig*.6,length(d)*1.5+.0)*step(.01,vig);
      c=mix(c,vec3(.75,.05,.02),hurt*smoothstep(.12,.55,dot(d,d)*1.6)*.75);
      if(white>0.)c=mix(c,vec3(1.,.985,.95),1.-pow(1.-white,1.6)*(1.-.0*r));
      if(mono>.5){ float g=dot(c,vec3(.5,.35,.15)); g=pow(clamp(1.12-g*1.1,0.,1.),1.15); g*=.92+.08*sin(u.y*res.y*1.6); c=vec3(g*.94,g,g*.95); }
      c+=(fract(sin(dot(u*res+time,vec2(12.9898,78.233)))*43758.5453)-.5)/200.; gl_FragColor=vec4(c,1.); }`,
      {
        wet: {
          value: null,
        },
        lens: {
          value: null,
        },
        wetK: {
          value: new THREE.Vector4(),
        },
        wetUp: {
          value: new THREE.Vector3(0, 1, 0),
        },
        wetLo: {
          value: new THREE.Color(),
        },
        wetHi: {
          value: shared.uHaze.value,
        },
        wetT: {
          value: new THREE.Vector2(1, 1),
        },
        white: {
          value: 0,
        },
        t: {
          value: null,
        },
        b: {
          value: null,
        },
        rays: {
          value: null,
        },
        uNoise: shared.uNoise,
        bl: {
          value: 0.55,
        },
        vig: {
          value: 0,
        },
        mono: {
          value: 0,
        },
        hurt: {
          value: 0,
        },
        speed: {
          value: 0,
        },
        sharp: {
          value: 0.8,
        },
        time: {
          value: 0,
        },
        asp: {
          value: 1,
        },
        res: {
          value: new THREE.Vector2(),
        },
        heat: {
          value: new THREE.Vector4(),
        },
        heatK: {
          value: new THREE.Vector2(),
        },
        shock: {
          value: new THREE.Vector4(),
        },
        sun: {
          value: new THREE.Vector2(-1, -1),
        },
        god: {
          value: 0,
        },
      },
    );
    this.black = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    this.black.needsUpdate = true;
    this.out.uniforms.wet.value = this.out.uniforms.lens.value = this.black;
  }
  size(t, e) {
    this.main?.dispose();
    this.rt?.dispose();
    this.lens?.dispose();
    this.lens = null;
    this.mips?.forEach((n) => n.dispose());
    let i = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    };
    this.main = new THREE.WebGLRenderTarget(t, e, {
      ...i,
      samples: this.q.msaa,
    });
    this.rt = new THREE.WebGLRenderTarget(Math.max(2, t >> 2), Math.max(2, e >> 2), {
      ...i,
      depthBuffer: false,
    });
    this.mips = [];
    if (this.q.bloom) {
      for (let n = 1; n < 7; n++) {
        this.mips.push(
          new THREE.WebGLRenderTarget(Math.max(2, t >> n), Math.max(2, e >> n), {
            ...i,
            depthBuffer: false,
          }),
        );
      }
    }
    this.w = t;
    this.h = e;
  }
  pass(t, e) {
    this.quad.material = t;
    this.r.setRenderTarget(e);
    this.r.render(this.sc, this.cam);
  }
  wet(t, e) {
    let i = this.out.uniforms;
    if (!t) {
      i.wetK.value.z = 0;
      return;
    }
    this.lens ||= new THREE.WebGLRenderTarget(Math.max(2, this.w >> 2), Math.max(2, this.h >> 2), {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
      depthBuffer: false,
    });
    this.small.uniforms.t.value = this.main.texture;
    this.small.uniforms.px.value.set(1 / this.w, 1 / this.h);
    this.pass(this.small, this.lens);
    let n = e.projectionMatrix.elements;
    let r = 1 / n[5];
    let a = 1 / n[0];
    i.wet.value = t.rt.texture;
    i.lens.value = this.lens.texture;
    i.wetK.value.set(1 / t.rt.width, 1 / t.rt.height, 0.5 / r, (this.lens.height * t.rt.height) / this.h);
    i.wetT.value.set(a, r);
  }
  finish() {
    let t = this.mips;
    let e = this.r;
    e.autoClear = false;
    let i = this.main;
    for (let r = 0; r < t.length; r++) {
      this.down.uniforms.t.value = i.texture;
      this.down.uniforms.px.value.set(0.5 / i.width, 0.5 / i.height);
      this.down.uniforms.th.value = r ? 0 : this.cinematic ? 1.02 : 1.35;
      this.pass(this.down, t[r]);
      i = t[r];
    }
    for (let r = t.length - 1; r > 0; r--) {
      this.upm.uniforms.t.value = t[r].texture;
      this.upm.uniforms.px.value.set(1 / t[r].width, 1 / t[r].height);
      this.pass(this.upm, t[r - 1]);
    }
    let n = this.out.uniforms;
    n.t.value = this.main.texture;
    n.b.value = t.length ? t[0].texture : this.black;
    n.res.value.set(this.w, this.h);
    if (n.sun.value.x < -0.1) {
      n.god.value = 0;
    }
    if (n.god.value > 0.01) {
      this.ray.uniforms.t.value = this.main.texture;
      this.ray.uniforms.sun.value.copy(n.sun.value);
      this.pass(this.ray, this.rt);
    }
    n.rays.value = this.rt.texture;
    n.time.value = shared.uT.value % 10;
    this.pass(this.out, null);
  }
}
