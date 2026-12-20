// Cragmoor's 3D view: the sky's events and the weather's small wonders (weather/events.js skyFx, in
// weatherView().sky): meteors streaking over on a meteor-shower night and stars coming down where they land;
// the moon's colour (a harvest moon's gold, a red moon) and size; an eclipse dimming the day; the golden light
// after a storm; the sunset's sign (red before fair weather, washed out before a storm); dew or frost sparkling
// on the grass at sunrise; a desert's dust devils; a waterspout under a storm at sea. All cheap: a few points
// and lines, rebuilt now and then.

import { B } from '../defs.js';
import { wxRandom } from '../weather/sky.js';

const len = (c) => Math.hypot(c.r, c.g, c.b);
const METEORS = 6, GLINTS = 160, SPIRAL = 160;

export const methods = {
  // The light (after weatherLight): eclipse, golden calm, a red moon's night, the sunset's sign.
  skyLight(v) {
    const T = this.T, U = this.U, s = v.sky;
    if (!s) return;
    const su = this.sky.material.uniforms;
    if (!su.uMoonCol) return;
    const ecl = s.eclipse || 0, calm = (s.calm || 0) * Math.max(0, Math.min(1, (v.daylight ?? 1) * 2 - 0.4));
    su.uEclipse.value = ecl;
    if (ecl > 0.001) {
      this.sun.intensity *= 1 - 0.85 * ecl;
      U.uSunCol.value.multiplyScalar(1 - 0.85 * ecl);
      U.uSkyAmb.value.multiplyScalar(1 - 0.6 * ecl);
      su.uTop.value.multiplyScalar(1 - 0.75 * ecl); su.uHorizon.value.multiplyScalar(1 - 0.6 * ecl);
      if (this.rich && this.grading) this.grading.exposure *= 1 - 0.35 * ecl;
    }
    if (calm > 0.001) {
      const gold = new T.Color(1.0, 0.78, 0.45);
      this.sun.color.lerp(gold, calm * 0.5); U.uSunCol.value.lerp(gold.clone().multiplyScalar(len(U.uSunCol.value) / 1.3), calm * 0.4);
      U.uSkyAmb.value.lerp(new T.Color(U.uSkyAmb.value.r * 1.15, U.uSkyAmb.value.g, U.uSkyAmb.value.b * 0.85), calm);
    }
    const ev = s.event, night = v.daylight != null ? Math.max(0, Math.min(1, (0.4 - v.daylight) / 0.3)) : 0;
    su.uMoonCol.value.set(ev === 'red' ? 0xd0240a : ev === 'harvest' ? 0xe09a2a : 0xd8e4ff);
    su.uMoonSize.value = ev === 'harvest' ? 1.9 : ev === 'red' ? 1.3 : 1;
    // (Shaders mode: a bright coloured moon blooms toward white and a blue halo turns it pink; a red moon glows
    // dimmer, in a red halo, so it reads red)
    if (su.uMoonGlow) { su.uMoonGlow.value = ev === 'red' ? 1.15 : ev === 'harvest' ? 2.2 : 3; su.uMoonHalo.value.setRGB(...(ev === 'red' ? [0.5, 0.05, 0.03] : ev === 'harvest' ? [0.5, 0.36, 0.14] : [0.35, 0.45, 0.7])); }
    if (ev === 'red' && night > 0) U.uSkyAmb.value.lerp(new T.Color(0.32, 0.06, 0.05).multiplyScalar(len(U.uSkyAmb.value) * 1.6 + 0.02), night * 0.45);
    // the sunset's sign: richer reds before fair weather, pale before a storm
    const e = v.sunDir?.y ?? 1, dusk = Math.max(0, 1 - Math.abs(e) / 0.25) * (v.daylight < 0.9 ? 1 : 0);
    if (dusk > 0.01 && s.sign) {
      if (s.sign > 0) su.uHorizon.value.lerp(new T.Color(0.95, 0.32, 0.18).multiplyScalar(len(su.uHorizon.value) / 1.2), dusk * 0.35 * s.sign);
      else { const l = len(su.uHorizon.value) / 1.7; su.uHorizon.value.lerp(new T.Color(l, l, l * 1.05), dusk * 0.4); }
      if (this.rich && this.grading) this.grading.sat *= 1 + 0.18 * dusk * s.sign;
    }
  },
  // What's drawn: meteors, falling stars, glints, dust devils, a waterspout.
  skyFx(v, world) {
    const T = this.T, s = v.sky;
    if (!this.sfx) {
      const lines = (n, color, opacity) => {
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(n * 6), 3));
        const o = new T.LineSegments(g, new T.LineBasicMaterial({ color, transparent: true, opacity, fog: false, depthWrite: false })); o.frustumCulled = false; return o;
      };
      const points = (n, color, size, fog = true) => {
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(n * 3), 3));
        const o = new T.Points(g, new T.PointsMaterial({ color, size, transparent: true, opacity: 0.9, fog, depthWrite: false })); o.frustumCulled = false; return o;
      };
      this.sfx = { meteors: lines(METEORS + 4, 0xfff4d8, 0.9), glints: points(GLINTS, 0xffffff, 0.12), devil: points(SPIRAL, 0xc9a26a, 0.22), spout: points(SPIRAL, 0x6a7280, 0.5),
        m: Array.from({ length: METEORS }, () => ({ t: 9, life: 1, a: [0, 0, 0], b: [0, 0, 0] })), gT: 0, g: [], devilAt: null, devilT: 0, spoutAt: null, spoutT: 0 };
      this.scene.add(this.sfx.meteors, this.sfx.glints, this.sfx.devil, this.sfx.spout);
    }
    const F = this.sfx, dt = Math.min(0.05, v.dt || 0.016), t = this.U.uTime.value, eye = v.eye;
    const fx = v.fx ?? 1;
    // ---- meteors: streaks across the night sky (a few on any clear night, many in a shower)
    const night = Math.max(0, Math.min(1, (0.3 - (v.daylight ?? 1)) / 0.2)) * (1 - (v.wet || 0)) * (1 - (v.cloud || 0) * 0.8);
    const rate = (s?.event === 'meteors' ? 1.6 : 0.03) * night * fx;
    const mp = F.meteors.geometry.attributes.position.array;
    let any = false;
    F.m.forEach((m, i) => {
      if (m.t >= m.life && wxRandom() < rate * dt) {
        const a = wxRandom() * Math.PI * 2, el = 0.5 + wxRandom() * 0.7, R = 400, dir = a + 0.6 + wxRandom() * 0.8;
        m.a = [Math.cos(a) * Math.cos(el) * R, Math.sin(el) * R, Math.sin(a) * Math.cos(el) * R];
        m.b = [m.a[0] + Math.cos(dir) * 140, m.a[1] - 60 - wxRandom() * 60, m.a[2] + Math.sin(dir) * 140];
        m.t = 0; m.life = 0.5 + wxRandom() * 0.6;
      }
      m.t += dt;
      const k = Math.min(1, m.t / m.life), on = m.t < m.life;
      const head = k, tail = Math.max(0, k - 0.25);
      for (let j = 0; j < 3; j++) {
        mp[i * 6 + j] = on ? eye[j === 0 ? 'x' : j === 1 ? 'y' : 'z'] + m.a[j] + (m.b[j] - m.a[j]) * tail : 0;
        mp[i * 6 + 3 + j] = on ? eye[j === 0 ? 'x' : j === 1 ? 'y' : 'z'] + m.a[j] + (m.b[j] - m.a[j]) * head : 0;
      }
      any ||= on;
    });
    // ---- stars coming down where they land (weather/events.js falls): a streak from high above
    const falls = s?.falls || [];
    for (let i = 0; i < 4; i++) {
      const f = falls[i], o = (METEORS + i) * 6;
      if (!f || f.t > 1.2) { mp.fill(0, o, o + 6); continue; }
      const k = Math.min(1, f.t / 1.0), h = 220 * (1 - k);
      mp[o] = f.x + 40 * (1 - k) + 18; mp[o + 1] = f.y + h + 40; mp[o + 2] = f.z + 30 * (1 - k) + 14;
      mp[o + 3] = f.x + 40 * (1 - k); mp[o + 4] = f.y + h; mp[o + 5] = f.z + 30 * (1 - k);
      any = true;
    }
    F.meteors.visible = any;
    if (any) F.meteors.geometry.attributes.position.needsUpdate = true;
    // ---- dew or frost at sunrise: sparkles on the grass and leaves round you, twinkling
    const gl = (s?.glint || 0) * fx;
    F.glints.visible = gl > 0.02 && !!world;
    if (F.glints.visible) {
      if ((F.gT -= dt) <= 0 || !F.g.length) {
        F.gT = 1.5; F.g = [];
        for (let n = 0; n < GLINTS * 3 && F.g.length < GLINTS; n++) {
          const x = Math.floor(eye.x + (wxRandom() - 0.5) * 22), z = Math.floor(eye.z + (wxRandom() - 0.5) * 22), y = world.surface(x, z);
          if (y <= 0) continue;
          const id = world.get(x, y, z);
          if (id === 0 || world.get(x, y + 1, z) !== 0 || !world.isSolid(x, y, z)) continue;
          F.g.push([x + wxRandom(), y + 1.02, z + wxRandom(), wxRandom() * 6.28]);
        }
      }
      const gp = F.glints.geometry.attributes.position.array;
      for (let i = 0; i < GLINTS; i++) {
        const g = F.g[i];
        if (!g) { gp[i * 3 + 1] = -999; continue; }
        const tw = Math.sin(t * 3 + g[3]) > 0.2;           // each one catches the light now and then
        gp[i * 3] = g[0]; gp[i * 3 + 1] = tw ? g[1] : -999; gp[i * 3 + 2] = g[2];
      }
      F.glints.geometry.attributes.position.needsUpdate = true;
      F.glints.material.color.set(s.frost ? 0xdff0ff : 0xffffff);
      F.glints.material.opacity = 0.95 * gl;
    }
    // ---- a dust devil wandering over the desert, and a waterspout under a storm at sea
    const column = (obj, key, want, ok, h, r0, r1, spin, dtK) => {
      if (!want || !world) { obj.visible = false; F[key + 'At'] = null; return; }
      if (!F[key + 'At'] && (F[key + 'T'] -= dt) <= 0) {
        F[key + 'T'] = 3;
        for (let n = 0; n < 12; n++) {
          const a = wxRandom() * 6.28, d = key === 'spout' ? 70 + wxRandom() * 80 : 18 + wxRandom() * 26;
          const x = Math.floor(eye.x + Math.cos(a) * d), z = Math.floor(eye.z + Math.sin(a) * d), y = world.surface(x, z);
          if (y > 0 && ok(world.get(x, y, z))) { F[key + 'At'] = { x: x + 0.5, y: y + 1, z: z + 0.5, life: key === 'spout' ? 50 : 25 }; break; }
        }
      }
      const at = F[key + 'At'];
      if (!at) { obj.visible = false; return; }
      at.life -= dt;
      const [wx, wz, ws] = v.wind || [0, 0, 0];
      at.x += wx * (0.6 + ws * 2) * dt * dtK; at.z += wz * (0.6 + ws * 2) * dt * dtK;
      if (at.life <= 0 || Math.hypot(at.x - eye.x, at.z - eye.z) > 200) { F[key + 'At'] = null; obj.visible = false; return; }
      const fade = Math.min(1, at.life / 4, (key === 'spout' ? 50 : 25) - at.life);
      const p = obj.geometry.attributes.position.array;
      for (let i = 0; i < SPIRAL; i++) {
        const u = i / SPIRAL, ang = t * spin + i * 2.4, r = r0 + (r1 - r0) * u * u, sway = Math.sin(t * 0.7 + u * 3) * u * 2;
        p[i * 3] = at.x + Math.cos(ang) * r + sway; p[i * 3 + 1] = at.y + u * h; p[i * 3 + 2] = at.z + Math.sin(ang) * r;
      }
      obj.geometry.attributes.position.needsUpdate = true;
      obj.material.opacity = 0.75 * Math.max(0, fade);
      obj.visible = true;
    };
    column(F.devil, 'devil', (s?.devil || 0) > 0.3 && fx > 0, (id) => id === B.sand || id === B.redsand, 14, 0.4, 3, 7, 1);
    column(F.spout, 'spout', (s?.spout || 0) > 0 && fx > 0, (id) => id === B.water, 90, 1.2, 9, 3, 0.5);
  },
};
