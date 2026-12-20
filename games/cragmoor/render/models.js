// Cragmoor's 3D view: the models: creatures (box models from mobs.js, lit by where they stand), items as flat
// or block models, bugs, and the item in your hand.

import { COLORS, BLOCKS, ITEMS, ATLAS_ROWS, isBlock, modelId, modelKind } from '../defs.js';
import { MOBS, HEAD_PARTS } from '../mobs.js';
import { decorFaces } from '../mesh.js';
import { tilePixels } from '../textures.js';
import { BUGS } from '../collect.js';

// Renderer's methods (Object.assign onto its prototype in render.js)
export const methods = {
  // ------------------------------------------------------------ creatures
  mobMesh(m) {
    let g = this.mobMeshes.get(m.id);
    const tint = (m.color || 0) + (m.pet?.c >= 0 ? 100 * (m.pet.c + 1) : 0);   // a sheep's wool, a pet's collar
    if (g && (g.userData.color ?? 0) === tint) return g;
    if (g) { this.scene.remove(g); this.mobMeshes.delete(m.id); }   // a sheep was dyed, a collar too: build it again
    const T = this.T;
    const t = MOBS[m.type];
    g = new T.Group();
    const mat = this.litMaterial(new T.MeshLambertMaterial({ vertexColors: true }));
    g.userData = { mat, limbs: [], color: tint };
    // the head and what's on it turn into one group, so a baby's head can be big and cute
    const hp = t.model.find((p) => p[0] === 'head');
    let head = null;
    if (hp && !t.hostile && !t.figure) { head = new T.Group(); head.position.set(hp[4], hp[5], hp[6]); g.add(head); g.userData.head = head; }
    for (const [name, w, h, d, x, y, z, col, kind] of t.model) {
      const geo = new T.BoxGeometry(w, h, d);
      const c = new T.Color(kind === 'wool' ? COLORS[m.color || 0][2] : name === 'collar' && m.pet?.c >= 0 ? COLORS[m.pet.c][2] : col);
      const cols = [];
      for (let i = 0; i < geo.attributes.position.count; i++) {
        const k = 0.92 + ((i * 7919) % 13) / 100;
        cols.push(c.r * k, c.g * k, c.b * k);
      }
      geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      const glow = kind === 'eye';
      const mesh = new T.Mesh(geo, glow ? new T.MeshBasicMaterial({ color: col }) : mat);
      mesh.castShadow = !glow;
      if (kind === 'leg' || kind === 'leg2' || kind === 'arm' || kind === 'arm2') {
        const pivot = new T.Group();
        pivot.position.set(x, y + h / 2, z);
        mesh.position.set(0, -h / 2, 0);
        pivot.add(mesh);
        g.add(pivot);
        g.userData.limbs.push([pivot, kind.endsWith('2') ? -1 : 1, kind.startsWith('arm')]);
      } else if (head && HEAD_PARTS.has(name)) {
        mesh.position.set(x - hp[4], y - hp[5], z - hp[6]);
        head.add(mesh);
        if (kind === 'saddle') (g.userData.gear ||= []).push(mesh);
        if (kind === 'wool') (g.userData.wool ||= []).push(mesh);
      } else {
        mesh.position.set(x, y, z);
        g.add(mesh);
        if (kind === 'saddle') (g.userData.gear ||= []).push(mesh);   // shown once saddled / tame
        if (kind === 'wool') (g.userData.wool ||= []).push(mesh);     // gone while shorn
      }
    }
    this.scene.add(g);
    this.mobMeshes.set(m.id, g);
    return g;
  },
  // ------------------------------------------------------------ item models
  // A block item is a little textured cube (atlas material); any other item is its picture
  // given depth, one little box per opaque pixel (vertex colours). New geometry each call.
  itemGeo(code) {
    const T = this.T;
    // a specimen or curio comes as id + MODEL_KIND * (kind + 1) (defs.js modelOf): its own picture or model
    const id = modelId(code), kind = modelKind(code);
    const b = isBlock(id) ? BLOCKS[id] : null;
    if (b && ['cube', 'cutout', 'slab', 'cactus', 'bed'].includes(b.shape)) {
      const geo = new T.BoxGeometry(0.17, 0.17, 0.17);
      const uv = geo.attributes.uv;
      // BoxGeometry face order: +x, -x, +y, -y, +z, -z
      const tiles = [b.side, b.side, b.top, b.bottom, b.side, b.side];
      for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
        const i = f * 4 + k, t = tiles[f];
        uv.setXY(i, ((t % 16) + uv.getX(i)) / 16, 1 - (Math.floor(t / 16) + 1 - uv.getY(i)) / ATLAS_ROWS);
      }
      geo.userData.atlas = true;
      return geo;
    }
    const dk = kind ? kind.decor : ITEMS[id]?.decor;
    if (dk) {
      // furniture: a little model of the piece itself, facing you
      const pos = [], uvs = [], nor = [], idx = [], s = 0.3, at = (t, u, v) => [((t % 16) + u) / 16, 1 - (Math.floor(t / 16) + 1 - v) / ATLAS_ROWS];
      decorFaces(dk.blockId, (dk.index << 2) | 2, (pts, uv, n, t) => {
        const b = pos.length / 3;
        for (let k = 0; k < 4; k++) { pos.push((pts[k][0] - 0.5) * s, (pts[k][1] - 0.5) * s, (pts[k][2] - 0.5) * s); uvs.push(...at(t, uv[k][0], uv[k][1])); nor.push(...n); }
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      });
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
      geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
      geo.setIndex(idx);
      geo.userData.atlas = true;
      geo.userData.decor = true;
      return geo;
    }
    const t = b ? b.icon ?? b.side : kind?.t ?? ITEMS[id].icon;
    const px = tilePixels(this.atlasCanvas, t);
    const pos = [], cols = [], idx = [];
    const s = 0.0135;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const i = (y * 16 + x) * 4;
      if (px[i + 3] < 128) continue;
      const c = new T.Color(`rgb(${px[i]},${px[i + 1]},${px[i + 2]})`);
      const bx = new T.BoxGeometry(s, s, s);
      const base = pos.length / 3;
      const p = bx.attributes.position;
      for (let v = 0; v < p.count; v++) { pos.push(p.getX(v) + (x - 8) * s, p.getY(v) + (8 - y) * s, p.getZ(v)); cols.push(c.r, c.g, c.b); }
      for (const k of bx.index.array) idx.push(base + k);
      bx.dispose();
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  },
  // ------------------------------------------------------------ bugs (bugs.js)
  // Each bug: a body and two wings that flap (a dragonfly two pairs), from its colours in collect.js; fireflies'
  // tails glow (unlit, blinking). A few small meshes each, made once per kind and reused.
  bugGeos(b) {
    const T = this.T;
    const geo = (boxes) => {
      const pos = [], cols = [], nor = [], idx = [];
      for (const [w, h, d, x, y, z, col] of boxes) {
        const bx = new T.BoxGeometry(w, h, d), c = new T.Color(col), p = bx.attributes.position, n = bx.attributes.normal, base = pos.length / 3;
        for (let i = 0; i < p.count; i++) { pos.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z); nor.push(n.getX(i), n.getY(i), n.getZ(i)); cols.push(c.r, c.g, c.b); }
        for (const k of bx.index.array) idx.push(base + k);
        bx.dispose();
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      g.setIndex(idx);
      return g;
    };
    const s = b.shape, spot = b.spot || b.wing;
    if (s === 'butterfly' || s === 'moth') {
      const k = s === 'moth' ? 0.85 : 1;
      return {
        body: geo([[0.03, 0.03, 0.15, 0, 0, 0, b.body], [0.01, 0.01, 0.05, 0.015, 0.02, -0.09, b.body], [0.01, 0.01, 0.05, -0.015, 0.02, -0.09, b.body]]),
        // a wing from the body out along +x (the other is mirrored)
        wing: geo([[0.13 * k, 0.006, 0.1 * k, 0.065 * k, 0, -0.03, b.wing], [0.1 * k, 0.006, 0.08 * k, 0.05 * k, 0, 0.055, b.wing], [0.04, 0.008, 0.035, 0.09 * k, 0.001, -0.04, spot]]),
      };
    }
    if (s === 'dragonfly') return {
      body: geo([[0.03, 0.03, 0.3, 0, 0, 0.04, b.body], [0.05, 0.04, 0.05, 0, 0.005, -0.13, b.body]]),
      wing: geo([[0.17, 0.004, 0.04, 0.085, 0.01, -0.07, b.wing], [0.15, 0.004, 0.035, 0.075, 0.01, -0.02, b.wing]]),
    };
    const dark = '#1a1410';
    return {
      body: geo([[0.09, 0.05, 0.12, 0, 0, 0.01, b.body], [0.06, 0.04, 0.04, 0, 0, -0.07, dark],
        ...[-1, 1].flatMap((sd) => [-0.03, 0.01, 0.05].map((zz) => [0.04, 0.01, 0.01, sd * 0.06, -0.02, zz, dark])),
        ...(b.horns ? [[0.012, 0.012, 0.06, -0.02, 0.01, -0.11, b.body], [0.012, 0.012, 0.06, 0.02, 0.01, -0.11, b.body]] : [])]),
      wing: geo([[0.045, 0.004, 0.11, 0.023, 0, 0.015, b.wing]]),
      glow: b.glow ? geo([[0.09, 0.08, 0.1, 0, -0.01, 0.08, b.glow]]) : null,
    };
  },
  drawBugs(list, world, player) {
    const T = this.T;
    if (!this.bugMeshes) {
      this.bugMeshes = new Map();
      this.bugMat = this.litMaterial(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }));
      this.bugGlowMat = new T.MeshBasicMaterial({ vertexColors: true });
      this.bugKinds = [];
    }
    const live = new Set();
    for (const b of list) {
      live.add(b.id);
      let m = this.bugMeshes.get(b.id);
      if (!m) {
        const g = (this.bugKinds[b.kind] ||= this.bugGeos(BUGS[b.kind]));
        const group = new T.Group();
        const body = new T.Mesh(g.body, this.bugMat), wl = new T.Mesh(g.wing, this.bugMat), wr = new T.Mesh(g.wing, this.bugMat);
        wr.scale.x = -1;
        group.add(body, wl, wr);
        let glow = null;
        if (g.glow) { glow = new T.Mesh(g.glow, this.bugGlowMat); group.add(glow); }
        m = { group, wl, wr, glow };
        this.scene.add(group); this.bugMeshes.set(b.id, m);
      }
      m.group.position.set(b.x, b.y, b.z);
      m.group.rotation.set(b.pitch || 0, b.yaw || 0, 0, 'YXZ');
      m.wl.rotation.z = b.flap || 0; m.wr.rotation.z = -(b.flap || 0);
      if (m.glow) m.glow.visible = b.glow > 0.5;
    }
    if (live.size) { const L = world.light(player.x, player.y + 1, player.z); this.bugMat.userData.uLight.value.set(L.sky / 15, L.blk / 15, 1, 0); }
    for (const [id, m] of this.bugMeshes) if (!live.has(id)) { this.scene.remove(m.group); this.bugMeshes.delete(id); }
  },
  // ------------------------------------------------------------ held item
  setHandItem(id) {
    if (id === this.handItem) return;
    this.handItem = id;
    const T = this.T;
    for (const c of [...this.hand.children]) { this.hand.remove(c); c.geometry?.dispose(); }
    let mesh;
    const mat = this.litMaterial(new T.MeshLambertMaterial({ map: this.atlas, alphaTest: 0.5, vertexColors: false }));
    const vmat = this.litMaterial(new T.MeshLambertMaterial({ vertexColors: true }));
    this.handMats = [mat, vmat];
    // Drawn last, over a cleared depth buffer, so the hand never sinks into walls.
    for (const m of this.handMats) m.transparent = true;
    const b = isBlock(id) ? BLOCKS[id] : null;
    const decor = !!(modelKind(id) ? modelKind(id).decor : ITEMS[id]?.decor);
    const cube = (b && ['cube', 'cutout', 'slab', 'cactus', 'bed'].includes(b.shape)) || decor;
    if (id < 0 || id == null) {
      // a bare arm
      const geo = new T.BoxGeometry(0.14, 0.14, 0.5);
      const cols = [];
      for (let i = 0; i < geo.attributes.position.count; i++) cols.push(0.86, 0.66, 0.5);
      geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      mesh = new T.Mesh(geo, vmat);
      mesh.position.set(0.3, -0.28, -0.35);
      mesh.rotation.set(0.25, -0.2, 0);
    } else if (cube) {
      mesh = new T.Mesh(this.itemGeo(id), mat);
      if (decor) mesh.scale.setScalar(0.6);     // a piece of furniture: its little model
      mesh.position.set(0.3, -0.26, -0.45);
      mesh.rotation.set(0.15, 0.7, 0);
    } else {
      mesh = new T.Mesh(this.itemGeo(id), vmat);
      mesh.position.set(0.3, -0.24, -0.42);
      mesh.rotation.set(0.1, -1.25, 0.25);
    }
    mesh.renderOrder = 999;
    mesh.onBeforeRender = (r) => r.clearDepth();
    this.hand.add(mesh);
  },
};
