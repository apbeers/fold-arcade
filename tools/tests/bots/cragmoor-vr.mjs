// Cragmoor in a VR headset (vr.js), in plain Node with a stand-in for the kit's k.xr: the hand's ray (not the
// head) picks the block and the trigger breaks it, the left trigger places one where the hand points, the stick
// walks where the head faces, steps round the room move you unless a block is in the way, the rig goes to your
// feet with the HUD panel while playing and the nearer screen for the bag, and leaving VR gives the view back.
// The browser half (the real kit, an emulated headset): browser/cragmoor-xr.cjs.

import { check, done } from '../lib/kit-stub.mjs';
import { startGame, run, flatSpot } from '../lib/cragmoor.mjs';
import { B } from '../../../games/cragmoor/defs.js';

const g = await startGame();
const d = g.debug, S = d.S, P = S.player, w = d.world;
const [x, y, z] = flatSpot(d, { clear: 4 });            // standing on (x, y, z), feet at y + 1
S.creative = true;
const xr = g.k.xr = {
  active: true, immersive: true, yaw: 0, head: null, aim: null, walked: null, panel: 'hud', moving: 0, laser: null,
  place(...at) { this.at = at; },
};
g.game.vr.enter(g.k);
const aimAt = (tx, ty, tz) => {
  const ox = P.x + 0.25, oy = P.y + 1.3, oz = P.z - 0.3, l = Math.hypot(tx - ox, ty - oy, tz - oz);
  const dx = (tx - ox) / l, dy = (ty - oy) / l, dz = (tz - oz) / l;
  xr.aim = { x: ox, y: oy, z: oz, dx, dy, dz, yaw: Math.atan2(-dx, -dz), pitch: Math.asin(dy) };
};
// the head looks left (-x); the hand points ahead (-z) at a block
xr.head = { x: P.x, y: P.y + 1.6, z: P.z, yaw: Math.PI / 2, pitch: 0 };
w.set(x, y + 1, z - 3, B.stone);
aimAt(x + 0.5, y + 1.5, z - 2);
run(g, 0.1);
check('the hand\u2019s ray picks the block it points at (not where the head looks)', S.target && S.target.x === x && S.target.y === y + 1 && S.target.z === z - 3, JSON.stringify(S.target && [S.target.x, S.target.y, S.target.z]));
check('aiming starts at the hand', P.aim && Math.abs(P.aim.y - (P.y + 1.3)) < 0.01);
g.ctl.held.add('zr'); run(g, 0.6); g.ctl.held.delete('zr');
check('the right trigger (ZR) breaks it', w.get(x, y + 1, z - 3) === 0);
// a block in hand, pointed at the ground ahead: the left trigger (ZL) places one on it
P.inv[P.hand] = { id: B.stone, n: 10 };
aimAt(x + 0.5, y + 1, z - 2 + 0.5);
run(g, 0.05);
const ground = S.target && [S.target.x, S.target.y, S.target.z];
g.tap('zl'); run(g, 0.05);
check('the left trigger (ZL) places a block where the hand points', w.get(x, y + 1, z - 2) === B.stone, JSON.stringify(ground));
w.set(x, y + 1, z - 2, 0);
// walking: the stick goes where the head faces
const x0 = P.x, z0 = P.z;
g.ctl.y = -1; run(g, 0.5); g.ctl.y = 0; run(g, 0.3);
check('the stick walks where the head faces (left), not where the hand points', P.x < x0 - 0.8 && Math.abs(P.z - z0) < 0.3, `${(P.x - x0).toFixed(2)}, ${(P.z - z0).toFixed(2)}`);
// steps round the room: you go too, unless a block is in the way
Object.assign(P, { x: x + 0.5, z: z + 0.5, vx: 0, vz: 0 });
xr.walked = { x: 0, z: -0.2 };
d.vrView({}, g.k);
check('a step round the room moves you', Math.abs(P.z - (z + 0.3)) < 0.01, P.z.toFixed(2));
w.set(x, y + 1, z - 1, B.stone); w.set(x, y + 2, z - 1, B.stone);
Object.assign(P, { z: z + 0.32 });
xr.walked = { x: 0, z: -0.2 };
d.vrView({}, g.k);
check('…but not into a block', P.z > z + 0.3 - 0.001, P.z.toFixed(2));
w.set(x, y + 1, z - 1, 0); w.set(x, y + 2, z - 1, 0);
// the rig at your feet, the HUD while playing and the nearer screen for the bag; the view from the headset
const v = d.vrView({ yaw: 0, pitch: 0, eye: null, fov: 70 }, g.k);
check('the rig goes to your feet', xr.at && xr.at[0] === P.x && xr.at[1] === P.y && xr.at[2] === P.z);
check('playing: the HUD panel; the view is the headset\u2019s', xr.panel === 'hud' && v.yaw === xr.head.yaw && v.eye.y === xr.head.y);
g.tap('y'); run(g, 0.05);
d.vrView({}, g.k);
check('the bag opens on the nearer screen', !!S.ui && xr.panel === 'screen' && xr.moving === 0, `${S.ui?.screen} ${xr.panel}`);
g.tap('b'); run(g, 0.05);
// leaving VR
g.game.vr.exit(g.k);
xr.immersive = false; xr.active = false;
run(g, 0.05);
check('leaving VR: facing where the head looked, aiming from the eyes again', P.aim === undefined && P.moveYaw === undefined && Math.abs(P.yaw - Math.PI / 2) < 0.01);
done();
