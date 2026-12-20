// Cragmoor's 3D view: what falls, in a box round the camera, driven by the wind (weather.js weatherView).
// Rain streaks lean with the wind (driving rain in a storm, sheets of it in the gusts); snow drifts down, and in
// a blizzard streams along nearly level, swirling up where it meets a wall or a cliff; sleet is both; hail
// bounces; a sandstorm's dust blows along the ground. Each drop's path is followed through the blocks when it
// starts, so it stops where it hits: the windward side of a house is wet, its lee dry. Rain splashes where it
// lands near you. Options → Weather effects draws less, or none.

const N = 900, SPL = 96;

// Renderer's methods (Object.assign onto its prototype in render.js)
export const methods = {
  precipitation(v, world) {
    const T = this.T, amt = v.precip || 0, form = v.form || (v.snow ? 'snow' : 'rain');
    if (!this.precip) {
      const rg = new T.BufferGeometry();
      rg.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(N * 6), 3));
      const rain = new T.LineSegments(rg, new T.LineBasicMaterial({ color: 0xa9b6cc, transparent: true, opacity: 0.55, fog: false }));
      const sg = new T.BufferGeometry();
      sg.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(N * 3), 3));
      const snow = new T.Points(sg, new T.PointsMaterial({ color: 0xf4f8ff, size: 0.13, transparent: true, opacity: 0.9, fog: true }));
      const pg = new T.BufferGeometry();
      pg.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(SPL * 3), 3));
      const splash = new T.Points(pg, new T.PointsMaterial({ color: 0xc8d4e6, size: 0.07, transparent: true, opacity: 0.6, fog: true }));
      rain.frustumCulled = snow.frustumCulled = splash.frustumCulled = false;
      this.scene.add(rain, snow, splash);
      this.precip = { rain, snow, splash, spl: Array.from({ length: SPL }, () => ({ x: 0, y: -999, z: 0, vy: 0, life: 0 })), splI: 0, frame: 0,
        drops: Array.from({ length: N }, () => ({ x: 0, y: -999, z: 0, ground: -999, s: Math.random(), vy: 0, eddy: 0, b: 0 })) };
    }
    const Pp = this.precip, n = Math.floor(N * Math.min(1, amt * 1.2) * (v.density ?? 1));
    const lines = form === 'rain' || form === 'sleet', points = form !== 'rain';
    Pp.rain.visible = lines && n > 0; Pp.snow.visible = points && n > 0;
    this.splashes(v);
    if (!n) return;
    Pp.frame++;
    const cx = v.eye.x, cy = v.eye.y, cz = v.eye.z, R = 16, t = this.U.uTime.value;
    const rp = Pp.rain.geometry.attributes.position.array, sp = Pp.snow.geometry.attributes.position.array;
    const [wx, wz, ws] = v.wind || [0, 0, 0], g = v.gust ?? 1, dt = Math.min(0.05, v.dt);
    const sm = Pp.snow.material;
    sm.size = form === 'hail' ? 0.1 : form === 'dust' ? 0.07 : 0.13;
    sm.color.set(form === 'dust' ? 0xd2aa72 : form === 'hail' ? 0xe8f0fa : 0xf4f8ff);
    const solid = (x, y, z) => world.get(x, y, z) > 0 && world.isSolid(x, y, z);
    // how hard each kind is blown: rain leans up to ~45° in a gale; snow nearly level in a blizzard
    const speedOf = (f) => f === 'snow' ? { fall: 1.5 + ws * 1.2, side: ws * (2.5 + 13 * ws * ws) } : f === 'hail' ? { fall: 14, side: ws * 6 } : { fall: 20 + ws * 4, side: ws * (4 + 26 * ws) };
    const sheet = (x, z) => 0.5 + 0.5 * Math.sin((x * wx + z * wz) * 0.11 - t * (3 + ws * 5));    // gusts sweep through in bands
    for (let i = 0; i < N; i++) {
      const d = Pp.drops[i];
      if (i >= n) { rp.fill(0, i * 6, i * 6 + 6); sp[i * 3 + 1] = -999; continue; }
      const f = form === 'sleet' ? (i & 1 ? 'snow' : 'rain') : form;
      const sh = sheet(d.x, d.z), gust = g * (0.7 + 0.6 * sh);
      let vx, vy, vz;
      if (f === 'dust') {
        const sp2 = (6 + 10 * ws) * gust * (0.7 + d.s * 0.6);
        vx = wx * sp2; vz = wz * sp2; vy = Math.sin(t * 2.3 + d.s * 40) * 0.8;
      } else if (f === 'hail') {
        d.vy = (d.vy || -14) - 20 * dt; vy = d.vy; vx = wx * ws * 6; vz = wz * ws * 6;
      } else {
        const S2 = speedOf(f);
        vy = -S2.fall * (0.8 + d.s * 0.4); vx = wx * S2.side * gust; vz = wz * S2.side * gust;
        if (f === 'snow') {
          const sw = 0.5 + ws * 2.5;      // flakes wander, more in the wind
          vx += Math.sin(t * 0.9 + d.s * 20) * sw; vz += Math.cos(t * 0.7 + d.s * 13) * sw; vy += Math.sin(t * 1.3 + d.s * 7) * ws * 1.2;
          // swirling up and round where the wind meets a wall
          if (ws > 0.3 && (i + Pp.frame) % 4 === 0 && solid(d.x + wx * 1.3, d.y, d.z + wz * 1.3)) d.eddy = 0.6 + d.s * 0.5;
          if (d.eddy > 0) { d.eddy -= dt; vy = 1.5 + ws * 2; const px = -wz, pz = wx, sgn = d.s > 0.5 ? 1 : -1; vx = vx * 0.15 + px * 3 * sgn; vz = vz * 0.15 + pz * 3 * sgn; }
        }
      }
      d.x += vx * dt; d.y += vy * dt; d.z += vz * dt;
      if (f === 'hail' && d.y < d.ground && !d.b) { d.y = d.ground; d.vy = 2.2 + d.s * 2; d.b = 1; }
      const landed = f === 'hail' ? d.b && d.y < d.ground - 0.3 : f !== 'dust' && d.y < d.ground;
      if (landed && f === 'rain' && Math.abs(d.x - cx) < 9 && Math.abs(d.z - cz) < 9 && (i & 3) === 0) this.splash(d.x, d.ground, d.z);
      if (landed || d.y < cy - 10 || d.y > cy + 18 || Math.abs(d.x - cx) > R + 4 || Math.abs(d.z - cz) > R + 4) {
        // a new drop: up and upwind, so its slanted path crosses the box round you
        const S2 = f === 'dust' || f === 'hail' ? { fall: 14, side: ws * 6 } : speedOf(f);
        const hgt = 5 + Math.random() * 11, lean = Math.min(R, hgt * S2.side / S2.fall);
        d.x = cx + (Math.random() * 2 - 1) * R - wx * lean * 0.8; d.z = cz + (Math.random() * 2 - 1) * R - wz * lean * 0.8;
        if (f === 'dust') { d.x -= wx * R * 0.9 * Math.random(); d.z -= wz * R * 0.9 * Math.random(); }
        d.y = f === 'dust' ? cy - 2 + Math.random() * 6 : cy + hgt - 4;
        d.vy = -14 - d.s * 4; d.b = 0; d.eddy = 0;
        d.ground = -999;
        if (f !== 'dust') {
          // follow its path through the blocks: where it hits is where it stops (a roof, a wall, the ground)
          const L = Math.hypot(S2.side, S2.fall) || 1, sx = wx * S2.side / L, sz = wz * S2.side / L, sy = -S2.fall / L;
          let x = d.x, y = d.y, z = d.z;
          if (solid(x, y, z)) { d.y = -999; d.ground = 999; }
          else for (let k = 0; k < 28; k++) {
            x += sx; y += sy; z += sz;
            if (y < cy - 10) break;
            if (solid(x, y, z)) { d.ground = Math.floor(y) + 1; break; }
          }
          if (d.ground === -999) d.ground = Math.min(cy - 10, world.surface(Math.floor(x), Math.floor(z)) + 1);
        }
      }
      if (f !== 'rain') { sp[i * 3] = d.x; sp[i * 3 + 1] = d.y; sp[i * 3 + 2] = d.z; if (lines) rp.fill(0, i * 6, i * 6 + 6); }
      else {
        // a streak along its path (driving rain leans hard; a gust's sheet shows thicker)
        const k = 0.034 * (0.8 + sh * 0.4);
        const show = ws < 0.5 || d.s < 0.45 + 0.55 * sh;
        rp[i * 6] = d.x; rp[i * 6 + 1] = show ? d.y : -999; rp[i * 6 + 2] = d.z;
        rp[i * 6 + 3] = d.x - vx * k; rp[i * 6 + 4] = show ? d.y - vy * k : -999; rp[i * 6 + 5] = d.z - vz * k;
        if (points) sp[i * 3 + 1] = -999;
      }
    }
    const Lw = world.light(cx, cy, cz), lit = 0.25 + 0.75 * Math.max(v.daylight, (v.flash || 0));
    if (lines) { Pp.rain.geometry.attributes.position.needsUpdate = true; Pp.rain.material.opacity = 0.6 * lit * (0.4 + 0.6 * Lw.sky / 15); }
    if (points) { Pp.snow.geometry.attributes.position.needsUpdate = true; sm.opacity = (form === 'dust' ? 0.75 : 0.9) * lit * (0.4 + 0.6 * Lw.sky / 15); }
  },
  // A raindrop landing near you: two tiny drops jumping up.
  splash(x, y, z) {
    const Pp = this.precip;
    for (let q = 0; q < 2; q++) {
      const s = Pp.spl[Pp.splI++ % SPL];
      s.x = x + (Math.random() - 0.5) * 0.2; s.y = y + 0.02; s.z = z + (Math.random() - 0.5) * 0.2; s.vy = 1.2 + Math.random() * 1.2; s.life = 0.18 + Math.random() * 0.1;
      s.vx = (Math.random() - 0.5) * 1.2; s.vz = (Math.random() - 0.5) * 1.2;
    }
  },
  splashes(v) {
    const Pp = this.precip, a = Pp.splash.geometry.attributes.position.array, dt = Math.min(0.05, v.dt);
    let any = false;
    for (let i = 0; i < SPL; i++) {
      const s = Pp.spl[i];
      if (s.life > 0) {
        s.life -= dt; s.vy -= 12 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; any = true;
        a[i * 3] = s.x; a[i * 3 + 1] = s.life > 0 ? s.y : -999; a[i * 3 + 2] = s.z;
      } else a[i * 3 + 1] = -999;
    }
    Pp.splash.visible = any;
    if (any) { Pp.splash.geometry.attributes.position.needsUpdate = true; Pp.splash.material.opacity = 0.55 * (0.3 + 0.7 * v.daylight); }
  },
};
