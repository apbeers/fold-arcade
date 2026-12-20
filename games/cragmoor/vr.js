// Cragmoor in a VR headset (the kit's k.xr, kit/xr.js): you stand in the world. The headset is your eyes (the
// kit's rig at your feet, turned by snap or smooth turning), you walk where your head faces with the left stick
// and aim with your pointer hand: its ray picks the block or creature (P.aim, P.yaw and P.pitch follow it, so
// breaking, placing, using, fishing and the bow all work as they do on the phone), the right trigger mines and the
// left one uses. The HUD floats low in front of you, and the bag, books, the map and the menus on a nearer screen
// you point at. Shaders mode draws through pictures a headset can't show to both eyes, so it is left off in VR
// (Options keeps your choice for the phone); every other option stays as you set it. Steps you take round the
// room move you too, unless a block is in the way. Nothing here is saved. Tests: browser/xr.cjs.

import { S, R, world, EYE } from './state.js';

export const vr = {
  enter(k) {
    const P = S?.player;
    k.xr.yaw = P ? P.yaw : 0;
    k.xr.eyeHeight = EYE;
    if (R) { R.vrRich = R.rich; if (R.rich) R.setRich(false); R.viewKey = ''; }
  },
  exit(k) {
    if (R) { if (S?.opts?.shaders && !R.rich) R.setRich(true); R.viewKey = ''; }
    const P = S?.player;
    if (P) {
      if (k.xr.head) P.yaw = k.xr.head.yaw;
      P.pitch = 0;
      delete P.aim; delete P.moveYaw;
    }
  },
};

// Before the player's step: aim with the hand, walk with the head.
export function vrStep(k) {
  const x = k.xr, P = S?.player;
  if (!P) return;
  if (!x?.immersive) { if (P.aim || P.moveYaw != null) { delete P.aim; delete P.moveYaw; } return; }
  const a = x.aim;
  if (a) {
    P.yaw = a.yaw; P.pitch = Math.max(-1.55, Math.min(1.55, a.pitch));
    P.aim = { x: a.x, y: a.y, z: a.z };
  } else delete P.aim;
  if (x.head) P.moveYaw = x.head.yaw;
}

// Can the player stand at (x, z)? (their body clear of solid blocks)
function clear(P, x, z) {
  const w = (P.w || 0.3) - 0.02;
  for (const dy of [0.1, 0.9, 1.7]) for (const [ox, oz] of [[-w, -w], [w, -w], [-w, w], [w, w]]) if (world.isSolid(x + ox, P.y + dy, z + oz)) return false;
  return true;
}

// Each frame, before the 3D view is drawn: the rig at your feet, the view from the headset, the HUD's place.
export function vrView(v, k) {
  const x = k.xr;
  if (!x?.immersive || !S || !world) return v;
  if (R?.rich) R.setRich(false);              // (Options turned Shaders on mid-VR: kept for after)
  const P = S.player;
  // steps round the room: you go too, where nothing is in the way
  const w = x.walked;
  x.walked = null;
  if (w && S.phase === 'play' && !P.frozen && !P.riding && Math.hypot(w.x, w.z) < 0.5) {
    if (clear(P, P.x + w.x, P.z)) P.x += w.x;
    if (clear(P, P.x, P.z + w.z)) P.z += w.z;
  }
  x.place(P.x, P.y - (P.sneaking ? 0.18 : 0), P.z);
  const playing = S.phase === 'play' && !S.ui && !S.reader && !S.mapView && !S.album && !S.photo && !P.frozen;
  x.panel = playing ? 'hud' : 'screen';
  x.moving = playing ? Math.min(1, Math.hypot(P.vx, P.vz) / 5 + (Math.abs(P.vy) > 4 ? 0.4 : 0)) : 0;
  x.laser = S.target ? S.target.t : null;
  const h = x.head;
  if (h) { v.eye = { x: h.x, y: h.y, z: h.z }; v.yaw = h.yaw; v.pitch = h.pitch; }
  // the headset's own field of view (it sets the camera's each frame): kept, so the view isn't eased back to the
  // phone's and cave culling's cone isn't searched again every frame
  if (R) v.fov = R.camera.fov;
  return v;
}
