// Cragmoor's 3D view: the blocky clouds (weather/clouds.js plans them). Boxes drawn as instances of one cube:
// fair-weather puffs, grey decks, thunderheads towering with anvils, a storm's front rolling in, fog banks, snow
// clouds, all drifting with the wind; lit by the sky (gold at sunset, grey in rain), darker underneath, lit
// from inside by lightning; fading into the distance with a dither (so they stay solid and cheap). Under rainy
// clouds far off, soft rain curtains; a bolt of lightning drawn when it strikes; and the clouds' shade on the
// ground (CLOUD_SHADE_GLSL, read by the world's material: render/materials.js).

// The ground's shader: how much a cloud shades this spot from the sun (1 none), by the shade texture.
export const CLOUD_SHADE_GLSL = `
uniform sampler2D uCloudTex; uniform vec4 uCloudMap;
float cloudShade(vec3 p) {
  if (uCloudMap.w <= 0.0) return 1.0;
  vec3 s = normalize(uSunDir);
  if (s.y < 0.06) return 1.0;
  vec2 q = p.xz + s.xz / s.y * (118.0 - p.y);
  vec2 uv = (q - uCloudMap.xy) / uCloudMap.z;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 1.0;
  return 1.0 - texture2D(uCloudTex, uv).r * uCloudMap.w;
}`;

const BAYER = `float bayer(vec2 p) { vec2 q = mod(floor(p), 4.0); int i = int(q.x + q.y * 4.0);
  float m[16]; m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
  for (int k = 0; k < 16; k++) if (k == i) return (m[k] + 0.5) / 16.0; return 0.5; }`;

// Renderer's methods (Object.assign onto its prototype in render.js)
export const methods = {
  makeClouds() {
    const T = this.T, U = this.U;
    const cube = new T.BoxGeometry(1, 1, 1); cube.translate(0.5, 0.5, 0.5);
    const inst = (cap) => {
      const g = new T.InstancedBufferGeometry();
      g.index = cube.index; g.setAttribute('position', cube.attributes.position); g.setAttribute('normal', cube.attributes.normal);
      g.setAttribute('iA', new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
      g.setAttribute('iB', new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
      g.instanceCount = 0;
      g.boundingSphere = new T.Sphere(new T.Vector3(), 1e6);
      g.userData.cap = cap;
      return g;
    };
    U.uCloudTex = { value: new T.DataTexture(new Uint8Array([0]), 1, 1, T.RedFormat) };
    U.uCloudMap = { value: new T.Vector4(0, 0, 1, 0) };
    const own = {
      uColor: { value: new T.Color(1, 1, 1) }, uGlow: { value: new T.Color(0, 0, 0) }, uSunDir: U.uSunDir, uFog: { value: new T.Color() },
      uNear: { value: 400 }, uFar: { value: 800 }, uDrift: { value: new T.Vector2() }, uBolt: { value: new T.Vector4(0, 0, 0, 0) }, uDark: { value: new T.Color(0.3, 0.32, 0.36) },
      uTime: U.uTime, uRain: { value: 0 },
    };
    const vert = `attribute vec4 iA; attribute vec4 iB; uniform vec2 uDrift;
      varying vec3 vN; varying vec3 vW; varying float vY; varying float vDark; varying float vKind; varying float vH;
      void main() {
        vec3 p = vec3(iA.x + uDrift.x + position.x * iA.z, iB.x + position.y * iB.y, iA.y + uDrift.y + position.z * iA.w);
        vN = normal; vW = p; vY = position.y; vDark = iB.z; vKind = iB.w; vH = iB.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`;
    const mat = new T.ShaderMaterial({
      fog: false, uniforms: own, vertexShader: vert,
      fragmentShader: `uniform vec3 uColor; uniform vec3 uGlow; uniform vec3 uSunDir; uniform vec3 uFog; uniform float uNear; uniform float uFar;
        uniform vec4 uBolt; uniform vec3 uDark;
        varying vec3 vN; varying vec3 vW; varying float vY; varying float vDark; varying float vKind; varying float vH;
        ${BAYER}
        void main() {
          float d = length(vW.xz - cameraPosition.xz);
          float a = 1.0 - smoothstep(uNear, uFar, d);
          if (bayer(gl_FragCoord.xy) > a) discard;
          vec3 n = normalize(vN);
          float sh = n.y > 0.5 ? 1.0 : n.y < -0.5 ? 0.6 : (abs(n.x) > 0.5 ? 0.84 : 0.76);
          // tall clouds: bright tops, grey sides going darker toward the base, near black under a storm
          float up = clamp((vW.y - 100.0) / 140.0, 0.0, 1.0);
          float dk = vDark * (1.0 - 0.35 * up) * (n.y > 0.5 ? 0.35 : 1.0) * (vKind > 0.5 && vKind < 1.5 ? 0.45 : 1.0);
          vec3 c = uColor * pow(1.0 - 0.9 * dk, 2.2) * mix(vec3(1.0), vec3(0.86, 0.9, 1.06), dk) * sh;   // (steep: bright HDR skies don't wash a storm out)
          c += uGlow * max(dot(n, normalize(uSunDir)), 0.0) * (1.0 - dk);
          if (vKind > 1.5) c = mix(c, vec3(0.78, 0.62, 0.42) * length(uColor) * 0.55, 0.6);       // dust
          // lightning lights the cloud it's in, from inside
          if (uBolt.w > 0.0) c += vec3(0.75, 0.8, 1.0) * uBolt.w * (1.0 - smoothstep(0.0, 220.0, length(vW - uBolt.xyz))) * 1.4;
          c = mix(c, uFog, smoothstep(uNear * 0.5, uFar, d) * 0.55);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const shaftMat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, side: T.DoubleSide, uniforms: own, vertexShader: vert,
      fragmentShader: `uniform vec3 uFog; uniform float uNear; uniform float uFar; uniform float uTime; uniform vec3 uDark; uniform float uRain;
        varying vec3 vN; varying vec3 vW; varying float vY; varying float vDark; varying float vKind; varying float vH;
        float h1(float x) { return fract(sin(x * 91.3) * 43758.5); }
        void main() {
          float d = length(vW.xz - cameraPosition.xz);
          float a = vDark * 0.42 * smoothstep(0.0, 0.35, vY) * smoothstep(1.0, 0.85, vY);
          a *= smoothstep(70.0, 200.0, d) * (1.0 - smoothstep(uNear, uFar, d));
          float s = floor((vW.x + vW.z) * 0.6 + vW.y * 0.08 - uTime * 2.0);
          a *= 0.55 + 0.45 * h1(s);
          vec3 c = vKind > 0.5 && vKind < 1.5 ? vec3(0.86, 0.88, 0.92) : mix(uDark, uFog, 0.45);
          c = mix(c, uFog, smoothstep(uNear * 0.3, uFar, d) * 0.6);
          gl_FragColor = vec4(c, a * uRain);
          #include <colorspace_fragment>
        }`,
    });
    const boxes = new T.Mesh(inst(2048), mat), shafts = new T.Mesh(inst(512), shaftMat);
    boxes.frustumCulled = shafts.frustumCulled = false;
    boxes.renderOrder = -5; shafts.renderOrder = 5;
    const boltGeo = new T.BufferGeometry();
    boltGeo.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(3 * 2 * 24), 3));
    const boltLine = new T.LineSegments(boltGeo, new T.LineBasicMaterial({ color: 0xeef2ff, fog: false, transparent: true }));
    boltLine.frustumCulled = false; boltLine.visible = false;
    const g = new T.Group();
    g.add(boxes, shafts, boltLine);
    g.userData = { boxes, shafts, mat, shaftMat, own, ver: -1, boltLine, boltSeed: -1 };
    return g;
  },
  // Load a finished field into the instances (only when weather/clouds.js made a new one).
  loadClouds(cv) {
    const T = this.T, C = this.clouds.userData;
    const put = (mesh, data) => {
      const n = data.length / 8;
      let g = mesh.geometry;
      if (n > g.userData.cap) {
        const cap = Math.ceil(n * 1.5), ng = new T.InstancedBufferGeometry();
        ng.index = g.index; ng.setAttribute('position', g.attributes.position); ng.setAttribute('normal', g.attributes.normal);
        ng.setAttribute('iA', new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
        ng.setAttribute('iB', new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
        ng.boundingSphere = g.boundingSphere; ng.userData.cap = cap;
        g.dispose(); mesh.geometry = g = ng;
      }
      const A = g.attributes.iA.array, Bb = g.attributes.iB.array;
      for (let i = 0; i < n; i++) for (let q = 0; q < 4; q++) { A[i * 4 + q] = data[i * 8 + q]; Bb[i * 4 + q] = data[i * 8 + 4 + q]; }
      g.attributes.iA.needsUpdate = g.attributes.iB.needsUpdate = true;
      g.instanceCount = n;
    };
    put(C.boxes, cv.boxes); put(C.shafts, cv.shafts);
    const U = this.U, n = cv.n;
    let tex = U.uCloudTex.value;
    if (tex.image.width !== n) { tex.dispose(); tex = U.uCloudTex.value = new T.DataTexture(new Uint8Array(n * n), n, n, T.RedFormat); tex.magFilter = tex.minFilter = T.LinearFilter; }
    tex.image.data.set(cv.shade); tex.needsUpdate = true;
    C.ver = cv.ver; C.ox = cv.ox; C.oz = cv.oz; C.span = n * cv.size;
  },
  // Each frame: colours from the sky's light, the drift, the shade's place, lightning.
  drawClouds(v, world, { day, sunset, up, elev, mixc }) {
    const T = this.T, U = this.U, C = this.clouds.userData, cv = v.clouds;
    if (cv && cv.ver !== C.ver) this.loadClouds(cv);
    const cu = C.own;
    if (cv) cu.uDrift.value.set(cv.drift[0], cv.drift[1]);
    if (this.rich && this.cloudCol) cu.uColor.value.copy(this.cloudCol);
    else {
      cu.uColor.value.copy(mixc('#2a3040', '#ffffff', day)).lerp(new T.Color('#ffc09a'), sunset * 0.4);
      const wet = v.wet || 0, c = cu.uColor.value, l = (c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722) * 0.75;
      if (wet > 0.001) c.lerp(new T.Color(l * 0.92, l * 0.96, l * 1.06), wet * 0.6);
    }
    const base = cu.uColor.value, lum = base.r * 0.2126 + base.g * 0.7152 + base.b * 0.0722;
    cu.uDark.value.setRGB(lum * 0.28, lum * 0.3, lum * 0.36);
    cu.uGlow.value.copy(this.sun.color).multiplyScalar(up ? (0.12 + 0.35 * sunset) * Math.min(1, elev * 6) * (1 - (v.wet || 0) * 0.8) : 0);
    cu.uFog.value.copy(this.scene.fog.color);
    const far = Math.max(380, (C.span || 1152) * 0.5);
    cu.uFar.value = far; cu.uNear.value = far * 0.78;
    cu.uRain.value = Math.min(1, 0.4 + day);
    // lightning: the cloud it came from lights up, and a near-enough bolt is drawn down to the ground
    const b = v.bolt, bl = C.boltLine;
    if (b && v.fx) {
      const life = Math.min(1, b.t / 0.22);
      cu.uBolt.value.set(b.x, 105, b.z, life * Math.min(1, 900 / Math.max(200, b.d)));
      if (C.boltSeed !== b.seed) {
        C.boltSeed = b.seed;
        const pos = bl.geometry.attributes.position.array, gy = world.surface(Math.floor(b.x), Math.floor(b.z));
        const floor = gy > 0 ? gy + 1 : 62;
        let x = b.x, y = 104, z = b.z, r = b.seed * 1000;
        const rnd = () => ((r = (r * 16807 + 11) % 2147483647) / 2147483647) - 0.5;
        const step = (y - floor) / 24;
        for (let i = 0; i < 24; i++) {
          const nx = x + rnd() * 6, nz = z + rnd() * 6, ny = y - step;
          pos.set([x, y, z, nx, ny, nz], i * 6); x = nx; y = ny; z = nz;
        }
        bl.geometry.attributes.position.needsUpdate = true;
      }
      bl.visible = b.d > 30 && b.d < far * 1.4;
      bl.material.opacity = life;
    } else { cu.uBolt.value.w = 0; bl.visible = false; }
    // the shade on the ground: where the field lies now
    if (cv && C.span) {
      U.uCloudMap.value.set(C.ox * cv.size + cv.drift[0], C.oz * cv.size + cv.drift[1], C.span, up ? 0.42 * Math.min(1, elev * 5) * (1 - (v.wet || 0) * 0.7) : 0);
      // the sun going in and out behind them, where you stand (sky.js weatherLight reads it)
      const s = v.sunDir, P = v.eye;
      let blocked = 0;
      if (s.y > 0.06) {
        const qx = P.x + s.x / s.y * (118 - P.y), qz = P.z + s.z / s.y * (118 - P.y);
        const i = Math.floor((qx - cv.drift[0]) / cv.size) - C.ox, j = Math.floor((qz - cv.drift[1]) / cv.size) - C.oz;
        if (i >= 0 && j >= 0 && i < cv.n && j < cv.n) blocked = cv.shade[j * cv.n + i] / 255;
      }
      this.cloudSun = (this.cloudSun ?? 0) + (blocked - (this.cloudSun ?? 0)) * Math.min(1, (v.dt || 0.016) * 1.5);
    } else { U.uCloudMap.value.w = 0; this.cloudSun = 0; }
    C.boxes.visible = !v.underwater && !!cv;
    C.shafts.visible = !v.underwater && !!cv && (v.fx || 0) > 0.5;
  },
};
