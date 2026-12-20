// Cragmoor's 3D view: the sky (a dome through dawn, noon, sunset and a starry night; Shaders mode's scattering),
// the clouds, the fog by kind of land, the weather's light and what falls (rain, snow, hail, sand), falling
// leaves, and Shaders mode's richer light.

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
        uCloud: this.U.uCloud, uFogTint: this.U.uFogTint, uRainbow: this.U.uRainbow },
      vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uGlow; uniform float uNight; uniform float uTime;
        uniform float uRich; uniform float uCloud; uniform float uRainbow;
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
            // the sun, as bright as the sun (it blooms), coloured by the air it shines through
            vec3 st = sunTransmit(s.y);
            col += st * 80.0 * smoothstep(0.9984, 0.9988, ds) * step(0.0, d.y + 0.01) * (1.0 - max(uWet, uCloud * 0.85)) * (1.0 - uFogTint.a);
            col += st * (pow(max(ds, 0.0), 400.0) * 1.8 + pow(max(ds, 0.0), 40.0) * 0.15) * step(-0.05, s.y);
            col += vec3(0.8, 0.86, 1.0) * 3.0 * smoothstep(0.9982, 0.9986, dm) * (0.1 + 0.9 * uNight);
            col += vec3(0.35, 0.45, 0.7) * (pow(max(dm, 0.0), 300.0) * 0.5 + pow(max(dm, 0.0), 30.0) * 0.03) * uNight;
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
              vec3 cell = floor(d * 220.0);
              float st = hash(cell);
              if (st > 0.997) col += vec3(0.8, 0.86, 1.0) * uNight * (0.7 + 0.6 * sin(uTime * 2.0 + st * 100.0)) * smoothstep(0.0, 0.3, d.y) * (st - 0.997) * 900.0 * 0.4;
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
          col = mix(col, vec3(1.0, 0.96, 0.84) * 1.6, smoothstep(0.9988, 0.9992, ds) * (1.0 - max(uWet, uCloud * 0.85)) * (1.0 - uFogTint.a));
          float dm = dot(d, -s);
          col = mix(col, vec3(0.85, 0.9, 1.0), smoothstep(0.9993, 0.9996, dm) * (0.25 + 0.75 * uNight));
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
  // Blocky clouds: flat slabs of chunky cells, drifting slowly. One pattern tile of CELLS x CELLS
  // cells, drawn as 3 x 3 copies around you; faces between filled cells are left out. Lit in
  // the shader: the colour of the sky's light (gold at sunset, grey in rain), sun-facing sides
  // brighter, bottoms in shade, fading out into the distance.
  makeClouds() {
    const T = this.T, CELLS = 64, SIZE = 12, THICK = 4;
    const cells = new Uint8Array(CELLS * CELLS);
    let seed = 7;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 46; i++) {
      const cx = Math.floor(r() * CELLS), cy = Math.floor(r() * CELLS), w = 2 + Math.floor(r() * 7), h = 2 + Math.floor(r() * 5);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (r() < 0.82) cells[((cy + y) % CELLS) * CELLS + ((cx + x) % CELLS)] = 1;
    }
    const at = (x, z) => cells[((z + CELLS) % CELLS) * CELLS + ((x + CELLS) % CELLS)];
    const pos = [], nor = [];
    const quad = (p, n) => { for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...p[k]); nor.push(...n); } };
    for (let z = 0; z < CELLS; z++) for (let x = 0; x < CELLS; x++) {
      if (!at(x, z)) continue;
      const x0 = x * SIZE, x1 = x0 + SIZE, z0 = z * SIZE, z1 = z0 + SIZE, y0 = 0, y1 = THICK;
      quad([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [0, 1, 0]);
      quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
      if (!at(x + 1, z)) quad([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0]);
      if (!at(x - 1, z)) quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]);
      if (!at(x, z + 1)) quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
      if (!at(x, z - 1)) quad([[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]], [0, 0, -1]);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    geo.boundingSphere = new T.Sphere(new T.Vector3(CELLS * SIZE / 2, 0, CELLS * SIZE / 2), CELLS * SIZE * 0.75);
    const mat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, side: T.DoubleSide,
      uniforms: { uColor: { value: new T.Color(1, 1, 1) }, uGlow: { value: new T.Color(0, 0, 0) }, uSunDir: this.U.uSunDir, uFog: { value: new T.Color() },
        uNear: { value: 120 }, uFar: { value: 260 }, uOpacity: { value: 0.88 } },
      vertexShader: `varying vec3 vN; varying vec3 vW;
        void main() { vN = normal; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform vec3 uColor; uniform vec3 uGlow; uniform vec3 uSunDir; uniform vec3 uFog; uniform float uNear; uniform float uFar; uniform float uOpacity;
        varying vec3 vN; varying vec3 vW;
        void main() {
          vec3 n = normalize(vN);
          float sh = n.y > 0.5 ? 1.0 : n.y < -0.5 ? 0.66 : (abs(n.x) > 0.5 ? 0.86 : 0.78);
          vec3 c = uColor * sh + uGlow * max(dot(n, normalize(uSunDir)), 0.0);
          float d = length(vW.xz - cameraPosition.xz);
          c = mix(c, uFog, smoothstep(uNear * 0.4, uFar, d) * 0.7);
          gl_FragColor = vec4(c, uOpacity * (1.0 - smoothstep(uNear, uFar, d)));
          #include <colorspace_fragment>
        }`,
    });
    const g = new T.Group();
    for (let i = 0; i < 9; i++) { const m = new T.Mesh(geo, mat); m.renderOrder = -5; g.add(m); }
    g.userData = { tile: CELLS * SIZE, mat };
    g.position.y = 116;
    return g;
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
    const T = this.T, U = this.U, wet = v.wet || 0, fl = v.flash || 0, cloud = v.cloud || 0, fog = v.underwater ? 0 : (v.fog || 0);
    U.uWet.value = wet; U.uBolt.value = fl; U.uCloud.value = cloud;
    U.uRainbow.value = v.rainbow || 0;
    const fc = v.fogCol || [0.8, 0.8, 0.8], day = Math.max(0.08, v.daylight ?? 1);
    U.uFogTint.value.set(fc[0] ** 2.2 * day, fc[1] ** 2.2 * day, fc[2] ** 2.2 * day, Math.min(0.92, fog * 0.95));
    if (this.rich) { this.grading.shimmer = v.shimmer || 0; this.grading.time = U.uTime.value; }
    if (wet <= 0.001 && fl <= 0.001 && cloud <= 0.001 && fog <= 0.001) return;
    const grey = (c, k, dim = 1) => { const l = (c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722) * dim; c.lerp(new T.Color(l * 0.92, l * 0.96, l * 1.06), k); };
    // the sun behind passing clouds: in and out when partly cloudy, gone when overcast
    const t = U.uTime.value, pass = 0.5 + 0.5 * Math.sin(t * 0.07) * Math.sin(t * 0.031 + 1.3);
    const shade = Math.max(wet, cloud * (cloud < 0.9 ? 0.75 * pass : 0.7), fog * 0.6);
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
      const G = this.grading;
      G.sat *= 1 - 0.28 * Math.max(wet, cloud * 0.5);
      G.rayAmt *= 1 - Math.max(wet, cloud * 0.8, fog);
      G.bloom *= 1 - 0.3 * wet;
    }
  },
  // What falls, in a box around the camera, stopping at the first solid block below each drop (so not indoors):
  // rain (streaks), snow (drifting flakes), sleet (both), hail (white pellets that bounce), dust (a sandstorm's
  // grains, blown along). The wind slants and carries it. Options → Weather effects draws less, or none.
  precipitation(v, world) {
    const T = this.T, N = 700, amt = v.precip || 0, form = v.form || (v.snow ? 'snow' : 'rain');
    if (!this.precip) {
      const rg = new T.BufferGeometry();
      rg.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(N * 6), 3));
      const rain = new T.LineSegments(rg, new T.LineBasicMaterial({ color: 0xa9b6cc, transparent: true, opacity: 0.55, fog: false }));
      const sg = new T.BufferGeometry();
      sg.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(N * 3), 3));
      const snow = new T.Points(sg, new T.PointsMaterial({ color: 0xf4f8ff, size: 0.13, transparent: true, opacity: 0.9, fog: true }));
      rain.frustumCulled = snow.frustumCulled = false;
      this.scene.add(rain, snow);
      this.precip = { rain, snow, drops: Array.from({ length: N }, () => ({ x: 0, y: -999, z: 0, ground: -999, s: Math.random(), vy: 0 })) };
    }
    const Pp = this.precip, n = Math.floor(N * Math.min(1, amt * 1.2));
    const lines = form === 'rain' || form === 'sleet', points = form !== 'rain';
    Pp.rain.visible = lines && n > 0; Pp.snow.visible = points && n > 0;
    if (!n) return;
    const cx = v.eye.x, cy = v.eye.y, cz = v.eye.z, R = 14, t = this.U.uTime.value;
    const rp = Pp.rain.geometry.attributes.position.array, sp = Pp.snow.geometry.attributes.position.array;
    const [wx, wz, ws] = v.wind || [0, 0, 0], g = v.gust ?? 1, dt = v.dt;
    const sm = Pp.snow.material;
    sm.size = form === 'hail' ? 0.1 : form === 'dust' ? 0.07 : 0.13;
    sm.color.set(form === 'dust' ? 0xd2aa72 : form === 'hail' ? 0xe8f0fa : 0xf4f8ff);
    for (let i = 0; i < N; i++) {
      const d = Pp.drops[i];
      if (i >= n) { rp.fill(0, i * 6, i * 6 + 6); sp[i * 3 + 1] = -999; continue; }
      const f = form === 'sleet' ? (i & 1 ? 'snow' : 'rain') : form;
      if (f === 'dust') {
        // blown along the ground, rising and falling a little
        d.x += wx * (6 + 10 * ws) * g * dt * (0.7 + d.s * 0.6); d.z += wz * (6 + 10 * ws) * g * dt * (0.7 + d.s * 0.6);
        d.y += Math.sin(t * 2.3 + d.s * 40) * dt * 0.8;
      } else if (f === 'hail') {
        d.vy = (d.vy || -14) - 20 * dt; d.y += d.vy * dt;
        d.x += wx * ws * 3 * dt; d.z += wz * ws * 3 * dt;
        if (d.y < d.ground && !d.b) { d.y = d.ground; d.vy = 2.2 + d.s * 2; d.b = 1; }     // a bounce
      } else {
        const fall = f === 'snow' ? 1.6 : 20, blow = f === 'snow' ? 5 : 7;
        d.y -= fall * dt * (0.8 + d.s * 0.4);
        d.x += wx * ws * blow * g * dt; d.z += wz * ws * blow * g * dt;
        if (f === 'snow') { d.x += Math.sin(t * 0.9 + d.s * 20) * dt * 0.5; d.z += Math.cos(t * 0.7 + d.s * 13) * dt * 0.5; }
      }
      if (d.y < d.ground - (d.b ? 0 : 0.01) && (f !== 'hail' || d.b) || d.y < cy - 10 || d.y > cy + 16 || Math.abs(d.x - cx) > R || Math.abs(d.z - cz) > R) {
        d.x = cx + (Math.random() * 2 - 1) * R; d.z = cz + (Math.random() * 2 - 1) * R;
        if (f === 'dust') { d.x -= wx * R * 0.9 * Math.random(); d.z -= wz * R * 0.9 * Math.random(); }
        d.y = f === 'dust' ? cy - 2 + Math.random() * 6 : cy + 4 + Math.random() * 10;
        d.vy = -14 - d.s * 4; d.b = 0;
        d.ground = world.surface(Math.floor(d.x), Math.floor(d.z)) + 1;
        if (d.ground > d.y) d.y = -999;          // under a roof or a cliff: none here
      }
      if (f !== 'rain') { sp[i * 3] = d.x; sp[i * 3 + 1] = d.y; sp[i * 3 + 2] = d.z; if (lines) rp.fill(0, i * 6, i * 6 + 6); }
      else {
        // a streak, leaning with the wind
        rp[i * 6] = d.x; rp[i * 6 + 1] = d.y; rp[i * 6 + 2] = d.z;
        rp[i * 6 + 3] = d.x - wx * ws * 0.4; rp[i * 6 + 4] = d.y + 0.7; rp[i * 6 + 5] = d.z - wz * ws * 0.4 + 0.02;
        if (points) sp[i * 3 + 1] = -999;
      }
    }
    const L = world.light(cx, cy, cz), lit = 0.25 + 0.75 * Math.max(v.daylight, (v.flash || 0));
    if (lines) { Pp.rain.geometry.attributes.position.needsUpdate = true; Pp.rain.material.opacity = 0.6 * lit * (0.4 + 0.6 * L.sky / 15); }
    if (points) { Pp.snow.geometry.attributes.position.needsUpdate = true; sm.opacity = (form === 'dust' ? 0.75 : 0.9) * lit * (0.4 + 0.6 * L.sky / 15); }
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
