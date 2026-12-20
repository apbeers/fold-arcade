// Cragmoor's 3D view: the sky (a dome through dawn, noon, sunset and a starry night; Shaders mode's scattering),
// the fog by kind of land, the weather's light, falling leaves, and Shaders mode's richer light. (The blocky
// clouds: render/clouds.js; what falls: render/precip.js.)

import { ATMOS_GLSL, atmos, sunTransmit, NIGHT_SKY } from '../atmos.js';

// The sky as Shaders mode sees it (for fog and reflections): sunlit air, a little moonlit
// air, and the night.
export const SKY_GLSL = `${ATMOS_GLSL}
uniform float uMoon; uniform vec3 uNightSky; uniform float uWet; uniform float uBolt; uniform vec4 uFogTint;
vec3 skyCol(vec3 d, vec3 s) {
  vec3 c = atmos(d, s) + atmos(d, -s) * uMoon * vec3(0.55, 0.7, 1.0) + uNightSky;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(c, vec3(l * 0.3, l * 0.32, l * 0.37), uWet * 0.9) + vec3(0.55, 0.6, 0.75) * uBolt;   // overcast, lightning
  return mix(c, uFogTint.rgb, uFogTint.a);      // fog, mist, a blizzard's white, a sandstorm's dust (weather.js)
}`;

// Renderer's methods (Object.assign onto its prototype in render.js)
export const methods = {
  makeSky() {
    const T = this.T;
    const mat = new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false,
      uniforms: { uTop: { value: new T.Color() }, uHorizon: { value: new T.Color() }, uSunDir: this.U.uSunDir, uGlow: { value: new T.Color() }, uNight: { value: 0 }, uTime: this.U.uTime,
        uRich: this.U.uRich, uMoon: this.U.uMoon, uNightSky: this.U.uNightSky, uWet: this.U.uWet, uBolt: this.U.uBolt,
        uCloud: this.U.uCloud, uFogTint: this.U.uFogTint, uRainbow: this.U.uRainbow,
        uMoonCol: { value: new T.Color(0xd8e4ff) }, uMoonSize: { value: 1 },
        uLooks2: this.U.uLooks2, uPhase: { value: 0 }, uStarRot: { value: 0 }, uAurora: { value: 0 },      // Shaders' night sky (render/looks.js)
        uEclipse: { value: 0 }, uMoonGlow: { value: 3 }, uMoonHalo: { value: new T.Color(0.35, 0.45, 0.7) } },   // the moon's look, an eclipse (render/skyfx.js)
      vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uGlow; uniform float uNight; uniform float uTime;
        uniform float uRich; uniform float uCloud; uniform float uRainbow; uniform vec3 uMoonCol; uniform float uMoonSize; uniform float uEclipse; uniform float uMoonGlow; uniform vec3 uMoonHalo;
        uniform vec4 uLooks2; uniform float uPhase; uniform float uStarRot; uniform float uAurora;
        varying vec3 vDir;
        ${SKY_GLSL}
        // a rainbow: a ring 40 to 42.5 degrees round the point opposite the sun, red outside, violet in
        vec3 rainbow(vec3 d, vec3 s) {
          float ang = acos(clamp(dot(d, -s), -1.0, 1.0));
          float x = (ang - 0.700) / 0.042;
          if (x <= 0.0 || x >= 1.0 || d.y < -0.01) return vec3(0.0);
          float h = (1.0 - x) * 0.78;
          vec3 c = clamp(abs(fract(h + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
          return c * sin(x * 3.14159) * smoothstep(-0.01, 0.08, d.y);
        }
        float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
        float cfbm(vec2 p) { float a = 0.5, v = 0.0; for (int i = 0; i < 5; i++) { v += vn(p) * a; p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }
        void main() {
          vec3 d = normalize(vDir);
          if (uRich > 0.5) {
            vec3 s = normalize(uSunDir);
            vec3 col = skyCol(normalize(vec3(d.x, max(d.y, 0.0) * (1.0 - 0.0) + 0.015, d.z)), s);
            if (d.y < 0.0) col *= mix(1.0, 0.3, min(1.0, -d.y * 5.0));
            float ds = dot(d, s), dm = dot(d, -s);
            bool looks = uLooks2.y > 0.5;
            // the moon's phase (render/looks.js): the disc lit from the side as the days go round, a faint earthshine on the rest
            float moonLit = 1.0;
            if (looks && dm > 0.99) {
              vec3 md = -s, rt = normalize(cross(md, abs(md.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0))), upv = cross(rt, md);
              float rad = 0.0566 * uMoonSize;
              vec2 q = vec2(dot(d, rt), dot(d, upv)) / rad;
              vec3 N = vec3(q, sqrt(max(0.0, 1.0 - dot(q, q))));
              float ph = uPhase * 6.2831853;
              moonLit = 0.06 + 0.94 * smoothstep(-0.06, 0.06, dot(N, vec3(sin(ph), 0.0, cos(ph))));
            }
            float moonHalo = looks ? 0.3 + 0.7 * pow(cos(uPhase * 3.14159), 2.0) : 1.0;
            // the sun, as bright as the sun (it blooms), coloured by the air it shines through
            vec3 st = sunTransmit(s.y);
            col += st * 80.0 * smoothstep(0.9984, 0.9988, ds) * step(0.0, d.y + 0.01) * (1.0 - max(uWet, uCloud * 0.85)) * (1.0 - uFogTint.a) * (1.0 - uEclipse * smoothstep(0.9985, 0.9988, ds));   // an eclipse: the moon's dark disc on the sun
            col += st * (pow(max(ds, 0.0), 400.0) * 1.8 + pow(max(ds, 0.0), 40.0) * 0.15) * step(-0.05, s.y) * (1.0 - uEclipse * 0.9);
            col += st * 14.0 * uEclipse * (smoothstep(0.9978, 0.9984, ds) - smoothstep(0.9984, 0.9986, ds)) * step(0.0, d.y + 0.01);   // the corona round it
            col += uMoonCol * uMoonGlow * smoothstep(1.0 - 0.0018 * uMoonSize * uMoonSize, 1.0 - 0.0014 * uMoonSize * uMoonSize, dm) * (0.1 + 0.9 * uNight) * moonLit;
            col += uMoonHalo * (pow(max(dm, 0.0), 300.0) * 0.5 + pow(max(dm, 0.0), 30.0) * 0.03) * uNight * moonHalo;
            // soft clouds on a layer high above, lit by the sun's colour (gold at sunset),
            // brightest toward the sun (silver linings), grey-blue at night
            float cl = max(uCloud, uWet);
            if (d.y > 0.0 && cl > 0.001) {
              vec2 cp = d.xz / (d.y + 0.06) * 1.6 + vec2(uTime * 0.012, uTime * 0.004);
              float n = cfbm(cp) * 0.75 + cfbm(cp * 2.7 + 3.1) * 0.25;
              // blocky clouds are their own mesh: this is the weather's layer, broken when partly cloudy, whole when overcast
              float cov = smoothstep(0.66 - cl * 0.72, 0.9 - cl * 0.5, n) * min(1.0, cl * 1.6);
              float fade = smoothstep(0.0, 0.12, d.y);
              vec3 amb = atmos(vec3(0.0, 1.0, 0.0), s) * 2.2 + uNightSky * 4.0 + atmos(vec3(0.0, 1.0, 0.0), -s) * uMoon * 40.0;
              vec3 lit = st * clamp(s.y * 4.0 + 0.35, 0.0, 1.0) * (0.9 + 5.0 * pow(max(ds, 0.0), 10.0)) * 1.6;
              vec3 cc = (amb + lit * (1.0 - cov * 0.45)) * mix(1.0, 0.7, cov);
              cc = mix(cc, vec3(dot(cc, vec3(0.3, 0.55, 0.15))) * vec3(0.3, 0.32, 0.37) + vec3(0.55, 0.6, 0.75) * uBolt, uWet * 0.9);   // rain clouds: dark grey
              col = mix(col, cc, cov * fade * 0.92);
            }
            if (uRainbow > 0.001) col += rainbow(d, s) * uRainbow * 0.45;
            if (uNight > 0.01 && d.y > 0.0 && uWet < 0.5) {
              // with the looks the stars turn round the pole star through the night, twinkle more near the horizon, and
              // the Milky Way crosses them
              vec3 dr = d;
              if (looks) {
                vec3 P = normalize(vec3(0.0, 0.75, -0.66));
                float ca = cos(uStarRot), sa = sin(uStarRot);
                dr = d * ca + cross(P, d) * sa + P * dot(P, d) * (1.0 - ca);
              }
              vec3 cell = floor(dr * 220.0);
              float st = hash(cell);
              float tw = looks ? 0.6 + 0.4 * sin(uTime * (2.0 + st * 6.0) + st * 100.0) * (0.5 + 0.5 * (1.0 - smoothstep(0.0, 0.5, d.y))) : 0.7 + 0.6 * sin(uTime * 2.0 + st * 100.0);
              if (st > 0.997) col += vec3(0.8, 0.86, 1.0) * uNight * tw * smoothstep(0.0, 0.3, d.y) * (st - 0.997) * 900.0 * 0.4;
              if (looks) {
                float clear = (1.0 - uWet) * (1.0 - uCloud * 0.9) * smoothstep(0.0, 0.25, d.y) * uNight;
                float faint = hash(floor(dr * 480.0));
                if (faint > 0.994) col += vec3(0.75, 0.8, 1.0) * (faint - 0.994) * 30.0 * clear * tw;
                vec3 Nm = normalize(vec3(0.35, 0.42, 0.84));
                float b = dot(dr, Nm);
                vec2 mp = vec2(atan(dr.z, dr.x) * 4.0, b * 10.0);
                float band = exp(-b * b * 22.0) * (0.45 + 0.9 * cfbm(mp * 1.3)) * (1.0 - 0.75 * smoothstep(0.5, 0.68, cfbm(mp * 2.6 + 7.0)) * exp(-b * b * 120.0));
                col += vec3(0.5, 0.56, 0.78) * band * 0.022 * clear * (1.0 - 0.7 * moonHalo * step(0.5, uMoonGlow) * smoothstep(0.0, 0.5, -s.y));
              }
            }
            if (uAurora > 0.01 && d.y > 0.0) {
              // the aurora, some cold nights: green curtains to the north, violet at their tops, rippling slowly
              float a = atan(d.x, -d.z), h = d.y;
              float wave = 0.2 + 0.06 * sin(a * 2.0 + uTime * 0.05) + 0.03 * sin(a * 5.3 - uTime * 0.11);
              float cur = smoothstep(wave - 0.02, wave + 0.015, h) * exp(-max(h - wave, 0.0) * 6.0);
              float rays = 0.5 + 0.5 * sin(a * 38.0 + sin(a * 9.0 + uTime * 0.3) * 3.0 + uTime * 0.4);
              vec3 ac = mix(vec3(0.1, 1.0, 0.45), vec3(0.65, 0.2, 0.95), smoothstep(0.0, 0.2, h - wave));
              col += ac * cur * (0.35 + 0.65 * rays) * smoothstep(-0.3, 0.5, -d.z) * uAurora * 0.07;
            }
            gl_FragColor = vec4(col, 1.0);
            return;
          }
          float up = max(d.y, 0.0);
          vec3 col = mix(uHorizon, uTop, pow(up, 0.55));
          if (d.y < 0.0) col = mix(uHorizon, uHorizon * 0.55, min(1.0, -d.y * 3.0));
          vec3 s = normalize(uSunDir);
          float ds = dot(d, s);
          col += uGlow * pow(max(ds, 0.0), 6.0) * 0.55 + uGlow * pow(max(ds, 0.0), 60.0) * 0.6;
          // sun and moon
          col = mix(col, vec3(1.0, 0.96, 0.84) * 1.6 * (1.0 - uEclipse * 0.97), smoothstep(0.9988, 0.9992, ds) * (1.0 - max(uWet, uCloud * 0.85)) * (1.0 - uFogTint.a));
          float dm = dot(d, -s);
          col = mix(col, uMoonCol, smoothstep(1.0 - 0.0007 * uMoonSize * uMoonSize, 1.0 - 0.0004 * uMoonSize * uMoonSize, dm) * (0.25 + 0.75 * uNight));
          if (uRainbow > 0.001) col += rainbow(d, s) * uRainbow * 0.35;
          // stars
          if (uNight > 0.01 && d.y > 0.0) {
            vec3 cell = floor(d * 180.0);
            float st = hash(cell);
            if (st > 0.9975) col += vec3(0.8, 0.85, 1.0) * uNight * (0.5 + 0.5 * sin(uTime * 2.0 + st * 100.0)) * smoothstep(0.0, 0.25, d.y);
          }
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const m = new T.Mesh(new T.SphereGeometry(500, 32, 16), mat);
    m.renderOrder = -10;
    m.frustumCulled = false;
    return m;
  },
  // Light colours from the same sky the player sees: the sun's colour is what gets through
  // the air (gold, then orange and red as it sets), sky light takes the sky's hue, clouds
  // catch the sunset, and the grade warms at golden hour and cools into a blue night.
  // Rain and storms: a grey sky, dim sun, closer fog; lightning lights everything for a moment.
  // A land's own air (land2.js KINDS fog: [colour, amount], v.biomeFog): misty swamps, dusty
  // badlands. Eased over a few seconds as you walk from one to the next.
  biomeFog(v, day) {
    const T = this.T, U = this.U;
    const want = v.biomeFog && !v.underwater ? v.biomeFog : null;
    if (!this.bf) this.bf = { col: new T.Color(), amt: 0 };
    const k = Math.min(1, (v.dt || 0) * 0.6);
    if (want) this.bf.col.lerp(new T.Color(want[0]), this.bf.amt < 0.01 ? 1 : k);
    this.bf.amt += ((want ? want[1] : 0) - this.bf.amt) * k;
    if (this.bf.amt < 0.005 || v.underwater) return;
    const f = this.scene.fog, a = this.bf.amt;
    f.color.lerp(this.bf.col.clone().multiplyScalar(0.2 + 0.8 * day), a);
    f.near *= 1 - a * 0.8;
    U.uFogColor.value.copy(f.color); U.uFogNear.value = f.near;
    this.renderer.setClearColor(f.color);
  },
  // The weather (weather.js weatherView): grey skies and dim light (wet), the sun going in and out behind
  // clouds (cloud), fog closing in (mist, sea fog, a blizzard, a sandstorm), lightning; with Shaders, a flatter,
  // greyer grade under cloud and the heat's shimmer over a hot desert.
  weatherLight(v) {
    const T = this.T, U = this.U, wet = v.wet || 0, fl = v.flash || 0, cloud = v.cloud || 0, fog = v.underwater ? 0 : (v.fog || 0) * (this.skyOpen ?? 1);   // (none in caves: render/looks.js skyOpenAt)
    U.uWet.value = wet; U.uBolt.value = fl; U.uCloud.value = cloud;
    U.uRainbow.value = v.rainbow || 0;
    const fc = v.fogCol || [0.8, 0.8, 0.8], day = Math.max(0.08, v.daylight ?? 1);
    U.uFogTint.value.set(fc[0] ** 2.2 * day, fc[1] ** 2.2 * day, fc[2] ** 2.2 * day, Math.min(0.92, fog * 0.95));
    if (this.rich) { this.grading.shimmer = v.shimmer || 0; this.grading.time = U.uTime.value; }
    if (wet <= 0.001 && fl <= 0.001 && cloud <= 0.001 && fog <= 0.001) return;
    const grey = (c, k, dim = 1) => { const l = (c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722) * dim; c.lerp(new T.Color(l * 0.92, l * 0.96, l * 1.06), k); };
    // the sun behind passing clouds: in and out when partly cloudy, gone when overcast
    // (the blocky clouds passing over the sun where you stand: render/clouds.js cloudSun)
    const t = U.uTime.value, pass = this.cloudSun ?? (0.5 + 0.5 * Math.sin(t * 0.07) * Math.sin(t * 0.031 + 1.3));
    const shade = Math.max(wet, cloud * (cloud < 0.9 ? 0.75 * pass : 0.7), fog * 0.6, pass * 0.55);
    this.sun.intensity *= 1 - 0.85 * shade;
    U.uSunCol.value.multiplyScalar(1 - 0.85 * shade);
    grey(U.uSkyAmb.value, wet * 0.6);
    U.uSkyAmb.value.multiplyScalar(1 - 0.3 * wet).add(new T.Color(0.5, 0.55, 0.7).multiplyScalar(fl * 0.9));
    if (!v.underwater) {
      const f = this.scene.fog;
      grey(f.color, wet * 0.85, 0.55); f.color.add(new T.Color(0.35, 0.38, 0.5).multiplyScalar(fl));
      f.near *= 1 - 0.45 * wet; f.far *= 1 - 0.22 * wet;
      if (fog > 0.001) {
        // fog closes in: a blizzard or a sandstorm to a few blocks, morning mist to a soft wall
        f.color.lerp(new T.Color(fc[0], fc[1], fc[2]).multiplyScalar(0.25 + 0.75 * day), Math.min(1, fog * 1.1));
        f.near = Math.max(1, f.near * (1 - 0.95 * fog)); f.far = Math.max(10, f.far * (1 - 0.82 * fog));
      }
      U.uFogColor.value.copy(f.color); U.uFogNear.value = f.near; U.uFogFar.value = f.far;
      this.renderer.setClearColor(f.color);
    }
    if (!this.rich) {
      const su = this.sky.material.uniforms;
      grey(su.uTop.value, wet * 0.9, 0.42); grey(su.uHorizon.value, wet * 0.9, 0.55);
      grey(su.uTop.value, cloud * 0.35); grey(su.uHorizon.value, cloud * 0.3);
      if (fog > 0.001) { su.uTop.value.lerp(this.scene.fog.color, fog * 0.8); su.uHorizon.value.lerp(this.scene.fog.color, Math.min(1, fog * 1.2)); }
      su.uTop.value.add(new T.Color(0.4, 0.45, 0.6).multiplyScalar(fl)); su.uHorizon.value.add(new T.Color(0.4, 0.45, 0.6).multiplyScalar(fl));
      su.uGlow.value.multiplyScalar(1 - Math.max(wet, fog));
      su.uNight.value *= 1 - Math.max(wet, fog);
    } else {
      if (this.cloudCol) grey(this.cloudCol, Math.max(wet, cloud * 0.25), 0.6);
      const G = this.grading, open = this.skyOpen ?? 1;     // (underground, the weather's grade is gone too)
      G.sat *= 1 - 0.28 * Math.max(wet, cloud * 0.5) * open;
      G.rayAmt *= 1 - Math.max(wet, cloud * 0.8, fog);
      G.bloom *= 1 - 0.3 * wet;
    }
  },
  // A leaf falling from a tree in autumn (seasons.js): it drifts down slowly and goes with the wind.
  leaf(x, y, z, rgb, wind) {
    if (this.parts.list.length >= this.parts.max) return;
    const [wx, wz, ws] = wind || [0, 0, 0];
    this.parts.list.push({ x, y, z, vx: wx * ws * 1.5 + (Math.random() - 0.5) * 0.4, vy: -0.3, vz: wz * ws * 1.5 + (Math.random() - 0.5) * 0.4,
      life: 3 + Math.random() * 2, g: 0.12, float: true, leaf: true, r: rgb[0], g2: rgb[1], b: rgb[2] });
  },
  richLight(v, day, baseAmb) {
    const T = this.T, U = this.U, s = [v.sunDir.x, v.sunDir.y, v.sunDir.z], e = s[1];
    const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    const norm = (c) => { const m = Math.max(...c, 1e-6); return c.map((x) => x / m); };
    const t = sunTransmit(e), tn = norm(t.map((x) => x ** 1.8));   // a little warmer than the air alone: golden
    const up = e > -0.05, elev = Math.max(0, up ? e : -e);
    if (up) {
      this.sun.color.setRGB(tn[0], tn[1], tn[2]);
      this.sun.intensity = Math.PI * 0.8 * Math.min(1, elev * 4) * (0.55 + 0.45 * lum(t));
      U.uSunCol.value.setRGB(tn[0], tn[1], tn[2]).multiplyScalar(Math.min(1, elev * 4) * 1.15);
    }
    // sky light: the hue of the sky overhead and around, at the brightness the game is tuned for
    const zen = atmos([0, 1, 0], s), side = atmos([Math.cos(1), 0.25, Math.sin(1)], s);
    const sk = [zen[0] + side[0], zen[1] + side[1], zen[2] + side[2]];
    const hue = norm(sk).map((x) => 0.5 + 0.5 * x), bl = lum([baseAmb.r, baseAmb.g, baseAmb.b]);
    const dayAmt = Math.min(1, Math.max(0, (e + 0.08) / 0.25));
    const want = new T.Color(hue[0], hue[1], hue[2]).multiplyScalar(bl / Math.max(0.05, lum(hue)) * 1.05);
    U.uSkyAmb.value.copy(baseAmb).multiplyScalar(0.9).lerp(want, dayAmt);
    // shade is deeper than without shaders (things stand out against the sky), and the
    // night is a cool blue, so torchlight reads warm against it
    U.uSkyAmb.value.multiplyScalar(0.62 + 0.18 * (1 - dayAmt));
    U.uSkyAmb.value.lerp(new T.Color(0.05, 0.08, 0.17), (1 - dayAmt) * 0.6);
    this.sun.intensity *= 1.35;
    const flick = U.uTorch.value.r;
    U.uTorch.value.setRGB(1.0 * flick, 0.5 * flick, 0.17 * flick);
    if (!v.underwater) {
      this.scene.fog.near = v.viewDist * 0.7; this.scene.fog.far = v.viewDist;
      U.uFogNear.value = this.scene.fog.near; U.uFogFar.value = this.scene.fog.far;
    }
    U.uMoon.value = Math.max(0, Math.min(1, (-e - 0.02) * 6)) * 0.02;
    // fog colour for things that don't use the sky model (clouds, the clear colour)
    const h = atmos([0.7, 0.03, 0.7], s);
    const fogBase = new T.Color(h[0] + NIGHT_SKY[0], h[1] + NIGHT_SKY[1], h[2] + NIGHT_SKY[2]);
    if (!v.underwater) {
      this.scene.fog.color.copy(fogBase); U.uFogColor.value.copy(fogBase);
      this.renderer.setClearColor(fogBase);
    }
    // clouds: lit by the sun's colour on top of the sky's
    const cl = new T.Color(tn[0], tn[1], tn[2]).multiplyScalar(Math.min(1, Math.max(0, (e + 0.06) * 5)) * 1.25);
    cl.add(new T.Color().copy(U.uSkyAmb.value).multiplyScalar(0.9));
    this.cloudCol = cl;
    // grade
    const G = this.grading;
    const golden = Math.max(0, 1 - Math.abs(e - 0.06) / 0.2) * (e > -0.1 ? 1 : 0);
    const night = Math.max(0, Math.min(1, (-e + 0.02) * 6));
    G.exposure = 1.0 + night * 0.3 + (v.underwater ? 0.15 : 0);
    G.gain.setRGB(1, 1, 1).lerp(new T.Color(1.08, 0.98, 0.86), golden * 0.8).lerp(new T.Color(0.78, 0.9, 1.16), night);
    G.lift.setRGB(0, 0, 0).lerp(new T.Color(0.012, 0.004, 0.02), golden).lerp(new T.Color(0.0, 0.006, 0.02), night);
    if (v.underwater) { G.gain.setRGB(0.75, 0.95, 1.1); G.lift.setRGB(0, 0.01, 0.025); }
    G.sat = 1.12 + golden * 0.12 - night * 0.06;
    G.bloom = 0.42 + night * 0.2;
    G.rayCol.setRGB(tn[0], tn[1], tn[2]);
    G.rayAmt = v.underwater ? 0 : (0.5 + 0.8 * (1 - Math.min(1, elev * 2.5))) * Math.min(1, Math.max(0, (e + 0.02) * 12));
    // where the sun is on screen (for the rays)
    G.sunUV = null;
    if (up && !v.underwater) {
      const cam = this.camera;
      const fwd = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
      if (fwd.x * s[0] + fwd.y * s[1] + fwd.z * s[2] > 0.05) {
        cam.updateMatrixWorld();
        const p = new T.Vector3(cam.position.x + s[0] * 400, cam.position.y + s[1] * 400, cam.position.z + s[2] * 400).project(cam);
        if (Math.abs(p.x) < 1.6 && Math.abs(p.y) < 1.6) G.sunUV = this.sunUV.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
      }
    }
  },
};
