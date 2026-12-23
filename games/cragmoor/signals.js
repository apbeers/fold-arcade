// Finding each other in a shared world: names over the other players' heads, and "I'm here" (docs/multiplayer.md):
// one tap, and for a minute everyone else has an arrow toward that player on the edge of the screen (over them once
// they're in view), with their name, how far and how far up or down, and a tall beam of light stands over them.
// Who is signalling, and the message ('here'), is together.js's; here is what it looks like.
//
// Cheap on purpose: nothing is made until someone else is in the world; then a small sprite a name (24 blocks at
// most, hidden by whatever is in front of it, as anything in the world is) and one see-through shape a beam, no light.

import { text } from './screens.js';
import { S, R, T, world } from './state.js';
import { SEA } from './defs.js';

const NAME_FAR = 28;                   // blocks: further off, no name (the arrow does that job)
const BEAM_TALL = 170, BEAM_WIDE = 0.9, BEAM_FAR = 900;     // (the camera sees 1200)
const UNIT = 2 * Math.tan(35 * Math.PI / 180) / 265;      // one HUD pixel, for a sprite that keeps its size (render.js fitView)

// ---------------------------------------------------------------- in the world (methods of the Renderer)
export const signalMethods = {
  // tags: [{ id, name ('': none, the arrow says it), color, x, y, z, beam: 0 | 1 | 'mine' }] or null when nobody else is here
  signals(tags) {
    if (!tags && !this.tagged) return;
    const seen = this.tagged ||= new Map(), cam = this.camera.position;
    for (const t of tags || []) {
      let o = seen.get(t.id);
      if (!o) seen.set(t.id, o = { name: null, sprite: null, beam: null });
      o.at = this.drawnTags = (this.drawnTags || 0) + 1;
      const d = Math.hypot(t.x - cam.x, t.z - cam.z);
      const show = !!t.name && Math.hypot(d, t.y - cam.y) < NAME_FAR;
      if (show && o.name !== t.name) { this.dropName(o); o.sprite = this.nameSprite(t.name); o.name = t.name; }
      if (o.sprite) { o.sprite.visible = show; if (show) o.sprite.position.set(t.x, t.y + 2.05, t.z); }
      if (t.beam && !o.beam) o.beam = this.makeBeam(t.color);
      if (o.beam) {
        o.beam.visible = !!t.beam;
        if (t.beam) {
          // (very far: drawn as far as the camera sees, that way, and never too thin to see)
          const k = d > BEAM_FAR ? BEAM_FAR / d : 1, w = BEAM_WIDE * Math.max(1, d * k / 30);
          o.beam.position.set(cam.x + (t.x - cam.x) * k, t.base, cam.z + (t.z - cam.z) * k);
          o.beam.scale.set(w, BEAM_TALL * Math.max(1, d * k / 220), w);
          o.beam.rotation.y = Math.atan2(cam.x - t.x, cam.z - t.z);       // its flat side to you
          o.beam.material.opacity = t.beam === 'mine' ? 0.22 : 0.85;
        }
      }
    }
    if (seen.size > (tags?.length || 0)) for (const [id, o] of seen) {
      if (tags?.some((t) => t.id === id)) continue;
      this.dropName(o);
      if (o.beam) { this.scene.remove(o.beam); o.beam.material.dispose(); }
      seen.delete(id);
    }
  },
  dropName(o) { if (o.sprite) { this.scene.remove(o.sprite); o.sprite.material.map.dispose(); o.sprite.material.dispose(); o.sprite = null; o.name = null; } },
  nameSprite(name) {
    const Th = this.T, H = 44, c = new OffscreenCanvas(8, 8), font = '700 28px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
    let g = c.getContext('2d');
    g.font = font;
    const w = Math.ceil(g.measureText(name).width) + 26;
    c.width = w; c.height = H; g = c.getContext('2d');
    g.fillStyle = 'rgba(10,12,18,0.55)'; g.fillRect(0, 0, w, H);
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff';
    g.fillText(name, w / 2, H / 2 + 2);
    const map = new Th.CanvasTexture(c);
    map.colorSpace = Th.SRGBColorSpace; map.minFilter = Th.LinearFilter; map.generateMipmaps = false;
    const s = new Th.Sprite(new Th.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false, sizeAttenuation: false }));
    s.center.set(0.5, 0);
    s.scale.set(UNIT * 10 * w / H, UNIT * 10, 1);
    this.scene.add(s);
    return s;
  },
  // Two flat sheets, one inside the other, bright in the middle and fading out sideways and at the top.
  makeBeam(color) {
    const Th = this.T;
    if (!this.beamGeo) {
      const pos = [], col = [], idx = [], across = [[-0.5, 0], [-0.16, 0.55], [0, 1], [0.16, 0.55], [0.5, 0]], up = [[0, 1], [0.35, 0.8], [1, 0]];
      for (const [y, a] of up) for (const [x, b] of across) { pos.push(x, y, 0); const w = b > 0.9 ? 1 : 0.35; col.push(w + (1 - w) * 0.6, w + (1 - w) * 0.6, w + (1 - w) * 0.6, a * b); }
      for (let r = 0; r < up.length - 1; r++) for (let i = 0; i < across.length - 1; i++) { const q = r * across.length + i; idx.push(q, q + 1, q + across.length, q + 1, q + across.length + 1, q + across.length); }
      const g = this.beamGeo = new Th.BufferGeometry();
      g.setAttribute('position', new Th.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new Th.Float32BufferAttribute(col, 4)); g.setIndex(idx);
    }
    const m = new Th.Mesh(this.beamGeo, new Th.MeshBasicMaterial({ color, vertexColors: true, transparent: true, depthWrite: false, fog: false, side: Th.DoubleSide, toneMapped: false }));
    m.frustumCulled = false; m.renderOrder = 5;
    this.scene.add(m);
    return m;
  },
};

// What the renderer is told each frame: null when playing alone.
export function tagsView() {
  if (!T?.active || S.phase === 'title' || (!S.others?.length && !T.hereOn)) return null;
  const tags = S.hideHud ? [] : (S.others || []).filter((o) => o.y > -50).map((o) => ({ id: o.id, name: T.hereFrom(o.id) ? '' : T.nameOf(o.id), color: T.colorOf(o.id), x: o.x, y: o.y, z: o.z, ...(T.hereFrom(o.id) ? { beam: 1, base: baseOf(o) } : null) }));
  // (your own, faint, so you know it's on: one's own can't be seen from inside it, so it stands a little ahead, over the crosshair)
  if (T.hereOn) { const P = S.player; tags.push({ id: 'me', name: '', color: T.colorOf(null), x: P.x - Math.sin(P.yaw) * 6, y: P.y, z: P.z - Math.cos(P.yaw) * 6, base: P.y + 3.2, beam: 'mine' }); }
  return tags;
}
// Where a beam starts: at their feet, or on the ground over a cave.
function baseOf(o) {
  const top = world.surface(Math.floor(o.x), Math.floor(o.z));      // (-1: that land isn't on this phone yet)
  return top < 0 ? Math.max(o.y, SEA) : top > o.y + 2 ? top + 1 : o.y;
}

// ---------------------------------------------------------------- the arrows, on the HUD
const EDGE = 16;
let P3 = null;
export function drawArrows(ctx, k) {
  if (!T?.active || !T.hereAny || !R) return;
  const P = S.player, view = k.view || { x: 0, y: 0, w: 320, h: 225 }, cam = R.camera;
  // where an arrow may be: clear of the status bar and the top line, the hotbar and the kit's corner buttons
  const box = { l: view.x + EDGE, r: view.x + view.w - EDGE, t: Math.max(view.y + 20, 62), b: 168 };
  P3 ||= new R.T.Vector3();
  let row = 0;
  for (const o of S.others || []) {
    if (!T.hereFrom(o.id) || o.y < -50) continue;
    const d = Math.hypot(o.x - P.x, o.z - P.z), up = Math.round(o.y - P.y);
    P3.set(o.x, o.y + 2.6, o.z).applyMatrix4(cam.matrixWorldInverse);
    const ahead = P3.z < -0.1;
    P3.applyMatrix4(cam.projectionMatrix);
    let x = view.x + (P3.x + 1) / 2 * view.w, y = view.y + (1 - P3.y) / 2 * view.h;
    const inView = ahead && x > box.l && x < box.r && y > box.t && y < box.b;
    const label = `${T.nameOf(o.id)}  ${Math.round(Math.hypot(d, o.y - P.y))} m${Math.abs(up) >= 5 ? ` · ${Math.abs(up)} ${up > 0 ? 'up' : 'down'}` : ''}`;
    let turn = Math.PI / 2;                      // over them: it points down at them
    if (!inView) {
      // toward them round the middle of the screen; behind you goes to the nearer side
      const side = (o.x - P.x) * Math.cos(P.yaw) - (o.z - P.z) * Math.sin(P.yaw), fwd = -(o.x - P.x) * Math.sin(P.yaw) - (o.z - P.z) * Math.cos(P.yaw);
      if (ahead && x > box.l && x < box.r) { y = y <= box.t ? box.t : box.b; turn = y === box.t ? -Math.PI / 2 : Math.PI / 2; } else {
        const right = side >= 0;
        x = right ? box.r : box.l;
        y = fwd > 0 ? Math.max(box.t, Math.min(box.b, ahead ? y : 115)) : 115;
        turn = right ? 0 : Math.PI;
      }
      y = Math.max(box.t, Math.min(box.b, y + row * 22)); row++;
    }
    const bob = Math.sin(k.time * 5) * 1.5;
    ctx.save();
    ctx.translate(x + Math.cos(turn) * bob, y + Math.sin(turn) * bob); ctx.rotate(turn);
    ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-5, -7); ctx.lineTo(-2, 0); ctx.lineTo(-5, 7); ctx.closePath();
    ctx.fillStyle = T.colorOf(o.id); ctx.strokeStyle = '#000c'; ctx.lineWidth = 2; ctx.stroke(); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.7; ctx.stroke();
    ctx.restore();
    const left = x < view.x + 90, right = x > view.x + view.w - 90, side2 = !inView && (turn === 0 || turn === Math.PI);
    if (side2) text(ctx, label, turn === 0 ? x - 13 : x + 13, y, { size: 8, align: turn === 0 ? 'right' : 'left', color: '#fff' });
    else text(ctx, label, left ? x + 12 : right ? x - 12 : x, left || right ? y : y - 14, { size: 8, align: left ? 'left' : right ? 'right' : 'center', color: '#fff' });
  }
}
