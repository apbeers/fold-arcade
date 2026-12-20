// Shaders mode, after the world is drawn: the scene goes into a high-range (half float)
// buffer, then
//   bloom      bright things (the sun, torches, glints on water) glow softly, two blur sizes
//   sun rays   the sun's own light, smeared toward it, so trees and hills cut shafts through it
//   grade      soft tone shoulder, exposure, a warm or cool tint by time of day, a little extra
//              colour, a vignette (photo mode's), and dither so sky gradients don't band; the heat's shimmer
//              over hot deserts (a small wobble of the lower half of the view, by weather.js)
// Everything runs in a few full-screen passes; bloom and rays work at a half / quarter size.

const VS = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export class Post {
  constructor(T, renderer) {
    this.T = T; this.r = renderer;
    this.size = new T.Vector2();
    this.rt = null;
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.qs = new T.Scene(); this.qs.add(this.quad);
    this.qc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const mat = (uniforms, fs) => new T.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false });

    // bright parts, at half size (4 taps, so it doesn't shimmer)
    this.bright = mat({ tex: { value: null }, texel: { value: new T.Vector2() }, thresh: { value: 0.9 } }, `
      uniform sampler2D tex; uniform vec2 texel; uniform float thresh; varying vec2 vUv;
      void main() {
        vec3 c = 0.25 * (texture2D(tex, vUv + texel * vec2(-0.5, -0.5)).rgb + texture2D(tex, vUv + texel * vec2(0.5, -0.5)).rgb
                       + texture2D(tex, vUv + texel * vec2(-0.5, 0.5)).rgb + texture2D(tex, vUv + texel * vec2(0.5, 0.5)).rgb);
        c = min(c, vec3(40.0));
        float l = max(c.r, max(c.g, c.b));
        float k = clamp((l - thresh) / max(l, 1e-4), 0.0, 1.0);
        gl_FragColor = vec4(c * k, 1.0);
      }`);
    // separable blur (9 taps folded into 5 bilinear reads)
    this.blur = mat({ tex: { value: null }, dir: { value: new T.Vector2() } }, `
      uniform sampler2D tex; uniform vec2 dir; varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tex, vUv).rgb * 0.2270270;
        c += (texture2D(tex, vUv + dir * 1.3846154).rgb + texture2D(tex, vUv - dir * 1.3846154).rgb) * 0.3162162;
        c += (texture2D(tex, vUv + dir * 3.2307692).rgb + texture2D(tex, vUv - dir * 3.2307692).rgb) * 0.0702703;
        gl_FragColor = vec4(c, 1.0);
      }`);
    this.copy = mat({ tex: { value: null } }, `uniform sampler2D tex; varying vec2 vUv; void main() { gl_FragColor = texture2D(tex, vUv); }`);
    // sun rays: march from each pixel toward the sun over the very bright parts (the sun disc
    // and its halo, where nothing blocks them)
    this.rays = mat({ tex: { value: null }, sun: { value: new T.Vector2() }, thresh: { value: 14.0 } }, `
      uniform sampler2D tex; uniform vec2 sun; uniform float thresh; varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 d = (sun - vUv) / 40.0;
        vec2 p = vUv + d * h(vUv * 431.0);
        vec3 acc = vec3(0.0); float w = 1.0;
        for (int i = 0; i < 40; i++) {
          vec3 c = min(texture2D(tex, p).rgb, vec3(40.0));
          float l = max(c.r, max(c.g, c.b));
          acc += c / 40.0 * smoothstep(thresh, thresh * 1.5, l) * w;
          w *= 0.965; p += d;
        }
        gl_FragColor = vec4(acc / 40.0, 1.0);
      }`);
    this.grade = mat({
      tex: { value: null }, bloomA: { value: null }, bloomB: { value: null }, rays: { value: null },
      exposure: { value: 1.0 }, bloom: { value: 0.28 }, rayAmt: { value: 0.6 }, rayCol: { value: new T.Color(1, 0.9, 0.7) },
      lift: { value: new T.Color(0, 0, 0) }, gain: { value: new T.Color(1, 1, 1) }, sat: { value: 1.12 },
      vignette: { value: 0.28 }, frame: { value: 0 }, shimmer: { value: 0 }, time: { value: 0 },
    }, `
      uniform sampler2D tex, bloomA, bloomB, rays;
      uniform float exposure, bloom, rayAmt, sat, vignette, frame, shimmer, time;
      uniform vec3 rayCol, lift, gain;
      varying vec2 vUv;
      // Brightness goes straight up to 0.7, then rolls off softly, keeping the colour (a bright
      // orange sky stays orange); only what's still over the top (the sun) runs to white.
      float knee(float x, float k) { return x < k ? x : k + (1.0 - k) * (1.0 - exp(-(x - k) / (1.0 - k))); }
      vec3 shoulder(vec3 c) {
        float l = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-5);
        c *= knee(l, 0.7) / l;
        return vec3(knee(c.r, 0.85), knee(c.g, 0.85), knee(c.b, 0.85));
      }
      vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
      void main() {
        // heat shimmer over a hot desert (weather.js): the lower half of the view wavers a little
        vec2 uv = vUv;
        if (shimmer > 0.001) {
          float k = shimmer * smoothstep(0.62, 0.35, vUv.y) * smoothstep(0.0, 0.2, vUv.y);
          uv += vec2(sin(vUv.y * 140.0 + time * 7.0) + 0.5 * sin(vUv.y * 61.0 - time * 4.3), sin(vUv.x * 90.0 + time * 5.1) * 0.5) * 0.0011 * k;
        }
        vec3 c = texture2D(tex, uv).rgb;
        c += (texture2D(bloomA, vUv).rgb * 0.6 + texture2D(bloomB, vUv).rgb * 0.4) * bloom;
        c += texture2D(rays, vUv).rgb * rayCol * rayAmt;
        c *= exposure;
        c = c * gain + lift * (1.0 - min(c, vec3(1.0)));
        c = shoulder(c);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = max(mix(vec3(l), c, sat), 0.0);
        vec2 q = vUv - 0.5;
        c *= 1.0 - vignette * dot(q, q) * 1.6;
        c = toSRGB(c);
        c += (fract(sin(dot(gl_FragCoord.xy + frame, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
        gl_FragColor = vec4(c, 1.0);
      }`);
  }

  ensure() {
    const T = this.T;
    this.r.getDrawingBufferSize(this.size);
    const w = Math.max(2, this.size.x), h = Math.max(2, this.size.y);
    if (this.rt && this.rt.width === w && this.rt.height === h) return;
    for (const t of [this.rt, this.half, this.q1, this.q2, this.e1, this.e2, this.raysRT]) t?.dispose();
    const mk = (a, b, o = {}) => new T.WebGLRenderTarget(a, b, { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, ...o });
    this.rt = mk(w, h, { depthBuffer: true, samples: 4 });
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2), qw = Math.ceil(w / 4), qh = Math.ceil(h / 4), ew = Math.ceil(w / 8), eh = Math.ceil(h / 8);
    this.half = mk(hw, hh);
    this.q1 = mk(qw, qh); this.q2 = mk(qw, qh);
    this.e1 = mk(ew, eh); this.e2 = mk(ew, eh);
    this.raysRT = mk(qw, qh);
  }

  pass(material, target) {
    this.quad.material = material;
    this.r.setRenderTarget(target);
    this.r.render(this.qs, this.qc);
  }

  blurInto(src, tmp, out, scale) {
    const B = this.blur.uniforms;
    B.tex.value = src.texture; B.dir.value.set(scale / src.width, 0); this.pass(this.blur, tmp);
    B.tex.value = tmp.texture; B.dir.value.set(0, scale / src.height); this.pass(this.blur, out);
  }

  // drawScene(target): render the world into target. g: grading { exposure, lift, gain, sat,
  // sunUV (or null when the sun is off screen / down), rayCol, rayAmt, bloom }
  render(drawScene, g) {
    this.ensure();
    drawScene(this.rt);
    const r = this.r, auto = r.autoClear;
    r.autoClear = false;
    const br = this.bright.uniforms;
    br.tex.value = this.rt.texture; br.texel.value.set(1 / this.rt.width, 1 / this.rt.height);
    this.pass(this.bright, this.half);
    this.copy.uniforms.tex.value = this.half.texture; this.pass(this.copy, this.q1);
    this.blurInto(this.q1, this.q2, this.q1, 1.0);
    this.copy.uniforms.tex.value = this.q1.texture; this.pass(this.copy, this.e1);
    this.blurInto(this.e1, this.e2, this.e1, 1.6);
    this.blurInto(this.e1, this.e2, this.e1, 2.4);
    if (g.sunUV) {
      this.rays.uniforms.tex.value = this.half.texture;
      this.rays.uniforms.sun.value.copy(g.sunUV);
      this.rays.uniforms.thresh.value = g.rayThresh ?? 14;      // lower with the looks: shafts through leaves and cloud gaps (render/looks.js)
      this.pass(this.rays, this.raysRT);
    } else { r.setRenderTarget(this.raysRT); r.setClearColor(0x000000, 1); r.clear(); }
    const u = this.grade.uniforms;
    u.tex.value = this.rt.texture; u.bloomA.value = this.q1.texture; u.bloomB.value = this.e1.texture; u.rays.value = this.raysRT.texture;
    u.exposure.value = g.exposure; u.bloom.value = g.bloom; u.rayAmt.value = g.sunUV ? g.rayAmt : 0; u.rayCol.value.copy(g.rayCol);
    u.lift.value.copy(g.lift); u.gain.value.copy(g.gain); u.sat.value = g.sat; u.frame.value = (u.frame.value + 1) % 64;
    u.shimmer.value = g.shimmer || 0; u.time.value = g.time || 0; u.vignette.value = g.vignette ?? 0.28;
    this.pass(this.grade, null);
    r.autoClear = auto;
  }

  dispose() { for (const t of [this.rt, this.half, this.q1, this.q2, this.e1, this.e2, this.raysRT]) t?.dispose(); this.rt = null; }
}
