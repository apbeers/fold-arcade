// The Vector's cockpit.

import {
  BLACK_PAINT,
  LIGHT_PAINT,
  THROTTLES,
  addQuad,
  canopyGlass,
  canopyShine,
  cautionPanel,
  cockpitKit,
  cutCorners,
  ejectionSeat,
  frame,
  keyFrame,
  meshOf,
  padded,
  panelFont,
  placed,
  plate,
  rectShape,
  seatHandle,
  shapes,
  showArms,
  sideTubes,
  stickAndThrottle,
  textStyle,
  weaponKeys,
} from './cockpit-parts.js';
import { boxAt } from './jets.js';
import { hash } from './light.js';
import { DEG, MAP, clamp, mix, smooth, vec } from './maths.js';
import { GLASS_BLEND, makeSolid, merge, tint } from './mesh.js';
import { Hand, pilotBody } from './pilot.js';
import { KNOTS } from './places.js';
import { THREE } from './three.js';

export const VEC_GREY = 10265766;
export const VEC_LIGHT = 13028557;
export const VEC_DARK = 3817795;
export const VEC_KNOB = 11450040;
export const VEC_GREEN = '#52ff86';
export const VEC_CYAN = '#4fe3ea';
export const VEC_PALE = '#dff7e4';
export const VEC_YELLOW = '#ffe04d';
export const VEC_RED = '#ff5238';
export const VEC_LIME = '#9dff7a';
export function buildVectorCockpit(s = true) {
  let t = new THREE.Scene();
  let e = cockpitKit();
  let { g: i, solid: n, glow: r, ink: a, put: o, lit: l, canvas: c, screen: h, decal: d, at: u, toggle: m, led: x } = e;
  t.add(i);
  let y = shapes(e);
  let { add: f, tube: b, screw: v, guard: M, cap: g, painted: E } = y;
  let { cover: _, knob: T, key: S, gauge: w, lampStrip: p, needleM: C, mount: A } = stickAndThrottle(i, e, y);
  let N = placed(0, -0.326, -0.74, -0.16);
  let R = new THREE.Group();
  R.applyMatrix4(N);
  i.add(R);
  o(boxAt(1.5, 0.03, 2, 0, -0.9, 0.05), 790031);
  o(boxAt(1.5, 0.7, 0.03, 0, -0.8, -0.92), 658445);
  for (let $ of [1, -1]) {
    f(plate(rectShape(0.13, 0.1), 0.03, 0.006, 2830644, LIGHT_PAINT), placed(0.215 * $, -0.8, -0.78, -0.55));
    for (let ht = 0; ht < 5; ht++) {
      o(boxAt(0.115, 0.006, 0.004, 0, -0.036 + ht * 0.018, 0.031), 1382426, placed(0.215 * $, -0.8, -0.78, -0.55));
    }
    f(
      plate(rectShape(0.4, 0.52), 0.012, 0.003, 4936534, 8029577),
      new THREE.Matrix4().makeRotationY((Math.PI / 2) * $).setPosition(0.322 * $, -0.86, -0.6),
    );
    for (let ht = 0; ht < 3; ht++) {
      b(
        [vec(0.14 * $, -0.52 - ht * 0.03, -0.8), vec(0.23 * $, -0.5 - ht * 0.03, -0.83), vec(0.31 * $, -0.55 - ht * 0.03, -0.8)],
        0.005,
        [2304300, 3811866, 1382426][ht],
        8,
        30,
      );
    }
  }
  f(
    plate(
      [
        [-0.43, -0.135],
        [-0.43, -0.03],
        [-0.305, 0.126],
        [0.305, 0.126],
        [0.434, -0.034],
        [0.434, -0.135],
      ],
      0.016,
      0.002,
      1909284,
      3160123,
      -0.018,
    ),
    N,
  );
  for (let $ of [1, -1]) {
    f(
      plate(
        [
          [-0.112, 0.014],
          [-0.112, 0],
          [0.112, 0],
          [0.112, 0.014],
          [0.1, 0.022],
          [-0.1, 0.022],
        ],
        0.012,
        0.003,
        VEC_GREY,
        VEC_LIGHT,
      ),
      u(N, 0.202 * $, -0.152),
    );
    f(
      plate(
        $ > 0
          ? [
              [0.445, -0.32],
              [0.445, -0.13],
              [0.3, -0.13],
              [0.3, -0.32],
            ]
          : [
              [-0.3, -0.32],
              [-0.3, -0.13],
              [-0.445, -0.13],
              [-0.445, -0.32],
            ],
        0.016,
        0.003,
        VEC_GREY,
        VEC_LIGHT,
        -0.018,
      ),
      N,
    );
  }
  f(
    plate(
      [
        [0.124, -0.46],
        [0.124, -0.036],
        [-0.124, -0.036],
        [-0.124, -0.46],
      ],
      0.016,
      0.003,
      VEC_GREY,
      VEC_LIGHT,
      -0.012,
    ),
    N,
  );
  let L = [
    [-0.448, -0.158],
    [-0.468, -0.105],
    [-0.468, -0.018],
    [-0.32, 0.162],
    [0.32, 0.162],
    [0.472, -0.022],
    [0.472, -0.1],
    [0.44, -0.16],
  ];
  let P = [
    [-0.414, -0.15],
    [-0.424, -0.1],
    [-0.424, -0.034],
    [-0.298, 0.118],
    [0.298, 0.118],
    [0.428, -0.038],
    [0.428, -0.098],
    [0.402, -0.15],
  ];
  let F = 0.088;
  {
    let $ = [];
    let ht = [];
    let Kt = new THREE.Color(1382426);
    let Zt = new THREE.Color(1053460);
    let le = new THREE.Color(3818310);
    let ee = (xe, Ae) => {
      let ke = vec(xe[0], xe[1], Ae).applyMatrix4(N);
      return [ke.x, ke.y, ke.z];
    };
    let He = (xe, Ae) => {
      let ke = vec(xe[0] * 1.012, xe[1] + 0.004, -0.03).applyMatrix4(N);
      return [ke.x * mix(1, 0.3, Ae), mix(ke.y, -0.4 + (ke.y + 0.2) * 0.35, Ae ** 1.4), mix(ke.z, -1.65, Ae)];
    };
    for (let xe = 0; xe < L.length - 1; xe++) {
      let Ae = L[xe];
      let ke = L[xe + 1];
      addQuad($, ht, ee(Ae, F), ee(ke, F), ee(P[xe + 1], 0), ee(P[xe], 0), Kt);
      let ri = (wi) => [wi[0] * 1.012, wi[1] + 0.004];
      addQuad($, ht, ee(ke, F), ee(Ae, F), ee(ri(Ae), F - 0.006), ee(ri(ke), F - 0.006), le);
      addQuad($, ht, ee(ri(ke), F - 0.006), ee(ri(Ae), F - 0.006), He(Ae, 0), He(ke, 0), Zt);
      for (let wi = 0; wi < 8; wi++) {
        addQuad($, ht, He(ke, wi / 8), He(Ae, wi / 8), He(Ae, (wi + 1) / 8), He(ke, (wi + 1) / 8), Zt);
      }
    }
    f(meshOf($, ht));
    let ge = L.map((xe) => vec(xe[0], xe[1], F - 0.001).applyMatrix4(N));
    let ie = ge.flatMap((xe, Ae) =>
      Ae === ge.length - 1
        ? [xe]
        : Array.from(
            {
              length: 10,
            },
            (ke, ri) => xe.clone().lerp(ge[Ae + 1], ri / 10),
          ),
    );
    b(ie, 0.0062, 1185046, 8, 200);
    b(
      ie.map((xe) => xe.clone().add(vec(0, 0.0035, 0.0045))),
      0.0012,
      7371647,
      5,
      200,
    );
  }
  let I = ($, ht = 0.5, Kt = 0.45) => {
    let Zt = vec(L[$][0], L[$][1], F);
    let le = vec(L[$ + 1][0], L[$ + 1][1], F);
    let ee = vec(P[$][0], P[$][1], 0);
    let He = vec(P[$ + 1][0], P[$ + 1][1], 0);
    let ge = le.clone().sub(Zt).normalize();
    let ie = Zt.clone().lerp(le, ht).lerp(ee.clone().lerp(He, ht), Kt);
    let xe = Zt.clone().lerp(le, ht).sub(ee.clone().lerp(He, ht)).normalize();
    let Ae = vec(0, 0, 0).crossVectors(ge, xe).normalize();
    if (Ae.z < 0) {
      Ae.negate();
    }
    xe.crossVectors(Ae, ge).normalize();
    return N.clone().multiply(new THREE.Matrix4().makeBasis(ge, xe, Ae).setPosition(ie));
  };
  let V = p(I(2, 0.5, 0.46), 0.19, 0.036, 760);
  let O = p(I(4, 0.52, 0.46), 0.19, 0.04, 760);
  let z = 0.06;
  let q = u(N, 0, z, 0.08);
  let X = [-0.084, -0.0475, -0.011, 0.035];
  let et = [0.0385, 0.0025, -0.0335];
  f(
    plate(
      [
        [0.136, -0.094],
        [0.136, 0.086],
        [0.122, 0.098],
        [-0.122, 0.098],
        [-0.136, 0.086],
        [-0.136, -0.094],
      ],
      0.098,
      0.004,
      1316890,
      4871256,
      -0.018,
    ),
    u(N, 0, z),
  );
  f(
    plate(
      [
        [0.104, 0],
        [0.078, 0.04],
        [-0.078, 0.04],
        [-0.104, 0],
      ],
      0.13,
      0.006,
      1053460,
      3489345,
    ),
    u(N, 0, z + 0.096, -0.075),
  );
  for (let $ of [-0.128, 0.128]) {
    for (let ht of [-0.086, 0.088]) {
      v(q, $, ht);
    }
  }
  let it = ['COM 1', 'COM 2', 'IFF', 'LIST', 'A-A', 'A-G'];
  it.forEach(($, ht) => {
    let Kt = -0.0945 + ht * 0.0378;
    o(new THREE.CylinderGeometry(0.0148, 0.0156, 0.003, 30).rotateX(Math.PI / 2), 12897228, u(q, Kt, 0.0735, 0.0015));
    o(new THREE.CylinderGeometry(0.0112, 0.0124, 0.0085, 30).rotateX(Math.PI / 2), 1777441, u(q, Kt, 0.0735, 0.0045));
  });
  let bt = [
    ['T-ILS', '1'],
    ['ALOW', '2'],
    ['', '3'],
    ['RCL', ''],
    ['STPT', '4'],
    ['CRUS', '5'],
    ['TIME', '6'],
    ['ENTR', ''],
    ['MARK', '7'],
    ['FIX', '8'],
    ['A-CAL', '9'],
    ['M-SEL', '0'],
  ];
  let It = {};
  let k = {};
  let U = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.55,
    metalness: 0.06,
  });
  bt.forEach(([$, ht], Kt) => {
    let Zt = X[Kt % 4];
    let le = et[(Kt / 4) | 0];
    let ee = 0.0268;
    if ('12456'.includes(ht) && ht) {
      f(plate(rectShape(ee + 0.004, ee + 0.004), 0.0018, 0.0006, 329223, 2106922), u(q, Zt, le));
      let He = new THREE.Mesh(plate(rectShape(ee, ee), 0.008, 0.0018, VEC_KNOB, 14673382), U);
      let ge = new THREE.Group();
      He.castShadow = He.receiveShadow = true;
      ge.add(He);
      ge.applyMatrix4(u(q, Zt, le, 0.001));
      i.add(ge);
      k[ht] = He;
      It[ht] = vec(Zt, le, 0.0098).applyMatrix4(q);
    } else {
      S(q, Zt, le, ee);
    }
  });
  let Y = ($) => (ht, Kt, Zt) => {
    let le = Kt / 0.156;
    let ee = (ge) => (ge + 0.0245 + 0.078) * le;
    let He = (ge) => (0.052 - (ge - 0.0025)) * le;
    ht.fillStyle = $;
    ht.textAlign = 'center';
    ht.textBaseline = 'middle';
    bt.forEach(([ge, ie], xe) => {
      let Ae = ee(X[xe % 4]);
      let ke = He(et[(xe / 4) | 0]);
      ht.font = panelFont(ie ? 34 : 44);
      if (ge) {
        ht.fillText(ge, Ae, ke - (ie ? 36 : 0));
      }
      if (ie) {
        ht.font = panelFont(76);
        ht.fillText(ie, Ae, ke + (ge ? 20 : 0));
      }
    });
  };
  d(0.156, 0.104, u(q, -0.0245, 0.0025, 0.0092), 768, Y('#111516'), 0.95);
  let j = c(0.156, 0.104, 768);
  j.g.fillStyle = '#000';
  j.g.fillRect(0, 0, j.c.width, j.c.height);
  Y('#8dffb4')(j.g, j.c.width, j.c.height);
  let D = new THREE.MeshBasicMaterial({
    map: j.t,
    transparent: true,
    depthWrite: false,
    ...GLASS_BLEND,
  });
  let G = new THREE.Mesh(new THREE.PlaneGeometry(0.156, 0.104), D);
  G.applyMatrix4(u(q, -0.0245, 0.0025, 0.0094));
  G.visible = false;
  i.add(G);
  E(
    0.262,
    0.186,
    u(q, 0, 0.001, 0.0006),
    1024,
    [
      ...['SYM', 'BRT'].map(($, ht) => [$, -0.1045, 0.0665 - ht * 0.099 - 0.022, 4.4]),
      ['CONT', 0.105, -0.054, 4.4],
      ['DEPR', 0.104, 0.044, 4.4],
      ['NEXT', -0.06, -0.061, 4.2],
      ['PREV', -0.06, -0.08, 4.2],
      ['RTN', -0.048, -0.0705, 4.2],
      ['SEQ', -0.009, -0.0705, 4.2],
      ['DRIFT C/O', 0.023, -0.0555, 4.2],
      ['WARN RESET', 0.025, -0.0865, 4.2],
      ['NORM', 0.0455, -0.0705, 4],
      ['GAIN', 0.085, -0.036, 4],
      ['AUTO', 0.103, -0.0535, 4],
      ['WX', 0.066, 0.032, 4.2],
      ['FLIR', 0.064, -0.009, 4.4],
    ],
    [
      [
        [0.0585, 0.05],
        [0.0585, -0.082],
      ],
    ],
    [
      [-0.0245, 0.0025, 0.15, 0.1],
      [0, 0.0735, 0.23, 0.03],
    ],
    0.95,
  );
  d(
    0.232,
    0.03,
    u(q, 0, 0.0735, 0.0092),
    1024,
    ($, ht, Kt) => {
      $.fillStyle = '#eef4ee';
      $.textAlign = 'center';
      $.textBaseline = 'middle';
      $.font = panelFont(36);
      it.forEach((Zt, le) => {
        let ee = ht / 2 + ((-0.0945 + le * 0.0378) / 0.232) * ht;
        let He = Zt.split(' ');
        if (He.length > 1) {
          $.fillText(He[0], ee, Kt / 2 - 15);
          $.fillText(He[1], ee, Kt / 2 + 18);
        } else {
          $.fillText(Zt, ee, Kt / 2 + 1);
        }
      });
    },
    0.95,
  );
  for (let $ of [1, -1]) {
    for (let ht of [0.0445, -0.0545]) {
      let Kt = [];
      let Zt = [];
      let ee = new THREE.Color(13225936);
      let He = new THREE.Color(9279385);
      for (let ge = 0; ge < 26; ge++) {
        let ie = (ge / 26 - 0.5) * 2.6;
        let xe = ((ge + 1) / 26 - 0.5) * 2.6;
        let Ae = 0.0315;
        let ke = (Ce) => Math.cos(Ce) * Ae - Ae * 0.55;
        let ri = (Ce) => Math.sin(Ce) * Ae;
        let wi = ge & 1 ? 0 : 0.0011;
        addQuad(
          Kt,
          Zt,
          [-0.0075, ri(ie), ke(ie) + wi],
          [0.0075, ri(ie), ke(ie) + wi],
          [0.0075, ri(xe), ke(xe) + wi],
          [-0.0075, ri(xe), ke(xe) + wi],
          ge & 1 ? He : ee,
        );
      }
      f(plate(rectShape(0.019, 0.064), 0.002, 0.0008, 329223, 2106922), u(q, 0.1215 * $, ht));
      f(meshOf(Kt, Zt), u(q, 0.1215 * $, ht));
    }
  }
  o(new THREE.CylinderGeometry(0.0088, 0.0094, 0.008, 26).rotateX(Math.PI / 2), VEC_KNOB, u(q, 0.0855, 0.0315, 0.004));
  S(q, 0.0855, -0.01, 0.0165, 0.036);
  S(q, -0.081, -0.0705, 0.0175, 0.034);
  m(q, 0.0855, -0.0555, true);
  m(q, 0.023, -0.072, false);
  m(q, -0.029, -0.0705, true);
  for (let [$, ht, Kt] of [
    [0.0855, 0.001, 0],
    [0.0855, -0.021, Math.PI],
    [-0.081, -0.0615, 0],
    [-0.081, -0.0795, Math.PI],
  ]) {
    o(
      new THREE.CylinderGeometry(0.0042, 0.0042, 0.0008, 3).rotateX(Math.PI / 2),
      1382426,
      u(q, $, ht, 0.0086).multiply(placed(0, 0, 0, 0, Kt)),
    );
  }
  {
    let $ = [];
    let ht = [];
    let Kt = new THREE.Color(8226441);
    let Zt = new THREE.Color(790031);
    let le = (ee, He, ge) => {
      let ie = vec(ee, He, ge).applyMatrix4(N);
      return [ie.x, ie.y, ie.z];
    };
    for (let ee of [1, -1]) {
      addQuad(
        $,
        ht,
        le(0.136 * ee, -0.034, 0.078),
        le(0.127 * ee, -0.3, 0.012),
        le(0.127 * ee, -0.3, -0.02),
        le(0.136 * ee, -0.034, -0.02),
        Kt,
      );
      addQuad(
        $,
        ht,
        le(0.131 * ee, -0.034, 0.078),
        le(0.122 * ee, -0.3, 0.012),
        le(0.122 * ee, -0.3, -0.01),
        le(0.131 * ee, -0.034, -0.01),
        Zt,
      );
      addQuad(
        $,
        ht,
        le(0.136 * ee, -0.034, 0.078),
        le(0.131 * ee, -0.034, 0.078),
        le(0.122 * ee, -0.3, 0.012),
        le(0.127 * ee, -0.3, 0.012),
        new THREE.Color(VEC_LIGHT),
      );
    }
    addQuad($, ht, le(-0.131, -0.034, 0.078), le(0.131, -0.034, 0.078), le(0.131, -0.034, 0), le(-0.131, -0.034, 0), Zt);
    f(meshOf($, ht));
  }
  for (let $ of [1, -1]) {
    f(plate(cutCorners(0.1065, 0.102, 0.006), 0.005, 0.0016, VEC_DARK, 7239802), u(N, 0.056 * $, -0.122, 0.003));
    for (let ht of [1, -1]) {
      for (let Kt of [1, -1]) {
        v(u(N, 0, 0, 0.008), 0.056 * $ + ht * 0.0465, -0.122 + Kt * 0.044, 0.0028);
      }
    }
  }
  let Q = u(N, 0, 0, 0.008);
  let K = w(Q, -0.056, -0.1205, 0.041, {
    max: 900,
    step: 100,
    minor: 4,
    div: 100,
    t1: 'KNOTS x100',
    t2: 'AIRSPEED',
  });
  let ot = w(Q, 0.056, -0.1205, 0.041, {
    max: 10,
    step: 1,
    minor: 5,
    a0: -90,
    sweep: 360,
    t1: '',
    t2: '100 M',
  });
  T(Q, 0.0985, -0.164, 0.0055, 0.4, 0.01, true);
  T(Q, -0.0135, -0.164, 0.0055, 1.4, 0.01, true);
  let rt = h(0.036, 0.0135, 0.053, -0.113, 0.0186, 160, R);
  f(plate(rectShape(0.222, 0.11), 0.005, 0.0016, VEC_DARK, 7239802), u(N, 0, -0.23, 0.003));
  let Z = h(0.216, 0.104, 0, -0.23, 0.0084, 720, R);
  _(new THREE.PlaneGeometry(0.216, 0.104), u(N, 0, -0.23, 0.01));
  T(u(N, 0, 0, 0.008), 0.044, -0.274, 0.006, 0.9, 0.012, true);
  f(plate(rectShape(0.112, 0.11), 0.005, 0.0016, VEC_DARK, 7239802), u(N, 0, -0.344, 0.003));
  let xt = h(0.1, 0.1, 0, -0.344, 0.0084, 256, R);
  _(new THREE.PlaneGeometry(0.1, 0.1), u(N, 0, -0.344, 0.01));
  f(plate(rectShape(0.05, 0.11), 0.004, 0.0012, 2962230, 5858410), u(N, -0.0855, -0.344, 0.003));
  f(plate(rectShape(0.05, 0.11), 0.004, 0.0012, 1514269, 5858410), u(N, 0.0855, -0.344, 0.003));
  T(u(N, 0, 0, 0.007), 0.0855, -0.356, 0.0145, 2.2, 0.022);
  l(new THREE.SphereGeometry(0.0045, 12, 8), 9306048, u(N, 0.0855, -0.306, 0.009), 1.6);
  E(0.05, 0.11, u(N, 0.0855, -0.344, 0.0074), 256, [
    ['FUEL QTY', 0, 0.008, 5],
    ['NORM', -0.012, -0.036, 4.4],
    ['TEST', 0.014, -0.036, 4.4],
  ]);
  let Rt = ($) => {
    let ht = 0.205 * $;
    let Kt = -0.05;
    let Zt = 0.118;
    let le = u(N, ht, Kt);
    f(frame(cutCorners(Zt + 0.046, Zt + 0.05, 0.01), cutCorners(Zt, Zt, 0.002), 0.02, 0.0026, 0.008, 1514269, 5265757), le);
    let ee = u(N, ht, Kt, 0.02);
    for (let ge = 0; ge < 5; ge++) {
      let ie = (ge - 2) * 0.0212;
      let xe = Zt / 2 + 0.0125;
      for (let [Ae, ke] of [
        [ie, xe + 0.001],
        [ie, -xe - 0.001],
        [xe, ie],
        [-xe, ie],
      ]) {
        f(plate(rectShape(0.0118, 0.0118), 0.0055, 0.0016, 12173763, 15133675), u(ee, Ae, ke));
        o(boxAt(0.0062, 0.0062, 0.0004, Ae, ke, 0.0056), 4937048, ee);
      }
    }
    for (let ge of [1, -1]) {
      for (let ie of [1, -1]) {
        f(plate(rectShape(0.01, 0.0155), 0.006, 0.0018, 9082007, 13884122), u(ee, ge * (Zt / 2 + 0.0125), ie * (Zt / 2 + 0.0105)));
      }
    }
    let He = h(Zt, Zt, ht, Kt, 0.0142, 512, R);
    _(new THREE.PlaneGeometry(Zt, Zt), u(N, ht, Kt, 0.015));
    return He;
  };
  let vt = Rt(-1);
  let Ft = Rt(1);
  E(0.42, 0.02, u(N, 0, -0.1335, 0.0008), 1024, [], []);
  f(plate(cutCorners(0.152, 0.086, 0.005), 0.01, 0.002, BLACK_PAINT, 4410705), u(N, -0.216, 0.08));
  let zt = h(0.144, 0.078, -0.216, 0.08, 0.0106, 640, R);
  o(new THREE.TorusGeometry(0.037, 0.0016, 6, 44), 4015947, u(N, -0.182, 0.08, 0.0112));
  _(new THREE.CircleGeometry(0.037, 32), u(N, -0.182, 0.08, 0.0125));
  f(plate(cutCorners(0.15, 0.064, 0.005), 0.012, 0.002, BLACK_PAINT, 4410705), u(N, 0.216, 0.092));
  let qt = h(0.136, 0.05, 0.216, 0.092, 0.0126, 640, R);
  _(new THREE.PlaneGeometry(0.136, 0.05), u(N, 0.216, 0.092, 0.0134));
  f(plate(cutCorners(0.128, 0.024, 0.003), 0.008, 0.0014, 1382426, 4015947), u(N, 0.208, 0.0465));
  E(0.128, 0.024, u(N, 0.208, 0.0465, 0.0086), 512, [
    ['FUEL FLOW', -0.04, 0.0055, 5],
    ['PPH', 0.046, -0.0045, 5],
  ]);
  let we = h(0.05, 0.0135, 0.009 + 0.2, 0.046, 0.0092, 200, R);
  for (let $ of [0.15, 0.266]) {
    T(u(N, 0, 0, 0.008), $, 0.0465, 0.0055, $ * 9, 0.01, true);
  }
  let Ye = -0.366;
  f(
    plate(
      [
        [-0.326, -0.3],
        [-0.326, 0.01],
        [-0.35, 0.036],
        [-0.414, -0.036],
        [-0.414, -0.3],
      ],
      0.01,
      0.002,
      1514269,
      5858410,
    ),
    N,
  );
  f(
    plate(
      [
        [-0.313, -0.3],
        [-0.313, -0.11],
        [-0.325, -0.11],
        [-0.325, -0.3],
      ],
      0.014,
      0.002,
      VEC_GREY,
      VEC_LIGHT,
    ),
    N,
  );
  let oe = u(N, 0, 0, 0.01);
  m(oe, -0.352, -0.004, true);
  x(oe, -0.348, -0.034, 8257472, 1.9, 0.0044);
  o(new THREE.CylinderGeometry(0.0088, 0.0098, 0.009, 24).rotateX(Math.PI / 2), 11741210, u(oe, -0.35, -0.062, 0.0045));
  m(oe, -0.392, -0.046, true);
  m(oe, -0.366, -0.098, true);
  M(oe, -0.392, -0.098);
  g(oe, -0.36, -0.137, 0.026, 0.02, 10354554, 1.3);
  m(oe, -0.39, -0.176, false);
  m(oe, -0.35, -0.176, true);
  m(oe, -0.39, -0.226, true);
  T(oe, -0.35, -0.226, 0.0105, 0.7);
  E(
    0.09,
    0.33,
    u(oe, -0.37, -0.135, 0.0006),
    384,
    [
      ['RF SW', -0.004 + 0.022, 0.152, 5],
      ['ECM', 0.022, 0.115, 5],
      ['ALT REL', 0.019, 0.088, 5],
      ['LASER', -0.022, 0.113, 5],
      ['MASTER ARM', 0.004, 0.057, 5.4],
      ['SIM', -0.022, 0.012, 4.6],
      ['ADV MODE', 0.01, 0.016, 5],
      ['ROLL', -0.02, -0.02, 4.6],
      ['PITCH', 0.02, -0.02, 4.6],
      ['A/P', -0.02, -0.07, 4.6],
      ['HUD', 0.02, -0.07, 4.6],
    ],
    [
      [
        [-0.038, -0.024],
        [0.04, -0.024],
      ],
    ],
  );
  f(
    plate(
      [
        [0.302, -0.3],
        [0.302, 0.03],
        [0.33, 0.04],
        [0.352, 0.034],
        [0.392, -0.06],
        [0.424, -0.17],
        [0.424, -0.3],
      ]
        .reverse()
        .map(($) => $)
        .reverse(),
      0.01,
      0.0025,
      VEC_GREY,
      VEC_LIGHT,
    ),
    N,
  );
  let Ht = u(N, 0, 0, 0.01);
  let he = w(Ht, 0.329, 0.008, 0.018, {
    max: 100,
    step: 25,
    minor: 2,
    t1: 'OIL',
    a0: -210,
    sweep: 240,
  });
  let Ue = w(Ht, 0.333, -0.044, 0.0235, {
    max: 100,
    step: 20,
    t1: 'NOZ',
    t2: '% OPEN',
    a0: -210,
    sweep: 240,
  });
  let Oi = w(Ht, 0.34, -0.107, 0.029, {
    max: 110,
    step: 10,
    t1: 'RPM',
    t2: '%',
    a0: -225,
    sweep: 280,
    red: [104, 110],
  });
  let te = w(Ht, 0.353, -0.18, 0.031, {
    max: 12,
    step: 1,
    t1: 'FTIT',
    t2: '\xB0C x100',
    a0: -225,
    sweep: 280,
    red: [10, 12],
  });
  for (let [$, ht] of [
    [0.31, 0.024],
    [0.309, -0.285],
    [0.415, -0.285],
    [0.396, -0.11],
  ]) {
    v(Ht, $, ht);
  }
  let Qe = weaponKeys(R, 0.092, 0.1085, 0.399, -0.052, 0.04, -0.07);
  let Fe = placed(-0.56, -0.48, -0.56, -Math.PI / 2 + 0.2);
  let Si = placed(0.56, -0.48, -0.56, -Math.PI / 2 + 0.2);
  for (let $ of [Fe, Si]) {
    f(plate(cutCorners(0.29, 0.29, 0.01), 0.016, 0.003, VEC_GREY, VEC_LIGHT, -0.016), $);
  }
  f(plate(cutCorners(0.2, 0.128, 0.006), 0.008, 0.002, 1382683, 5858410), u(Fe, 0.03, 0.066));
  f(plate(cutCorners(0.2, 0.118, 0.006), 0.008, 0.002, 1382683, 5858410), u(Fe, 0.03, -0.066));
  let Di = u(Fe, 0.03, 0.066, 0.008);
  let tt = u(Fe, 0.03, -0.066, 0.008);
  let Ii = [
    [0, 0.036],
    [-0.018, 0.012],
    [0.018, 0.012],
  ].map(([$, ht]) => {
    let Kt = new THREE.MeshBasicMaterial({
      color: 793106,
    });
    let Zt = new THREE.Mesh(new THREE.SphereGeometry(0.0052, 14, 10), Kt);
    Zt.position.copy(vec($, ht, 0.002).applyMatrix4(Di));
    i.add(Zt);
    return Kt;
  });
  f(plate(cutCorners(0.042, 0.042, 0.01), 0.005, 0.0016, 14212056, 15790832), u(Di, -0.068, 0.018));
  for (let $ = 0; $ < 6; $++) {
    o(boxAt(0.0045, 0.04, 0.0006, -0.0175 + $ * 0.007, 0, 0.0054), 1316890, u(Di, -0.068, 0.018).multiply(placed(0, 0, 0, 0, ($ & 1, 0))));
  }
  o(new THREE.CylinderGeometry(0.011, 0.012, 0.012, 24).rotateX(Math.PI / 2), 12173248, u(Di, -0.068, 0.018, 0.008));
  m(Di, -0.068, -0.04, true);
  m(Di, 0.012, -0.042, true);
  m(Di, -0.02, -0.042, false);
  let li = new THREE.Group();
  let Ri = vec(0.07, -0.01, 0.01).applyMatrix4(Di);
  li.position.copy(Ri);
  i.add(li);
  let Qn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0165, 0.0165, 0.017, 26).rotateZ(Math.PI / 2).translate(0, 0.072, 0.012),
    new THREE.MeshBasicMaterial({
      color: 3346440,
    }),
  );
  li.add(
    new THREE.Mesh(
      merge([
        tint(new THREE.CylinderGeometry(0.0052, 0.0065, 0.07, 12).translate(0, 0.036, 0.006), 9279387),
        tint(boxAt(0.03, 0.012, 0.02, 0, 0.006, 0), 1382426),
      ]),
      U,
    ),
    Qn,
  );
  E(
    0.196,
    0.124,
    Di.clone().multiply(placed(0, 0, 0.0006)),
    1024,
    [
      ['EMER STORES', -0.068, 0.05, 4.8],
      ['JETTISON', -0.068, 0.0425, 4.8],
      ['WHEELS', 0, -0.0005, 4.6],
      ['GND JETT', -0.068, -0.057, 4.4],
      ['HOOK', -0.02, -0.059, 4.4],
      ['BRAKES', 0.012, -0.059, 4.4],
      ['UP', 0.092, 0.034, 4.8],
      ['DN', 0.092, -0.024, 4.8],
      ['LG HANDLE', 0.066, -0.056, 4.4],
    ],
    [
      [
        [0, 0.052],
        [-0.005, 0.04],
        [-0.007, 0.024],
        [-0.03, 0.008],
        [-0.03, 0],
        [-0.008, 0.004],
        [-0.007, -0.012],
        [-0.015, -0.02],
        [0, -0.018],
        [0.015, -0.02],
        [0.007, -0.012],
        [0.008, 0.004],
        [0.03, 0],
        [0.03, 0.008],
        [0.007, 0.024],
        [0.005, 0.04],
        [0, 0.052],
      ],
    ],
    [[-0.068, 0.01, 0.042, 0.042]],
  );
  for (let $ = 0; $ < 5; $++) {
    m(tt, -0.076 + $ * 0.034, 0.026, $ % 3 !== 1);
  }
  for (let $ = 0; $ < 4; $++) {
    T(tt, -0.072 + $ * 0.04, -0.022, 0.011, $ * 1.7);
  }
  for (let $ = 0; $ < 5; $++) {
    x(tt, -0.076 + $ * 0.034, 0.048, [10354554, 10354554, 16757575, 10354554, 16734780][$], 1.6, 0.0034);
  }
  E(
    0.196,
    0.114,
    tt.clone().multiply(placed(0, 0, 0.0006)),
    1024,
    [
      ...['RWR', 'JMR', 'MWS', 'JETT', 'CHAFF'].map(($, ht) => [$, -0.076 + ht * 0.034, 0.0095, 4.8]),
      ...['PRGM', 'MODE', 'FLARE', 'BIT'].map(($, ht) => [$, -0.072 + ht * 0.04, -0.044, 4.8]),
    ],
    [],
    Array.from(
      {
        length: 4,
      },
      ($, ht) => [-0.072 + ht * 0.04, -0.03, 0.03, 0.03],
    ),
  );
  let In = w(Si, -0.03, 0.09, 0.033, {
    max: 12,
    step: 2,
    minor: 4,
    t1: 'FUEL',
    t2: 'LBS x1000',
  });
  let tr = w(Si, 0.062, 0.098, 0.023, {
    max: 4,
    step: 1,
    t1: 'HYD A',
    a0: -180,
    sweep: 270,
  });
  let Zi = w(Si, 0.118, 0.098, 0.023, {
    max: 4,
    step: 1,
    t1: 'HYD B',
    a0: -180,
    sweep: 270,
  });
  let jr = w(Si, 0.062, 0.04, 0.023, {
    max: 5,
    step: 1,
    t1: 'OXY',
    t2: 'LITERS',
  });
  let cr = w(Si, 0.118, 0.04, 0.023, {
    max: 50,
    step: 10,
    t1: 'CABIN',
    t2: 'x1000',
  });
  let nt = w(Si, 0.092, -0.03, 0.029, {
    max: 12,
    step: 3,
    minor: 3,
    a0: -90,
    sweep: 360,
    t1: '',
    white: true,
  });
  f(plate(cutCorners(0.12, 0.118, 0.005), 0.008, 0.002, BLACK_PAINT, 5858410), u(Si, -0.052, -0.04));
  let Ct = p(u(Si, -0.052, -0.04, 0.004), 0.106, 0.104, 460);
  m(Si, 0.045, -0.095, true);
  m(Si, 0.08, -0.095, true);
  M(Si, 0.118, -0.095);
  let Yt = [
    ['STROBE', 'WING', 'FORM', 'AAR', 'NAV', 'ANTI', 'MASTER', 'FLASH', 'TAXI', 'BRT', 'FUS', 'TAIL'],
    ['UHF', 'VHF', 'ILS', 'TCN', 'MSL', 'TF', 'GUARD', 'SQL', 'CIPHER', 'ZERO', 'M4', 'IFF'],
    ['LEF', 'ALT FLAP', 'TRIM', 'A/P', 'RESET', 'BIT', 'ROLL', 'PITCH', 'YAW', 'MAN', 'STBY', 'FLCS'],
    ['LEFT HDPT', 'RT HDPT', 'FCR', 'RALT', 'HUD', 'VV/VAH', 'ATT', 'CAS', 'DED', 'DEPR', 'NIGHT', 'TEST'],
    ['TEMP', 'AIR', 'DEFOG', 'MMC', 'ST STA', 'MFD', 'UFC', 'GPS', 'DL', 'EGI', 'INS', 'NAV'],
    ['PRI', 'SEC', 'FLOOD', 'CONSL', 'INST', 'OXY', 'DIL', 'EMER', 'FLOW', 'MAL', 'IND', 'VOICE'],
  ];
  let Te = [
    ['TEST', 'EXT LIGHTING', 'AUDIO', 'ELEC'],
    ['SNSR PWR', 'INT LIGHT', 'AIR COND', 'AVIONICS'],
  ];
  for (let $ of [1, -1]) {
    sideTubes($, y);
    o(boxAt(0.27, 0.3, 1.3, 0.575 * $, -0.672, 0.06), 7765890);
    f(plate(rectShape(0.3, 1.2), 0.012, 0.003, VEC_GREY, VEC_LIGHT, -0.012), placed(0.575 * $, -0.506, 0.18, -Math.PI / 2));
    let ht = new THREE.Matrix4().makeRotationY((-Math.PI / 2) * $).setPosition(0.704 * $, -0.385, 0.02);
    f(plate(cutCorners(0.62, 0.15, 0.008), 0.005, 0.0016, 5857893, 9279386), ht);
    let Kt = u(ht, 0, 0, 0.005);
    let Zt = [];
    for (let ie = 0; ie < 12; ie++) {
      for (let xe = 0; xe < 2; xe++) {
        let Ae = -0.27 + ie * 0.049;
        let ke = 0.03 - xe * 0.052;
        let ri = hash(ie * 5 + $, xe * 3 + 4);
        if (ri < 0.72) {
          o(new THREE.CylinderGeometry(0.0085, 0.0085, 0.004, 14).rotateX(Math.PI / 2), 790031, u(Kt, Ae, ke, 0.002));
          o(new THREE.CylinderGeometry(0.0052, 0.0052, 0.013, 12).rotateX(Math.PI / 2), 1777441, u(Kt, Ae, ke, 0.008));
        } else {
          m(Kt, Ae, ke, ri < 0.86);
        }
        Zt.push([Yt[(xe + ($ > 0 ? 3 : 0)) % 6][ie], Ae, ke - 0.019, 4]);
      }
    }
    E(0.61, 0.145, u(Kt, 0, 0, 0.0005), 1024, Zt);
    for (let ie = 0; ie < 2; ie++) {
      b(
        [
          vec((0.664 + ie * 0.01) * $, -0.3 - ie * 0.006, -0.62),
          vec((0.672 + ie * 0.008) * $, -0.318 - ie * 0.01, -0.3),
          vec((0.674 + ie * 0.006) * $, -0.306 - ie * 0.012, 0.3),
          vec((0.676 + ie * 0.004) * $, -0.316 - ie * 0.01, 0.7),
        ],
        0.005 - ie * 0.001,
        [1053460, 4858902][ie],
        8,
        80,
      );
    }
    let le = placed(0.575 * $, -0.506, 0, -Math.PI / 2);
    let ee = [];
    let He = [];
    let ge = [];
    for (let ie = 0; ie < 3; ie++) {
      let xe = 0.07 - ie * 0.238;
      f(plate(cutCorners(0.246, 0.23, 0.006), 0.008, 0.002, 1382683, 5858410), u(le, 0, xe));
      let Ae = u(le, 0, 0, 0.008);
      for (let ke of [-0.113, 0.113]) {
        for (let ri of [-0.105, 0.105]) {
          v(Ae, ke, xe + ri, 0.0046);
        }
      }
      He.push([
        [-0.106, xe + 0.092],
        [0.106, xe + 0.092],
      ]);
      ee.push([Te[$ < 0 ? 0 : 1][ie + (ie ? 1 : 0)] || 'TEST', 0, xe + 0.092, 6.4]);
      for (let ke = 0; ke < 5; ke++) {
        for (let ri = 0; ri < 4; ri++) {
          let wi = (ke - 2) * 0.043;
          let Ce = xe + 0.064 - ri * 0.046;
          let J = hash(ie * 7 + ke + $ * 3, ri * 5 + ie * 2 + 1);
          if (J < 0.3) {
            m(Ae, wi, Ce, J < 0.19);
          } else {
            if (J < 0.36) {
              M(Ae, wi, Ce - 0.004);
            } else {
              if (J < 0.8) {
                T(Ae, wi, Ce, J < 0.58 ? 0.0135 : 0.01, J * 14, 0.017);
                ge.push([wi, Ce, 0.03, 0.03]);
              } else {
                if (J < 0.9) {
                  g(Ae, wi, Ce, 0.026, 0.02, J < 0.84 ? 16734780 : 10354554, 1.2);
                  ge.push([wi, Ce, 0.026, 0.02]);
                } else {
                  x(Ae, wi, Ce, 10354554, 1.7, 0.0045);
                }
              }
            }
          }
          if (ke < 4 && ri < 3) {
            ee.push([Yt[(ie + ($ > 0 ? 3 : 0)) % 6][ke + ri * 4], wi, Ce - 0.0215, 4.2]);
          }
        }
      }
    }
    E(0.246, 0.71, u(le, 0, -0.168, 0.0086), 1024, ee, He, ge);
  }
  for (let $ = 0; $ < 9; $++) {
    o(boxAt(0.0125, 0.024, 0.018, 0.668, -0.215, 0.125 + $ * 0.0126), $ & 1 ? 1315338 : 14266908);
  }
  {
    let $ = placed(-0.69, -0.3, -0.4, 0, 0);
    o(boxAt(0.03, 0.05, 0.16, 0.006, 0, 0), 12173248, $);
    for (let ht = 0; ht < 6; ht++) {
      o(boxAt(0.004, 0.05, 0.014, 0.023, 0, -0.065 + ht * 0.026), ht & 1 ? 12173248 : 13673756, $);
    }
  }
  ejectionSeat(i, e, {
    fleece: true,
  });
  o(boxAt(1.36, 0.03, 0.55, 0, -0.3, 0.7), 2304299);
  f(plate(cutCorners(0.5, 0.22, 0.02), 0.05, 0.006, 3818310, 8029577), placed(0, -0.285, 0.74, -Math.PI / 2));
  for (let $ = 0; $ < 7; $++) {
    o(boxAt(0.42, 0.004, 0.01, 0, -0.232, 0.66 + $ * 0.026), 1382426);
  }
  let ti = placed(0, -0.252, -1, -0.1);
  let ni = 0.252;
  let _i = 0.486;
  let Ni = new THREE.Shape();
  Ni.moveTo(-ni, 0);
  Ni.lineTo(ni, 0);
  Ni.lineTo(ni, _i - 0.07);
  Ni.quadraticCurveTo(ni * 0.92, _i - 0.004, ni * 0.55, _i + 0.006);
  Ni.quadraticCurveTo(0, _i + 0.018, -ni * 0.55, _i + 0.006);
  Ni.quadraticCurveTo(-ni * 0.92, _i - 0.004, -ni, _i - 0.07);
  Ni.closePath();
  o(boxAt(0.46, 0.07, 0.3, 0, -0.292, -0.98), BLACK_PAINT);
  o(boxAt(0.53, 0.014, 0.03, 0, -0.002, 0), BLACK_PAINT, ti);
  for (let $ of [1, -1]) {
    let ht = [
      [0.022, -0.04],
      [0.012, 0.452],
      [-0.004, 0.462],
      [-0.013, 0.452],
      [-0.016, -0.04],
    ];
    f(
      plate($ > 0 ? ht : ht.map(([Kt, Zt]) => [-Kt, Zt]).reverse(), 0.046, 0.004, 1382683, 4871256, -0.014),
      ti.clone().multiply(placed((ni + 0.013) * $, 0, 0)),
    );
    for (let Kt of [0.03, 0.16, 0.3, 0.42]) {
      v(u(ti, 0, 0, 0.032), (ni + 0.014) * $, Kt, 0.0036);
    }
    f(plate(cutCorners(0.04, 0.086, 0.005), 0.04, 0.003, 1119253, 4147533, -0.03), placed(0.262 * $, -0.128, -0.9));
    b([vec(0.262 * $, -0.168, -0.9), vec(0.258 * $, -0.2, -0.9), vec(0.235 * $, -0.232, -0.88)], 0.006, 1053460, 8, 20);
  }
  let Ve = ($, ht, Kt) => {
    let Zt = new THREE.MeshBasicMaterial({
      color: 723980,
    });
    let le = new THREE.Mesh(Kt, Zt);
    le.position.set($, ht, -0.889);
    i.add(le);
    return Zt;
  };
  let Gi = ($) => {
    let ht = new THREE.Shape();
    ht.moveTo(-0.011, 0.007 * $);
    ht.lineTo(0, -0.006 * $);
    ht.lineTo(0.011, 0.007 * $);
    ht.lineTo(0.011, 0.001 * $);
    ht.lineTo(0, -0.012 * $);
    ht.lineTo(-0.011, 0.001 * $);
    return new THREE.ShapeGeometry(ht);
  };
  let We = [Ve(-0.262, -0.104, Gi(1)), Ve(-0.262, -0.128, new THREE.RingGeometry(0.0062, 0.0098, 24)), Ve(-0.262, -0.152, Gi(-1))];
  let Ke = [0.024, 0, -0.024].map(($) => Ve(0.262, -0.128 + $, new THREE.PlaneGeometry(0.024, 0.012)));
  let ki = Ni.getPoints(16).flatMap(($, ht, Kt) => {
    let Zt = Kt[(ht + 1) % Kt.length];
    let le = Math.max(1, Math.round($.distanceTo(Zt) / 0.012));
    return Array.from(
      {
        length: le,
      },
      (ee, He) => vec(mix($.x, Zt.x, He / le), mix($.y, Zt.y, He / le), 0),
    );
  });
  let Vi = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ki, true, 'centripetal'), 300, 0.002, 5, true);
  Vi.applyMatrix4(ti);
  let B = new THREE.Mesh(
    Vi,
    new THREE.MeshStandardMaterial({
      color: 8823447,
      roughness: 0.2,
      metalness: 0.3,
      transparent: true,
      opacity: 0.55,
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.ZeroFactor,
    }),
  );
  i.add(B);
  let at = new THREE.Mesh(
    new THREE.ShapeGeometry(Ni, 12).applyMatrix4(ti),
    new THREE.MeshBasicMaterial({
      color: 10475716,
      transparent: true,
      opacity: 0.05,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  let ut = new THREE.Mesh(
    at.geometry,
    new THREE.MeshBasicMaterial({
      color: 398348,
      transparent: true,
      opacity: 0.23,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  i.add(at, ut);
  let yt = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 28, 14, 0, 7, 0, 1.2).scale(1, 0.45, 1).translate(0, -0.262, -0.93),
    new THREE.MeshStandardMaterial({
      color: 1773616,
      roughness: 0.03,
      metalness: 0.6,
      envMapIntensity: 3,
    }),
  );
  i.add(yt);
  let dt = [vec(-ni + 0.008, 0.012, 0), vec(ni - 0.008, _i - 0.006, 0)].map(($) => $.applyMatrix4(ti));
  let At = canopyShine(new THREE.Vector4(0, 0, 9, 0.85));
  i.add(At);
  let Bt = canopyGlass(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0,
    }),
  );
  let Xt = canopyGlass(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.55,
      metalness: 0.1,
    }),
  );
  let se = 7766666;
  let Se = new THREE.Group();
  let Ne = [
    tint(new THREE.CapsuleGeometry(0.0245, 0.07, 8, 22).rotateZ(Math.PI / 2).translate(0, 0.118, 0), se),
    tint(new THREE.CapsuleGeometry(0.0215, 0.06, 8, 22).rotateZ(Math.PI / 2).translate(-0.002, 0.124, -0.028), se),
    tint(new THREE.CapsuleGeometry(0.019, 0.09, 8, 18).rotateX(0.55).translate(-0.04, 0.072, 0.018), se),
    tint(new THREE.CylinderGeometry(0.015, 0.02, 0.1, 16).translate(-0.052, 0.01, 0.046), 5989996),
  ];
  for (let [$, ht, Kt, Zt, le] of [
    [0.05, 0.142, -0.02, 0.0068, 1382426],
    [0.052, 0.126, -0.042, 0.0062, 1382426],
    [0.052, 0.11, -0.018, 0.0064, 2764851],
    [0.042, 0.146, -0.004, 0.005, 11743263],
  ]) {
    Ne.push(tint(new THREE.CylinderGeometry(Zt, Zt * 1.1, 0.011, 14).rotateZ(-0.7).translate($, ht, Kt), le));
  }
  Se.position.set(-0.56, -0.485, -0.2);
  Se.add(new THREE.Mesh(merge(Ne), Xt));
  i.add(Se);
  o(boxAt(0.018, 0.004, 0.3, -0.612, -0.499, -0.2), 329223);
  let ue = new THREE.Group();
  let me = [tint(new THREE.CylinderGeometry(0.034, 0.04, 0.03, 24).translate(0, 0.01, 0), 2764851)];
  for (let $ = 0; $ < 3; $++) {
    me.push(
      tint(new THREE.TorusGeometry(0.034 - $ * 0.004, 0.0045, 8, 26).rotateX(Math.PI / 2).translate(0, 0.028 + $ * 0.008, 0), 790031),
    );
  }
  me.push(
    tint(new THREE.CylinderGeometry(0.019, 0.0235, 0.12, 20).translate(0, 0.108, 0), 4937308),
    tint(new THREE.SphereGeometry(1, 20, 14).scale(0.027, 0.034, 0.036).translate(-0.002, 0.184, -0.006), 4937308),
  );
  for (let [$, ht, Kt, Zt, le] of [
    [-0.013, 0.212, -0.008, 0.007, 11743263],
    [0.01, 0.215, -0.012, 0.0064, 1382426],
    [-0.001, 0.218, 0.008, 0.0052, 1382426],
    [0.017, 0.206, 0.01, 0.0048, 10134438],
  ]) {
    me.push(tint(new THREE.CylinderGeometry(Zt, Zt * 1.15, 0.012, 14).translate($, ht, Kt), le));
  }
  me.push(tint(new THREE.BoxGeometry(0.01, 0.034, 0.01).translate(-0.004, 0.16, -0.038), 11743263));
  ue.position.set(0.56, -0.5, -0.24);
  ue.add(new THREE.Mesh(merge(me), Xt));
  i.add(ue);
  let gi = new Hand(i, Bt, Se, vec(0, 0.118, -0.004), ue, vec(0, 0.125, 0));
  pilotBody(i, Bt);
  seatHandle(
    i,
    e,
    f,
    'VECTOR STRIKE CARD',
    ['1  GUN', '2  HEAT SEEKERS', '3  FLARES', '4  JDAM', '5  AIR LOCK-ON', '6  GROUND LOCK-ON', 'F  NEXT WEAPON', 'M  MAP     C  VIEW'],
    3,
  );
  let ui = canopyGlass(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.6,
      metalness: 0.14,
      side: THREE.DoubleSide,
    }),
  );
  let Wi = A();
  i.add(
    new THREE.Mesh(merge(n), ui),
    new THREE.Mesh(
      merge(r),
      new THREE.MeshBasicMaterial({
        vertexColors: true,
      }),
    ),
  );
  let bi = new THREE.HemisphereLight(12571882, 3817542, 2);
  let Me = new THREE.DirectionalLight(16777215, 3);
  t.add(bi, Me);
  if (s) {
    Me.castShadow = true;
    Me.shadow.mapSize.set(1024, 1024);
    Object.assign(Me.shadow.camera, {
      left: -1.25,
      right: 1.25,
      top: 1.25,
      bottom: -1.25,
      near: 0.5,
      far: 9,
    });
    Me.shadow.bias = -0.0012;
    Me.shadow.normalBias = 0.005;
    i.traverse(($) => {
      if ($.isMesh && $.material.vertexColors && !$.material.isMeshBasicMaterial) {
        $.castShadow = $.receiveShadow = true;
      }
    });
  }
  for (let $ of [vt, Ft, qt, zt, Z, xt, rt, we, V, O, Ct]) {
    $.t.generateMipmaps = false;
    $.t.minFilter = THREE.LinearFilter;
  }
  for (let $ of [vt, Ft, qt, zt]) {
    $.q.material.color.setScalar(1.15);
  }
  for (let $ of [Z, xt, rt]) {
    a.push([$.q.material, 0.92]);
  }
  for (let $ of [At, at, ut, B]) {
    $.layers.set(1);
  }
  bi.layers.enableAll();
  Me.layers.enableAll();
  Me.shadow.autoUpdate = false;
  Me.shadow.needsUpdate = true;
  a.push([at.material, 1, at.material.color.clone()], [ut.material, 1, ut.material.color.clone()]);
  let pi = new THREE.Mesh(
    new THREE.PlaneGeometry(0.0262, 0.0262),
    new THREE.MeshBasicMaterial({
      color: 10354628,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      ...GLASS_BLEND,
    }),
  );
  pi.quaternion.setFromRotationMatrix(q);
  i.add(pi);
  let sn = vec(0, 0, 1).transformDirection(q);
  makeSolid(t);
  return {
    viper: true,
    brow: vec(0, 0.1595, 0.055).applyMatrix4(N),
    hang: Qe.hang,
    fit() {
      Qe.show(true);
      Me.shadow.needsUpdate = true;
    },
    glowAt($) {
      Qe.light($);
      G.visible = $ > 0;
      D.color.setScalar($ * 4.2);
      Wi.emissiveIntensity = 0.1 + $ * 1.1;
      C.color.setScalar($ ? 0.55 : 0.85);
    },
    ink: a,
    sc: t,
    g: i,
    left: vt,
    right: Ft,
    ded: qt,
    rwr: zt,
    adi: Z,
    hsi: xt,
    drum: rt,
    flow: we,
    eyeL: V,
    eyeR: O,
    caution: Ct,
    dials: {
      asi: K,
      alt: ot,
      oil: he,
      noz: Ue,
      rpm: Oi,
      ftit: te,
      fuel: In,
      hyA: tr,
      hyB: Zi,
      lox: jr,
      cab: cr,
      clock: nt,
    },
    gear: li,
    gl: Qn,
    gearM: Ii,
    aoa: We,
    refuel: Ke,
    thr: Se,
    stick: ue,
    sun: Me,
    hemi: bi,
    bubble: At,
    glassAt: dt,
    arms: gi,
    face: sn,
    keyAt: ($, ht) => It[ht.A[$].key],
    tapped($, ht, Kt) {
      for (let Zt in k) {
        k[Zt].position.z = It[Zt] === $ ? -Kt * 0.004 : 0;
      }
      pi.position.copy($).addScaledVector(sn, 0.0006);
      pi.material.opacity = ht * 0.7;
    },
    wait: 0,
    turn: 0,
    key: '',
  };
}
export const VEC_LEFT_LAMPS = [
  ['F-ACK', 'g', () => 0],
  ['TF|FAIL', 'a', () => 0],
  ['IFF|IDENT', 'g', () => 0],
  ['LOCK', 'r', (s, t) => t.locked || !!t.gps],
  ['MASTER|CAUTION', 'a', (s, t, e, i) => (e.warn || e.hp < 60) && i],
];
export const VEC_RIGHT_LAMPS = [
  ['ENG|FIRE', 'r', (s, t, e, i) => e.hp < 35 && i],
  ['HYD|OIL', 'r', (s, t, e) => e.hp < 60],
  ['MISSILE', 'r', (s, t, e, i) => e.warn === 'missile' && i],
  ['PULL|UP', 'r', (s, t, e, i) => e.warn === 'pull' && i],
  ['STALL', 'r', (s, t, e, i) => s.stall && !s.ground && i],
  ['TO/LDG|CONFIG', 'r', (s, t, e) => s.gear > 0.04 && s.gear < 0.96],
];
export const VEC_CAUTIONS = [
  ['FLCS|FAULT', 'a', (s, t, e) => e.hp < 80],
  ['ENGINE|FAULT', 'a', (s, t, e) => e.hp < 50],
  ['AVIONICS|FAULT', 'a', (s, t, e) => e.hp < 40],
  ['SEAT|NOT ARMED', 'a', () => 0],
  ['ELEC|SYS', 'a', (s, t, e) => e.hp < 30],
  ['SEC', 'a', () => 0],
  ['EQUIP|HOT', 'a', (s, t) => t.heat > 0.7 || t.jam > 0],
  ['NWS|FAIL', 'a', () => 0],
  ['STORES|LOAD', 'a', (s, t) => t.st[t.cur].r > 0],
  ['FLARES|LOW', 'a', (s, t) => t.flare.r > 0],
  ['A/B', 'g', (s) => s.ab > 0.3],
  ['GEAR|DOWN', 'g', (s) => s.gear > 0.5],
  ['PROBE|HEAT', 'a', () => 0],
  ['CABIN|PRESS', 'a', (s) => s.p.y > 8000],
  ['BRAKE', 'a', (s) => s.brake > 0.1],
  ['FUEL|OK', 'g', () => 1],
];
export const VEC_ARMS = {
  gun: '51 GUN',
  ir: 'AIM-9X',
  aam: 'A-120C',
  agm: 'AGM-65',
  jdam: 'GBU-38',
};
export function drawVectorCockpit(s, t, e, i) {
  let n = t.jet;
  let r = t.weapons;
  let a = n.spd * KNOTS;
  let o = (i * 2.6) % 1 < 0.55;
  let l = Math.atan2(n.f.x, -n.f.z);
  let c = (l / DEG + 360) % 360;
  let h = clamp(n.thr * 0.85 + n.ab * 0.15, 0, 1);
  let d = s.dials;
  let u = Math.asin(clamp(n.f.y, -1, 1));
  let m = Math.atan2(n.rt.y, n.up.y);
  showArms(s, r, e);
  s.stick.rotation.set(n.cp * 0.07, 0, -n.cr * 0.07);
  s.thr.position.z = mix(-0.14, -0.33, clamp(n.thr * 0.75 + n.ab * 0.25, 0, 1));
  s.gear.rotation.x = mix(0.55, -0.25, smooth(0.1, 0.9, n.gear));
  let x = n.gear > 0.04 && n.gear < 0.96;
  s.gl.material.color.setRGB(...(x ? [5, 0.7, 0.15] : n.gear > 0.5 ? [0.9, 0.16, 0.05] : [0.34, 0.06, 0.03]));
  for (let w of s.gearM) {
    w.color.setRGB(...(n.gear > 0.95 ? [0.35, 2.6, 1.3] : [0.03, 0.07, 0.05]));
  }
  s.rp = s.rp === undefined ? h : mix(s.rp, h, 1 - Math.exp(-2.2 * e));
  let y = s.rp;
  let f = Math.sin(i * 9) * 0.15;
  d.asi(a);
  d.alt((n.agl % 1000) / 100);
  d.oil(38 + y * 24);
  d.noz(n.ab > 0.1 ? 40 + n.ab * 55 : 62 - y * 50);
  d.rpm(68 + y * 35 + f);
  d.ftit(4.2 + y * 4.8 + n.ab * 0.8);
  d.fuel(9.4);
  d.hyA(t.hp < 60 ? 1.6 : 3);
  d.hyB(3.05);
  d.lox(4.1);
  d.cab(clamp(n.p.y / 300, 0, 30));
  d.clock((i / 3600) % 12);
  let b = n.gear > 0.5 && !n.ground;
  let v = clamp(Math.asin(clamp(-n.v.dot(n.up) / Math.max(20, n.spd), -1, 1)) / DEG, -10, 30);
  let M = [0.035, 0.035, 0.035];
  s.aoa[0].color.setRGB(...(b && v > 9 ? [3, 0.3, 0.1] : M));
  s.aoa[1].color.setRGB(...(b && v > 4 && v <= 11 ? [0.3, 2.4, 0.5] : M));
  s.aoa[2].color.setRGB(...(b && v <= 6 ? [2.6, 1.7, 0.15] : M));
  s.refuel[0].color.setRGB(0.05, 0.16, 0.22);
  s.refuel[1].color.setRGB(...(n.ground ? [0.3, 2.2, 0.5] : M));
  s.refuel[2].color.setRGB(...(r.locked || r.gps ? [2.8, 0.9, 0.1] : M));
  if ((s.wait -= e) > 0) {
    return;
  }
  s.wait = 0.024;
  let g = !s.key;
  let E = (s.turn = (s.turn + 1) % 8);
  if (g || E === 0 || E === 4) {
    let w = s.left;
    let p = w.g;
    let C = 512;
    let A = 205 / 7000;
    let N = 300;
    p.fillStyle = '#020403';
    p.fillRect(0, 0, C, C);
    p.save();
    p.beginPath();
    p.rect(62, 40, C - 124, C - 80);
    p.clip();
    p.translate(256, N);
    p.save();
    p.rotate(-l);
    p.globalAlpha = 0.42;
    t.hud.w.radarMap(p, n.p.x, n.p.z, 370, A);
    p.globalAlpha = 1;
    p.strokeStyle = VEC_RED;
    p.lineWidth = 3;
    p.strokeRect((MAP.x0 + 500 - n.p.x) * A, (MAP.z0 + 500 - n.p.z) * A, (MAP.w - 1000) * A, (MAP.h - 1000) * A);
    p.restore();
    p.strokeStyle = VEC_CYAN;
    p.lineWidth = 2;
    for (let I of [68, 137, 205]) {
      p.beginPath();
      p.arc(0, 0, I, 0, 7);
      p.stroke();
    }
    for (let I = 0; I < 4; I++) {
      let V = (I * Math.PI) / 2 - l;
      p.fillStyle = VEC_CYAN;
      textStyle(p, 26, 'center');
      p.fillText('NESW'[I], Math.sin(V) * 186, -Math.cos(V) * 186);
    }
    p.strokeStyle = 'rgba(82,255,134,.55)';
    p.lineWidth = 2;
    p.beginPath();
    p.moveTo(-330, -330);
    p.lineTo(0, 0);
    p.lineTo(330, -330);
    p.stroke();
    let R = Math.sin(i * 1.9) * 0.78;
    p.strokeStyle = VEC_GREEN;
    p.lineWidth = 3;
    p.beginPath();
    p.moveTo(Math.sin(R) * 26, -Math.cos(R) * 26);
    p.lineTo(Math.sin(R) * 232, -Math.cos(R) * 232);
    p.stroke();
    let L = Math.cos(-l);
    let P = Math.sin(-l);
    let F = 0;
    for (let I of t.targets.list) {
      let V = (I.p.x - n.p.x) * A;
      let O = (I.p.z - n.p.z) * A;
      if (V * V + O * O > 90000) {
        continue;
      }
      F++;
      let z = V * L - O * P;
      let q = V * P + O * L;
      let X = I === r.t;
      p.fillStyle = X ? '#fff' : I.kind === 'rainbow' ? '#ff80de' : I.air ? VEC_YELLOW : VEC_RED;
      if (I.air) {
        p.beginPath();
        p.arc(z, q, X ? 8 : 5, 0, 7);
        p.fill();
      } else {
        p.fillRect(z - 4.5, q - 4.5, 9, 9);
      }
      if (X) {
        p.strokeStyle = '#fff';
        p.lineWidth = 3;
        p.strokeRect(z - 16, q - 16, 32, 32);
      }
    }
    p.strokeStyle = VEC_CYAN;
    p.lineWidth = 3.5;
    p.beginPath();
    p.moveTo(0, -18);
    p.lineTo(0, 16);
    p.moveTo(-15, 0);
    p.lineTo(15, 0);
    p.moveTo(-7, 13);
    p.lineTo(7, 13);
    p.stroke();
    p.restore();
    p.textBaseline = 'middle';
    keyFrame(
      p,
      C,
      ['CEN', 'CPL', 'NORM', 'FCR', 'CNTL'],
      ['', 'FZ', '', '', ''],
      ['SWAP', 'HSD', 'SMS', 'TGP', 'DCLT'],
      ['\u25B2', '7', '\u25BC', '', ''],
      'HSD',
    );
    p.fillStyle = VEC_CYAN;
    textStyle(p, 27);
    p.fillText('TGT ' + F, 68, 440);
    textStyle(p, 27, 'right');
    if (r.t) {
      p.fillStyle = r.locked ? VEC_RED : VEC_YELLOW;
      p.fillText((r.t.p.distanceTo(n.p) / 1000).toFixed(1) + ' KM', C - 66, 440);
    } else {
      p.fillText(padded(c) + '\xB0', C - 66, 440);
    }
    w.t.needsUpdate = true;
  }
  let _ = [
    r.cur,
    r.jam > 0,
    Math.round(r.heat * 20),
    r.flare.r > 0,
    r.locked,
    ...r.order.map((w) => r.st[w].n + (r.st[w].r > 0 ? 'r' : '')),
  ].join();
  if (g || (E === 2 && _ !== s.sk)) {
    s.sk = _;
    let w = s.right;
    let p = w.g;
    let C = 512;
    let A = THROTTLES.vector;
    let N = r.order.filter((P) => P !== 'gun');
    p.fillStyle = '#020403';
    p.fillRect(0, 0, C, C);
    p.textBaseline = 'middle';
    p.save();
    p.translate(256, 52);
    p.scale(0.8, 0.8);
    p.lineJoin = 'round';
    p.strokeStyle = 'rgba(79,227,234,.75)';
    for (let P of [1, -1]) {
      p.lineWidth = 3;
      p.beginPath();
      A.half.forEach(([F, I], V) => (V ? p.lineTo(F * P, I) : p.moveTo(F * P, I)));
      p.stroke();
      p.lineWidth = 2;
      p.beginPath();
      for (let [F, I] of A.more) {
        p.moveTo(F[0] * P, F[1]);
        p.lineTo(I[0] * P, I[1]);
      }
      p.stroke();
    }
    for (let P of N) {
      (A.at[P] || []).slice(0, r.A[P].mag).forEach(([F, I], V) => {
        let O = r.cur === P;
        let z = P === 'jdam';
        let q = V < r.st[P].n;
        p.strokeStyle = p.fillStyle = O ? '#fff' : VEC_GREEN;
        p.lineWidth = 3;
        p.beginPath();
        p.moveTo(F, I - (z ? 26 : 30));
        p.lineTo(F + (z ? 8 : 5), I - 14);
        p.lineTo(F + (z ? 8 : 5), I + 22);
        p.lineTo(F + (z ? 13 : 10), I + 30);
        p.lineTo(F - (z ? 13 : 10), I + 30);
        p.lineTo(F - (z ? 8 : 5), I + 22);
        p.lineTo(F - (z ? 8 : 5), I - 14);
        p.closePath();
        if (q) {
          p.fill();
        } else {
          p.stroke();
        }
      });
    }
    p.restore();
    let R = (P, F, I, V) => {
      let O = r.cur === P;
      let z = `${r.A[P].key} ${VEC_ARMS[P]}`;
      if (O) {
        p.fillStyle = VEC_GREEN;
        p.fillRect(F - 6, I - 19, 186, 38);
      }
      p.fillStyle = O ? '#020403' : r.st[P].r > 0 ? VEC_YELLOW : VEC_GREEN;
      textStyle(p, 32);
      p.fillText(z, F, I + 1);
      textStyle(p, 32, 'right');
      p.fillText(V, F + 174, I + 1);
    };
    R('gun', 164, 366, r.jam > 0 ? 'HOT' : Math.round(100 - r.heat * 100) + '');
    N.forEach((P, F) => R(P, F & 1 ? 266 : 66, 410 + (F >> 1) * 42, r.st[P].r > 0 ? 'LD' : String(r.st[P].n)));
    let L = r.cur === 'gun' || r.A[r.cur].kind === 'air';
    keyFrame(
      p,
      C,
      [L ? 'AAM' : 'A-G', r.cur === 'gun' ? 'SGLS' : 'SLV', 'NORM', 'INV', 'S-J'],
      ['', '', '', '', ''],
      ['SWAP', 'HSD', 'SMS', 'TGP', r.flare.r > 0 ? 'FLR LD' : 'FLR'],
      ['', '', '', '', ''],
      'SMS',
    );
    p.fillStyle = r.locked || r.gps ? VEC_RED : VEC_PALE;
    textStyle(p, 34, 'center');
    p.fillText(r.st[r.cur].r > 0 ? 'LOADING' : r.locked || r.gps ? 'RDY  LOCK' : 'RDY', 256, 60);
    w.t.needsUpdate = true;
  }
  if (g || E === 1 || E === 3 || E === 5 || E === 7) {
    let w = s.adi;
    let p = w.g;
    let C = w.c.width;
    let A = w.c.height;
    let N = C / 2;
    let R = A / 2;
    p.fillStyle = '#3b4244';
    p.fillRect(0, 0, C, A);
    let L = (O, z, q, X) => {
      p.fillStyle = '#080a0b';
      p.fillRect(O, z, q, X);
      p.strokeStyle = '#6d787b';
      p.lineWidth = 2;
      p.strokeRect(O, z, q, X);
    };
    p.save();
    p.beginPath();
    p.arc(N, R, 142, 0, 7);
    p.fillStyle = '#0a0c0d';
    p.fill();
    p.beginPath();
    p.arc(N, R, 116, 0, 7);
    p.clip();
    p.translate(N, R);
    p.rotate(m);
    let P = u * 330;
    let F = p.createLinearGradient(0, P - 200, 0, P);
    F.addColorStop(0, '#3f6f8f');
    F.addColorStop(1, '#8fb6c6');
    p.fillStyle = F;
    p.fillRect(-300, P - 900, 600, 900);
    let I = p.createLinearGradient(0, P, 0, P + 200);
    I.addColorStop(0, '#8a5a30');
    I.addColorStop(1, '#3f2613');
    p.fillStyle = I;
    p.fillRect(-300, P, 600, 900);
    p.strokeStyle = p.fillStyle = '#f4f6ee';
    p.lineWidth = 3.5;
    p.beginPath();
    p.moveTo(-300, P);
    p.lineTo(300, P);
    p.stroke();
    p.lineWidth = 2.5;
    for (let O = -80; O <= 80; O += 10) {
      if (!O) {
        continue;
      }
      let z = P - O * DEG * 330;
      if (Math.abs(z) > 130) {
        continue;
      }
      let q = O % 20 ? 20 : 38;
      p.beginPath();
      p.moveTo(-q, z);
      p.lineTo(q, z);
      p.stroke();
      if (O % 20 === 0) {
        textStyle(p, 21, 'center');
        p.textBaseline = 'middle';
        p.fillText(Math.abs(O), q + 18, z);
      }
    }
    p.restore();
    p.strokeStyle = '#e9ede4';
    for (let O = -90; O <= 90; O += 10) {
      p.lineWidth = O % 30 ? 2 : 4;
      p.beginPath();
      p.moveTo(N + Math.sin(O * DEG) * 119, R + Math.cos(O * DEG) * 119);
      p.lineTo(N + Math.sin(O * DEG) * (O % 30 ? 128 : 135), R + Math.cos(O * DEG) * (O % 30 ? 128 : 135));
      p.stroke();
    }
    p.strokeStyle = '#ffd23a';
    p.lineWidth = 6;
    p.beginPath();
    p.moveTo(N - 74, R);
    p.lineTo(N - 28, R);
    p.lineTo(N - 18, R + 12);
    p.moveTo(N + 74, R);
    p.lineTo(N + 28, R);
    p.lineTo(N + 18, R + 12);
    p.stroke();
    p.fillStyle = '#ffd23a';
    p.beginPath();
    p.arc(N, R, 5, 0, 7);
    p.fill();
    let V = (O, z, q, X, et) => {
      L(O, 26, 82, A - 52);
      p.save();
      p.beginPath();
      p.rect(O, 26, 82, A - 52);
      p.clip();
      let it = Math.round(z / q) * q;
      p.fillStyle = p.strokeStyle = '#eef3ec';
      p.textBaseline = 'middle';
      for (let bt = -4; bt <= 4; bt++) {
        let It = it + bt * q;
        let k = R - ((It - z) / q) * X;
        if (et && It < 0) {
          p.fillStyle = 'rgba(60,140,170,.55)';
        }
        textStyle(p, 27, 'center');
        p.fillStyle = '#eef3ec';
        p.fillText(Math.abs(It), O + 34, k);
        p.lineWidth = 2.5;
        p.beginPath();
        p.moveTo(O + 62, k);
        p.lineTo(O + 82, k);
        p.moveTo(O + 70, k + X / 2);
        p.lineTo(O + 82, k + X / 2);
        p.stroke();
      }
      p.fillStyle = '#ff8a3c';
      p.fillRect(O, R - 2, 82, 4);
      p.restore();
      p.fillStyle = '#e9ede4';
      p.textBaseline = 'middle';
    };
    V(12, v, 5, 52);
    V(C - 94, n.v.y, 10, 46, 1);
    textStyle(p, 19, 'center');
    p.fillText('AOA', 53, 14);
    p.fillText('M/S', C - 53, 14);
    w.t.needsUpdate = true;
  }
  if (g || E === 2 || E === 6) {
    let w = s.hsi;
    let p = w.g;
    let C = 256;
    p.fillStyle = '#080a0b';
    p.fillRect(0, 0, C, C);
    p.save();
    p.translate(128, 136);
    p.rotate(-l);
    p.strokeStyle = p.fillStyle = '#f0f3ea';
    p.textBaseline = 'middle';
    for (let P = 0; P < 72; P++) {
      p.save();
      p.rotate(P * 5 * DEG);
      p.lineWidth = P % 2 ? 2 : 3;
      p.beginPath();
      p.moveTo(0, -104);
      p.lineTo(0, P % 2 ? -97 : -91);
      p.stroke();
      if (P % 6 === 0) {
        textStyle(p, 25, 'center');
        p.fillText(['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'][P / 6], 0, -76);
      }
      p.restore();
    }
    if (r.t) {
      p.save();
      p.rotate(Math.atan2(r.t.p.x - n.p.x, -(r.t.p.z - n.p.z)));
      p.fillStyle = '#ff8a3c';
      p.beginPath();
      p.moveTo(0, -112);
      p.lineTo(9, -96);
      p.lineTo(-9, -96);
      p.fill();
      p.restore();
    }
    p.restore();
    p.strokeStyle = p.fillStyle = '#f0f3ea';
    p.lineWidth = 4;
    p.beginPath();
    p.moveTo(128, 108);
    p.lineTo(128, 164);
    p.moveTo(104, 134);
    p.lineTo(152, 134);
    p.moveTo(116, 160);
    p.lineTo(140, 160);
    p.stroke();
    p.beginPath();
    p.moveTo(128, 30);
    p.lineTo(136, 14);
    p.lineTo(120, 14);
    p.fill();
    p.textBaseline = 'middle';
    textStyle(p, 24);
    p.fillText(padded(c), 8, 18);
    textStyle(p, 24, 'right');
    p.fillText(r.t ? (r.t.p.distanceTo(n.p) / 1000).toFixed(1) : '--.-', 248, 18);
    w.t.needsUpdate = true;
    let A = s.drum;
    let N = A.g;
    N.fillStyle = '#0a0c0d';
    N.fillRect(0, 0, A.c.width, A.c.height);
    N.fillStyle = '#f4f6ee';
    N.textBaseline = 'middle';
    textStyle(N, 58, 'center');
    N.fillText(padded(Math.max(0, n.agl), 5), A.c.width / 2, A.c.height / 2 + 3);
    A.t.needsUpdate = true;
    let R = s.flow;
    let L = R.g;
    L.fillStyle = '#0a0c0d';
    L.fillRect(0, 0, R.c.width, R.c.height);
    L.fillStyle = '#f4f6ee';
    L.textBaseline = 'middle';
    textStyle(L, 50, 'center');
    L.fillText(padded(1200 + s.rp * 9800 + n.ab * 31000, 5), R.c.width / 2, R.c.height / 2 + 3);
    R.t.needsUpdate = true;
  }
  if (g || E === 3) {
    let w = s.ded;
    let p = w.g;
    let C = w.c.width;
    let A = w.c.height;
    p.fillStyle = '#0a1408';
    p.fillRect(0, 0, C, A);
    p.fillStyle = VEC_LIME;
    p.textBaseline = 'middle';
    let N = (i % 86400) | 0;
    let R = 36.335 - n.p.z / 110960;
    let L = 94.1 - n.p.x / 89800;
    let P = (I) => `${I | 0}\xB0${((I % 1) * 60).toFixed(2).padStart(5, '0')}'`;
    [
      ['UHF  305.00', 'STPT  1 \u25B2\u25BC'],
      ['VHF  127.10', `${padded((N / 3600) | 0, 2)}:${padded(((N / 60) | 0) % 60, 2)}:${padded(N % 60, 2)}`],
      ['LAT  N ' + P(R), 'M ' + (n.spd / 340).toFixed(2)],
      ['LNG  W ' + P(L), 'G ' + n.g.toFixed(1)],
      ['WPN  ' + (VEC_ARMS[r.cur] || r.A[r.cur].short), r.t ? (r.t.p.distanceTo(n.p) / 1000).toFixed(1) + ' KM' : 'NO TGT'],
    ].forEach(([I, V], O) => {
      let z = 26 + (O * (A - 44)) / 4.05;
      textStyle(p, 42);
      p.fillText(I, 18, z);
      textStyle(p, 42, 'right');
      p.fillText(V, C - 18, z);
    });
    w.t.needsUpdate = true;
  }
  if (g || E === 5) {
    let w = s.rwr;
    let p = w.g;
    let C = w.c.width;
    let A = w.c.height;
    let N = C * 0.736;
    let R = A / 2;
    let L = 158;
    p.fillStyle = '#060907';
    p.fillRect(0, 0, C, A);
    let P = p.createRadialGradient(N, R, 10, N, R, L);
    P.addColorStop(0, 'rgba(30,96,52,.55)');
    P.addColorStop(1, 'rgba(8,26,14,.7)');
    p.fillStyle = P;
    p.beginPath();
    p.arc(N, R, L, 0, 7);
    p.fill();
    p.strokeStyle = '#4cc77a';
    p.lineWidth = 2.5;
    for (let z of [0.36, 0.72]) {
      p.beginPath();
      p.arc(N, R, L * z, 0, 7);
      p.stroke();
    }
    p.beginPath();
    p.moveTo(N - L * 0.92, R);
    p.lineTo(N + L * 0.92, R);
    p.moveTo(N, R - L * 0.92);
    p.lineTo(N, R + L * 0.92);
    p.stroke();
    for (let z = 0; z < 36; z++) {
      let q = z * 10 * DEG;
      p.beginPath();
      p.moveTo(N + Math.sin(q) * L * 0.84, R - Math.cos(q) * L * 0.84);
      p.lineTo(N + Math.sin(q) * L * 0.93, R - Math.cos(q) * L * 0.93);
      p.stroke();
    }
    p.textBaseline = 'middle';
    let F = (z, q, X, et) => {
      let it = z.x - n.p.x;
      let bt = z.z - n.p.z;
      let It = Math.hypot(it, bt);
      let k = Math.atan2(it, -bt) - l;
      let U = L * clamp(It / 7000, 0.12, 0.8);
      p.fillStyle = X;
      textStyle(p, et, 'center');
      p.fillText(q, N + Math.sin(k) * U, R - Math.cos(k) * U);
    };
    let I = 0;
    for (let z of t.targets.list) {
      if (!(z.air || z.road || I > 7)) {
        if (Math.hypot(z.p.x - n.p.x, z.p.z - n.p.z) < 7000) {
          I++;
          F(z.p, 'A', '#8dffb0', 34);
        }
      }
    }
    for (let z of r.incoming()) {
      if (o) {
        F(z.p, 'M', '#ff6a4a', 52);
      }
    }
    let V = t.warn === 'missile';
    [
      ['LAUNCH', V && o, 'r'],
      ['HANDOFF', 1, 'g'],
      ['PRIORITY', V, 'a'],
      ['SEARCH', I > 0, 'g'],
      ['POWER', 1, 'g'],
      ['LOW', n.agl < 300 && !n.ground, 'a'],
    ].forEach(([z, q, X], et) => {
      let it = 8 + (et & 1) * 132;
      let bt = 34 + (et >> 1) * 98;
      let It = {
        r: '#ff4a30',
        a: '#ffb52e',
        g: '#7dffa4',
      }[X];
      p.strokeStyle = q ? It : '#3a4540';
      p.lineWidth = 3;
      p.strokeRect(it, bt, 124, 72);
      p.fillStyle = q ? It : '#5f6d64';
      textStyle(p, 32, 'center');
      p.fillText(z, it + 62, bt + 38);
    });
    w.t.needsUpdate = true;
  }
  if (!g && E !== 7) {
    return;
  }
  let T = [VEC_LEFT_LAMPS, VEC_RIGHT_LAMPS, VEC_CAUTIONS].map((w) => w.map(([, , p]) => !!p(n, r, t, o)));
  let S = T.join();
  if (S !== s.key) {
    s.key = S;
    cautionPanel(s.eyeL, VEC_LEFT_LAMPS, 5, T[0], 44);
    cautionPanel(s.eyeR, VEC_RIGHT_LAMPS, 6, T[1], 44);
    cautionPanel(s.caution, VEC_CAUTIONS, 4, T[2], 32);
  }
}
