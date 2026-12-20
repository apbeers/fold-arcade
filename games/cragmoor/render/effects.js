// Cragmoor's 3D view: small effects: torch and fire flames flickering, hearts floating up, and the particles of
// breaking blocks and steam.



// Renderer's methods (Object.assign onto its prototype in render.js)
export const methods = {
  // Torch flames: three little glowing cubes on each torch tip (an orange base, a yellow
  // middle, a pale tip), each flickering in size and brightness on its own. Instanced, for
  // the torches near you.
  makeFlames() {
    const T = this.T, MAX = 256;
    this.flames = [[0.15, '#ff7a1a', 0], [0.1, '#ffc23a', 0.09], [0.055, '#fff2b0', 0.165]].map(([size, col, up]) => {
      const m = new T.InstancedMesh(new T.BoxGeometry(size, size, size), new T.MeshBasicMaterial({ color: 0xffffff }), MAX);
      m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
      m.count = 0; m.frustumCulled = false;
      m.userData = { col: new T.Color(col), up, size };
      this.scene.add(m);
      return m;
    });
    this.flameMat = new T.Matrix4(); this.flameCol = new T.Color();
  },
  updateFlames(v) {
    const t = this.U.uTime.value, ex = v.eye.x, ey = v.eye.y, ez = v.eye.z, R2 = 48 * 48;
    const glow = this.rich ? 1.7 : 1;
    let n = 0;
    const [base, mid, tip] = this.flames, M = this.flameMat, C = this.flameCol;
    const put = (mesh, x, y, z, s, k) => {
      M.makeScale(s, s, s).setPosition(x, y, z);
      mesh.setMatrixAt(n, M);
      mesh.setColorAt(n, C.copy(mesh.userData.col).multiplyScalar(k * glow));
    };
    for (const cf of this.chunkFlames.values()) {
      const f = cf.f;
      for (let i = 0; i < f.length && n < 256; i += 3) {
        const x = cf.x + f[i], y = f[i + 1], z = cf.z + f[i + 2];
        if ((x - ex) ** 2 + (y - ey) ** 2 + (z - ez) ** 2 > R2) continue;
        const ph = x * 12.9898 + z * 78.233 + y * 3.1;
        const a = Math.sin(t * 13 + ph), b = Math.sin(t * 21.7 + ph * 1.7), c = Math.sin(t * 7.3 + ph * 0.6);
        put(base, x, y + base.userData.up + base.userData.size * 0.4, z, 1 + a * 0.1, 0.9 + b * 0.1);
        put(mid, x + c * 0.012, y + mid.userData.up + mid.userData.size * 0.4 + a * 0.012, z + b * 0.012, 1 + b * 0.18, 0.95 + a * 0.08);
        put(tip, x + b * 0.02, y + tip.userData.up + tip.userData.size * 0.4 + (c * 0.5 + 0.5) * 0.04, z + a * 0.02, 0.6 + (a * 0.5 + 0.5) * 0.6, 1);
        n++;
      }
    }
    for (const m of this.flames) {
      m.count = n;
      if (n) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    }
  },
  // Hearts: little blocky hearts that float up and fade (fed, in love, a baby born).
  makeHearts() {
    const T = this.T, MAX = 96;
    const c = new OffscreenCanvas(8, 8), g = c.getContext('2d');
    const rows = ['.##..##.', '########', '########', '########', '.######.', '..####..', '...##...', '........'];
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') { g.fillStyle = (x + y) % 5 === 1 && y < 3 ? '#ff9ab4' : '#e8305a'; g.fillRect(x, y, 1, 1); } }));
    const tex = new T.CanvasTexture(c);
    tex.magFilter = T.NearestFilter; tex.minFilter = T.NearestFilter; tex.colorSpace = T.SRGBColorSpace;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(MAX * 3), 3));
    const pts = new T.Points(geo, new T.PointsMaterial({ size: 0.4, map: tex, transparent: true, alphaTest: 0.5, depthWrite: false }));
    pts.frustumCulled = false;
    this.scene.add(pts);
    this.heartPts = { list: [], max: MAX, geo };
  },
  hearts(x, y, z, n = 3) {
    const H = this.heartPts;
    for (let i = 0; i < n; i++) {
      if (H.list.length >= H.max) H.list.shift();
      H.list.push({ x: x + (Math.random() - 0.5) * 0.5, y: y + Math.random() * 0.2, z: z + (Math.random() - 0.5) * 0.5, life: 1.3 + Math.random() * 0.5, ph: Math.random() * 6 });
    }
  },
  updateHearts(dt) {
    const H = this.heartPts, a = H.geo.attributes.position.array;
    H.list = H.list.filter((h) => (h.life -= dt) > 0);
    H.list.forEach((h, i) => {
      h.y += dt * 0.7;
      a[i * 3] = h.x + Math.sin(h.life * 4 + h.ph) * 0.06; a[i * 3 + 1] = h.y; a[i * 3 + 2] = h.z;
    });
    H.geo.setDrawRange(0, H.list.length);
    H.geo.attributes.position.needsUpdate = true;
  },
  makeParticles() {
    const T = this.T;
    const MAX = 300;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(MAX * 3), 3));
    g.setAttribute('color', new T.BufferAttribute(new Float32Array(MAX * 3), 3));
    this.parts = { list: [], max: MAX, geo: g };
    const pts = new T.Points(g, new T.PointsMaterial({ size: 0.09, vertexColors: true }));
    pts.frustumCulled = false;
    this.scene.add(pts);
  },
  // ------------------------------------------------------------ particles
  burst(x, y, z, tileIdx, n = 14, speed = 3) {
    const c = this.tileAvg[tileIdx] || [128, 128, 128];
    for (let i = 0; i < n; i++) {
      if (this.parts.list.length >= this.parts.max) this.parts.list.shift();
      const k = 0.75 + Math.random() * 0.4;
      this.parts.list.push({ x: x + Math.random() - 0.5, y: y + Math.random() - 0.5, z: z + Math.random() - 0.5,
        vx: (Math.random() - 0.5) * speed, vy: Math.random() * speed, vz: (Math.random() - 0.5) * speed, life: 0.5 + Math.random() * 0.5,
        r: Math.min(1, c[0] / 255 * k), g: Math.min(1, c[1] / 255 * k), b: Math.min(1, c[2] / 255 * k) });
    }
  },
  // Steam rising off a hot spring, and the sparkle of an enchantment: pale specks that float up (g < 0)
  // and pass through blocks.
  steam(x, y, z, n = 1, rgb = [0.92, 0.95, 1], up = 0.9) {
    for (let i = 0; i < n; i++) {
      if (this.parts.list.length >= this.parts.max) this.parts.list.shift();
      this.parts.list.push({ x: x + Math.random() - 0.5, y, z: z + Math.random() - 0.5, vx: (Math.random() - 0.5) * 0.3, vy: up * (0.6 + Math.random() * 0.6), vz: (Math.random() - 0.5) * 0.3,
        life: 1.2 + Math.random() * 1.2, g: -0.3, float: true, r: rgb[0], g2: rgb[1], b: rgb[2], glow: true });
    }
  },
};
