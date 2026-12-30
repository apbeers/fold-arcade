// The whole flight: opens the land and the jets, moves everything on by one picture, draws it. game.js holds the one
// World there is and tells it what to do; the menus and what is kept are its.
//
// Everything here draws with the kit's own renderer, once per picture (k.three.render), however fast the screen is.

import { buildA10Cockpit, drawA10Cockpit } from './cockpit-a10.js';
import { buildF22Cockpit, drawF22Cockpit } from './cockpit-f22.js';
import { buildVectorCockpit, drawVectorCockpit } from './cockpit-vector.js';
import { Effects, WingTrail } from './effects.js';
import { Flight } from './flight.js';
import { GroundShadows } from './ground-shadows.js';
import { Hud } from './hud.js';
import { BUILD_JET, JETS, moveJetParts } from './jets.js';
import { Land } from './land.js';
import { makeNoise, setSky, shared, skyFor } from './light.js';
import { clamp, ease, mix, onMap, rand, smooth, vec } from './maths.js';
import { STARTS } from './places.js';
import { RAIN_AMOUNT, Rain, WetCanopy } from './rain.js';
import { Screen } from './screen.js';
import { jetLights } from './skin.js';
import { Targets } from './targets.js';
import { FIXED, LEVELS } from './settings.js';
import { THREE } from './three.js';
import { Weapons } from './weapons.js';

const RUN = 180; // a blitz, in seconds

// k: the kit's. settings, kept: settings.js. input: controls.js. sounds: sound.js. said(what, data): tells game.js
// what happened ('over', 'kill', 'view'). loading(share): 0 to 1.
export async function openWorld({ k, settings, kept, input, sounds, said, loading, start }) {
  const { renderer } = k.three;
  const level = { ...LEVELS[start] };
  const best = { free: 0, blitz: 0, ...kept.get('best', {}) };
  let unsaved = false; // a new best of free flight, kept when the flight stops for a moment
  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // The cockpit and the world outside are two drawings into one picture with smooth edges: finishing the picture
  // between them would cost as much again, so it is put off until both are in.
  let keepLayers = false;
  {
    const gl = renderer.getContext();
    for (const name of ['blitFramebuffer', 'invalidateFramebuffer']) {
      const real = gl[name];
      if (real)
        gl[name] = (...a) => {
          if (!keepLayers) real.apply(gl, a);
        };
    }
  }
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 2, 90000);
  const cockpitCamera = new THREE.PerspectiveCamera(70, 1, 0.03, 20);
  makeNoise();
  const rainNow = () => RAIN_AMOUNT[settings.rain] || 0;
  setSky(settings.time, rainNow());
  const sunLight = new THREE.DirectionalLight(16777215, 3);
  const skyLight = new THREE.HemisphereLight(16777215, 4473907, 1);
  scene.add(sunLight, sunLight.target, skyLight);
  sunLight.castShadow = true;
  Object.assign(sunLight.shadow.camera, {
    left: -10.5,
    right: 10.5,
    top: 10.5,
    bottom: -10.5,
    near: 4,
    far: 120,
  });
  sunLight.shadow.bias = -0.004;
  sunLight.shadow.normalBias = 0.02;
  sunLight.shadow.radius = 1.8;
  function shadowSize() {
    const t = sunLight.shadow;
    if (t.mapSize.x === level.shadowSize) return;
    t.mapSize.set(level.shadowSize, level.shadowSize);
    t.map?.dispose();
    t.map = null;
  }
  shadowSize();
  const land = new Land(scene, renderer, level);
  const screen3d = new Screen(renderer, level);
  const jetModels = {};
  let jetId = JETS[kept.get('jet')] ? kept.get('jet') : 'vector';
  let cockpits;
  let groundShadows;
  let jetModel;
  let cockpit;
  let rain;
  let wetCanopy;
  let effects;
  let targets;
  let weapons;
  let wingTrails;
  let environment;
  const now = {
    set: settings,
    input,
    cam: camera,
    hp: 100,
    dead: false,
    warn: '',
    out: 10,
    pod: false,
    aim: vec(0, 0, -1),
  };
  let state = 'menu';
  let viewKind = kept.get('view', 'chase');
  let viewHint = kept.get('view', null) ? 0 : 6;
  const cameraSpin = new THREE.Quaternion();
  let fov = 62;
  let score = 0;
  let kills = 0;
  let streak = 0;
  let mode = 'free';
  let startFrom = 'air';
  let clock = 0;
  let respawnIn = 0;
  let hurt = 0;
  let sinceHurt = 99;
  let viewW = 1;
  let viewH = 1;
  const podAim = vec(0, 0, 0);
  let zoomed = 0;
  const cockpitSky = new THREE.Color();

  function applySky() {
    let s = rainNow();
    let t = skyFor(settings.time, s);
    jetLights.value = t.night ? 0.55 : t.el < 8 || s ? 0.8 : 0;
    sunLight.color.setRGB(...t.sun);
    sunLight.intensity = (4.8 / Math.max(...t.sun)) * (t.key || 1) * (t.el < 20 && !t.night ? 1.38 : 1) * (s ? 0.16 : 1);
    land.night(!!t.night);
    skyLight.color.setRGB(...t.amb);
    skyLight.groundColor.setRGB(0.1, 0.12, 0.06).multiplyScalar(t.key || 1);
    skyLight.intensity = t.night ? 1.1 : s ? 0.95 : 0.55;
    cockpitSky.setRGB(...(t.night ? [0.13, 0.15, 0.15] : [0.75, 0.74, 0.7]));
    for (let r of cockpits || []) {
      for (let [a, o, l] of r.ink) {
        if (l) {
          a.color.copy(l).multiplyScalar(t.night ? 0.12 : 1);
        } else {
          a.color.setScalar(o * (t.night ? 0.42 : 1));
        }
      }
    }
    for (let r of cockpits || []) {
      r.glowAt(t.night ? 0.2 : 0);
    }
    let e = new THREE.PMREMGenerator(renderer);
    let i = new THREE.Scene();
    let n = new THREE.Mesh(
      new THREE.SphereGeometry(10, 32, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: shared,
        vertexShader: 'varying vec3 d; void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:
          'uniform vec3 uSun,uSunC,uHaze,uZen; varying vec3 d; void main(){vec3 n=normalize(d);vec3 c=mix(uHaze,uZen,1.-exp(-max(n.y,0.)*3.4));float s=max(dot(n,uSun),0.);c+=uSunC*(pow(s,8.)*.25+pow(s,200.)*6.);if(n.y<0.)c=mix(uHaze*.8,vec3(.105,.115,.08)*uSunC*1.15+uHaze*.12,smoothstep(0.,-.40,n.y));gl_FragColor=vec4(c,1.);}',
      }),
    );
    i.add(n);
    environment?.dispose();
    environment = e.fromScene(i, 0.02);
    scene.environment = environment.texture;
    scene.environmentIntensity = 0.62;
    for (let r of cockpits || []) {
      r.sc.environment = environment.texture;
      r.sc.environmentIntensity = r.viper ? 0.42 : 0.5;
    }
    e.dispose();
  }

  // The picture is as big as the kit says (the whole window on a computer), and as sharp as the level.
  const drawn = new THREE.Vector2();
  let smooth0 = -1;
  function fit() {
    const css = renderer.getSize(tmpSize);
    viewW = css.x;
    viewH = css.y;
    renderer.getDrawingBufferSize(size2);
    if (size2.equals(drawn) && smooth0 === level.msaa) return;
    drawn.copy(size2);
    smooth0 = level.msaa;
    screen3d.size(drawn.x, drawn.y);
    shared.uPx.value = drawn.y / 720;
    camera.aspect = cockpitCamera.aspect = viewW / viewH;
  }
  const tmpSize = new THREE.Vector2();
  const size2 = new THREE.Vector2();

  function setJet(id) {
    jetId = JETS[id] ? id : 'vector';
    const t = JETS[jetId];
    const before = jetModel;
    jetModel = jetModels[jetId] ||= BUILD_JET[jetId]();
    if (before !== jetModel) {
      if (before) {
        scene.remove(before.root);
        before.skin.free();
      }
      scene.add(jetModel.root);
      jetModel.root.visible = !now.dead;
    }
    jetModel.skin.bake(renderer, level.skin);
    flight.P = t.perf;
    weapons.setJet(t, jetModel);
    weapons.t = null;
    sounds.tune(jetId);
    cockpit = cockpits[{ a10: 0, f22: 1, vector: 2 }[jetId]];
    cockpit.was = null;
    cockpit.arms.settle();
    cockpit.fit(jetId);
    kept.set('jet', jetId);
  }
  let placeId = STARTS[kept.get('place')] ? kept.get('place') : 'rogers';
  function setPlace(id) {
    placeId = STARTS[id] ? id : 'rogers';
    kept.set('place', placeId);
  }
  const airStart = () => {
    const s = STARTS[placeId].air;
    return s[now.first ? (Math.random() * s.length) | 0 : 0];
  };
  function respawn() {
    if (startFrom === 'runway') {
      flight.runwayStart(STARTS[placeId].strip);
    } else {
      const t = airStart();
      flight.airStart(t[0], t[1], (t[2] * Math.PI) / 180, 520);
    }
    now.first = true;
    ready();
  }
  // the jet is where it should be: everything that follows it starts from there
  function ready() {
    cameraSpin.copy(flight.q);
    now.aim.copy(flight.f);
    now.dead = false;
    now.hp = 100;
    now.out = 10;
    jetModel.root.visible = true;
    weapons.clear();
    wingTrails.forEach((t) => t.reset(flight.p));
    input.clear();
    effects.shake = 0;
  }
  function begin(what, from) {
    mode = what;
    startFrom = from;
    score = kills = streak = 0;
    weapons.shots = 0;
    hud.feed = [];
    hud.zone = '';
    clock = what === 'blitz' ? RUN : 0;
    now.first = false;
    land.heal();
    weapons.fronts = [];
    groundShadows.reset();
    respawn();
    fill();
    state = 'play';
  }
  function fill() {
    targets.jp = flight.p;
    targets.setBalloons(+settings.balloons, +settings.low, +settings.rainbow, mode === 'blitz' ? flight.p.clone() : null);
    targets.setRoad(+settings.traffic);
    targets.traffic.clear();
  }
  // The flight as plain numbers, to go on with another day; targets are put out afresh.
  function pack() {
    const at = now.dead ? null : { p: flight.p.toArray(), q: flight.q.toArray(), v: flight.v.toArray(), ground: flight.ground };
    return { mode, startFrom, jet: jetId, place: placeId, score, kills, streak, clock, hp: Math.round(now.hp), at };
  }
  function goOn(d) {
    setPlace(d.place);
    setJet(d.jet);
    begin(d.mode === 'blitz' ? 'blitz' : 'free', d.startFrom === 'runway' ? 'runway' : 'air');
    if (d.at) {
      flight.p.fromArray(d.at.p);
      flight.q.fromArray(d.at.q).normalize();
      flight.v.fromArray(d.at.v);
      flight.reset();
      flight.ground = !!d.at.ground;
      flight.gear = d.at.ground ? 1 : 0;
      flight.basis();
      flight.spd = flight.v.length();
      now.first = true;
      ready();
      fill();
    }
    Object.assign(now, { hp: d.hp || 100 });
    score = d.score | 0;
    kills = d.kills | 0;
    streak = d.streak | 0;
    clock = +d.clock || 0;
  }
  function toMenu() {
    state = 'menu';
    input.clear();
    weapons.clear();
    keepBest();
  }
  function keepBest() {
    if (unsaved) kept.set('best', best);
    unsaved = false;
  }
  function over() {
    state = 'over';
    const first = score > best.blitz;
    if (first) {
      best.blitz = score;
      kept.set('best', best);
    }
    said('over', { score, kills, first, best: best.blitz });
  }
  function crash(s) {
    if (now.dead) {
      return;
    }
    now.dead = true;
    respawnIn = 2.6;
    streak = 0;
    jetModel.root.visible = false;
    let t = flight.p.clone();
    if (s === 'water') {
      for (let e = 0; e < 20; e++) {
        effects.puff(t, vec(rand(-12, 12), rand(20, 60), rand(-12, 12)), rand(1.5, 3), 3, rand(9, 16), 16777215, 0.8, 1, 22);
      }
    }
    effects.boom(t, 2.4, s === 'air');
    effects.shake = 1.2;
    sounds.crash(t);
    weapons.stick = null;
    weapons.t = null;
    weapons.locked = false;
    sounds.gun(false);
    hud.note(
      {
        water: 'You hit the water',
        building: 'You hit a building',
        bridge: 'You hit a bridge',
        ground: 'You hit the ground',
        air: 'Shot down',
        bounds: 'You left the combat area',
      }[s] || 'Jet destroyed',
      2.4,
    );
  }
  function takeHit(s, t) {
    if (!now.dead) {
      now.hp -= t ? s : s * flight.P.armor;
      hurt = 1;
      sinceHurt = 0;
      effects.shake = 0.9;
      if (now.hp <= 0) {
        crash('air');
      }
    }
  }
  const tmpQ = new THREE.Quaternion();
  const tmpV = vec(0, 0, 0);
  const tmpM = new THREE.Matrix4();
  function steerToAim(s) {
    let t = vec(-now.aim.z, 0, now.aim.x).normalize();
    now.aim
      .applyAxisAngle(vec(0, 1, 0), -input.dx)
      .applyAxisAngle(t, input.dy)
      .normalize();
    now.aim.y = clamp(now.aim.y, -0.97, 0.97);
    now.aim.normalize();
    if (flight.f.angleTo(now.aim) > 1.15) {
      now.aim.lerp(flight.f, 0.06).normalize();
    }
    tmpV.copy(now.aim).applyQuaternion(tmpQ.copy(flight.q).invert());
    let e = flight.f.angleTo(now.aim);
    let i = clamp(tmpV.x * 5, -1.6, 1.6);
    let n = clamp(flight.rt.y * 1.5, -1, 1);
    let r = smooth(0.02, 0.16, e);
    if (!input.pitch) {
      input.pitch = clamp(tmpV.y * 6 + (tmpV.z > 0 ? 0.6 : 0), -1, 1) * clamp(flight.up.dot(vec(0, 1, 0)) + 1.4, 0.4, 1);
    }
    if (!input.roll) {
      input.roll = clamp(mix(n, i, r) - flight.rate.z * -0.12, -1, 1);
    }
    if (!input.yaw) {
      input.yaw = clamp(tmpV.x * 5, -1, 1);
    }
  }
  function levelOut() {
    let s = Math.atan2(flight.rt.y, flight.up.y);
    let t = Math.asin(clamp(flight.f.y, -1, 1));
    input.roll = clamp(s * 2.4 + flight.rate.z * 0.25, -1, 1);
    input.pitch = Math.abs(s) < 1.1 ? clamp((mix(0.16, 0.02, smooth(120, 420, flight.agl)) - t) * 4 - flight.rate.x * 0.5, -1, 1) : 0;
    input.yaw = 0;
    now.aim.copy(flight.f);
  }
  function steer(s) {
    now.simple = input.simple;
    if (flight.ground) {
      now.aim.copy(flight.f);
      if (input.simple && !input.pitch && s > 0) {
        input.pitch = clamp((input.dy / s) * 1.3, 0, 1);
      }
      return;
    }
    if (input.level) levelOut();
    else if (input.simple) steerToAim(s);
  }
  function hints(s) {
    if (now.dead) return;
    if (flight.ground) {
      const go =
        input.mode === 'keys' ? 'Hold W to take off' : input.mode === 'touch' ? 'Hold B to take off' : 'Left stick forward to take off';
      hud.note(flight.spd < 8 ? go : flight.spd > 62 ? (settings.invert ? 'Pull back to lift off' : 'Push up to lift off') : '', 0.3);
    } else if (viewHint > 0) {
      viewHint -= s;
      hud.note(input.mode === 'keys' ? 'Press C for the cockpit view' : 'SELECT: the cockpit view', 0.3);
    }
  }
  // a button's name (controls.js), or a weapon's
  function act(e) {
    if (e === 'y') weapons.cycle(1);
    else if (e === 'before') weapons.cycle(-1);
    else if (e === 'reload') weapons.reload();
    else if (e === 'x') weapons.popFlares();
    else if (e === 'select') {
      viewKind = viewKind === 'chase' ? 'cockpit' : 'chase';
      viewHint = 0;
      kept.set('view', viewKind);
      sounds.ui('click');
    } else if (e === 'map') {
      hud.big.on = !hud.big.on;
      sounds.ui('click');
    } else if (e === 'wide') {
      if (hud.big.on) hud.big.wide = !hud.big.wide;
      sounds.ui('click');
    } else if (weapons.A[e]) {
      weapons.select(e);
    } else if (/^slot\d$/.test(e)) {
      const w = weapons.order.find((n) => weapons.A[n].key === e.slice(4));
      if (w) weapons.select(w);
      else {
        sounds.ui('deny');
        hud.note(`Not carried by the ${JETS[jetId].name}`, 1.4);
      }
    }
  }
  function playStep(s) {
    for (const e of input.take(s, zoomed > 0.5, flight.ground)) act(e);
    hints(s);
    if (now.dead) {
      now.warn = '';
      respawnIn -= s;
      if (respawnIn <= 0) {
        respawn();
      }
    } else {
      steer(s);
      let e = 3;
      let i = null;
      for (let r = 0; r < e && !i; r++) {
        i = flight.step(s / e, input);
        if (i === 'touchdown') {
          effects.shake = 0.35;
          sounds.touch(Math.abs(flight.vy0 || 3));
          if (flight.spd > 0) {
            hud.note('Touchdown', 1.5);
            flight.did = 'landed';
          }
          i = null;
        } else {
          if (i === 'liftoff') {
            hud.note('Airborne', 1.5);
            flight.did = 'wheels_up';
            i = null;
          }
        }
      }
      if (onMap(flight.p.x, flight.p.z, 500)) {
        now.out = 10;
      } else {
        now.out -= s;
        if (now.out <= 0) {
          i ||= 'bounds';
        }
      }
      if (i) {
        crash(i);
      } else {
        weapons.seek(s);
        if (weapons.A[weapons.cur].kind === 'gps') {
          weapons.predict();
        }
        weapons.trigger(input.fire, input.pressed, s);
      }
      sinceHurt += s;
      if (sinceHurt > 6 && now.hp < 100) {
        now.hp = Math.min(100, now.hp + s * 16);
      }
      let n = 9;
      if (!flight.ground && flight.v.y < -5) {
        for (let r = 0.4; r < 2.4; r += 0.4) {
          tmpV.copy(flight.p).addScaledVector(flight.v, r);
          if (tmpV.y < land.heightAt(tmpV.x, tmpV.z) + 4) {
            n = r;
            break;
          }
        }
      }
      now.warn = weapons.incoming().length
        ? 'missile'
        : n < 2.2 && flight.gear < 0.5
          ? 'pull'
          : now.out < 10
            ? 'bounds'
            : flight.stall && !flight.ground
              ? 'stall'
              : '';
    }
    if (mode === 'blitz') {
      clock -= s;
      if (clock <= 0) {
        over();
        return;
      }
    } else {
      clock += s;
    }
  }
  function trails(s) {
    if (now.dead || !jetModel.root.visible) {
      wingTrails.forEach((e) => e.update(e.pts[0].p, 0, camera.position, s));
      return;
    }
    let t = clamp((Math.abs(flight.g) - 5.5) / 8, 0, 1) * smooth(90, 150, flight.spd);
    wingTrails.forEach((e, i) => {
      let [n, r, a] = jetModel.tips;
      e.update(
        tmpV
          .set(i ? -n : n, r, a)
          .applyQuaternion(flight.q)
          .add(flight.p),
        t * 0.42,
        camera.position,
        s,
      );
    });
    if (t > 0.25 && state === 'play') {
      for (let e = 0; e < 2; e++) {
        let i = (e ? 1 : -1) * rand(1.6, 4.6);
        tmpV.set(i, 0.5, rand(-1, 3)).applyQuaternion(flight.q).add(flight.p);
        effects.puff(tmpV, flight.v.clone().multiplyScalar(0.86), rand(0.1, 0.22), 1, rand(2, 3.4), 16777215, t * 0.42, 0);
      }
    }
    if (shared.uRain.value && flight.ground && flight.spd > 22) {
      for (let e = 0; e < 2; e++) {
        let i = smooth(22, 90, flight.spd);
        tmpV
          .set((e ? 1 : -1) * rand(0.6, 1.7), -1.9, rand(1, 4))
          .applyQuaternion(flight.q)
          .add(flight.p);
        effects.puff(
          tmpV,
          flight.v
            .clone()
            .multiplyScalar(rand(0.45, 0.75))
            .add(vec(rand(-3, 3), rand(1, 4) * i + 0.5, rand(-3, 3))),
          rand(0.5, 1.1),
          1.2,
          rand(3, 6.5) * (0.5 + 0.5 * i),
          16777215,
          0.3 * i * shared.uRain.value + 0.06,
          0.5,
          5,
        );
      }
    }
    if (flight.agl < 34 && !flight.ground && land.isWater(flight.p.x, flight.p.z)) {
      let e = land.heightAt(flight.p.x, flight.p.z) + 0.3;
      let i = smooth(34, 7, flight.agl);
      let n = Math.floor(Math.min(s, 0.05) * 60 * (1 + 3.4 * i) + Math.random());
      let r = flight.f.x;
      let a = flight.f.z;
      for (let o = 0; o < n; o++) {
        let l = (o & 1 ? 1 : -1) * rand(0.35, 1);
        let c = rand(-30, 6);
        let h = vec(flight.p.x - r * c - a * l * 8, e, flight.p.z - a * c + r * l * 8);
        let d = rand(0.74, 0.93);
        let u = l * rand(10, 22);
        effects.puff(
          h,
          vec(-a * u + flight.v.x * d, rand(7, 17) * i + 2, r * u + flight.v.z * d),
          rand(0.6, 1.3),
          0.9,
          rand(4, 8) * (0.5 + 0.5 * i),
          16777215,
          0.42 + 0.3 * i,
          0.5,
          12,
        );
      }
      if (Math.random() < (0.5 + i) * s * 60) {
        for (let o of [-1, 1]) {
          effects.puff(
            vec(flight.p.x - r * 16 - a * o * 4.5, e, flight.p.z - a * 16 + r * o * 4.5),
            vec(-a * o * 5, 0.15, r * o * 5),
            rand(3.5, 6),
            1.6,
            rand(5, 8),
            16055295,
            0.3 * i + 0.08,
            0.5,
          );
        }
      }
    }
  }
  function moveCamera(s) {
    now.pod = false;
    let t = input.zoom && state === 'play' && !now.dead;
    zoomed = ease(zoomed, t ? 1 : 0, 12, s);
    if (state === 'menu' || state === 'over') {
      let e = shared.uT.value * 0.055 + 0.5;
      let i = viewW / viewH < 1 ? 30 : 24;
      let n = Math.atan2(flight.f.z, flight.f.x) + 0.75 + Math.sin(e) * 0.55;
      tmpV.set(Math.cos(n) * i, 4.6 + Math.sin(e * 0.7) * 2.2, Math.sin(n) * i);
      camera.position.copy(flight.p).add(tmpV);
      camera.up.set(0, 1, 0);
      camera.lookAt(flight.p);
      fov = 46;
      camera.near = 1.2;
    } else {
      camera.near = 2;
      if (now.dead) {
        fov = ease(fov, 60, 4, s);
        tmpV.copy(flight.p);
        camera.position.y += s * 9;
        camera.up.set(0, 1, 0);
        tmpM.lookAt(camera.position, tmpV, camera.up);
        camera.quaternion.slerp(tmpQ.setFromRotationMatrix(tmpM), 1 - Math.exp(-4 * s));
      } else if (t && weapons.A[weapons.cur].kind === 'gps') {
        now.pod = true;
        podAim.lerp(weapons.ccip, 1 - Math.exp(-9 * s));
        if (podAim.distanceTo(weapons.ccip) > 900) {
          podAim.copy(weapons.ccip);
        }
        camera.position.copy(flight.p).addScaledVector(flight.up, -2.5);
        let i = tmpV.set(flight.f.x, 0, flight.f.z).normalize();
        camera.up.copy(i.lengthSq() > 0.1 ? i : vec(0, 0, -1));
        camera.lookAt(podAim);
        let n = camera.position.distanceTo(podAim);
        fov = clamp(Math.atan((weapons.cur === 'nuke' ? 620 : weapons.cur === 'carpet' ? 260 : 210) / n) * 114.6, 7, 60);
        camera.near = 6;
      } else {
        let i = viewKind === 'cockpit';
        cameraSpin.slerp(flight.q, 1 - Math.exp(-(i ? 40 : 9.5) * s));
        tmpQ.setFromEuler(new THREE.Euler(-input.lookY, -input.lookX, 0, 'YXZ'));
        let n = cameraSpin.clone().multiply(tmpQ);
        let r = smooth(120, 400, flight.spd);
        let a = mix(60, 71, r) + flight.ab * 3;
        a = mix(a, i ? 30 : 32, zoomed);
        if (i) {
          camera.position.set(0, 1.12, -4.7).applyQuaternion(flight.q).add(flight.p);
        } else {
          let o = vec(0, mix(5.7, 4.6, zoomed), mix(20.5 + flight.ab * 2.8 + r * 1.4, 19, zoomed)).applyQuaternion(n);
          o.multiplyScalar(jetModel.cam);
          camera.position.copy(flight.p).add(o);
          let l = land.heightAt(camera.position.x, camera.position.z) + 2.4;
          if (camera.position.y < l) {
            camera.position.y = l;
          }
        }
        camera.quaternion.copy(n);
        fov = ease(fov, a, 9, s);
      }
      let e =
        effects.shake * effects.shake * (viewKind === 'cockpit' ? 0.6 : 1) +
        flight.ab * 0.0016 +
        (now.pod ? 0 : smooth(12, 0, Math.abs(flight.agl - 8)) * 0);
      if (e > 0 && !now.pod) {
        camera.rotateX((Math.random() - 0.5) * e * 0.05);
        camera.rotateY((Math.random() - 0.5) * e * 0.05);
        camera.rotateZ((Math.random() - 0.5) * e * 0.05);
      }
    }
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  function screenEffects(s) {
    let t = screen3d.out.uniforms;
    let e = (a) => {
      tmpV.copy(a).project(camera);
      return tmpV.z < 1 ? [tmpV.x * 0.5 + 0.5, tmpV.y * 0.5 + 0.5] : null;
    };
    t.asp.value = viewW / viewH;
    t.heatK.value.y = 0;
    t.shock.value.w = 0;
    t.sharp.value = level.scale < 0.9 ? 1.1 : 0.75;
    t.bl.value = settings.cinematic ? 0.78 : 0.55;
    shared.uHazeD.value = (settings.cinematic ? 0.000068 : 0.000042) * (1 + 1.9 * shared.uRain.value);
    let i = shared.uSun.value.y;
    let n = e(tmpV.copy(camera.position).addScaledVector(shared.uSun.value, 8000));
    t.sun.value.set(n ? n[0] : -1, n ? n[1] : -1);
    t.god.value =
      settings.cinematic && n && !shared.uRain.value && shared.uNight.value < 0.5 && i > 0.015 && i < 0.62
        ? (0.55 + (0.42 - Math.min(i, 0.42)) * 1.6) * (1 - i * 0.4)
        : 0;
    screen3d.cinematic = settings.cinematic;
    if (!s && !now.dead && !now.pod && !flight.ground) {
      let [a, o, l, c] = jetModel.heat;
      let h = vec(a, o, l).applyQuaternion(flight.q).add(flight.p);
      let d = vec(a, o, l + 9 + flight.ab * 9)
        .applyQuaternion(flight.q)
        .add(flight.p);
      let u = h.distanceTo(camera.position);
      let m = e(h);
      let x = viewH / (2 * Math.tan((camera.fov * Math.PI) / 360));
      if (m) {
        tmpV.copy(d).sub(camera.position);
        let y;
        if (tmpV.dot(camera.getWorldDirection(new THREE.Vector3())) < 1.5) {
          let f = h.clone().lerp(d, 0.3);
          y = e(f);
          if (y) {
            y = [m[0] + (y[0] - m[0]) * 2, m[1] + (y[1] - m[1]) * 2];
          }
        } else {
          y = e(d);
        }
        if (y) {
          t.heat.value.set(m[0], m[1], y[0], y[1]);
          t.heatK.value.set(
            (2.3 * x) / u / viewH,
            (0.1 + 0.06 * flight.thr + (0.16 + (settings.cinematic ? 0.28 : 0)) * flight.ab) * c * (settings.cinematic ? 1.45 : 1),
          );
        }
      }
    }
    let r = effects.shock;
    if (r.t < 1.1 && !now.pod) {
      let a = e(r.p);
      let o = r.p.distanceTo(camera.position);
      let l = 1 / (2 * Math.tan((camera.fov * Math.PI) / 360));
      if (a) {
        t.shock.value.set(a[0], a[1], ((12 + 330 * r.t) * l) / o, r.k * 0.02 * (1 - r.t / 1.1) ** 2 * smooth(3500, 300, o));
      }
    }
  }
  const MENU_AT = {
    rogers: [1500, -900],
    xna: [-14500, -1500],
    springdale: [-3500, 17500],
    drake: [-5500, 29500],
  };
  const lastSun = vec(0, 0, 0);
  const wetTmp = new THREE.Color();
  let shadowTurn = 0;
  // s: seconds since the last picture (0: paused, the same picture again)
  function step(s) {
    shared.uT.value += s;
    if (state === 'play') {
      playStep(s);
    } else if (state === 'menu' || state === 'over') {
      let i = shared.uT.value * 0.03 + 2.2;
      let n = 3600;
      let r = MENU_AT[placeId][0] + Math.cos(i) * n;
      let a = MENU_AT[placeId][1] + Math.sin(i) * n;
      flight.p.set(r, ease(flight.p.y, land.heightAt(r, a) + 430, 0.4, s), a);
      flight.heading(Math.atan2(-Math.sin(i), -Math.cos(i)), 0.02);
      flight.q.multiply(tmpQ.setFromAxisAngle(vec(0, 0, 1), -0.3));
      flight.basis();
      flight.v.copy(flight.f).multiplyScalar(n * 0.03);
      flight.spd = 200;
      flight.thr = 0.8;
      flight.ab = 0.55;
      flight.g = 2;
      flight.gear = 0;
      flight.cp = 0.15;
    }
    effects.s.begin();
    targets.update(s, flight, state === 'play');
    if (s > 0) {
      weapons.update(s);
    }
    jetModel.root.position.copy(flight.p);
    jetModel.root.quaternion.copy(flight.q);
    moveJetParts(jetModel, flight, shared.uT.value);
    for (let i in jetModel.rails) {
      if (weapons.st[i]) {
        jetModel.rails[i].forEach((n, r) => {
          n.visible = weapons.st[i].r <= 0 && weapons.st[i].n > r;
        });
      }
    }
    moveCamera(s);
    trails(s);
    effects.update(s, camera);
    effects.s.end();
    effects.p.flush();
    land.update(camera, s, flight.p, flight.v);
    sunLight.position.copy(flight.p).addScaledVector(shared.uSun.value, 40);
    sunLight.target.position.copy(flight.p);
    hurt = Math.max(0, hurt - s * 1.4);
    let e = viewKind === 'cockpit' && state !== 'menu' && state !== 'over' && !now.dead && !now.pod;
    jetModel.root.visible = !now.dead && !now.pod;
    for (let i of jetModel.canopy) {
      i.visible = !e;
    }
    jetModel.inside.value = e ? 1 : 0;
    if (e !== now.cp) {
      now.cp = e;
    }
    {
      groundShadows.update(camera.position, flight.f);
      screenEffects(e);
      rain.update(s, camera, state === 'play' && !now.dead ? flight.v : tmpV.set(0, 0, 0), shared.uRain.value);
      let i = screen3d.out.uniforms;
      i.white.value = effects.white || 0;
      i.mono.value = now.pod ? 1 : 0;
      i.hurt.value = Math.max(hurt, now.hp < 35 ? 0.4 : 0);
      i.vig.value = state === 'play' ? clamp((flight.g - 15) / 16, 0, 0.55) : 0;
      i.speed.value = state === 'play' && !now.pod ? smooth(270, 430, flight.spd) * 0.9 : 0;
      i.bl.value = 0.085;
      renderer.setRenderTarget(screen3d.main);
      renderer.clear();
      if (!e) {
        cockpit.was = weapons.cur;
        cockpit.arms.settle();
        renderer.render(scene, camera);
      } else {
        (cockpit.viper ? drawVectorCockpit : cockpit.raptor ? drawF22Cockpit : drawA10Cockpit)(cockpit, now, s, shared.uT.value);
        if (cockpit.tapSound) {
          cockpit.tapSound = false;
          sounds.ui('tap');
        }
        cockpitCamera.fov = clamp(camera.fov + 6, 30, 82);
        cockpitCamera.quaternion.setFromEuler(new THREE.Euler(-input.lookY, -input.lookX, 0, 'YXZ'));
        let a = (flight.ab * 0.5 + smooth(6, 14, Math.abs(flight.g))) * 0.0011;
        cockpitCamera.position.set(-flight.cr * 0.012 + rand(-a, a), -clamp(flight.g, -4, 12) * 0.0018 + rand(-a, a), flight.ab * 0.012);
        cockpitCamera.updateProjectionMatrix();
        cockpitCamera.updateMatrixWorld();
        let o = (m) => [(m.x * 0.5 + 0.5) * viewW, (-m.y * 0.5 + 0.5) * viewH];
        let l = cockpit.glassAt.map((m) => o(tmpV.copy(m).project(cockpitCamera)));
        let c = cockpit.brow ? o(tmpV.copy(cockpit.brow).project(cockpitCamera))[1] : 1000000000;
        now.glassEdge = [
          Math.min(l[0][0], l[1][0]),
          Math.min(l[0][1], l[1][1]),
          Math.max(l[0][0], l[1][0]),
          Math.min(c, Math.max(l[0][1], l[1][1])),
        ];
        now.glass = cockpit.glassAt.flatMap((m) => o(tmpV.copy(m).add(cockpitCamera.position).project(cockpitCamera)));
        {
          let [m, x, y, f] = now.glass;
          let b = viewW / 2;
          let v = Math.min(Math.abs(m - b), Math.abs(y - b)) - 4;
          now.glass = [b - v, f, b + v, x];
        }
        cockpit.bubble.material.uniforms.uJ.value.setFromMatrix4(tmpM.makeRotationFromQuaternion(flight.q));
        cockpit.hemi.color.copy(skyLight.color).multiplyScalar(1.45).lerp(cockpitSky, 0.35);
        cockpit.sun.color.copy(sunLight.color);
        cockpit.sun.position.copy(shared.uSun.value).applyQuaternion(tmpQ.copy(flight.q).invert()).multiplyScalar(5);
        let h = cockpitCamera.projectionMatrix.elements;
        for (let m = 0; m < 16; m += 4) {
          h[m + 2] = 0.03 * h[m + 2] - 0.97 * h[m + 3];
        }
        let d = cockpit.sun.shadow;
        if (lastSun.angleTo(cockpit.sun.position) > 0.006 && (shadowTurn ^= 1)) {
          d.needsUpdate = true;
          lastSun.copy(cockpit.sun.position);
        }
        cockpitCamera.layers.set(0);
        keepLayers = true;
        renderer.render(cockpit.sc, cockpitCamera);
        renderer.render(scene, camera);
        keepLayers = false;
        let u = renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate = false;
        cockpitCamera.layers.set(1);
        renderer.render(cockpit.sc, cockpitCamera);
        renderer.shadowMap.autoUpdate = u;
      }
      let n = shared.uRain.value;
      let r = e && (n > 0 || wetCanopy.wet);
      if (r) {
        cockpitCamera.layers.set(0);
        wetCanopy.size(screen3d.w, screen3d.h, level.wet);
        wetCanopy.update(s, flight, n, cockpitCamera.getWorldDirection(tmpV));
        wetCanopy.draw(cockpitCamera);
        i.wetUp.value.set(0, 1, 0).applyQuaternion(tmpQ.copy(camera.quaternion).invert());
        i.wetLo.value
          .copy(shared.uAmb.value)
          .multiplyScalar(0.1)
          .add(wetTmp.copy(shared.uHaze.value).multiplyScalar(0.12))
          .add(wetTmp.setRGB(0.15, 0.098, 0.052).multiplyScalar(shared.uNight.value));
      }
      screen3d.wet(r ? wetCanopy : null, cockpitCamera);
      screen3d.finish();
    }
    sounds.frame(flight, weapons, state === 'play' && !now.dead && s > 0, viewKind === 'cockpit' && !now.dead, s, now.warn, camera);
  }
  // A graphics level: what can change while flying does; the rest (FIXED) stays as the game opened with.
  function setLevel(l) {
    if (l.name === level.name) return;
    const stays = Object.fromEntries(FIXED.map((n) => [n, level[n]]));
    const skin = level.skin;
    Object.assign(level, l, stays);
    shadowSize();
    if (skin !== level.skin) jetModel.skin.bake(renderer, level.skin);
    shared.uDetK.value = level.det;
    groundShadows.set(!!level.shadow);
    for (const [, i] of land.cells) land.free.push(i);
    for (const i of land.free) {
      scene.remove(i);
      i.geometry.dispose();
    }
    land.cells.clear();
    land.free = [];
    land.tR.value = level.trees;
  }
  // A setting was changed (its name in settings.js).
  function changed(s) {
    if (s === 'time' || s === 'rain') {
      setSky(settings.time, rainNow());
      applySky();
      groundShadows.reset();
      sounds.rain = rainNow();
    } else if (s === 'sams') targets.sams = settings.sams;
    else if (s === 'nolimits') weapons.noLimits = settings.nolimits;
    else if (s === 'rainspeed') targets.setPace(+settings.rainspeed);
    else if (s === 'traffic') targets.setRoad(+settings.traffic);
    else if (s === 'balloons' || s === 'low' || s === 'rainbow')
      targets.setBalloons(+settings.balloons, +settings.low, +settings.rainbow, targets.home);
    weapons.t = null;
  }

  // ---------------------------------------------------------------- opening it
  const middle = MENU_AT[placeId];
  await land.load(loading, vec(middle[0], 700, middle[1]));
  const flight = new Flight(land);
  now.jet = flight;
  cockpits = [buildA10Cockpit, buildF22Cockpit, buildVectorCockpit].map((e) => e(level.msaa > 0));
  cockpit = cockpits[2];
  effects = new Effects(scene, land, level);
  rain = new Rain(scene, level.rain);
  wetCanopy = new WetCanopy(renderer, level.drops);
  sounds.rain = rainNow();
  targets = new Targets(scene, land, effects);
  const hud = new Hud(land);
  wingTrails = [new WingTrail(scene), new WingTrail(scene)];
  weapons = new Weapons({ scene, world: land, fx: effects, audio: sounds, targets, jet: flight, hud, onhurt: takeHit });
  weapons.noLimits = settings.nolimits;
  targets.sams = settings.sams;
  targets.onsam = (e) => weapons.sam(e);
  Object.assign(now, { weapons, targets, hud, fx: effects });
  setJet(jetId);
  weapons.onscar = () => groundShadows.reset();
  // (the photo hung in the Vector's cockpit: nothing waits for it)
  land
    .get('t/photo.webp')
    .then((e) => createImageBitmap(new Blob([e], { type: 'image/webp' })))
    .then((e) => cockpits[2].hang(e))
    .catch(() => {});
  targets.onkill = (e, i) => {
    if (e.civ) {
      let a = Math.min(score, e.pts);
      streak = 0;
      score -= a;
      hud.score(`${e.name} hit`, -e.pts);
      sounds.boom(e.p, 0.8);
      return;
    }
    kills++;
    streak++;
    let n = i !== 'gun' ? 0 : e.air ? 50 : 0;
    let r = e.pts + n + Math.min(5, streak - 1) * 10;
    score += r;
    hud.hit(true);
    hud.score(`${e.name} destroyed`, r);
    sounds.kill();
    sounds[e.air ? 'pop' : 'boom'](e.p, 0.8);
    if (mode === 'free' && score > best.free) {
      best.free = score;
      unsaved = true;
    }
  };
  shared.uDetK.value = level.det;
  groundShadows = new GroundShadows(renderer, land);
  groundShadows.set(!!level.shadow);
  applySky();
  targets.setPace(+settings.rainspeed);
  targets.setBalloons(+settings.balloons, +settings.low, +settings.rainbow);
  targets.setRoad(+settings.traffic);
  flight.p.set(middle[0], 700, middle[1]);
  fit();
  renderer.compile(scene, camera);

  return {
    begin,
    goOn,
    pack,
    toMenu,
    setJet,
    setPlace,
    setLevel,
    changed,
    act,
    keepBest,
    best,
    hud,
    weapons,
    flight,
    now,
    land,
    targets,
    get state() {
      return state;
    },
    get mode() {
      return mode;
    },
    get score() {
      return score;
    },
    get kills() {
      return kills;
    },
    get streak() {
      return streak;
    },
    get clock() {
      return clock;
    },
    get jet() {
      return jetId;
    },
    get place() {
      return placeId;
    },
    get view() {
      return viewKind;
    },
    draw(dt) {
      fit();
      step(dt);
    },
    // the flight display, on the kit's 2D canvas (in screen pixels: hud.js)
    display(ctx, dt, room) {
      if (state === 'play') hud.draw(now, dt, ctx, { ...room, score, kills, streak, clock: mode === 'blitz' ? clock : null });
    },
  };
}
