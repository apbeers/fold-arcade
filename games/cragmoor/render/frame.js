// Cragmoor's 3D view: one frame (Renderer.frame): the camera, sun and shadows, sky and fog, chunks shown,
// creatures, items and players placed, the hand, water reflections and the post-processing's grade.

import { tile, blockBoxes, ATLAS_ROWS, B } from '../defs.js';
import { MOBS, babyLook } from '../mobs.js';
import { swayFor } from './looks.js';
const WATER_ID = B.water;

// Renderer's methods (Object.assign onto its prototype in render.js)
export const methods = {
  // The water's mirror (Shaders): at sea level, or with the looks (render/looks.js) at the level of the lake or river
  // nearest below you, looked for twice a second in a few columns round you
  waterPlane(v, world) {
    if (!this.fx?.water) { this.planeY = null; return; }
    if ((this.planeT = (this.planeT || 0) - (v.dt || 0.016)) > 0) return;
    this.planeT = 0.5;
    const ex = Math.floor(v.eye.x), ey = Math.floor(v.eye.y), ez = Math.floor(v.eye.z);
    let best = null;
    for (const [dx, dz] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4], [9, 9], [-9, 9], [9, -9], [-9, -9]]) {
      for (let y = ey; y > ey - 32 && y > 0; y--) {
        const b = world.get(ex + dx, y, ez + dz);
        if (b < 0) break;
        if (b === 0) continue;
        if (b === WATER_ID) { const d = Math.hypot(dx, dz) + (ey - y) * 0.3; if (!best || d < best.d) best = { y, d }; }
        break;
      }
    }
    this.planeY = best ? best.y + 1 - 0.17 : null;
  },
  // ------------------------------------------------------------ every frame
  // v: { player, eye, yaw, pitch, time (0..1), daylight, sunDir, mobs, spits, target, crack, hand, handTorch, underwater, viewDist, bob, fov, dt }
  frame(v, world) {
    const T = this.T, cam = this.camera, U = this.U;
    if (this.looksOverride) v.looks = { ...v.looks, ...this.looksOverride };     // (the tests: dawn mist, wet ground... now)
    this.lastView = v;
    this.skyOpenAt(v, world);                             // under open sky or underground: fog, fog banks and mist (render/looks.js)
    U.uTime.value += v.dt;
    this.photoGrade = v.grade || null;      // photo mode's filter and vignette (photo.js), used by render()
    U.uMinLight.value += ((v.nightSight ? 0.32 : 0.025) - U.uMinLight.value) * Math.min(1, v.dt * 3);   // a Glowsight Brew
    cam.position.set(v.eye.x, v.eye.y, v.eye.z);
    cam.rotation.set(v.pitch, v.yaw, v.roll || 0);
    this.fitView(v.view);
    // cave culling (render/visibility.js): the 'culling' system searches each frame; if the camera got into another
    // section since (or chunks came), search now, so nothing seen is ever left out
    if (this.secInfo) this.cullSections(v.eye.x, v.eye.y, v.eye.z, v.yaw, v.pitch);
    const fov = this.fovK === 1 ? v.fov : 2 * Math.atan(Math.tan(v.fov * Math.PI / 360) * this.fovK) * 180 / Math.PI;
    if (Math.abs(cam.fov - fov) > 0.1) { cam.fov += (fov - cam.fov) * Math.min(1, v.dt * 10); cam.updateProjectionMatrix(); }

    // ---- sky colours
    const e = v.sunDir.y;
    const day = v.daylight;
    const sunset = Math.max(0, 1 - Math.abs(e) / 0.3) * (e > -0.2 ? 1 : 0);
    const mixc = (a, b, t) => new T.Color(a).lerp(new T.Color(b), t);
    const top = mixc('#060a18', '#4f97e0', day).lerp(new T.Color('#5a6aa8'), sunset * 0.35);
    const hor = mixc('#0d1326', '#b9dcf2', day).lerp(new T.Color('#f2905a'), sunset * 0.65);
    this.sky.material.uniforms.uTop.value.copy(top);
    this.sky.material.uniforms.uHorizon.value.copy(hor);
    this.sky.material.uniforms.uGlow.value.copy(mixc('#ffffff', '#ff8a3a', sunset)).multiplyScalar(Math.max(0, Math.min(1, e * 4 + 0.6)));
    this.sky.material.uniforms.uNight.value = Math.max(0, 1 - day * 1.6);
    U.uSunDir.value.copy(v.sunDir);
    this.sky.position.copy(cam.position);

    let fogCol = hor.clone(), fogNear = v.viewDist * 0.62, fogFar = v.viewDist;
    if (v.underwater) { fogCol = new T.Color('#1a4f8a').multiplyScalar(0.3 + 0.7 * day); fogNear = 0.5; fogFar = 14; }
    this.scene.fog.color.copy(fogCol);
    this.scene.fog.near = fogNear; this.scene.fog.far = fogFar;
    U.uFogColor.value.copy(fogCol); U.uFogNear.value = fogNear; U.uFogFar.value = fogFar;
    this.renderer.setClearColor(fogCol);

    // ---- light
    const amb = mixc('#0a0f1e', '#8fa3c0', day).lerp(new T.Color('#c89a80'), sunset * 0.3);
    U.uSkyAmb.value.copy(amb).multiplyScalar(0.9);
    const flick = 0.92 + 0.05 * Math.sin(U.uTime.value * 11.3) + 0.03 * Math.sin(U.uTime.value * 23.7 + 1.3);
    U.uTorch.value.setRGB(1.0 * flick, 0.68 * flick, 0.38 * flick);
    const up = e > -0.05;
    const dir = up ? v.sunDir : { x: -v.sunDir.x, y: -v.sunDir.y, z: -v.sunDir.z };
    const elev = Math.max(0, up ? e : -e);
    const strength = up ? Math.PI * 0.72 * Math.min(1, elev * 4) : Math.PI * 0.07 * Math.min(1, elev * 4);
    this.sun.intensity = strength;
    this.sun.color.copy(up ? mixc('#ffd8a8', '#fff6e6', Math.min(1, elev * 3)) : new T.Color('#9fb4ff'));
    U.uSunCol.value.copy(this.sun.color).multiplyScalar(up ? Math.min(1, elev * 4) : 0.15);
    // shadow box follows the player, snapped to shadow texels so edges don't crawl, in steps of 57 texels
    // (2 blocks: the box reaches 36 each way, so a step leaves plenty round you) so it stays put as you walk
    const snap = 72 / 2048 * 57;
    const px = Math.round(v.player.x / snap) * snap, py = Math.round(v.player.y / snap) * snap, pz = Math.round(v.player.z / snap) * snap;
    this.sun.target.position.set(px, py, pz);
    this.sun.position.set(px + dir.x * 120, py + dir.y * 120, pz + dir.z * 120);
    // the shadow map is drawn again only when something in it changed: the box moved, the sun moved a
    // little (a tenth of a degree), chunks in it changed, or something that casts a shadow moved
    const key = `${px},${py},${pz},${Math.round(dir.x * 600)},${Math.round(dir.y * 600)},${Math.round(dir.z * 600)},${this.shadowGen || 0},${this.castersKey(px, pz)}`;
    if (key !== this.shadowKey) { this.shadowKey = key; this.shadowDirty = true; }

    U.uUnder.value = v.underwater ? 1 : 0;
    if (this.rich) this.richLight(v, day, amb);
    this.biomeFog(v, day);
    this.weatherLight(v);
    this.skyLight(v);                                     // sky events: eclipse, moons, golden calm, the sunset's sign (render/skyfx.js)
    this.applyLooks(v);                                   // Shaders' looks: coloured light, mist, the night sky, wet ground, the grade (render/looks.js)
    this.waterPlane(v, world);
    this.farland?.frame(v, world);                   // the distant land, and the fog reaching out to it
    if (v.wind) U.uWind.value.set(v.wind[0], v.wind[1], v.wind[2] * (v.gust ?? 1));
    {   // the sway's own clock (a little faster in wind) and how far it swings and leans, eased (render/looks.js swayFor)
      const s = swayFor(U.uWind.value.z), q = U.uSway.value, k = Math.min(1, (v.dt || 0.016) * 1.5);
      q.x = (q.x + (v.dt || 0.016) * s.speed) % 6283.1853;     // (2π × 1000: every sway's frequency repeats there)
      q.y += (s.amp - q.y) * k; q.z += (s.lean - q.z) * k;
    }
    if (v.season) U.uSeason.value.set(v.season.fresh || 0, v.season.autumn || 0, v.season.bare || 0, v.season.snow || 0);

    // ---- held torch lights the way
    U.uHand.value.set(v.eye.x, v.eye.y - 0.3, v.eye.z, v.handTorch ? 0.85 + 0.06 * Math.sin(U.uTime.value * 9) : 0);

    // ---- clouds (render/clouds.js)
    this.drawClouds(v, world, { day, sunset, up, elev, mixc });

    // ---- selection and cracks
    const tg = v.target;
    if (tg) {
      const key = `${tg.x},${tg.y},${tg.z},${tg.id},${tg.meta}`;
      if (key !== this.outlineKey) {
        this.outlineKey = key;
        const pts = [];
        for (const b of blockBoxes(tg.id, tg.meta)) {
          const [x0, y0, z0, x1, y1, z1] = b.map((q, i) => q + (i % 3 === 1 ? tg.y : i % 3 === 0 ? tg.x : tg.z) + (i < 3 ? -0.002 : 0.002));
          const c = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
          for (const [a, bb] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) pts.push(...c[a], ...c[bb]);
        }
        this.outline.geometry.dispose();
        this.outline.geometry = new T.BufferGeometry();
        this.outline.geometry.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
      }
      this.outline.visible = true;
    } else this.outline.visible = false;
    if (tg && v.crack > 0) {
      const stage = Math.min(7, Math.floor(v.crack * 8));
      if (stage !== this.crackStage) {
        this.crackStage = stage;
        const t = tile(`crack${stage}`), uv = this.crack.geometry.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, ((t % 16) + this.crackUV0[i * 2]) / 16, 1 - (Math.floor(t / 16) + 1 - this.crackUV0[i * 2 + 1]) / ATLAS_ROWS);
        uv.needsUpdate = true;
      }
      const bx = blockBoxes(tg.id, tg.meta)[0];
      this.crack.position.set(tg.x + (bx[0] + bx[3]) / 2, tg.y + (bx[1] + bx[4]) / 2, tg.z + (bx[2] + bx[5]) / 2);
      this.crack.scale.set(bx[3] - bx[0], bx[4] - bx[1], bx[5] - bx[2]);
      this.crack.visible = true;
    } else { this.crack.visible = false; this.crackStage = -1; }

    // ---- creatures
    const seen = new Set();
    for (const m of v.mobs) {
      seen.add(m.id);
      const g = this.mobMesh(m);
      g.position.set(m.x, m.y + (MOBS[m.type].flies ? Math.sin(U.uTime.value * 2 + m.id) * 0.08 : 0), m.z);
      g.rotation.y = m.yaw;
      if (MOBS[m.type].boat) {                               // boats rock and heave in a rough sea (weather.js weatherView sea)
        const t = U.uTime.value, sea = v.sea || 0;
        g.rotation.z = Math.sin(t * 1.3 + m.id) * 0.16 * sea; g.rotation.x = Math.sin(t * 1.7 + m.id * 2) * 0.1 * sea;
        g.position.y += Math.sin(t * 1.3 + m.x * 0.23 + m.z * 0.17) * 0.11 * sea;
      }
      const look = babyLook(m);
      g.scale.setScalar(look.body);
      if (g.userData.head) g.userData.head.scale.setScalar(look.head);
      if ((m.love > 0 || m.kissT > 0) && Math.random() < v.dt * (m.kissT > 0 ? 6 : 2)) this.hearts(m.x, m.y + m.h + 0.15, m.z, 1);
      if (g.userData.wool) for (const p of g.userData.wool) p.visible = !m.shorn;
      if (g.userData.gear) { const on = !!m.saddled || (!!m.tame && !!MOBS[m.type].pet); for (const p of g.userData.gear) p.visible = on; }
      const sw = Math.sin(m.walk) * Math.min(1, Math.hypot(m.vx, m.vz) / 1.5);
      for (const [pivot, sign, arm] of g.userData.limbs) pivot.rotation.x = arm ? -0.4 + sw * 0.5 * sign : sw * 0.7 * sign;
      // a soldier's blow (the sword arm comes down), or one who has yielded, kneeling (siege.js)
      if (m.swingT > 0) { m.swingT -= v.dt || 0.016; for (const [pivot, sign, arm] of g.userData.limbs) if (arm && sign > 0) pivot.rotation.x = -1.9 + (0.3 - m.swingT) * 6; }
      if (m.yielded) { g.position.y -= 0.42 * look.body; for (const [pivot, , arm] of g.userData.limbs) pivot.rotation.x = arm ? 0.25 : -1.45; }
      // a pose for photo mode (photo.js): waving, cheering or sitting
      if (m.id === 'photo-me') for (const [pivot] of g.userData.limbs) pivot.rotation.z = 0;
      if (m.pose === 'wave') for (const [pivot, sign, arm] of g.userData.limbs) { if (arm && sign > 0) { pivot.rotation.x = 0; pivot.rotation.z = -2.6 + Math.sin(U.uTime.value * 8) * 0.3; } }
      if (m.pose === 'cheer') for (const [pivot, sign, arm] of g.userData.limbs) { if (arm) { pivot.rotation.x = 0; pivot.rotation.z = sign * -2.7; } }
      if (m.pose === 'sit') { g.position.y -= 0.42; for (const [pivot, , arm] of g.userData.limbs) pivot.rotation.x = arm ? -0.3 : -1.5; }
      const L = world.light(m.x, m.y + m.h * 0.6, m.z);
      g.userData.mat.userData.uLight.value.set(L.sky / 15, L.blk / 15, 1, 0);
      g.userData.mat.userData.uFlash.value = m.hurtT > 0 ? 0.8 : 0;
    }
    for (const [id, g] of this.mobMeshes) if (!seen.has(id)) {
      this.scene.remove(g);
      g.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      this.mobMeshes.delete(id);
    }
    // spit
    const live = new Set();
    for (const s of v.spits) {
      live.add(s.id);
      let mesh = this.spitMeshes.get(s.id);
      if (!mesh) { mesh = new T.Mesh(this.spitGeo, this.spitMat); this.scene.add(mesh); this.spitMeshes.set(s.id, mesh); }
      mesh.position.set(s.x, s.y, s.z);
      mesh.rotation.set(U.uTime.value * 5, U.uTime.value * 3, 0);
    }
    for (const [id, mesh] of this.spitMeshes) if (!live.has(id)) { this.scene.remove(mesh); this.spitMeshes.delete(id); }
    // items lying on the ground, and thrown eggs: little models of the item, turning
    if (!this.bitMat) {
      this.bitMat = this.litMaterial(new T.MeshLambertMaterial({ vertexColors: true }));
      this.bitAtlasMat = this.litMaterial(new T.MeshLambertMaterial({ map: this.atlas, alphaTest: 0.5 }));
      this.itemGeos = new Map();
    }
    const bits = new Set();
    for (const b of v.bits || []) {
      bits.add(b.id);
      let mesh = this.bitMeshes.get(b.id);
      if (!mesh) {
        let geo = this.itemGeos.get(b.item);
        if (!geo) { geo = this.itemGeo(b.item); this.itemGeos.set(b.item, geo); }
        mesh = new T.Mesh(geo, geo.userData.atlas ? this.bitAtlasMat : this.bitMat);
        mesh.castShadow = true;
        mesh.scale.setScalar((b.scale || 1) * (geo.userData.decor ? 1.1 : geo.userData.atlas ? 1.4 : b.egg ? 0.9 : 1.35));
        mesh.userData.lift = b.fixed ? 0 : geo.userData.atlas ? 0.12 : 0.15;
        this.scene.add(mesh); this.bitMeshes.set(b.id, mesh);
      }
      mesh.position.set(b.x, b.y + mesh.userData.lift, b.z);
      mesh.rotation.y = b.spin || 0;
    }
    if (bits.size) {
      const L = world.light(v.player.x, v.player.y + 1, v.player.z);
      this.bitMat.userData.uLight.value.set(L.sky / 15, L.blk / 15, 1, 0);
      this.bitAtlasMat.userData.uLight.value.set(L.sky / 15, L.blk / 15, 1, 0);
    }
    for (const [id, mesh] of this.bitMeshes) if (!bits.has(id)) { this.scene.remove(mesh); this.bitMeshes.delete(id); }

    this.drawBugs(v.bugs || [], world, v.player);

    // ---- arrows: a thin shaft with a light tip, pointing where they fly
    if (!this.arrowMeshes) {
      this.arrowMeshes = new Map();
      const g = new T.BoxGeometry(0.05, 0.05, 0.62), cols = [];
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) { const tip = pos.getZ(i) > 0; cols.push(tip ? 0.85 : 0.55, tip ? 0.85 : 0.38, tip ? 0.9 : 0.22); }
      g.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      this.arrowGeo = g;
      this.arrowMat = this.litMaterial(new T.MeshLambertMaterial({ vertexColors: true }));
    }
    const liveArrows = new Set();
    for (const a of v.arrows || []) {
      liveArrows.add(a.id);
      let mesh = this.arrowMeshes.get(a.id);
      if (!mesh) { mesh = new T.Mesh(this.arrowGeo, this.arrowMat); mesh.rotation.order = 'YXZ'; this.scene.add(mesh); this.arrowMeshes.set(a.id, mesh); }
      mesh.position.set(a.x, a.y, a.z);
      mesh.rotation.set(-a.pitch, a.yaw, 0);
    }
    for (const [id, mesh] of this.arrowMeshes) if (!liveArrows.has(id)) { this.scene.remove(mesh); this.arrowMeshes.delete(id); }
    if (liveArrows.size) {
      const L = world.light(v.player.x, v.player.y + 1, v.player.z);
      this.arrowMat.userData.uLight.value.set(L.sky / 15, L.blk / 15, 1, 0);
    }

    this.precipitation(v, world);
    this.skyFx(v, world);
    this.drawMotes(v, world);                             // fireflies and dust motes (render/motes.js)
    this.drawGrass(v);                                    // grass and flowers near you (render/grass.js)
    if (this.waterU) this.waterU.uSea.value = v.sea || 0;   // storm swell (weather.js weatherView sea)

    // ---- a fishing float and its line back to the rod tip
    if (v.fish && !this.floatMesh) {
      const g = new T.BoxGeometry(0.16, 0.2, 0.16), cols = [];
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) { const top = pos.getY(i) > 0; cols.push(top ? 0.95 : 0.96, top ? 0.2 : 0.96, top ? 0.2 : 0.96); }
      g.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      this.floatMesh = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true }));
      this.lineGeo = new T.BufferGeometry();
      this.lineGeo.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(3 * 12), 3));
      this.lineMesh = new T.Line(this.lineGeo, new T.LineBasicMaterial({ color: 0xdfe6f0, transparent: true, opacity: 0.7 }));
      this.lineMesh.frustumCulled = false;
      this.scene.add(this.floatMesh, this.lineMesh);
    }
    if (this.floatMesh) {
      this.floatMesh.visible = this.lineMesh.visible = !!v.fish;
      if (v.fish) {
        const f = v.fish;
        this.floatMesh.position.set(f.x, f.y, f.z);
        // the rod tip: ahead of the eye, to the right and up
        const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
        const tx = v.eye.x - sy * 0.9 + cy * 0.35, ty = v.eye.y + 0.25, tz = v.eye.z - cy * 0.9 - sy * 0.35;
        const a = this.lineGeo.attributes.position.array;
        for (let i = 0; i < 12; i++) {                     // a sagging line
          const u = i / 11, sag = Math.sin(u * Math.PI) * 0.6;
          a[i * 3] = tx + (f.x - tx) * u; a[i * 3 + 1] = ty + (f.y + 0.1 - ty) * u - sag; a[i * 3 + 2] = tz + (f.z - tz) * u;
        }
        this.lineGeo.attributes.position.needsUpdate = true;
      }
    }

    // ---- particles
    const P = this.parts, pos = P.geo.attributes.position.array, col = P.geo.attributes.color.array;
    P.list = P.list.filter((p) => (p.life -= v.dt) > 0);
    P.list.forEach((p, i) => {
      p.vy -= (p.float ? p.g : 18) * v.dt; p.x += p.vx * v.dt; p.y += p.vy * v.dt; p.z += p.vz * v.dt;
      if (!p.float && world.isSolid(p.x, p.y, p.z)) { p.y = Math.floor(p.y) + 1.01; p.vy = 0; p.vx *= 0.5; p.vz *= 0.5; }
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      if (p.float) { const k = Math.max(0.35, day) * Math.min(1, p.life); col[i * 3] = p.r * k; col[i * 3 + 1] = p.g2 * k; col[i * 3 + 2] = p.b * k; return; }
      const L = world.light(p.x, p.y, p.z), k = Math.max(0.08, Math.max((L.sky / 15) ** 2 * day, (L.blk / 15) ** 1.7));
      col[i * 3] = p.r * k; col[i * 3 + 1] = p.g * k; col[i * 3 + 2] = p.b * k;
    });
    P.geo.setDrawRange(0, P.list.length);
    P.geo.attributes.position.needsUpdate = true;
    P.geo.attributes.color.needsUpdate = true;

    this.updateFlames(v);
    this.updateHearts(v.dt);

    // ---- the hand
    this.setHandItem(v.hand);
    const L = world.light(v.eye.x, v.eye.y, v.eye.z);
    for (const m of this.handMats) m.userData.uLight.value.set(L.sky / 15, Math.max(L.blk / 15, v.handTorch ? 0.85 : 0), 1, 0);
    this.swing = Math.max(0, this.swing - v.dt * 4);
    const s = Math.sin(this.swing * Math.PI);
    // eating: the food comes up to your mouth and bobs as you munch
    this.eatAmt = (this.eatAmt || 0) + ((v.eating > 0 ? 1 : 0) - (this.eatAmt || 0)) * Math.min(1, v.dt * 12);
    const ea = this.eatAmt, munch = Math.abs(Math.sin(U.uTime.value * 11)) * 0.035 * ea;
    this.hand.position.set(Math.sin(v.bob * 0.5) * 0.012 - 0.24 * ea, Math.abs(Math.cos(v.bob * 0.5)) * 0.014 - s * 0.08 + 0.12 * ea - munch, -s * 0.05 + 0.1 * ea);
    this.hand.rotation.set(-s * 0.9 + 0.35 * ea, s * 0.25 + 0.5 * ea, 0);
  },
};
