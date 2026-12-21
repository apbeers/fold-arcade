// Cragmoor's 3D view, Shaders looks (looks.js): fireflies at dusk and on warm nights over grass, thickest near
// water, blinking slowly as they drift. One small set of glowing points round you (at most 96, half on Light),
// placed by sampling a few spots a frame: nothing per block. None in the cold, in rain or under water.

import { B } from './defs.js';

const FF = 96;
const h = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// Renderer's methods (Object.assign onto its prototype in render.js)
export const methods = {
  makeMotes() {
    const T = this.T;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(FF * 3), 3));
    g.setAttribute('glow', new T.Float32BufferAttribute(new Float32Array(FF), 1));
    const mat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false,
      uniforms: { uScale: { value: 300 } },
      vertexShader: `attribute float glow; uniform float uScale; varying vec3 vC;
        void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vC = vec3(0.75, 1.0, 0.35) * glow;
          gl_PointSize = glow > 0.0 ? clamp(0.09 * uScale / -mv.z, 1.5, 14.0) : 0.0; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vC; void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vC * smoothstep(0.5, 0.05, d), 1.0); }`,
    });
    const p = new T.Points(g, mat);
    p.frustumCulled = false; p.renderOrder = 5;
    this.scene.add(p);
    this.motes = { p, list: Array.from({ length: FF }, (_, i) => ({ life: 0, x: 0, y: -999, z: 0, ph: h(i) * 6.28 })), seed: 1 };
  },
  // Each frame: how many there are now (the hour, the weather, the effect's level), each one moved and lit.
  drawMotes(v, world) {
    const fx = this.fx || {}, L = v.looks || {};
    const nFF = Math.round(FF * (fx.fireflies || 0) * (L.warm || 0) * (L.dusk || 0) * (1 - Math.min(1, (v.wet || 0) * 2 + (v.precip || 0))) * (v.underwater ? 0 : 1));
    this.motesShown = { fireflies: 0 };
    if (!this.motes) { if (!nFF) return; this.makeMotes(); }
    const M = this.motes, T = this.U.uTime.value, dt = Math.min(0.05, v.dt || 0.016), e = v.eye;
    M.p.visible = nFF > 0;
    if (!M.p.visible) return;
    const pos = M.p.geometry.attributes.position.array, glow = M.p.geometry.attributes.glow.array;
    M.p.material.uniforms.uScale.value = this.renderer.getDrawingBufferSize(this.tmpV2 ||= new this.T.Vector2()).y / (2 * Math.tan(this.camera.fov * Math.PI / 360)) || 300;
    let tries = 8;     // new places looked for this frame (a few column reads each)
    for (let i = 0; i < FF; i++) {
      const m = M.list[i], on = i < nFF;
      if (!on || Math.hypot(m.x - e.x, m.z - e.z) > 20) m.life = Math.min(m.life, 0);
      if (on && m.life <= 0 && tries > 0) {
        tries--;
        const r = M.seed++;
        const a = h(r) * 6.283, d = 3 + h(r + 0.5) * 14;
        const x = e.x + Math.cos(a) * d, z = e.z + Math.sin(a) * d;
        const sy = world.surface(Math.floor(x), Math.floor(z)), top = world.get(Math.floor(x), sy, Math.floor(z));
        if (sy <= 0 || !(top === B.turf || top === B.water) || Math.abs(sy - e.y) > 14) continue;
        // over water or grass near it most of all: a quick look round for water
        let wet = top === B.water;
        for (let q = 0; q < 4 && !wet; q++) wet = world.get(Math.floor(x) + [3, -3, 0, 0][q], sy, Math.floor(z) + [0, 0, 3, -3][q]) === B.water;
        if (!wet && h(r + 0.3) < 0.6) continue;
        Object.assign(m, { x, y: sy + 1.3 + h(r + 0.2) * 1.8, z, life: 8 + h(r + 0.8) * 10 });
      }
      m.life -= dt;
      if (m.life <= 0 || !on) { glow[i] = 0; pos[i * 3 + 1] = -999; continue; }
      const fade = Math.min(1, m.life / 1.5);
      m.x += Math.sin(T * 0.7 + m.ph) * 0.5 * dt; m.y += Math.sin(T * 0.9 + m.ph * 3) * 0.25 * dt; m.z += Math.cos(T * 0.6 + m.ph * 2) * 0.5 * dt;
      glow[i] = Math.max(0, Math.sin(T * 1.3 + m.ph * 5)) ** 3 * fade * 4.5;
      this.motesShown.fireflies++;
      pos[i * 3] = m.x; pos[i * 3 + 1] = m.y; pos[i * 3 + 2] = m.z;
    }
    const at = M.p.geometry.attributes;
    at.position.needsUpdate = at.glow.needsUpdate = true;
  },
};
