// Fold Arcade kit: VR headsets through WebXR (k.xr). On a headset's browser (Meta Quest, Apple Vision Pro, any
// WebXR one) the game page gets Enter VR (a button, and the pause menu). Every game then plays on a big screen
// floating in front of the player ("theater": the 320 x 225 game screen, a 3D game's view under it, following
// the head loosely), the controllers working like a Bluetooth controller (input.js `extraPads`: triggers ZL/ZR,
// grips L/R, A B X Y, sticks, the off hand's stick click START) and a laser that taps the screen as a finger
// would (input.pointer(); the kit's pause menu is drawn on the screen while in VR). A 3D game that sets `vr`
// (Cragmoor) is played inside instead ("immersive"): its camera becomes the headset, inside a rig the game puts
// at the player's feet (k.xr.place), its 2D layer a HUD panel, the dominant controller's ray its aim (k.xr.aim),
// with snap or smooth turning and a comfort vignette. Settings → VR (and the pause menu's VR options) keep the
// comfort choices and VR quality: the headset's frame rate is the target (k.quality when the kit has it), Auto
// raises foveation only when frames are measured late and lowers it again with headroom; a fixed level is kept
// even when frames are late (a notice suggests Auto). Nothing loads from the network: Three.js is the kit's own
// copy. Pages served by sw.js are cross-origin isolated, which WebXR doesn't mind. Tests: browser/xr.cjs, with
// an emulated headset (tools/tests/vendor/iwer.min.js, never shipped).

import { settings } from './storage.js';

export const PANEL_W = 960, PANEL_H = 675;        // the game screen's pixels on the panel (3 x 320 x 225)
export const VR_DEFAULTS = { turn: 'snap', angle: 45, vignette: true, height: 'standing', hand: 'right', quality: 'auto' };
export const VR_CHOICES = {
  turn: [['snap', 'Snap'], ['smooth', 'Smooth']],
  angle: [[30, '30°'], [45, '45°'], [60, '60°'], [90, '90°']],
  vignette: [[true, 'On'], [false, 'Off']],
  height: [['standing', 'Standing'], ['seated', 'Seated']],
  hand: [['right', 'Right'], ['left', 'Left']],
  quality: [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['same', 'Same as normal']],
};
export const VR_LABELS = { turn: 'Turning', angle: 'Snap angle', vignette: 'Comfort vignette', height: 'Play', hand: 'Pointer hand', quality: 'VR quality' };
// A fixed VR quality: the headset's resolution (framebuffer scale) and foveation (sharp in the middle only).
// Auto and Same as normal start at full sharpness; Auto changes foveation only on measured late frames.
const LEVELS = { low: { scale: 0.7, fov: 1 }, medium: { scale: 0.85, fov: 0.5 }, high: { scale: 1, fov: 0 }, same: { scale: 1, fov: 0 }, auto: { scale: 1, fov: 0 } };
const AUTO_FOV = [0, 0.5, 1];

export function vrSettings() { return { ...VR_DEFAULTS, ...(settings.get('vr') || {}) }; }
export function setVRSetting(name, value) { settings.set('vr', { ...(settings.get('vr') || {}), [name]: value }); }
// The next choice for a setting (the pause menu cycles through them)
export function nextVR(name) {
  const list = VR_CHOICES[name], cur = vrSettings()[name];
  const i = list.findIndex(([v]) => v === cur);
  setVRSetting(name, list[(i + 1) % list.length][0]);
}
export const vrLabel = (name) => `${VR_LABELS[name]}: ${(VR_CHOICES[name].find(([v]) => v === vrSettings()[name]) || VR_CHOICES[name][0])[1]}`;

// The Manual's page about VR, added to every game's manual on a headset's browser (kit.js; Cragmoor has its own Guide topic)
export const VR_MANUAL = {
  title: 'VR headset',
  body: 'Enter VR (on the game page, or in the pause menu) plays the game on a big screen floating in front of you; it follows your head when you turn well away.\n' +
    'The controllers work like a game controller: the left stick and A B X Y as usual, the triggers are ZL and ZR, the grips L and R, clicking the right stick is SELECT and clicking the left stick opens the menu (START).\n' +
    'Point at the screen and pull the trigger to tap it, as you would with a finger; the menu is drawn on the screen too. Exit VR in the menu brings the game back to the page.\n' +
    'Settings → VR headsets: turning, comfort vignette, seated or standing, which hand points, and VR quality (Auto keeps the headset\'s full frame rate).',
};

let supportedP = null;
// Does this browser have a VR headset (immersive-vr)? Cached.
export function vrSupported() {
  supportedP ||= (async () => { try { return !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-vr')); } catch { return false; } })();
  return supportedP;
}

// xr-standard gamepad (WebXR): 0 trigger, 1 grip, 2 touchpad, 3 stick press, 4 A / X, 5 B / Y; axes 2, 3 the stick.
// Into the "standard" pad input.js reads: the dominant hand gives ZR, R, A, B, the right stick and SELECT; the
// other hand ZL, L, X, Y, the left stick and START (and any extra button: a menu button where one is exposed).
const ROLE = {
  main: { 0: 7, 1: 5, 4: 0, 5: 1, 3: 8 },
  off: { 0: 6, 1: 4, 4: 2, 5: 3, 3: 9, 6: 9 },
};

export function createXR(o) {
  const { k, game, input, canvas, W, H } = o;
  const gameThree = o.three || null;
  const immersive = !!(game.vr && gameThree);
  let T = gameThree?.THREE || null;
  const st = {
    active: false, starting: false, session: null, renderer: null, refType: 'local-floor', hz: 72,
    rig: null, cam: null, scene: null, panel: null, back: null, tex: null, rt: null, rtPanel: null, vignette: null,
    hands: new Map(), pads: [], selects: new Map(), menuRects: [], hover: -1,
    panelYaw: 0, panelY: 1.5, following: false, lastMode: '', head: { x: 0, y: 1.6, z: 0, yaw: 0 }, lastHead: null,
    snapArmed: true, fovLevel: 0, times: [], works: [], lastT: 0, slowFor: 0, okFor: 0, struggling: false, notice: '',
    savedParent: null, savedTarget: null, frames: 0,
  };
  const api = {
    supported: false, active: false, immersive: false,
    yaw: 0,                     // the rig's turn (radians): snap or smooth turning changes it; the game sets it on entering
    head: null,                 // immersive: { x, y, z, yaw, pitch } of the headset in the game's world (last frame)
    aim: null,                  // immersive: the pointer hand's ray { x, y, z, dx, dy, dz, yaw, pitch }, or null
    walked: null,               // immersive: { x, z } the head moved this frame in the room (the game may follow it)
    laser: null,                // the game: how far the aim reaches this frame (metres), or null for the default
    panel: 'hud',               // the game, immersive: 'hud' (play: a low, see-through panel) or 'screen' (menus)
    moving: 0,                  // the game, immersive: 0..1 how fast the player moves (the comfort vignette)
    eyeHeight: 1.6,             // the game: its eye height, used where the headset has no floor
    stats: { level: 0, foveation: 0, scale: 1, missed: 0, hz: 72, struggling: false },
    enter: () => enter(), exit: () => exit(),
    // the VR settings (Settings → VR), for a game's own options screen: settings() → { turn, angle, vignette,
    // height, hand, quality }; label(name) → 'VR quality: Auto'; next(name) moves to the next choice
    settings: () => vrSettings(), label: (name) => vrLabel(name), next: (name) => nextVR(name),
    place(x, y, z) { st.place = [x, y, z]; },
  };
  k.xr = api;
  if (typeof window !== 'undefined') window.__FA_XR__ = { api, st, input, kit: o.debug };   // tests (browser/xr.cjs)

  // ---- the Enter VR button, on the game page (shown while a menu is up, and for the first seconds)
  const btn = document.createElement('button');
  btn.id = 'fa-vr'; btn.hidden = true; btn.textContent = 'Enter VR';
  btn.addEventListener('click', (e) => { e.stopPropagation(); enter(); });
  btn.addEventListener('pointerdown', (e) => e.stopPropagation());
  o.parent.append(btn);
  vrSupported().then((ok) => {
    api.supported = ok;
    if (!ok) return;
    o.onSupported?.();
    if (!T) import('./vendor/three.min.js').then((m) => { T ||= m; }).catch(() => {});   // ready before the tap (a session needs it at once)
  });
  function showButton(on) { const v = !!on && api.supported && !st.active && !st.starting; if (btn.hidden === v) btn.hidden = !v; }

  // ---------------------------------------------------------------- starting and ending
  async function enter() {
    if (st.active || st.starting || !navigator.xr) return false;
    st.starting = true; showButton(false);
    let session;
    try {
      // first thing after the tap: browsers want the request in the tap itself
      session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
    } catch (e) {
      st.starting = false;
      o.note?.(e?.name === 'SecurityError' || e?.name === 'NotAllowedError' ? 'Point at Enter VR and pull the trigger (or tap it)' : 'VR could not start');
      return false;
    }
    try {
      if (!T) T = await import('./vendor/three.min.js');
      await start(session);
    } catch (e) {
      console.warn('VR start failed', e);
      st.starting = false;
      try { await session.end(); } catch { /* ended */ }
      o.note?.('VR could not start');
      return false;
    }
    return true;
  }

  async function start(session) {
    const s = vrSettings();
    const level = LEVELS[s.quality] || LEVELS.auto;
    st.fovLevel = 0;
    // where the floor is: local-floor where the headset knows it, else 'local' (the head at the start) raised by eye height
    st.refType = 'local-floor';
    try { await session.requestReferenceSpace('local-floor'); } catch { st.refType = 'local'; }
    let renderer = gameThree?.renderer;
    if (!renderer) {
      renderer = st.own ||= new T.WebGLRenderer({ antialias: true, canvas: document.createElement('canvas') });
      renderer.outputColorSpace = T.SRGBColorSpace;
    }
    st.renderer = renderer;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType(st.refType);
    renderer.xr.setFramebufferScaleFactor(level.scale);
    await renderer.xr.setSession(session);
    try { renderer.xr.setFoveation(level.fov); } catch { /* no foveation here */ }
    st.session = session;
    st.hz = +window.__FA_XR_HZ__ || session.frameRate || 72;
    api.stats = { level: 0, foveation: level.fov, scale: level.scale, missed: 0, hz: st.hz, struggling: false, quality: s.quality };
    qualityStart();
    build();
    session.addEventListener('end', ended);
    session.addEventListener('visibilitychange', () => { if (session.visibilityState !== 'visible') o.pause?.(); });
    session.addEventListener('selectstart', (e) => select(e, true));
    session.addEventListener('selectend', (e) => select(e, false));
    session.addEventListener('inputsourceschange', () => { for (const [src, h] of st.hands) if (![...session.inputSources].includes(src)) { dropHand(h); st.hands.delete(src); } });
    st.active = api.active = true; st.starting = false;
    api.immersive = immersive;
    api.head = api.aim = api.walked = null; st.lastHead = null; st.place = null;
    if (immersive) { try { game.vr.enter?.(k); } catch (e) { console.warn(e); } }
    o.onChange?.(true);
    st.lastT = 0; st.times = []; st.works = [];
    renderer.setAnimationLoop(loop);
  }

  function exit() { st.session?.end().catch(() => {}); }

  function ended() {
    const r = st.renderer;
    r.setAnimationLoop(null);
    st.active = api.active = false;
    if (immersive) { try { game.vr.exit?.(k); } catch (e) { console.warn(e); } }
    api.immersive = false;
    teardown();
    r.xr.enabled = false;
    qualityEnd();
    for (const h of st.hands.values()) if (h.down) input.pointerUp(h.id);
    st.hands.clear(); st.pads = []; st.selects.clear();
    st.session = null;
    o.onChange?.(false);
  }

  // ---------------------------------------------------------------- quality (k.quality, foveation)
  // The target is the headset's frame rate. The kit's quality controller (k.quality, where the kit has it) steps the
  // game's own quality on measured misses; here only what belongs to the headset: foveation (Auto) and, for a fixed
  // level, the resolution chosen at the start.
  function qualityStart() {
    const q = k.quality, c = vrSettings().quality;
    st.savedTarget = null;
    if (!q) return;
    try {
      st.savedTarget = { target: q.target ?? null, mode: q.mode ?? null };
      q.setTarget?.(st.hz);
      if (c === 'auto') q.setMode?.('auto');
      else if (c !== 'same') q.setMode?.(c);
    } catch (e) { console.warn(e); }
  }
  function qualityEnd() {
    const q = k.quality, s = st.savedTarget;
    if (!q || !s) return;
    try { q.setTarget?.(s.target); if (s.mode != null) q.setMode?.(s.mode); } catch (e) { console.warn(e); }
  }
  // Each second: how many of the last frames came late (more than 1.5 frames apart). Auto: more than 1 in 7
  // late, two seconds running, raises foveation a step (one hitch doesn't); under 1 in 50 late with the frame's
  // own work under half the budget, for three seconds, lowers it again. A fixed level is never changed; badly late for three seconds shows a notice.
  function measure(t, work) {
    if (st.lastT) { st.times.push(t - st.lastT); st.works.push(work); } else st.since = t;
    st.lastT = t;
    if (t - st.since < 1000 || st.times.length < 8) return;
    st.since = t;
    const period = 1000 / st.hz;
    const missed = st.times.filter((d) => d > period * 1.5).length / st.times.length;
    const busy = st.works.reduce((a, b) => a + b, 0) / st.works.length;
    st.times = []; st.works = [];
    api.stats.missed = Math.round(missed * 100) / 100;
    const auto = vrSettings().quality === 'auto';
    if (missed > 0.15) { st.slowFor++; st.okFor = 0; } else if (missed < 0.02 && busy < period * 0.5) { st.okFor++; st.slowFor = 0; } else { st.slowFor = 0; st.okFor = 0; }
    if (auto) {
      if (st.slowFor >= 2 && st.fovLevel < AUTO_FOV.length - 1) { st.fovLevel++; st.slowFor = 0; setFov(AUTO_FOV[st.fovLevel]); }
      else if (st.okFor >= 3 && st.fovLevel > 0) { st.fovLevel--; st.okFor = 0; setFov(AUTO_FOV[st.fovLevel]); }
      api.stats.level = st.fovLevel;
      st.struggling = false;
    } else st.struggling = missed > 0.3 && st.slowFor >= 3;
    api.stats.struggling = st.struggling;
  }
  function setFov(f) { try { st.renderer.xr.setFoveation(f); } catch { /* none */ } api.stats.foveation = f; }

  // ---------------------------------------------------------------- the scene: rig, panel, controllers, vignette
  function build() {
    const rig = st.rig = new T.Group();
    rig.name = 'fa-xr-rig';
    if (immersive) {
      st.scene = gameThree.scene; st.cam = gameThree.camera;
      st.savedParent = st.cam.parent;
      st.scene.add(rig); rig.add(st.cam);
    } else {
      st.scene = new T.Scene();
      st.scene.background = new T.Color('#0b0e16');
      st.cam = new T.PerspectiveCamera(70, 1, 0.05, 100);
      st.scene.add(rig); rig.add(st.cam);
      // a dim floor so the room has a ground
      const floor = new T.GridHelper(16, 32, 0x2a3450, 0x161c2c);
      floor.position.y = st.refType === 'local' ? -api.eyeHeight : 0;
      rig.add(floor);
      if (gameThree) {     // a 3D game on the screen: its view is drawn into a picture first
        st.rt = new T.WebGLRenderTarget(PANEL_W, PANEL_H, { samples: 2 });
        st.rt.texture.colorSpace = T.SRGBColorSpace;
      }
    }
    const tex = st.tex = new T.CanvasTexture(canvas);
    tex.colorSpace = T.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = T.LinearFilter;
    const geo = new T.PlaneGeometry(1, H / W);
    const panel = st.panel = new T.Group();
    const flat = (m) => Object.assign(m, { depthTest: !immersive, fog: false, toneMapped: false });
    st.back = new T.Mesh(geo, flat(new T.MeshBasicMaterial({ color: game.background || '#000', transparent: true, opacity: 1 })));
    st.back.renderOrder = 900;
    if (st.rt) { st.rtPanel = new T.Mesh(geo, flat(new T.MeshBasicMaterial({ map: st.rt.texture }))); st.rtPanel.position.z = 0.001; st.rtPanel.renderOrder = 901; panel.add(st.rtPanel); }
    st.face = new T.Mesh(geo, flat(new T.MeshBasicMaterial({ map: tex, transparent: true })));
    st.face.position.z = 0.002; st.face.renderOrder = 902;
    panel.add(st.back, st.face);
    rig.add(panel);
    // the comfort vignette: dark round the edge of sight while the player moves (immersive)
    if (immersive) {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 20, 64, 64, 64);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.55, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      const vt = new T.CanvasTexture(c);
      st.vignette = new T.Mesh(new T.PlaneGeometry(0.5, 0.5), new T.MeshBasicMaterial({ map: vt, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
      st.vignette.position.z = -0.12; st.vignette.renderOrder = 2000; st.vignette.visible = false;
      st.vignette.frustumCulled = false;
      st.cam.add(st.vignette);
    }
    st.cursor = new T.Mesh(new T.CircleGeometry(0.008, 12), new T.MeshBasicMaterial({ color: 0xffffff, depthTest: false, fog: false, toneMapped: false }));
    st.cursor.renderOrder = 1001; st.cursor.visible = false;
    panel.add(st.cursor);
    st.lastMode = '';
    st.panelYaw = 0; st.panelY = st.refType === 'local' ? 0 : 1.5;
  }

  function teardown() {
    const rig = st.rig;
    if (!rig) return;
    if (immersive) {
      if (st.vignette) st.cam.remove(st.vignette);
      (st.savedParent || st.scene).add(st.cam);
    }
    st.scene.remove(rig);
    rig.traverse((m) => { m.geometry?.dispose?.(); if (m.material && m.material !== st.laserMat) { m.material.map?.dispose?.(); m.material.dispose?.(); } });
    st.vignette?.material.map?.dispose(); st.vignette?.geometry.dispose(); st.vignette?.material.dispose();
    st.tex?.dispose(); st.rt?.dispose();
    st.rig = st.panel = st.tex = st.rt = st.rtPanel = st.vignette = st.cursor = null;
    if (!immersive) st.scene = st.cam = null;
  }

  // A controller (or hand): a ray with a laser, and a small model in the hand.
  function handFor(src) {
    let h = st.hands.get(src);
    if (h) return h;
    const ray = new T.Group(), grip = new T.Group();
    st.laserMat ||= new T.LineBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.75, depthTest: false, fog: false, toneMapped: false });
    const line = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(0, 0, 0), new T.Vector3(0, 0, -1)]), st.laserMat);
    line.renderOrder = 1002; line.frustumCulled = false;
    ray.add(line);
    if (src.gripSpace) {
      const body = new T.Mesh(new T.BoxGeometry(0.035, 0.03, 0.11), new T.MeshBasicMaterial({ color: src.handedness === 'left' ? 0x3a4a6e : 0x4a3a6e, fog: false }));
      body.position.z = 0.02;
      grip.add(body);
    }
    st.rig.add(ray, grip);
    h = { src, ray, grip, line, id: `xr-${src.handedness || 'none'}-${st.hands.size}`, down: false, trig: false, hit: null, onPanel: false };
    st.hands.set(src, h);
    return h;
  }
  function dropHand(h) { st.rig?.remove(h.ray, h.grip); h.line.geometry.dispose(); if (h.down) input.pointerUp(h.id); }

  // ---------------------------------------------------------------- each frame
  const v3 = () => new T.Vector3();
  let tmp = null;
  function loop(t, frame) {
    if (!frame) return;              // (Three.js also calls this from the page's own frames: only the headset's count)
    const w0 = performance.now();
    st.frames++;
    tmp ||= { m: new T.Matrix4(), o: v3(), d: v3(), q: new T.Quaternion(), ray: new T.Raycaster() };
    try { poll(frame); } catch (e) { console.warn('VR input', e); }
    o.frame(w0);                     // (the page's clock: the game's steps follow it as they do outside VR)
    measure(t, performance.now() - w0);
  }

  // Poses and buttons: the head, each controller's ray and grip, the panel's pointer, the pads and turning.
  function poll(frame) {
    const ref = st.renderer.xr.getReferenceSpace();
    if (!frame || !ref) return;
    const s = vrSettings();
    const pose = frame.getViewerPose(ref);
    const lift = st.refType === 'local' ? api.eyeHeight : 0;
    if (pose) {
      const p = pose.transform.position, q = pose.transform.orientation;
      tmp.q.set(q.x, q.y, q.z, q.w);
      const f = v3().set(0, 0, -1).applyQuaternion(tmp.q);
      st.head = { x: p.x, y: p.y + lift, z: p.z, yaw: Math.atan2(-f.x, -f.z), pitch: Math.asin(Math.max(-1, Math.min(1, f.y))) };
    }
    // turning (immersive): the pointer hand's stick, snap or smooth
    const main = s.hand === 'left' ? 'left' : 'right';
    const pads = [];
    const dt = 1 / st.hz;
    for (const src of st.session.inputSources) {
      const h = handFor(src);
      const rp = src.targetRaySpace && frame.getPose(src.targetRaySpace, ref);
      h.ray.visible = !!rp;
      if (rp) { h.ray.matrix.fromArray(rp.transform.matrix); h.ray.matrix.elements[13] += lift; h.ray.matrixAutoUpdate = false; h.ray.matrixWorldNeedsUpdate = true; }
      const gp = src.gripSpace && frame.getPose(src.gripSpace, ref);
      h.grip.visible = !!gp;
      if (gp) { h.grip.matrix.fromArray(gp.transform.matrix); h.grip.matrix.elements[13] += lift; h.grip.matrixAutoUpdate = false; h.grip.matrixWorldNeedsUpdate = true; }
      h.main = src.handedness === main || (src.handedness !== 'left' && src.handedness !== 'right');
      const pad = src.gamepad;
      if (pad && pad.mapping === 'xr-standard') {
        const roles = h.main ? ROLE.main : ROLE.off;
        const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
        pad.buttons.forEach((b, i) => {
          const to = roles[i] ?? (i >= 6 && !h.main ? 9 : undefined);
          if (to === undefined || !b.pressed) return;
          if (i === 0 && h.onPanel) return;            // the trigger is the pointer's while on the screen
          buttons[to] = { pressed: true, value: b.value };
        });
        let sx = pad.axes[2] || 0, sy = pad.axes[3] || 0;
        if (!sx && !sy && pad.axes.length === 2) { sx = pad.axes[0]; sy = pad.axes[1]; }
        const axes = [0, 0, 0, 0];
        if (h.main && immersive && st.active) { turn(sx, dt, s); axes[2] = 0; axes[3] = sy; }
        else if (h.main) { axes[2] = sx; axes[3] = sy; } else { axes[0] = sx; axes[1] = sy; }
        h.trigNow = !!pad.buttons[0]?.pressed;
        pads.push({ buttons, axes, connected: true });
      } else h.trigNow = st.selects.get(src) || false;   // a hand or a gaze-and-pinch: its select
      // a hand pinching away from the screen is A
      if (!pad && st.selects.get(src) && !h.onPanel) {
        const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
        buttons[0] = { pressed: true, value: 1 };
        pads.push({ buttons, axes: [0, 0, 0, 0], connected: true });
      }
    }
    st.pads = pads;
    placeRig();
    st.rig.updateMatrixWorld(true);
    // the aim (immersive): the pointer hand's ray in the game's world
    api.aim = null;
    for (const h of st.hands.values()) {
      if (!h.ray.visible) continue;
      h.ray.matrixWorld.decompose(tmp.o, tmp.q, v3());
      const d = v3().set(0, 0, -1).applyQuaternion(tmp.q);
      h.origin = tmp.o.clone(); h.dir = d;
      if (h.main && !api.aim) api.aim = { x: tmp.o.x, y: tmp.o.y, z: tmp.o.z, dx: d.x, dy: d.y, dz: d.z, yaw: Math.atan2(-d.x, -d.z), pitch: Math.asin(Math.max(-1, Math.min(1, d.y))) };
    }
    pointers();
  }

  function turn(x, dt, s) {
    if (s.turn === 'smooth') { if (Math.abs(x) > 0.2) api.yaw -= Math.sign(x) * (Math.abs(x) - 0.2) / 0.8 * 2.2 * dt; return; }
    if (Math.abs(x) < 0.35) st.snapArmed = true;
    else if (st.snapArmed && Math.abs(x) > 0.7) { st.snapArmed = false; api.yaw -= Math.sign(x) * (+s.angle || 45) * Math.PI / 180; }
  }

  // The rig: immersive, the game's player (k.xr.place: the feet) with the head over it, turned by k.xr.yaw; the
  // head's walk round the room since the last frame goes to k.xr.walked for the game to follow.
  function placeRig() {
    const rig = st.rig, hd = st.head, s = vrSettings();
    if (!immersive) { rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); api.head = { ...hd }; return; }
    const c = Math.cos(api.yaw), sn = Math.sin(api.yaw);
    // the head's place in the room, turned into the world
    const wx = hd.x * c + hd.z * sn, wz = -hd.x * sn + hd.z * c;
    if (st.lastHead) api.walked = { x: wx - st.lastHead.x, z: wz - st.lastHead.z };
    st.lastHead = { x: wx, z: wz, yaw: api.yaw };
    const p = st.place || [0, 0, 0];
    const up = s.height === 'seated' ? 0.45 : 0;
    rig.position.set(p[0] - wx, p[1] + up, p[2] - wz);
    rig.rotation.set(0, api.yaw, 0);
    api.head = { x: p[0], y: p[1] + up + hd.y, z: p[2], yaw: hd.yaw + api.yaw, pitch: hd.pitch };
  }

  // The laser on the panel: hover and taps (the trigger, or a pinch) reach input.pointer() in game pixels, or the
  // kit's menu while it's open.
  function pointers() {
    const panel = st.panel;
    if (!panel) return;
    panel.updateMatrixWorld(true);
    const m = o.menu?.() || { open: false };
    let cursorAt = null;
    for (const h of st.hands.values()) {
      h.hit = null;
      // (the HUD while playing inside a world is only to see: the hands aim into the world through it)
      if (h.ray.visible && panel.visible && h.dir && (m.open || st.lastMode !== 'hud')) {
        tmp.ray.set(h.origin, h.dir);
        const hit = tmp.ray.intersectObject(st.face, false)[0];
        if (hit?.uv) h.hit = { x: hit.uv.x * W, y: (1 - hit.uv.y) * H, d: hit.distance, p: hit.point };
      }
      const was = h.onPanel;
      h.onPanel = !!h.hit || (h.down && was);
      const trig = !!h.trigNow;
      if (h.hit && !cursorAt) cursorAt = h.hit;
      if (m.open) {
        // the kit's menu: point to choose, pull to press
        if (h.hit) {
          const i = st.menuRects.findIndex((r) => h.hit.x >= r.x && h.hit.x <= r.x + r.w && h.hit.y >= r.y && h.hit.y <= r.y + r.h);
          if (i >= 0 && i !== m.index) o.setMenuIndex?.(i);
          if (trig && !h.trig) h.menuPress = i;
          if (!trig && h.trig && h.menuPress >= 0 && h.menuPress === i) o.choose?.(i);
        }
        if (!trig) h.menuPress = -1;
        if (h.down) { input.pointerUp(h.id); h.down = false; }
      } else if (h.hit) {
        input.setHover(h.hit.x, h.hit.y, true);
        if (trig && !h.trig && !h.down) { input.pointerDown(h.id, h.hit.x, h.hit.y); h.down = true; }
        else if (h.down) input.pointerMove(h.id, h.hit.x, h.hit.y);
      }
      if (h.down && !trig) { input.pointerUp(h.id, h.hit?.x, h.hit?.y); h.down = false; }
      h.trig = trig;
      // the laser's length: to the screen, else as far as the game's aim reaches
      const len = h.hit ? h.hit.d : h.main && api.laser != null ? Math.max(0.05, api.laser) : immersive ? 3 : 4;
      h.line.scale.z = len;
    }
    st.cursor.visible = !!cursorAt;
    if (cursorAt) { st.cursor.position.copy(panel.worldToLocal(cursorAt.p.clone())); st.cursor.position.z = 0.004; }
  }

  // A hand's pinch (or a gaze and pinch): selectstart / selectend.
  function select(e, on) {
    st.selects.set(e.inputSource, on);
    if (!e.inputSource.gamepad && on) { try { poll(e.frame); } catch { /* next frame */ } }
  }

  // ---------------------------------------------------------------- drawing
  // The panel: where it floats (theater: a big screen ahead; immersive: a low see-through HUD while playing,
  // a nearer readable screen for menus), following the head once it turns well away.
  function placePanel() {
    const hd = st.head, m = o.menu?.() || { open: false };
    const mode = !immersive ? 'theater' : m.open ? 'screen' : api.panel === 'screen' ? 'screen' : 'hud';
    const L = { theater: [2.6, 2.4, 0, 0, 50], screen: [1.35, 1.25, -0.1, 0.05, 30], hud: [1.2, 1.15, -0.3, 0.3, 25] }[mode];
    const [width, dist, dy, tilt, near] = L;
    const recenter = mode !== st.lastMode;
    st.lastMode = mode;
    let diff = hd.yaw - st.panelYaw;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    if (recenter) { st.panelYaw = hd.yaw; st.panelY = hd.y; }
    else {
      if (Math.abs(diff) > near * Math.PI / 180) st.following = true;
      if (st.following) { st.panelYaw += diff * Math.min(1, 4 / st.hz); if (Math.abs(diff) < 0.05) st.following = false; }
      st.panelY += (hd.y - st.panelY) * Math.min(1, 2 / st.hz);
    }
    // in the rig's own space, where the head is in the room (the rig carries both through the game's world)
    const p = st.panel, c = Math.cos(st.panelYaw), sn = Math.sin(st.panelYaw);
    p.position.set(hd.x - sn * dist, st.panelY + dy, hd.z - c * dist);
    p.rotation.set(0, 0, 0); p.rotateY(st.panelYaw); p.rotateX(tilt);
    p.scale.setScalar(width);
    // a see-through HUD while playing; a backed screen for menus and theater
    st.back.visible = mode !== 'hud';
    st.back.material.opacity = mode === 'screen' ? 0.88 : 1;
  }

  // the kit's pause menu, drawn on the game screen while in VR (the page's menu isn't seen in the headset)
  function drawMenu(ctx) {
    const m = o.menu?.();
    st.menuRects = [];
    if (!m?.open) return;
    const n = m.items.length, ih = Math.min(17, (H - 46) / Math.max(1, n)), w = 190, x = (W - w) / 2;
    const top = Math.max(4, (H - (n * ih + 34)) / 2);
    ctx.save();
    ctx.fillStyle = '#000c'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#e8ecf4'; ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(m.title, W / 2, top + 9);
    if (m.note) { ctx.font = '8px system-ui, sans-serif'; ctx.fillStyle = '#ffd98a'; ctx.fillText(m.note, W / 2, top + 22); }
    m.items.forEach(([label], i) => {
      const y = top + 30 + i * ih, r = { x, y, w, h: ih - 2 };
      st.menuRects.push(r);
      ctx.fillStyle = i === m.index ? '#3d5a96' : '#1e2740';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = '#e8ecf4'; ctx.font = `${Math.min(10, ih - 6)}px system-ui, sans-serif`;
      ctx.fillText(label, W / 2, y + r.h / 2 + 0.5);
    });
    ctx.restore();
  }

  function drawNotice(ctx) {
    if (!st.struggling) return;
    ctx.save();
    ctx.fillStyle = '#301a10e0'; ctx.fillRect(60, 4, 200, 16);
    ctx.fillStyle = '#ffd0a0'; ctx.font = '8px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Frames are late: try VR quality Auto or Low (menu → VR options)', 160, 12);
    ctx.restore();
  }

  // After the kit drew the 2D layer: the headset's frame.
  function render() {
    if (!st.active || !st.panel) return;
    const r = st.renderer;
    st.tex.needsUpdate = true;
    placePanel();
    // the comfort vignette follows how fast the player moves
    if (st.vignette) {
      const want = vrSettings().vignette ? Math.max(0, Math.min(1, +api.moving || 0)) * 0.9 : 0;
      const mat = st.vignette.material;
      mat.opacity += (want - mat.opacity) * Math.min(1, 8 / st.hz);
      st.vignette.visible = mat.opacity > 0.02;
    }
    if (immersive) {
      if (gameThree.render) gameThree.render(); else r.render(gameThree.scene, gameThree.camera);
      return;
    }
    if (gameThree && st.rt) {
      // the game's own view into the screen's picture (the headset's cameras only for the room)
      const keep = r.getRenderTarget();
      r.xr.enabled = false;
      r.setRenderTarget(st.rt);
      r.render(gameThree.scene, gameThree.camera);
      r.xr.enabled = true;
      r.setRenderTarget(keep);
    }
    r.render(st.scene, st.cam);
  }

  return {
    api, st, enter, exit, showButton, drawMenu, drawNotice,
    get active() { return st.active; },
    get pads() { return st.active ? st.pads : []; },
    render,
  };
}
