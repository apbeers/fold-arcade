// 3D view: cave culling. Each chunk is 8 sections of 16 blocks of height; its mesh keeps each section's triangles
// together (mesh.js `sections`) and says which of a section's six sides see each other through open blocks
// (`vis`, made by sectionVis in the world worker). From the camera's section a search spreads through the sections
// (never turning back, only through sides that connect) and finds every section that could be seen; a chunk draws
// only the run of sections from its lowest seen to its highest (one draw call still), and none if none is seen.
// Deep in a cave the land above and the caves beyond the rock aren't drawn; on the surface, the caves under it.
//
// The search only enters sections in a cone round the view (the whole view and a margin), and runs as the 'culling'
// frame system (sched.js) when the eye moves to another section, chunks come and go, or the view turns past the
// margin, not every frame; frame.js checks again with the camera's own place and view before drawing, so nothing
// that can be seen is ever left out. The frustum still culls whole chunks as before. The shadow map draws whole
// chunks (what casts a shadow into view may be out of view itself), less their sections deep under the land.

import { system } from '../sched.js';
import { R, S, EYE } from '../state.js';
import { CHUNK } from '../defs.js';
import { SECTION, SECTIONS } from '../mesh.js';

// bit of the pair of sides (a, b): sides 0 -x, 1 +x, 2 -y, 3 +y, 4 -z, 5 +z
export const PAIR = new Int8Array(36).fill(-1);
{ let n = 0; for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) { PAIR[a * 6 + b] = PAIR[b * 6 + a] = n++; } }
export const ALL_OPEN = 0x7fff;
const STEP = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];
const OPP = [1, 0, 3, 2, 5, 4];
const CULL_LAYER = 4;            // a whole chunk not seen: drawn only in the shadow pass (and reflections); not 1 or 2, a VR headset's eyes
const MARGIN = 0.1, COS_MARGIN = Math.cos(MARGIN);        // radians the view may turn before the search is made again
const BALL = Math.hypot(CHUNK, SECTION, CHUNK) / 2 + 0.5;  // a section's radius
const skey = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768);

export const methods = {
  // setChunk: remember a chunk's sections, and look again
  sectionsOf(c, meshes, data) {
    this.secInfo ||= new Map();
    const info = { cx: c.cx, cz: c.cz, vis: data.vis || null, solid: meshes.solid, water: meshes.water,
      sSec: data.solid?.sections || null, wSec: data.water?.sections || null, seen: 0, mask: 0, fresh: true };
    for (const [mesh, sec] of [[meshes.solid, info.sSec], [meshes.water, info.wSec]]) {
      if (!mesh || !sec) continue;
      mesh.userData.sec = sec;
      mesh.userData.shadowFrom = sec[Math.min(SECTIONS, data.shadowFrom ?? 0)];
      mesh.onBeforeShadow = shadowWhole;
      mesh.onAfterShadow = shadowBack;
    }
    this.secInfo.set(skey(c.cx, c.cz), info);
    this.cullDirty = true;
    this.applyCull(info);
  },
  sectionsGone(c) { if (this.secInfo?.delete(skey(c.cx, c.cz))) this.cullDirty = true; },

  // The search from the eye (x, y, z) looking along yaw and pitch. Returns how many sections were seen (for the
  // tests and the report). Only sections in a cone round the view are entered (the cone holds the whole view, its
  // corners too, and MARGIN more): the search is made again when the eye goes to another section, chunks change,
  // or the view turns or widens past that margin.
  cullSections(x, y, z, yaw, pitch) {
    const info = this.secInfo;
    if (!info) return 0;
    const ccx = Math.floor(x / CHUNK), ccz = Math.floor(z / CHUNK), csy = Math.floor(y / SECTION);
    const where = `${ccx},${csy},${ccz}`;
    const cp = Math.cos(pitch), dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp;
    const cam = this.camera, half = Math.atan(Math.tan(cam.fov * Math.PI / 360) * Math.hypot(1, cam.aspect));
    const u = this.cullDir;
    if (!this.cullDirty && where === this.cullWhere && u && this.cullRich === this.rich && dx * u[0] + dy * u[1] + dz * u[2] > COS_MARGIN && half <= this.cullHalf - MARGIN) return this.cullSeen;
    this.cullDirty = false;
    this.cullWhere = where;
    this.cullDir = [dx, dy, dz]; this.cullRich = this.rich;
    const cone = this.cullHalf = Math.min(Math.PI, half + 2 * MARGIN);
    const ex = x, ey = y, ez = z, mirror = this.rich;
    // a section (as a ball round its middle) in the cone
    const inCone = (cx, sy, cz) => {
      const vx = cx * CHUNK + CHUNK / 2 - ex, vy = sy * SECTION + SECTION / 2 - ey, vz = cz * CHUNK + CHUNK / 2 - ez, d = Math.hypot(vx, vy, vz);
      if (d <= BALL) return true;
      const lim = cone + Math.asin(BALL / d), a = (c) => Math.acos(Math.max(-1, Math.min(1, c / d)));
      // (Shaders mode's water mirror looks the same way turned up: its cone counts too)
      return a(vx * dx + vy * dy + vz * dz) <= lim || (mirror && a(vx * dx - vy * dy + vz * dz) <= lim);
    };
    const gen = this.cullGen = (this.cullGen || 0) + 1;
    this.cullOn = this.cullingEnabled !== false && info.size > 0 && csy >= 0 && csy < SECTIONS;
    let seen = 0;
    if (this.cullOn) {
      // the loaded land's rectangle: chunks in it not meshed yet count as open (nothing hides behind them)
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const s of info.values()) { if (s.cx < x0) x0 = s.cx; if (s.cx > x1) x1 = s.cx; if (s.cz < z0) z0 = s.cz; if (s.cz > z1) z1 = s.cz; }
      // per section and side it was entered by: the turns already taken there (the fewest of every way that came:
      // a way that has turned less can go everywhere a way that turned more can), so each is tried a few times at most
      const W = x1 - x0 + 1, D = z1 - z0 + 1, n = W * D * SECTIONS;
      const came = new Uint8Array(n * 6).fill(0xff);
      const q = [ccx, csy, ccz, -1, 0];
      for (let h = 0; h < q.length; h += 5) {
        const cx = q[h], sy = q[h + 1], cz = q[h + 2], from = q[h + 3], mask = q[h + 4];
        const s = info.get(skey(cx, cz));
        if (s) { if (s.seen !== gen) { s.seen = gen; s.mask = 0; s.fresh = false; } if (!(s.mask & (1 << sy))) { s.mask |= 1 << sy; seen++; } }
        const vis = s?.vis ? s.vis[sy] : ALL_OPEN;
        for (let d = 0; d < 6; d++) {
          if (mask & (1 << OPP[d])) continue;                      // never back toward the camera
          if (from >= 0 && !(vis & (1 << PAIR[from * 6 + d]))) continue;   // the way in doesn't reach this side
          const nx = cx + STEP[d][0], ny = sy + STEP[d][1], nz = cz + STEP[d][2];
          if (ny < 0 || ny >= SECTIONS || nx < x0 || nx > x1 || nz < z0 || nz > z1 || !inCone(nx, ny, nz)) continue;
          const i = (((nx - x0) * D + (nz - z0)) * SECTIONS + ny) * 6 + OPP[d];
          const old = came[i], nm = old & (mask | (1 << d));
          if (nm === old) continue;                                 // nothing new this way
          came[i] = nm;
          q.push(nx, ny, nz, OPP[d], nm);
        }
      }
    }
    for (const s of info.values()) { s.fresh = false; this.applyCull(s); }
    this.cullSeen = seen;
    return seen;
  },

  // Draw the run of a chunk's sections that were seen (all of them while culling is off).
  applyCull(s) {
    // (a chunk meshed since the last search is drawn whole until the next)
    const mask = !this.cullOn || s.fresh ? 0xff : s.seen === this.cullGen ? s.mask : 0;
    for (const mesh of [s.solid, s.water]) {
      if (!mesh) continue;
      const sec = mesh.userData.sec;
      if (!sec) continue;
      if (!mask) { mesh.layers.set(CULL_LAYER); continue; }
      mesh.layers.set(0);
      let lo = 0, hi = SECTIONS - 1;
      while (!(mask & (1 << lo))) lo++;
      while (!(mask & (1 << hi))) hi--;
      mesh.geometry.setDrawRange(sec[lo], sec[hi + 1] - sec[lo]);
    }
  },
};

// the shadow pass draws whole chunks, but for the sections deep under the land the sky's light never reaches
// (mesh.js shadowFrom): nothing there can shadow anything the sun lights
function shadowWhole(r, o, scene, cam, geo) { const d = geo.drawRange; o.userData.range = [d.start, d.count]; geo.setDrawRange(o.userData.shadowFrom || 0, Infinity); }
function shadowBack(r, o, scene, cam, geo) { const g = o.userData.range; if (g) geo.setDrawRange(g[0], g[1]); }

export { CULL_LAYER };

// Each frame: search again if the camera moved to another section or chunks changed (cheap otherwise)
// (with the player's eye and view: frame.js checks again with the camera's own, in case it is elsewhere)
system('culling', { phase: 'frame', order: 470, budget: 0.5, tick: () => { const P = S?.player; if (P && R?.secInfo) R.cullSections(P.x, P.y + EYE, P.z, P.yaw, P.pitch); } });
