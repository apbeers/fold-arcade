// The A-10's cockpit.

import { FONT } from './font.js';
import {
  BLACK_PAINT,
  LIGHT_PAINT,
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
} from './cockpit-parts.js';
import { boxAt } from './jets.js';
import { hash } from './light.js';
import { DEG, MAP, clamp, mix, smooth, vec } from './maths.js';
import { GLASS_BLEND, makeSolid, merge, tint } from './mesh.js';
import { Hand, pilotBody } from './pilot.js';
import { KNOTS } from './places.js';
import { THREE } from './three.js';

export const A10_GREY = 5199963;
export const A10_LIGHT = 10134436;
export const A10_DARK = 1843234;
export const A10_WHITE = 13883606;
export const A10_CYAN = '#28b4cc';
export const A10_GREEN = '#52ff86';
export const A10_BLUE = '#4fe3ea';
export const A10_YELLOW = '#ffe04d';
export const A10_RED = '#ff5238';
export const A10_LIME = '#6dffb0';
export const A10_DASH = {
  x: 0,
  y: -0.355,
  z: -0.64,
  r: 0.688,
  w: 0.066,
};
export function buildA10Cockpit(s = true) {
  let t = new THREE.Scene();
  let e = cockpitKit();
  let { g: i, solid: n, glow: r, ink: a, put: o, lit: l, canvas: c, screen: h, decal: d, at: u, toggle: m, led: x } = e;
  let y = shapes(e);
  let { add: f, tube: b, screw: v, guard: M, cap: g, painted: E, ring: _ } = y;
  let { cover: T, knob: S, key: w, gauge: p, lampStrip: C, needleM: A, mount: N } = stickAndThrottle(i, e, y, 3);
  t.add(i);
  let R = placed(0, -0.326, -0.74, -0.16);
  let L = new THREE.Group();
  L.applyMatrix4(R);
  i.add(L);
  let P = (J, st, ct) => {
    let Pt = vec(J, st, ct).applyMatrix4(R);
    return [Pt.x, Pt.y, Pt.z];
  };
  let F = (J, st, ct, Pt = 0.0026) => {
    for (let Dt of [1, -1]) {
      for (let ce of [1, -1]) {
        v(J, Dt * (st / 2 - 0.0055), ce * (ct / 2 - 0.0055), Pt);
      }
    }
  };
  let I = (J, st, ct, Pt, Dt = 0.01, ce = 6055530) => {
    f(plate(cutCorners(ct, Pt, 0.006), Dt, 0.0022, A10_DARK, ce), u(R, J, st));
    let Gt = u(R, J, st, Dt);
    F(Gt, ct, Pt);
    return Gt;
  };
  let V = (J, st, ct, Pt = 0) => {
    let Dt = [];
    let ce = [];
    let Gt = new THREE.Color(13210666);
    let Be = new THREE.Color(1184532);
    let Lt = 0;
    for (let Vt = 0; Vt < J.length - 1; Vt++) {
      let Wt = J[Vt];
      let de = J[Vt + 1];
      let Jt = Math.hypot(de[0] - Wt[0], de[1] - Wt[1]);
      let ci = (de[0] - Wt[0]) / Jt;
      let xi = (de[1] - Wt[1]) / Jt;
      let vn = Math.max(1, Math.round(Jt / 0.0058));
      for (let la = 0; la < vn; la++, Lt++) {
        let bp = (la / vn) * Jt;
        let Mp = ((la + 1) / vn) * Jt;
        let Ep = st * 0.7;
        let ic = (_p, wp) => [Wt[0] + ci * _p - xi * wp, Wt[1] + xi * _p + ci * wp, Pt];
        addQuad(Dt, ce, ic(bp, 0), ic(Mp, 0), ic(Math.min(Jt, Mp + Ep), st), ic(Math.min(Jt, bp + Ep), st), Lt & 1 ? Be : Gt);
      }
    }
    f(meshOf(Dt, ce), ct);
  };
  o(boxAt(1.5, 0.03, 1.5, 0, -0.92, 0.3), 921617);
  l(boxAt(1.5, 0.03, 0.5, 0, -0.92, -0.7), 329223, null, 1);
  l(boxAt(1.5, 0.78, 0.03, 0, -0.8, -0.94), 329223, null, 1);
  for (let J of [1, -1]) {
    f(plate(rectShape(0.13, 0.11), 0.03, 0.006, 2830644, LIGHT_PAINT), placed(0.235 * J, -0.82, -0.8, -0.55));
    for (let st = 0; st < 5; st++) {
      o(boxAt(0.115, 0.006, 0.004, 0, -0.036 + st * 0.018, 0.031), 1382426, placed(0.235 * J, -0.82, -0.8, -0.55));
    }
    f(
      plate(rectShape(0.44, 0.5), 0.012, 0.003, 5858410, 9082265),
      new THREE.Matrix4().makeRotationY((Math.PI / 2) * J).setPosition(0.405 * J, -0.86, -0.58),
    );
    for (let st = 0; st < 3; st++) {
      b(
        [vec(0.12 * J, -0.54 - st * 0.03, -0.82), vec(0.24 * J, -0.52 - st * 0.03, -0.85), vec(0.39 * J, -0.57 - st * 0.03, -0.82)],
        0.005,
        [2304300, 3811866, 1382426][st],
        8,
        30,
      );
    }
  }
  f(
    plate(
      [
        [0.425, -0.3],
        [0.425, 0.02],
        [0.35, 0.086],
        [-0.35, 0.086],
        [-0.425, 0.02],
        [-0.425, -0.3],
      ],
      0.016,
      0.003,
      1382682,
      5858410,
      -0.016,
    ),
    R,
  );
  f(
    plate(
      [
        [0.074, -0.54],
        [0.074, 0.092],
        [-0.074, 0.092],
        [-0.074, -0.54],
      ],
      0.009,
      0.003,
      4870998,
      A10_LIGHT,
    ),
    R,
  );
  for (let J of [1, -1]) {
    f(
      plate(
        J > 0
          ? [
              [0.166, -0.108],
              [0.166, 0.086],
              [0.074, 0.086],
              [0.074, -0.108],
            ]
          : [
              [-0.074, -0.3],
              [-0.074, 0.086],
              [-0.162, 0.086],
              [-0.162, -0.3],
            ],
        0.006,
        0.0024,
        4870998,
        A10_LIGHT,
      ),
      R,
    );
  }
  let O = [
    [-0.44, -0.075],
    [-0.436, 0.03],
    [-0.408, 0.084],
    [-0.362, 0.113],
    [-0.19, 0.126],
    [0.19, 0.126],
    [0.362, 0.113],
    [0.408, 0.084],
    [0.436, 0.03],
    [0.44, -0.075],
  ];
  let z = [
    [-0.425, -0.075],
    [-0.42, 0.022],
    [-0.394, 0.07],
    [-0.352, 0.094],
    [-0.19, 0.104],
    [0.19, 0.104],
    [0.352, 0.094],
    [0.394, 0.07],
    [0.42, 0.022],
    [0.425, -0.075],
  ];
  let q = 0.072;
  {
    let J = [];
    let st = [];
    let ct = new THREE.Color(855824);
    let Pt = new THREE.Color(1579804);
    let Dt = new THREE.Color(4870998);
    let ce = (Lt) => [Lt[0] * 1.01, Lt[1] + 0.004];
    let Gt = (Lt, Vt) => {
      let Wt = vec(Lt[0] * 1.01, Lt[1] + 0.004, -0.02).applyMatrix4(R);
      return [Wt.x * mix(1, 0.34, Vt), mix(Wt.y, -0.42 + (Wt.y + 0.2) * 0.35, Vt ** 1.4), mix(Wt.z, -1.65, Vt)];
    };
    for (let Lt = 0; Lt < O.length - 1; Lt++) {
      let Vt = O[Lt];
      let Wt = O[Lt + 1];
      let de = Lt === 0 || Lt === O.length - 2;
      let Jt = Lt === 0 ? 0.01 : q;
      let ci = Lt === O.length - 2 ? 0.01 : q;
      addQuad(J, st, P(...Vt, Jt), P(...Wt, ci), P(...z[Lt + 1], 0), P(...z[Lt], 0), ct);
      addQuad(J, st, P(...Wt, ci), P(...Vt, Jt), P(...ce(Vt), Jt - 0.006), P(...ce(Wt), ci - 0.006), Dt);
      addQuad(J, st, P(...ce(Wt), ci - 0.006), P(...ce(Vt), Jt - 0.006), Gt(Vt, 0), Gt(Wt, 0), Pt);
      for (let xi = 0; xi < 8; xi++) {
        addQuad(J, st, Gt(Wt, xi / 8), Gt(Vt, xi / 8), Gt(Vt, (xi + 1) / 8), Gt(Wt, (xi + 1) / 8), Pt);
      }
    }
    f(meshOf(J, st));
    let Be = O.slice(1, -1)
      .flatMap((Lt, Vt, Wt) =>
        Vt === Wt.length - 1
          ? [vec(...Lt, q)]
          : Array.from(
              {
                length: 10,
              },
              (de, Jt) => vec(...Lt, q).lerp(vec(...Wt[Vt + 1], q), Jt / 10),
            ),
      )
      .map((Lt) => Lt.applyMatrix4(R));
    b(Be, 0.005, 1053460, 8, 200);
    b(
      Be.map((Lt) => Lt.clone().add(vec(0, 0.003, 0.0038))),
      0.001,
      8950159,
      5,
      200,
    );
  }
  for (let J of [1, -1]) {
    let st = [
      [0.392, 0.072],
      [0.366, 0.096],
      [0.186, 0.108],
      [0.186, 0.07],
    ].map(([ct, Pt]) => [ct * J, Pt]);
    f(plate(J > 0 ? st : [...st].reverse(), 0.046, 0.002, 1316890, 3818310, -0.01), R);
    V(
      [
        [0.194 * J, 0.0735],
        [0.194 * J, 0.1035],
        [0.364 * J, 0.0925],
        [0.384 * J, 0.0755],
      ],
      0.005 * -J,
      u(R, 0, 0, 0.0366),
    );
    V(
      [
        [0.194 * J, 0.0735],
        [0.384 * J, 0.0755],
      ],
      -0.004,
      u(R, 0, 0, 0.0366),
    );
    for (let ct of [0.215, 0.35]) {
      v(u(R, 0, 0, 0.036), ct * J, 0.088, 0.0036);
    }
  }
  o(new THREE.TorusGeometry(0.013, 0.003, 10, 28), 12173246, u(R, -0.254, 0.088, 0.04));
  o(new THREE.CylinderGeometry(0.0105, 0.0115, 0.01, 24).rotateX(Math.PI / 2), 8003350, u(R, -0.254, 0.088, 0.039));
  m(u(R, 0, 0, 0.036), 0.262, 0.085, true, 11741210);
  E(0.4, 0.04, u(R, -0.29, 0.088, 0.0368), 1024, [
    ['EXT', -0.012, 0.0085, 5],
    ['STORES', -0.012, 0.001, 5],
    ['JETT', -0.012, -0.0065, 5],
  ]);
  E(0.4, 0.04, u(R, 0.29, 0.088, 0.0368), 1024, [
    ['FIRE', 0.018, 0.0085, 5],
    ['EXTING', 0.018, 0.001, 5],
    ['DISCH', 0.018, -0.0065, 5],
    ['L', -0.042, 0.006, 4.6],
    ['R', -0.014, 0.006, 4.6],
  ]);
  [
    ['L ENG', -0.118],
    ['APU', 0],
    ['R ENG', 0.118],
  ].forEach(([J, st]) => {
    let ct = u(R, st, 0.113, 0.078);
    o(new THREE.CylinderGeometry(0.0105, 0.0105, 0.078, 26).rotateZ(Math.PI / 2), 1513754, ct);
    for (let Jt of [1, -1]) {
      o(new THREE.CylinderGeometry(0.0112, 0.0112, 0.004, 26).rotateZ(Math.PI / 2), 9211784, u(ct, 0.039 * Jt, 0));
    }
    f(plate(rectShape(0.026, 0.013), 0.06, 0.003, 2369835, 5858410, -0.064), ct);
    let Pt = c(0.074, 0.03, 512);
    let Dt = Pt.g;
    let ce = Pt.c.width;
    let Gt = Pt.c.height;
    Dt.fillStyle = '#141617';
    Dt.fillRect(0, 0, ce, Gt);
    Dt.save();
    Dt.beginPath();
    Dt.rect(0, Gt * 0.6, ce, Gt * 0.4);
    Dt.clip();
    for (let Jt = -2; Jt < 24; Jt++) {
      Dt.fillStyle = Jt & 1 ? '#141617' : '#c9942a';
      Dt.beginPath();
      Dt.moveTo(Jt * 26, Gt * 0.6);
      Dt.lineTo(Jt * 26 + 26, Gt * 0.6);
      Dt.lineTo(Jt * 26 - 14, Gt);
      Dt.lineTo(Jt * 26 - 40, Gt);
      Dt.fill();
    }
    Dt.restore();
    Dt.fillStyle = '#eef1ea';
    Dt.textBaseline = 'middle';
    Dt.textAlign = 'center';
    Dt.font = panelFont(58);
    Dt.fillText('FIRE', ce * 0.16, Gt * 0.32);
    Dt.fillText('PULL', ce * 0.84, Gt * 0.32);
    Dt.font = panelFont(J === 'APU' ? 50 : 38);
    if (J === 'APU') {
      Dt.fillText('<APU>', ce / 2, Gt * 0.32);
    } else {
      Dt.fillText(J[0], ce / 2, Gt * 0.19);
      Dt.fillText('ENG', ce / 2, Gt * 0.43);
    }
    let Be = new THREE.CylinderGeometry(0.0108, 0.0108, 0.074, 26, 1, true, -0.2, 2.9).rotateZ(Math.PI / 2);
    let Lt = Be.attributes.uv;
    let Vt = [];
    for (let Jt = 0; Jt < Lt.count; Jt++) {
      Vt.push(Lt.getX(Jt), Lt.getY(Jt));
    }
    let Wt = Be.attributes.position;
    for (let Jt = 0; Jt < Lt.count; Jt++) {
      let ci = Math.atan2(Wt.getZ(Jt), Wt.getY(Jt));
      Lt.setXY(Jt, Wt.getX(Jt) / 0.074 + 0.5, 1 - clamp((ci + 0.1) / 2.7, 0, 1));
    }
    let de = new THREE.Mesh(
      Be,
      new THREE.MeshStandardMaterial({
        map: Pt.t,
        roughness: 0.55,
        side: THREE.DoubleSide,
      }),
    );
    de.applyMatrix4(ct);
    i.add(de);
  });
  let X = u(R, 0, 0.156, 0.046);
  let et = (J) => -0.094 + J * 0.0232;
  let it = [0.0108, -0.0118];
  let bt = [
    ['1', '2', '3', '4', '5', 'HACK'],
    ['6', '7', '8', '9', '0', 'FUNC'],
  ];
  let It = {};
  let k = {};
  let U = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.55,
    metalness: 0.06,
  });
  f(
    plate(
      [
        [0.12, -0.029],
        [0.12, 0.02],
        [0.112, 0.028],
        [-0.112, 0.028],
        [-0.12, 0.02],
        [-0.12, -0.029],
      ],
      0.11,
      0.003,
      1711648,
      5858410,
      -0.11,
    ),
    X,
  );
  for (let J of [-0.113, 0.113]) {
    for (let st of [-0.022, 0.02]) {
      v(X, J, st, 0.0028);
    }
  }
  bt.forEach((J, st) =>
    J.forEach((ct, Pt) => {
      let Dt = et(Pt);
      let ce = it[st];
      let Gt = Pt > 4 ? 0.02 : 0.0172;
      let Be = Dt + (Pt > 4 ? 0.003 : 0);
      if ('146'.includes(ct) && ct.length === 1) {
        f(plate(rectShape(Gt + 0.0035, 0.0205), 0.0016, 0.0005, 329223, 2106922), u(X, Be, ce));
        let Lt = new THREE.Mesh(plate(rectShape(Gt, 0.0172), 0.0066, 0.0014, A10_WHITE, 15922674), U);
        let Vt = new THREE.Group();
        Lt.castShadow = Lt.receiveShadow = true;
        Vt.add(Lt);
        Vt.applyMatrix4(u(X, Be, ce, 0.0008));
        i.add(Vt);
        k[ct] = Lt;
        It[ct] = vec(Be, ce, 0.008).applyMatrix4(X);
      } else {
        f(plate(rectShape(Gt + 0.0035, 0.0205), 0.0016, 0.0005, 329223, 2106922), u(X, Be, ce));
        f(plate(rectShape(Gt, 0.0172), 0.0066, 0.0014, A10_WHITE, 15922674), u(X, Be, ce, 0.0008));
      }
    }),
  );
  for (let J = 0; J < 4; J++) {
    let st = 0.0545 + J * 0.0165;
    f(plate(rectShape(0.0125, 0.03), 0.007, 0.0016, A10_WHITE, 15922674), u(X, st, 0.0045));
    o(boxAt(0.0035, 0.008, 0.0004, st, 0.0115, 0.0072), 2238250, X);
    o(boxAt(0.006, 0.0012, 0.0004, st, -0.003, 0.0072), 2238250, X);
  }
  let Y = (J) => (st, ct, Pt) => {
    let Dt = ct / 0.15;
    st.fillStyle = J;
    st.textAlign = 'center';
    st.textBaseline = 'middle';
    bt.forEach((ce, Gt) =>
      ce.forEach((Be, Lt) => {
        st.font = panelFont(Be.length > 1 ? 40 : 72);
        st.fillText(Be, (et(Lt) + (Lt > 4 ? 0.003 : 0) + 0.108) * Dt, Pt / 2 - it[Gt] * Dt + 3);
      }),
    );
  };
  d(0.15, 0.046, u(X, -0.033, 0, 0.0078), 1024, Y('#15191a'), 0.95);
  let j = c(0.15, 0.046, 1024);
  j.g.fillStyle = '#000';
  j.g.fillRect(0, 0, j.c.width, j.c.height);
  Y('#8dffb4')(j.g, j.c.width, j.c.height);
  let D = new THREE.MeshBasicMaterial({
    map: j.t,
    transparent: true,
    depthWrite: false,
    ...GLASS_BLEND,
  });
  let G = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.046), D);
  G.applyMatrix4(u(X, -0.033, 0, 0.008));
  G.visible = false;
  i.add(G);
  E(0.235, 0.054, u(X, 0, 0, 0.0006), 1024, [
    ['STEER', 0.0545, -0.017, 3.8],
    ['DATA', 0.071, -0.017, 3.8],
    ['SEL', 0.0875, -0.017, 3.8],
    ['DEPR', 0.104, -0.017, 3.8],
  ]);
  let Q = I(0, 0.058, 0.124, 0.042, 0.014, A10_LIGHT);
  let K = h(0.108, 0.026, 0, 0.0605, 0.0146, 640, L);
  for (let J = 0; J < 6; J++) {
    S(Q, -0.045 + J * 0.018, -0.0148, 0.0036, J, 0.007, true);
  }
  I(0, -0.032, 0.132, 0.13, 0.012, A10_LIGHT);
  let ot = h(0.114, 0.114, 0, -0.0305, 0.0128, 400, L);
  T(new THREE.PlaneGeometry(0.114, 0.114), u(R, 0, -0.0305, 0.0145));
  o(new THREE.TorusGeometry(0.0535, 0.003, 8, 60), 724238, u(R, 0, -0.0305, 0.0135));
  S(u(R, 0, 0, 0.012), 0.052, -0.085, 0.0085, 0.9, 0.018, true);
  I(0, -0.158, 0.132, 0.114, 0.011, A10_LIGHT);
  let rt = h(0.1, 0.1, 0, -0.157, 0.0118, 320, L);
  T(new THREE.PlaneGeometry(0.1, 0.1), u(R, 0, -0.157, 0.0135));
  for (let J of [1, -1]) {
    S(u(R, 0, 0, 0.011), 0.056 * J, -0.202, 0.0068, J, 0.014, true);
  }
  {
    let J = I(0, -0.243, 0.132, 0.048, 0.01, A10_LIGHT);
    ['HARS', 'EGI', 'TISL', 'STR PT', 'ANCHR', 'TCN', 'ILS'].forEach((st, ct) =>
      g(J, -0.047 + (ct > 2 ? ct - 3 : ct) * 0.0265, ct > 2 ? -0.0115 : 0.0115, 0.023, 0.017, 10354554, ct === 1 || ct === 3 ? 1.3 : 0.12),
    );
    E(
      0.13,
      0.046,
      J.clone().multiply(placed(0, 0, 0.0088)),
      640,
      ['HARS', 'EGI', 'TISL', 'STR PT', 'ANCHR', 'TCN', 'ILS'].map((st, ct) => [
        st,
        -0.047 + (ct > 2 ? ct - 3 : ct) * 0.0265,
        (ct > 2 ? -0.0115 : 0.0115) + 0.0035,
        4,
      ]),
    );
    S(J, 0.054, 0.01, 0.0058, 1, 0.012, true);
    S(J, 0.054, -0.01, 0.0058, 2, 0.012, true);
  }
  let Z = I(-0.118, 0.036, 0.084, 0.084);
  let xt = h(0.074, 0.074, -0.118, 0.036, 0.0106, 300, L);
  xt.q.geometry = new THREE.CircleGeometry(0.037, 40);
  T(new THREE.CircleGeometry(0.037, 32), u(R, -0.118, 0.036, 0.0125));
  S(Z, 0.0355, 0.0355, 0.0042, 0.5, 0.008, true);
  let Rt = I(-0.118, -0.051, 0.084, 0.084);
  let vt = p(Rt, 0, 0, 0.036, {
    max: 550,
    step: 100,
    minor: 5,
    div: 100,
    a0: -78,
    sweep: 324,
    t1: 'KNOTS',
    t2: 'x100',
    red: [450, 462],
  });
  let Ft = I(-0.118, -0.125, 0.084, 0.058);
  o(boxAt(0.044, 0.012, 0.001, 0, 0.008, 0.0005), 329223, Ft);
  let zt = I(-0.118, -0.193, 0.084, 0.07);
  let qt = p(zt, 0.004, 0, 0.028, {
    max: 30,
    step: 5,
    minor: 5,
    a0: 140,
    sweep: 260,
    t1: 'AOA',
    t2: 'UNITS',
    arcs: [
      [17, 21, '#5fd46a'],
      [21, 24, '#e8c33a'],
    ],
  });
  E(0.08, 0.056, Ft.clone().multiply(placed(0, 0, 0.0016)), 320, [
    ['305.000', 0, 0.008, 7],
    ['UHF', 0, -0.012, 5.4],
  ]);
  let we = I(0.12, 0.034, 0.088, 0.088);
  let Ye = p(we, 0, 0, 0.038, {
    start: -6,
    max: 6,
    step: 2,
    minor: 4,
    a0: 10,
    sweep: 340,
    abs: true,
    t1: 'CLIMB',
    t2: 'M/S x10',
    back: '#141726',
  });
  let oe = I(0.12, -0.056, 0.088, 0.088);
  let Ht = p(oe, 0, 0, 0.038, {
    max: 10,
    step: 1,
    minor: 5,
    a0: -90,
    sweep: 360,
    t1: '',
    t2: '100 M',
  });
  let he = h(0.033, 0.0125, 0.116, -0.05, 0.0202, 160, L);
  S(oe, 0.035, -0.035, 0.0045, 0.8, 0.009, true);
  S(we, 0.0365, -0.0365, 0.0036, 0.2, 0.007, true);
  let Ue = (J, st, ct) => {
    let Pt = u(R, J, st);
    f(frame(cutCorners(ct + 0.05, ct + 0.054, 0.01), cutCorners(ct, ct, 0.002), 0.022, 0.0028, 0.008, 1382683, 5858410), Pt);
    let Dt = u(R, J, st, 0.022);
    for (let Gt = 0; Gt < 5; Gt++) {
      let Be = (Gt - 2) * 0.0218;
      let Lt = ct / 2 + 0.013;
      for (let [Vt, Wt] of [
        [Be, Lt + 0.0015],
        [Be, -Lt - 0.0015],
        [Lt, Be],
        [-Lt, Be],
      ]) {
        f(plate(rectShape(0.0118, 0.0118), 0.0055, 0.0016, 10135214, 14213348), u(Dt, Vt, Wt));
        o(boxAt(0.0066, 0.0066, 0.0004, Vt, Wt, 0.0056), 2106922, Dt);
      }
    }
    for (let [Gt, Be, Lt] of [
      [-1, 1],
      [1, 1],
      [-1, -1],
      [1, -1],
    ]) {
      f(plate(rectShape(0.0105, 0.017), 0.006, 0.0018, 5859695, 11122363), u(Dt, Gt * (ct / 2 + 0.013), Be * (ct / 2 + 0.0085)));
    }
    S(Dt, -ct / 2 - 0.008, -ct / 2 - 0.0205, 0.0052, 0.6, 0.01);
    let ce = h(ct, ct, J, st, 0.0162, 512, L);
    T(new THREE.PlaneGeometry(ct, ct), u(R, J, st, 0.017));
    return ce;
  };
  let Oi = Ue(-0.252, -0.01, 0.118);
  let te = Ue(0.256, -0.01, 0.122);
  {
    f(plate(cutCorners(0.216, 0.16, 0.004), 0.008, 0.002, 1053460, 8354406), u(R, 0.187, -0.187));
    let J = u(R, 0, 0, 0.008);
    for (let st of [0.084, 0.187, 0.29]) {
      for (let ct of [-0.112, -0.262]) {
        v(J, st, ct);
      }
    }
  }
  let Qe = u(R, 0, 0, 0.008);
  let Fe = 0.0212;
  let Si = (J) => 0.1085 + (J % 4) * 0.0523;
  let Di = (J) => -0.137 - ((J / 4) | 0) * 0.05;
  let tt = [
    ['TEMP', 1000, 200],
    ['TEMP', 1000, 200],
    ['FAN', 110, 20],
    ['FAN', 110, 20],
    ['CORE', 110, 20],
    ['CORE', 110, 20],
    ['FLOW', 50, 10],
    ['FLOW', 50, 10],
    ['OIL', 100, 20],
    ['OIL', 100, 20],
    ['APU', 120, 20],
    ['TEMP', 10, 2],
  ].map(([J, st, ct], Pt) =>
    p(Qe, Si(Pt), Di(Pt), Fe, {
      max: st,
      step: ct,
      minor: 4,
      div: st === 1000 ? 100 : 1,
      a0: -215 + (Pt & 1) * 12,
      sweep: 290,
      t1: J,
      rim: Pt === 10 ? 5858410 : 2795453,
      arcs:
        Pt === 10
          ? []
          : [
              [st * 0.22, st * 0.84, A10_CYAN],
              [st * 0.86, st * 0.92, '#e36bb0'],
            ],
      white: false,
    }),
  );
  f(plate(cutCorners(0.09, 0.17, 0.005), 0.006, 0.002, 1382682, 5858410), u(R, 0.352, -0.187));
  let Ii = p(u(R, 0, 0, 0.006), 0.352, -0.148, 0.034, {
    max: 6,
    step: 1,
    minor: 5,
    a0: 120,
    sweep: 300,
    t1: 'FUEL',
    t2: 'LBS x1000',
  });
  S(u(R, 0, 0, 0.006), 0.352, -0.229, 0.015, 0.3, 0.022);
  E(0.09, 0.17, u(R, 0.352, -0.187, 0.0068), 320, [
    ['FUEL DISPLAY SEL', 0, -0.012, 5],
    ['MAIN', 0.003, -0.0225, 5],
    ['INT', -0.027, -0.03, 5],
    ['WING', 0.03, -0.034, 5],
    ['EXT', 0.032, -0.05, 5],
  ]);
  f(plate(cutCorners(0.088, 0.186, 0.005), 0.008, 0.002, 1382682, 5858410), u(R, -0.368, -0.195));
  let li = u(R, -0.368, -0.195, 0.008);
  let Ri = p(li, -0.017, 0.005, 0.019, {
    max: 30,
    step: 10,
    minor: 2,
    a0: -90,
    sweep: 130,
    t1: 'FLAPS',
  });
  {
    let J = u(li, 0.022, 0.06);
    f(plate(rectShape(0.026, 0.034), 0.001, 0.0004, 14267946, 14267946), J);
    V(
      [
        [-0.013, -0.017],
        [-0.013, 0.017],
        [0.013, 0.017],
        [0.013, -0.017],
        [-0.013, -0.017],
      ],
      -0.005,
      u(J, 0, 0, 0.0013),
    );
    o(new THREE.CylinderGeometry(0.0058, 0.0064, 0.01, 18).rotateX(Math.PI / 2), 11741210, u(J, 0, -0.002, 0.005));
  }
  let Qn = [
    [-0.017, 0.076],
    [-0.028, 0.058],
    [-0.006, 0.058],
  ].map(([J, st]) => {
    let ct = new THREE.MeshBasicMaterial({
      color: 793106,
    });
    let Pt = new THREE.Mesh(new THREE.SphereGeometry(0.0046, 14, 10), ct);
    Pt.position.copy(vec(J, st, 0.002).applyMatrix4(li));
    i.add(Pt);
    return ct;
  });
  let In = new THREE.Group();
  In.position.copy(vec(0.015, -0.025, 0.004).applyMatrix4(li));
  i.add(In);
  In.add(new THREE.Mesh(merge([tint(new THREE.CylinderGeometry(0.0036, 0.0048, 0.05, 12).translate(0, 0.025, 0.01), 10134428)]), U));
  let tr = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.011, 0.022, 8, 18).translate(0, 0.06, 0.012),
    new THREE.MeshPhysicalMaterial({
      color: 13226704,
      roughness: 0.12,
      metalness: 0,
      emissive: 16726544,
      emissiveIntensity: 0,
    }),
  );
  In.add(tr);
  E(0.088, 0.186, li.clone().multiply(placed(0, 0, 0.0006)), 384, [
    ['LDG GEAR', 0.016, -0.042, 5],
    ['DOWNLOCK', 0.022, 0.083, 4.4],
    ['SAFE', -0.017, 0.042, 4.4],
    ['L', -0.035, 0.058, 4.4],
    ['R', 0.0005, 0.058, 4.4],
    ['N', -0.017, 0.085, 4.4],
    ['LIGHTS', -0.017, -0.045, 4.4],
  ]);
  m(li, -0.017, -0.062, true);
  m(li, 0.016, -0.062, false);
  f(plate(cutCorners(0.15, 0.176, 0.005), 0.008, 0.002, 1382682, 5858410), u(R, -0.244, -0.197));
  let Zi = u(R, -0.244, -0.197, 0.008);
  let jr = [
    ['MASTER', 'GUN/PAC', 'LASER', 'TGP'],
    ['CICU', 'JTRS', 'IFFCC', 'HUD'],
    ['ALT SCE', 'RDR ALT', 'FD', 'TVV'],
  ];
  jr.forEach((J, st) =>
    J.forEach((ct, Pt) => {
      let Dt = -0.054 + Pt * 0.036;
      let ce = 0.058 - st * 0.05;
      if (st === 0 && Pt < 2) {
        M(Zi, Dt, ce - 0.004);
      } else {
        o(new THREE.CylinderGeometry(0.0072, 0.008, 0.005, 14).rotateX(Math.PI / 2), 5858410, u(Zi, Dt, ce, 0.0025));
        o(
          new THREE.CylinderGeometry(0.0046, 0.0036, 0.03, 12).translate(0, 0.015, 0).rotateX(hash(Pt, st) < 0.7 ? 1.05 : 2),
          12894376,
          u(Zi, Dt, ce, 0.004),
        );
      }
    }),
  );
  E(
    0.15,
    0.176,
    Zi.clone().multiply(placed(0, 0, 0.0006)),
    640,
    jr.flatMap((J, st) => J.map((ct, Pt) => [ct, -0.054 + Pt * 0.036, 0.058 - st * 0.05 - 0.0215, 4.6])),
    [
      [
        [-0.07, 0.076],
        [0.07, 0.076],
      ],
      [
        [-0.07, 0.026],
        [0.07, 0.026],
      ],
      [
        [-0.07, -0.024],
        [0.07, -0.024],
      ],
    ],
  );
  {
    let J = placed(0, -0.7, -0.735, -0.1);
    f(plate(cutCorners(0.168, 0.2, 0.006), 0.02, 0.003, 1382682, 8358540, -0.012), J);
    let st = u(J, 0, 0, 0.008);
    S(st, -0.052, 0.06, 0.0125, 1.1, 0.018);
    m(st, 0, 0.062, true);
    m(st, 0.052, 0.06, false);
    for (let ct = 0; ct < 4; ct++) {
      f(plate(rectShape(0.02, 0.02), 0.004, 0.0012, 2304299, 5858410), u(st, -0.054 + ct * 0.034, 0.014));
    }
    o(boxAt(0.07, 0.018, 0.002, -0.016, -0.028, 0.001), 329223, st);
    for (let ct = 0; ct < 4; ct++) {
      f(plate(rectShape(0.0125, 0.015), 0.004, 0.001, 2764851, 9082265), u(st, -0.04 + ct * 0.016, -0.028));
    }
    m(st, 0.054, -0.028, true);
    for (let ct = 0; ct < 5; ct++) {
      m(st, -0.06 + ct * 0.03, -0.07, ct & 1);
    }
    E(0.166, 0.198, st.clone().multiply(placed(0, 0, 0.0006)), 512, [
      ['MODE', -0.052, 0.084, 5],
      ['SLANT RNG', 0, 0.086, 5],
      ['ALT ABV TGT', 0.052, 0.086, 5],
      ['CODE SELECT', -0.016, -0.01, 5],
      ['AILERON', -0.045, -0.05, 5],
      ['SPEED BRAKE', 0.03, -0.05, 5],
    ]);
  }
  let cr = placed(-0.575, -0.478, -0.56, -Math.PI / 2 + 0.2);
  let nt = placed(0.575, -0.478, -0.56, -Math.PI / 2 + 0.2);
  for (let J of [cr, nt]) {
    f(plate(cutCorners(0.28, 0.3, 0.01), 0.016, 0.003, A10_GREY, A10_LIGHT, -0.016), J);
  }
  f(plate(cutCorners(0.236, 0.252, 0.006), 0.008, 0.002, 1382682, 5858410), cr);
  let Ct = u(cr, 0, 0, 0.008);
  for (let J = 0; J < 6; J++) {
    for (let st = 0; st < 4; st++) {
      let ct = -0.09 + J * 0.036;
      let Pt = 0.088 - st * 0.056;
      let Dt = hash(J * 3 + 5, st * 7 + 2);
      if (Dt < 0.42) {
        m(Ct, ct, Pt, Dt < 0.28);
      } else {
        if (Dt < 0.52) {
          M(Ct, ct, Pt - 0.004);
        } else {
          if (Dt < 0.8) {
            S(Ct, ct, Pt, 0.011, Dt * 14, 0.017, Dt < 0.66);
          } else {
            g(Ct, ct, Pt, 0.024, 0.02, Dt < 0.9 ? 16761402 : 10354554, Dt < 0.86 ? 0.3 : 1.2);
          }
        }
      }
    }
  }
  E(
    0.236,
    0.252,
    Ct.clone().multiply(placed(0, 0, 0.0006)),
    1024,
    [
      'EMER FLAP',
      'ELEV',
      'AIL',
      'PITCH',
      'SPS',
      'ANTI-SKID',
      'L HYD',
      'R HYD',
      'CROSS',
      'MAN FUEL',
      'ENG L',
      'ENG R',
      'IGN L',
      'IGN R',
      'APU',
      'FLOW',
      'BOOST',
      'FILL',
      'YAW',
      'PITCH 1',
      'TRIM',
      'SAS L',
      'SAS R',
      'T/O TRIM',
    ].map((J, st) => [J, -0.09 + (st % 6) * 0.036, 0.088 - ((st / 6) | 0) * 0.056 - 0.0215, 4.4]),
    [
      [
        [-0.112, 0.06],
        [0.112, 0.06],
      ],
      [
        [-0.112, 0.004],
        [0.112, 0.004],
      ],
      [
        [-0.112, -0.052],
        [0.112, -0.052],
      ],
    ],
  );
  f(plate(cutCorners(0.176, 0.15, 0.005), 0.01, 0.003, 1053460, 8358540), u(nt, -0.03, -0.055));
  let Yt = C(u(nt, -0.03, -0.055, 0.006), 0.158, 0.13, 640);
  for (let J = 0; J < 6; J++) {
    o(new THREE.CylinderGeometry(0.005, 0.0062, 0.018, 12).rotateX(Math.PI / 2), 12170916, u(nt, -0.1 + J * 0.024, 0.052, 0.009));
  }
  S(nt, 0.062, 0.054, 0.0125, 0.9, 0.018);
  f(plate(cutCorners(0.21, 0.046, 0.004), 0.006, 0.0016, 1382682, 5858410), u(nt, -0.018, 0.054));
  let Te = p(nt, -0.08, 0.11, 0.02, {
    max: 5,
    step: 1,
    minor: 2,
    t1: 'HYD L',
    rim: 2795453,
    arcs: [[2.8, 3.4, A10_CYAN]],
  });
  let ti = p(nt, -0.032, 0.11, 0.02, {
    max: 5,
    step: 1,
    minor: 2,
    t1: 'HYD R',
    rim: 2795453,
    arcs: [[2.8, 3.4, A10_CYAN]],
  });
  let ni = p(nt, 0.016, 0.11, 0.02, {
    max: 5,
    step: 1,
    minor: 2,
    t1: 'OXY',
    t2: 'LITERS',
  });
  let _i = p(nt, 0.064, 0.11, 0.02, {
    max: 50,
    step: 10,
    minor: 2,
    t1: 'CABIN',
  });
  let Ni = p(nt, 0.106, -0.02, 0.022, {
    max: 12,
    step: 3,
    minor: 3,
    a0: -90,
    sweep: 360,
    t1: '',
  });
  let Ve = [
    ['UHF', 'VHF', 'FM', 'ILS', 'TCN', 'IFF', 'HM', 'CALL', 'AIM-9', 'VOL', 'GUARD', 'TONE'],
    ['PRESET', 'MAIN', 'BOTH', 'MNL', 'T/R', 'STATUS', 'LOAD', 'SQL', 'ON', 'OFF', 'FREQ', 'TEST'],
    ['CIPHER', 'ZERO', 'DELAY', 'FILL', 'PLAIN', 'C/RAD', 'REM', 'EXP', 'TD', 'BU', 'RV', 'PWR'],
    ['BAT', 'GEN L', 'GEN R', 'INV', 'APU GEN', 'EMER', 'STBY', 'AC', 'DC', 'CROSS', 'TIE', 'EXT'],
    ['PITOT', 'WINDSHLD', 'RAIN', 'BLEED', 'TEMP', 'FLOW', 'PRESS', 'DEFOG', 'OXY', 'CANOPY', 'MAIN', 'DUMP'],
    ['POS', 'FORM', 'ANTI', 'NAC', 'ENG INST', 'FLT INST', 'CONSL', 'FLOOD', 'SIG', 'AUX', 'BRT', 'DIM'],
  ];
  let Gi = [
    ['UHF RADIO', 'INTERCOM', 'KY-58'],
    ['CDU', 'ENVIRONMENT', 'LIGHTING'],
  ];
  let We;
  for (let J of [1, -1]) {
    sideTubes(J, y, [2304042, 8358538, 4870998, 2962229]);
    o(boxAt(0.29, 0.3, 1.32, 0.585 * J, -0.672, 0.06), 5199963);
    f(plate(rectShape(0.31, 1.22), 0.012, 0.003, A10_GREY, A10_LIGHT, -0.012), placed(0.58 * J, -0.506, 0.18, -Math.PI / 2));
    f(
      plate(rectShape(1.3, 0.07), 0.01, 0.003, 8358540, 13226448),
      new THREE.Matrix4().makeRotationY((-Math.PI / 2) * J).setPosition(0.424 * J, -0.512, 0.1),
    );
    let st = new THREE.Matrix4().makeRotationY((-Math.PI / 2) * J).setPosition(0.667 * J, -0.385, 0.02);
    f(plate(cutCorners(0.62, 0.15, 0.008), 0.005, 0.0016, 3356987, 8358540), st);
    let ct = u(st, 0, 0, 0.005);
    let Pt = [];
    for (let Lt = 0; Lt < 12; Lt++) {
      for (let Vt = 0; Vt < 2; Vt++) {
        let Wt = -0.27 + Lt * 0.049;
        let de = 0.03 - Vt * 0.052;
        let Jt = hash(Lt * 7 + J, Vt * 3 + 1);
        if (Jt < 0.78) {
          o(new THREE.CylinderGeometry(0.0085, 0.0085, 0.004, 14).rotateX(Math.PI / 2), 790031, u(ct, Wt, de, 0.002));
          o(new THREE.CylinderGeometry(0.0052, 0.0052, 0.013, 12).rotateX(Math.PI / 2), 1777441, u(ct, Wt, de, 0.008));
          l(new THREE.CylinderGeometry(0.0048, 0.0048, 0.0006, 12).rotateX(Math.PI / 2), 14673634, u(ct, Wt, de, 0.0148), 0.3);
        } else {
          m(ct, Wt, de, Jt < 0.9);
        }
        Pt.push([Ve[(Vt + (J > 0 ? 3 : 0)) % 6][Lt], Wt, de - 0.019, 4]);
      }
    }
    E(0.61, 0.145, u(ct, 0, 0, 0.0005), 1024, Pt);
    for (let Lt = 0; Lt < 3; Lt++) {
      b(
        [
          vec((0.664 + Lt * 0.01) * J, -0.3 - Lt * 0.006, -0.62),
          vec((0.672 + Lt * 0.008) * J, -0.318 - Lt * 0.01, -0.3),
          vec((0.674 + Lt * 0.006) * J, -0.306 - Lt * 0.012, 0.3),
          vec((0.676 + Lt * 0.004) * J, -0.316 - Lt * 0.01, 0.7),
        ],
        0.005 - Lt * 0.0008,
        [1053460, 4858902, 4016684][Lt],
        8,
        80,
      );
    }
    let Dt = placed(0.58 * J, -0.506, 0, -Math.PI / 2);
    let ce = [];
    let Gt = [];
    let Be = [];
    for (let Lt = 0; Lt < 3; Lt++) {
      let Vt = 0.07 - Lt * 0.238;
      f(plate(cutCorners(0.25, 0.23, 0.006), 0.008, 0.002, 1382682, 7174010), u(Dt, 0, Vt));
      let Wt = u(Dt, 0, 0, 0.008);
      for (let de of [-0.115, 0.115]) {
        for (let Jt of [-0.105, 0.105]) {
          v(Wt, de, Vt + Jt, 0.0046);
        }
      }
      Gt.push([
        [-0.106, Vt + 0.092],
        [0.106, Vt + 0.092],
      ]);
      ce.push([Gi[J < 0 ? 0 : 1][Lt], 0, Vt + 0.092, 6.4]);
      if (J > 0 && Lt === 0) {
        f(plate(cutCorners(0.15, 0.082, 0.004), 0.006, 0.002, 724238, 8358540), u(Wt, 0, Vt + 0.038));
        We = e.screen(0.134, 0.066, 0, 0, 0, 512, i);
        We.q.position.set(0, 0, 0);
        We.q.applyMatrix4(u(Wt, 0, Vt + 0.038, 0.0068));
        'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('').forEach((de, Jt) => {
          let ci = -0.099 + (Jt % 12) * 0.018;
          let xi = Vt - 0.022 - ((Jt / 12) | 0) * 0.022;
          f(plate(rectShape(0.015, 0.0165), 0.0055, 0.0014, 2304299, 8358540), u(Wt, ci, xi));
        });
        d(0.216, 0.066, u(Wt, 0, Vt - 0.044, 0.006), 1024, (de, Jt, ci) => {
          de.fillStyle = '#e8eee8';
          de.textAlign = 'center';
          de.textBaseline = 'middle';
          de.font = panelFont(56);
          'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
            .split('')
            .forEach((xi, vn) => de.fillText(xi, (((vn % 12) + 0.5) / 12) * Jt, ((((vn / 12) | 0) + 0.5) / 3) * ci + 3));
        });
        continue;
      }
      for (let de = 0; de < 5; de++) {
        for (let Jt = 0; Jt < 4; Jt++) {
          let ci = (de - 2) * 0.043;
          let xi = Vt + 0.064 - Jt * 0.046;
          let vn = hash(Lt * 5 + de + J * 4, Jt * 3 + Lt * 4 + 2);
          if (vn < 0.3) {
            m(Wt, ci, xi, vn < 0.19);
          } else {
            if (vn < 0.35) {
              M(Wt, ci, xi - 0.004);
            } else {
              if (vn < 0.8) {
                S(Wt, ci, xi, vn < 0.58 ? 0.0135 : 0.01, vn * 14, 0.017, vn < 0.66);
                Be.push([ci, xi, 0.03, 0.03]);
              } else {
                if (vn < 0.9) {
                  g(Wt, ci, xi, 0.026, 0.02, vn < 0.84 ? 16734780 : 10354554, 1.2);
                  Be.push([ci, xi, 0.026, 0.02]);
                } else {
                  x(Wt, ci, xi, 10354554, 1.7, 0.0045);
                }
              }
            }
          }
          if (de < 4 && Jt < 3) {
            ce.push([Ve[(Lt + (J > 0 ? 3 : 0)) % 6][de + Jt * 4], ci, xi - 0.0215, 4.2]);
          }
        }
      }
    }
    E(0.25, 0.71, u(Dt, 0, -0.168, 0.0086), 1024, ce, Gt, Be);
  }
  {
    let J = new THREE.CatmullRomCurve3([
      vec(0.47, -0.495, -0.02),
      vec(0.4, -0.44, -0.055),
      vec(0.3, -0.43, 0.01),
      vec(0.19, -0.42, 0.07),
      vec(0.09, -0.36, 0.07),
      vec(0.04, -0.26, 0.05),
    ]);
    o(new THREE.TubeGeometry(J, 90, 0.0095, 12), 3820076);
    for (let ct = 0; ct < 60; ct++) {
      let Pt = J.getPoint(ct / 60);
      let Dt = J.getTangent(ct / 60);
      o(
        new THREE.TorusGeometry(0.0097, 0.0013, 5, 12),
        ct % 2 ? 5597247 : 2898464,
        new THREE.Matrix4().compose(Pt, new THREE.Quaternion().setFromUnitVectors(vec(0, 0, 1), Dt), vec(1, 1, 1)),
      );
    }
    let st = [];
    for (let ct = 0; ct <= 260; ct++) {
      let Pt = ct / 260;
      let Dt = Pt * 26 * Math.PI * 2;
      st.push(vec(0.48 + Math.cos(Dt) * 0.014, -0.478 + Math.sin(Dt) * 0.014, 0.02 + Pt * 0.15));
    }
    o(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(st), 900, 0.0026, 5), 2906682);
  }
  let Ke = c(0.1, 0.15, 512);
  let ki = new THREE.MeshStandardMaterial({
    map: Ke.t,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  {
    let J = new THREE.PlaneGeometry(0.082, 0.14, 8, 8);
    let st = J.attributes.position;
    for (let Pt = 0; Pt < st.count; Pt++) {
      let Dt = st.getX(Pt) / 0.082;
      let ce = st.getY(Pt) / 0.14;
      st.setZ(Pt, 0.01 * Math.abs(Math.sin(Dt * 4.2)) + 0.012 * ce * Dt);
    }
    J.computeVertexNormals();
    let ct = new THREE.Mesh(J, ki);
    ct.applyMatrix4(R.clone().multiply(placed(-0.385, 0.012, 0.03, -0.1, 0.3)));
    ct.receiveShadow = ct.castShadow = true;
    i.add(ct);
    Ke.g.fillStyle = '#c9cfb4';
    Ke.g.fillRect(0, 0, 512, 768);
  }
  ejectionSeat(i, e, {
    grips: true,
  });
  o(boxAt(1.36, 0.03, 0.55, 0, -0.3, 0.7), 2304299);
  f(plate(cutCorners(0.6, 0.2, 0.02), 0.05, 0.006, 3356987, 8029577), placed(0, -0.285, 0.74, -Math.PI / 2));
  let Vi = (J, st) => {
    let ct = J.r;
    let Pt = J.w;
    _(
      J,
      [
        [ct, -0.034 * st, 1053460],
        [ct, 0.004 * st, 4870998],
        [ct + 0.004, 0.009 * st, 2040870],
        [ct + Pt * 0.3, 0.009 * st, 1119253],
        [ct + Pt * 0.34, 0.003 * st, 1843491],
        [ct + Pt * 0.66, 0.003 * st, 4870998],
        [ct + Pt * 0.7, 0.012 * st, 2369835],
        [ct + Pt * 0.93, 0.012 * st, 8222563],
        [ct + Pt, 0.004 * st, 2764592],
        [ct + Pt, -0.034 * st],
      ],
      -0.62,
      Math.PI + 0.62,
    );
  };
  Vi(A10_DASH, 1);
  Vi(
    {
      x: 0,
      y: -0.27,
      z: 0.47,
      r: 0.69,
      w: 0.05,
    },
    -1,
  );
  {
    let J = [];
    let st = [];
    for (let ct = 0; ct < 330; ct++) {
      let Pt = mix(-0.3, Math.PI + 0.3, hash(ct, 1));
      let Dt = hash(ct, 2) < 0.35;
      let ce = 0.0008 + hash(ct, 5) * 0.0026;
      let Gt = A10_DASH.r + (Dt ? hash(ct, 3) * 0.006 : A10_DASH.w * (0.735 + (1 - hash(ct, 3) ** 3) * 0.145));
      let Be = 0.002 + hash(ct, 4) ** 3 * 0.016;
      let Lt = A10_DASH.z + (Dt ? 0.0095 : 0.0126);
      let Vt = new THREE.Color([12168836, 10133658, 9406054, 13223078][ct & 3]);
      let Wt = (Jt, ci) => [A10_DASH.x + Math.cos(Jt) * ci, A10_DASH.y + Math.sin(Jt) * ci, Lt];
      let de = Be / A10_DASH.r;
      addQuad(J, st, Wt(Pt, Gt), Wt(Pt + de * 0.7, Gt + ce * 0.2), Wt(Pt + de, Gt + ce), Wt(Pt + de * 0.2, Gt + ce * 0.8), Vt);
    }
    f(meshOf(J, st));
  }
  for (let J = 0; J < 44; J++) {
    let st = mix(-0.25, Math.PI + 0.25, J / 43);
    o(
      new THREE.CylinderGeometry(0.0036, 0.0042, 0.003, 10).rotateX(Math.PI / 2),
      5858410,
      new THREE.Matrix4().makeTranslation(
        A10_DASH.x + Math.cos(st) * (A10_DASH.r + A10_DASH.w * 0.5),
        A10_DASH.y + Math.sin(st) * (A10_DASH.r + A10_DASH.w * 0.5),
        A10_DASH.z + 0.004,
      ),
    );
  }
  let B = new THREE.MeshStandardMaterial({
    color: 11055544,
    metalness: 1,
    roughness: 0.04,
    envMapIntensity: 1.5,
    side: THREE.DoubleSide,
  });
  for (let [J, st] of [
    [Math.PI / 2, 0.42],
    [0.62, 0.46],
    [Math.PI - 0.62, 0.46],
  ]) {
    let ct = A10_DASH.r + 0.006;
    let Pt = A10_DASH.r + A10_DASH.w * 0.74;
    f(
      tint(new THREE.RingGeometry(ct - 0.005, Pt + 0.005, 36, 1, J - st / 2 - 0.008, st + 0.016), 1053460),
      new THREE.Matrix4().makeTranslation(A10_DASH.x, A10_DASH.y, A10_DASH.z + 0.0145),
    );
    let Dt = new THREE.RingGeometry(ct, Pt, 36, 3, J - st / 2, st);
    let ce = Dt.attributes.position;
    let Gt = Dt.attributes.normal;
    for (let Lt = 0; Lt < ce.count; Lt++) {
      let Vt = ce.getX(Lt);
      let Wt = ce.getY(Lt);
      let de = Math.hypot(Vt, Wt);
      let Jt = ((de - ct) / (Pt - ct) - 0.5) * 0.55;
      let ci = ((Math.atan2(Wt, Vt) - J) / st) * 1.1;
      let xi = vec((Vt / de) * Jt - (Wt / de) * ci, (Wt / de) * Jt + (Vt / de) * ci, 1).normalize();
      Gt.setXYZ(Lt, xi.x, xi.y, xi.z);
    }
    let Be = new THREE.Mesh(Dt, B);
    Be.position.set(A10_DASH.x, A10_DASH.y, A10_DASH.z + 0.0165);
    i.add(Be);
  }
  for (let J of [Math.PI - 0.085, Math.PI + 0.015]) {
    let st = new THREE.Matrix4().makeTranslation(
      A10_DASH.x + Math.cos(J) * (A10_DASH.r + A10_DASH.w * 0.42),
      A10_DASH.y + Math.sin(J) * (A10_DASH.r + A10_DASH.w * 0.42),
      A10_DASH.z + 0.01,
    );
    f(plate(cutCorners(0.05, 0.056, 0.004), 0.02, 0.002, 1382682, 5858410), st);
    m(u(st, 0, 0, 0.02), 0, -0.004, J < 3.1, 13883606);
    F(u(st, 0, 0, 0.02), 0.05, 0.056, 0.0024);
    E(
      0.05,
      0.056,
      u(st, 0, 0, 0.0206),
      256,
      J < 3.1
        ? [
            ['AVIONICS', 0, 0.019, 5],
            ['OFF', 0, -0.021, 5],
          ]
        : [
            ['FLOOD', 0, 0.019, 5],
            ['ON', 0, -0.021, 5],
          ],
    );
  }
  {
    let st = [
      [-0.352, -0.36],
      [-0.35, 0.3],
      [-0.33, 0.385],
      [-0.285, 0.44],
      [-0.215, 0.462],
      [0.215, 0.462],
      [0.285, 0.44],
      [0.33, 0.385],
      [0.35, 0.3],
      [0.352, -0.36],
    ];
    let ct = [
      [-0.392, -0.36],
      [-0.412, 0.1],
      [-0.44, 0.33],
      [-0.452, 0.5],
      [-0.25, 0.56],
      [0.25, 0.56],
      [0.452, 0.5],
      [0.44, 0.33],
      [0.412, 0.1],
      [0.392, -0.36],
    ];
    let Pt = [];
    let Dt = [];
    let ce = new THREE.Color(2040870);
    let Gt = new THREE.Color(3356987);
    let Be = new THREE.Color(5858410);
    for (let Lt = 0; Lt < st.length - 1; Lt++) {
      let Vt = st[Lt];
      let Wt = st[Lt + 1];
      let de = ct[Lt];
      let Jt = ct[Lt + 1];
      let ci = (xi, vn, la) => [mix(xi[0], vn[0], la), mix(xi[1], vn[1], la)];
      addQuad(
        Pt,
        Dt,
        [...Vt, -1.17 + 0.04],
        [...Wt, -1.17 + 0.04],
        [...ci(Wt, Jt, 0.14), -1.17 + 0.05],
        [...ci(Vt, de, 0.14), -1.17 + 0.05],
        Be,
      );
      addQuad(
        Pt,
        Dt,
        [...ci(Vt, de, 0.14), -1.17 + 0.05],
        [...ci(Wt, Jt, 0.14), -1.17 + 0.05],
        [...Jt, -1.17 + 0.05],
        [...de, -1.17 + 0.05],
        ce,
      );
      addQuad(Pt, Dt, [...Vt, -1.17], [...Wt, -1.17], [...Wt, -1.17 + 0.04], [...Vt, -1.17 + 0.04], Gt);
    }
    f(meshOf(Pt, Dt));
    for (let Lt of [1, -1]) {
      for (let Vt = 0; Vt < 7; Vt++) {
        o(
          new THREE.CylinderGeometry(0.005, 0.0056, 0.004, 10).rotateX(Math.PI / 2),
          5858410,
          placed((0.382 + Vt * 0.006) * Lt, -0.16 + Vt * 0.092, -1.17 + 0.051),
        );
      }
    }
  }
  let at = (J) => {
    let st = placed(0.405 * J, 0.172, -1);
    f(plate(cutCorners(0.104, 0.104, 0.01), 0.07, 0.004, 1382682, 5858410, -0.066), st);
    F(u(st, 0, 0, 0.004), 0.1, 0.1, 0.0036);
    f(plate(cutCorners(0.06, 0.044, 0.006), 0.05, 0.003, 1119253, 4870998, -0.05), placed(0.405 * J, 0.092, -1));
    b(
      [vec(0.45 * J, 0.2, -1.04), vec(0.475 * J, 0.14, -1.03), vec(0.455 * J, 0.02, -1.05), vec(0.43 * J, -0.12, -1.1)],
      0.004,
      724238,
      8,
      40,
    );
    return u(st, 0, 0, 0.004);
  };
  let ut = at(-1);
  let yt = at(1);
  let dt = p(ut, 0, 0, 0.042, {
    start: -5,
    max: 10,
    step: 2.5,
    minor: 5,
    a0: 95,
    sweep: 290,
    t1: 'G METER',
    t2: '',
  });
  o(new THREE.CylinderGeometry(0.044, 0.046, 0.008, 40).rotateX(Math.PI / 2), 724238, u(yt, 0, 0, 0.004));
  let At = c(0.056, 0.036, 256);
  let Bt = new THREE.Mesh(
    new THREE.PlaneGeometry(0.056, 0.036),
    new THREE.MeshBasicMaterial({
      map: At.t,
    }),
  );
  Bt.applyMatrix4(u(yt, 0, 0, 0.0085));
  i.add(Bt);
  a.push([Bt.material, 0.9]);
  T(new THREE.CircleGeometry(0.038, 32), u(yt, 0, 0, 0.01));
  let Xt = (J, st, ct) => {
    let Pt = new THREE.MeshBasicMaterial({
      color: 723980,
    });
    let Dt = new THREE.Mesh(ct, Pt);
    Dt.position.set(J, st, -0.9985);
    i.add(Dt);
    return Pt;
  };
  let se = (J) => {
    let st = new THREE.Shape();
    st.moveTo(-0.01, 0.005 * J);
    st.lineTo(0, -0.005 * J);
    st.lineTo(0.01, 0.005 * J);
    st.lineTo(0.01, 0);
    st.lineTo(0, -0.01 * J);
    st.lineTo(-0.01, 0);
    return new THREE.ShapeGeometry(st);
  };
  let Se = [Xt(-0.405, 0.106, se(1)), Xt(-0.405, 0.092, new THREE.RingGeometry(0.003, 0.0056, 20)), Xt(-0.405, 0.078, se(-1))];
  let Ne = [0.012, 0, -0.012].map((J) => Xt(0.405, 0.092 + J, new THREE.PlaneGeometry(0.034, 0.009)));
  let ue = placed(0, -0.205, -1, -0.12);
  let me = 0.236;
  let gi = 0.44;
  let ui = new THREE.Shape();
  ui.moveTo(-me + 0.018, 0);
  ui.lineTo(me - 0.018, 0);
  ui.lineTo(me, gi - 0.055);
  ui.lineTo(me - 0.04, gi);
  ui.lineTo(-me + 0.04, gi);
  ui.lineTo(-me, gi - 0.055);
  ui.closePath();
  o(boxAt(0.44, 0.08, 0.24, 0, -0.262, -0.94), 1382682);
  o(boxAt(0.5, 0.012, 0.028, 0, -0.002, 0), BLACK_PAINT, ue);
  for (let J of [1, -1]) {
    let st = [
      [0.02, -0.05],
      [0.022, 0.33],
      [-0.002, 0.34],
      [-0.024, -0.05],
    ];
    f(
      plate(J > 0 ? st : st.map(([ct, Pt]) => [-ct, Pt]).reverse(), 0.05, 0.004, 2369835, 7174010, -0.016),
      ue.clone().multiply(placed((me + 0.006) * J, 0, 0)),
    );
    for (let ct of [0.02, 0.16, 0.3]) {
      v(u(ue, 0, 0, 0.034), (me + 0.012) * J, ct, 0.0036);
    }
  }
  let Wi = (J) => {
    let st = ui.getPoints(2).flatMap((ct, Pt, Dt) => {
      let ce = Dt[(Pt + 1) % Dt.length];
      let Gt = Math.max(1, Math.round(ct.distanceTo(ce) / 0.012));
      return Array.from(
        {
          length: Gt,
        },
        (Be, Lt) => vec(mix(ct.x, ce.x, Lt / Gt), mix(ct.y, ce.y, Lt / Gt) + (J ? 0.016 : 0), J),
      );
    });
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(st, true, 'centripetal'), 300, 0.0024, 5, true).applyMatrix4(ue);
  };
  let bi = new THREE.Mesh(
    merge([Wi(0), Wi(-0.05)]),
    new THREE.MeshStandardMaterial({
      color: 11122354,
      roughness: 0.25,
      metalness: 0.4,
      transparent: true,
      opacity: 0.62,
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.ZeroFactor,
    }),
  );
  i.add(bi);
  let Me = new THREE.Mesh(
    new THREE.ShapeGeometry(ui, 2).applyMatrix4(ue),
    new THREE.MeshBasicMaterial({
      color: 10475716,
      transparent: true,
      opacity: 0.05,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  let pi = new THREE.Mesh(
    Me.geometry,
    new THREE.MeshBasicMaterial({
      color: 398348,
      transparent: true,
      opacity: 0.23,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  i.add(Me, pi);
  i.add(
    new THREE.Mesh(
      new THREE.CircleGeometry(0.075, 32).rotateX(-Math.PI / 2).translate(0, -0.2205, -0.93),
      new THREE.MeshStandardMaterial({
        color: 1773616,
        roughness: 0.03,
        metalness: 0.6,
        envMapIntensity: 3,
      }),
    ),
  );
  let sn = [vec(-me + 0.01, 0.01, 0), vec(me - 0.01, gi - 0.006, 0)].map((J) => J.applyMatrix4(ue));
  let $ = canopyShine(new THREE.Vector4(A10_DASH.x, A10_DASH.y, A10_DASH.r + A10_DASH.w, 0.6));
  i.add($);
  let ht = canopyGlass(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0,
    }),
  );
  let Kt = canopyGlass(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.16,
    }),
  );
  let Zt = new THREE.Group();
  let le = [];
  for (let J of [1, -1]) {
    le.push(
      tint(new THREE.CapsuleGeometry(0.025, 0.022, 8, 22).rotateZ(Math.PI / 2).translate(0.0265 * J, 0.116, 0), 1775638),
      tint(new THREE.CapsuleGeometry(0.0215, 0.02, 8, 22).rotateZ(Math.PI / 2).translate(0.0265 * J, 0.122, -0.028), 1775638),
      plate(rectShape(0.016, 0.11), 0.03, 0.003, 2369835, 8358540, -0.015).translate(0.0265 * J, 0.046, 0),
    );
  }
  for (let [J, st, ct, Pt, Dt] of [
    [0.052, 0.142, -0.018, 0.0062, 11743263],
    [0.054, 0.126, -0.038, 0.006, 10134438],
    [0.053, 0.11, -0.016, 0.0062, 5858410],
  ]) {
    le.push(tint(new THREE.CylinderGeometry(Pt, Pt * 1.1, 0.011, 14).rotateZ(-0.7).translate(J, st, ct), Dt));
  }
  Zt.position.set(-0.56, -0.485, -0.2);
  Zt.add(new THREE.Mesh(merge(le), Kt));
  i.add(Zt);
  for (let J of [-0.59, -0.534]) {
    o(boxAt(0.01, 0.004, 0.28, J, -0.496, -0.24), 329223);
  }
  let ee = new THREE.Group();
  let He = [];
  let ge = (J, st) => He.push(tint(J, st));
  ge(new THREE.CylinderGeometry(0.03, 0.05, 0.06, 24).translate(0, -0.26, 0), 790031);
  for (let J = 0; J < 6; J++) {
    ge(new THREE.TorusGeometry(0.044 - J * 0.0036, 0.006, 8, 26).rotateX(Math.PI / 2).translate(0, -0.235 + J * 0.01, 0), 723981);
  }
  ge(new THREE.CylinderGeometry(0.0165, 0.0195, 0.17, 20).translate(0, -0.11, 0), 1777183);
  ge(new THREE.CylinderGeometry(0.0235, 0.0235, 0.02, 24).translate(0, -0.03, 0), 11449522);
  ge(new THREE.CylinderGeometry(0.0225, 0.0225, 0.036, 24).translate(0, -0.004, 0), 3811876);
  ge(new THREE.CylinderGeometry(0.04, 0.036, 0.01, 30).translate(0, 0.046, 0), 855824);
  ge(new THREE.CylinderGeometry(0.019, 0.0235, 0.11, 22).translate(0, 0.105, 0), 987410);
  ge(new THREE.SphereGeometry(1, 22, 16).scale(0.031, 0.03, 0.033).translate(-0.002, 0.176, -0.006), 987410);
  for (let [J, st, ct, Pt, Dt, ce] of [
    [-0.017, 0.2, -0.01, 0.0066, 12724764, 0.012],
    [0.012, 0.204, -0.012, 0.0098, 13882054, 0.012],
    [-0.01, 0.199, 0.014, 0.0066, 2764851, 0.014],
    [0.014, 0.196, 0.014, 0.007, 2764851, 0.014],
  ]) {
    ge(new THREE.CylinderGeometry(Pt, Pt * 1.12, ce, 16).translate(J, st, ct), Dt);
  }
  ge(new THREE.BoxGeometry(0.012, 0.036, 0.01).translate(-0.002, 0.148, -0.036), 11743263);
  ee.position.set(0, -0.535, -0.4);
  ee.add(new THREE.Mesh(merge(He), Kt));
  i.add(ee);
  o(boxAt(0.03, 0.035, 0.004, 0.03, -0.555, -0.395), 14264348);
  let ie = new Hand(i, ht, Zt, vec(0, 0.118, -0.004), ee, vec(0, 0.122, 0), 0.52);
  pilotBody(i, ht);
  seatHandle(
    i,
    e,
    f,
    'WARTHOG STRIKE CARD',
    [
      '1  30MM CANNON',
      '3  FLARES',
      '4  SMALL NUKE',
      '6  GROUND LOCK-ON',
      'F  NEXT WEAPON',
      'M  MAP     C  VIEW',
      'V  LOOK AROUND',
      'SPACE  LEVEL OUT',
    ],
    2,
    -1,
  );
  let xe = canopyGlass(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.58,
      metalness: 0.18,
      side: THREE.DoubleSide,
    }),
  );
  let Ae = N();
  i.add(
    new THREE.Mesh(merge(n), xe),
    new THREE.Mesh(
      merge(r),
      new THREE.MeshBasicMaterial({
        vertexColors: true,
      }),
    ),
  );
  let ke = new THREE.HemisphereLight(12571882, 3817542, 2);
  let ri = new THREE.DirectionalLight(16777215, 3);
  t.add(ke, ri);
  if (s) {
    ri.castShadow = true;
    ri.shadow.mapSize.set(1024, 1024);
    Object.assign(ri.shadow.camera, {
      left: -1.25,
      right: 1.25,
      top: 1.25,
      bottom: -1.25,
      near: 0.5,
      far: 9,
    });
    ri.shadow.bias = -0.0012;
    ri.shadow.normalBias = 0.005;
    i.traverse((J) => {
      if (J.isMesh && J.material.vertexColors && !J.material.isMeshBasicMaterial) {
        J.castShadow = J.receiveShadow = true;
      }
    });
  }
  for (let J of [Oi, te, K, xt, ot, rt, he, At, Yt, We]) {
    J.t.generateMipmaps = true;
    J.t.minFilter = THREE.LinearMipmapLinearFilter;
    J.t.anisotropy = 4;
  }
  for (let J of [$, Me, pi, bi]) {
    J.layers.set(1);
  }
  ke.layers.enableAll();
  ri.layers.enableAll();
  ri.shadow.autoUpdate = false;
  ri.shadow.needsUpdate = true;
  a.push([Me.material, 1, Me.material.color.clone()], [pi.material, 1, pi.material.color.clone()]);
  let wi = new THREE.Mesh(
    new THREE.PlaneGeometry(0.0172, 0.0172),
    new THREE.MeshBasicMaterial({
      color: 10354628,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      ...GLASS_BLEND,
    }),
  );
  wi.quaternion.setFromRotationMatrix(X);
  i.add(wi);
  let Ce = vec(0, 0, 1).transformDirection(X);
  makeSolid(t);
  return {
    hog: true,
    brow: vec(0, 0.183, 0.04).applyMatrix4(R),
    fit() {
      ri.shadow.needsUpdate = true;
    },
    glowAt(J) {
      G.visible = J > 0;
      D.color.setScalar(J * 4.2);
      Ae.emissiveIntensity = 0.1 + J * 1.1;
      A.color.setScalar(J ? 0.55 : 0.85);
    },
    ink: a,
    sc: t,
    g: i,
    left: Oi,
    right: te,
    cmsc: K,
    rwr: xt,
    adi: ot,
    hsi: rt,
    drum: he,
    compass: At,
    caution: Yt,
    cdu: We,
    chart: Ke,
    dials: {
      asi: vt,
      alt: Ht,
      vvi: Ye,
      aoaG: qt,
      fuel: Ii,
      flaps: Ri,
      hyL: Te,
      hyR: ti,
      lox: ni,
      cab: _i,
      clock: Ni,
      gM: dt,
    },
    eng: tt,
    gear: In,
    gl: tr,
    gearM: Qn,
    aoa: Se,
    refuel: Ne,
    thr: Zt,
    stick: ee,
    sun: ri,
    hemi: ke,
    bubble: $,
    glassAt: sn,
    arms: ie,
    face: Ce,
    keyAt: (J, st) => It[st.A[J].key],
    tapped(J, st, ct) {
      for (let Pt in k) {
        k[Pt].position.z = It[Pt] === J ? -ct * 0.0036 : 0;
      }
      wi.position.copy(J).addScaledVector(Ce, 0.0006);
      wi.material.opacity = st * 0.7;
    },
    wait: 0,
    turn: 0,
    key: '',
  };
}
export const A10_CAUTIONS = [
  ['ENG START|CYCLE', 'g', () => 0],
  ['L-HYD|PRESS', 'a', (s, t, e) => e.hp < 70],
  ['R-HYD|PRESS', 'a', (s, t, e) => e.hp < 45],
  ['GUN|UNSAFE', 'a', (s, t) => t.heat > 0.7 || t.jam > 0],
  ['ANTI|SKID', 'a', () => 0],
  ['PITCH|SAS', 'a', (s, t, e) => e.hp < 55],
  ['L-ENG|HOT', 'a', (s, t, e) => e.hp < 60],
  ['R-ENG|HOT', 'a', (s, t, e) => e.hp < 35],
  ['STALL|SYS', 'r', (s, t, e, i) => s.stall && !s.ground && i],
  ['PULL|UP', 'r', (s, t, e, i) => e.warn === 'pull' && i],
  ['MISSILE|LAUNCH', 'r', (s, t, e, i) => e.warn === 'missile' && i],
  ['CADC', 'a', () => 0],
  ['STORES|LOAD', 'a', (s, t) => t.st[t.cur].r > 0],
  ['FLARES|LOAD', 'a', (s, t) => t.flare.r > 0],
  ['SPEED|BRAKE', 'a', (s) => s.brake > 0.1],
  ['GEAR|DOWN', 'g', (s) => s.gear > 0.5],
  ['IFF|MODE-4', 'g', () => 0],
  ['LASS', 'a', () => 0],
  ['CANOPY', 'a', () => 0],
  ['LOCK', 'r', (s, t) => t.locked || !!t.gps],
];
export function drawA10Cockpit(s, t, e, i) {
  let n = t.jet;
  let r = t.weapons;
  let a = n.spd * KNOTS;
  let o = (i * 2.6) % 1 < 0.55;
  let l = Math.atan2(n.f.x, -n.f.z);
  let c = (l / DEG + 360) % 360;
  let h = clamp(n.thr * 0.92 + n.ab * 0.08, 0, 1);
  let d = s.dials;
  let u = Math.asin(clamp(n.f.y, -1, 1));
  let m = Math.atan2(n.rt.y, n.up.y);
  showArms(s, r, e);
  s.stick.rotation.set(n.cp * 0.13, 0, -n.cr * 0.13);
  s.thr.position.z = mix(-0.14, -0.33, clamp(n.thr * 0.75 + n.ab * 0.25, 0, 1));
  s.gear.rotation.x = mix(0.25, 1.25, smooth(0.1, 0.9, n.gear));
  let x = n.gear > 0.04 && n.gear < 0.96;
  s.gl.material.emissiveIntensity = x ? 2.6 : 0;
  for (let w of s.gearM) {
    w.color.setRGB(...(n.gear > 0.95 ? [0.35, 2.6, 0.9] : [0.03, 0.07, 0.05]));
  }
  s.rp = s.rp === undefined ? h : mix(s.rp, h, 1 - Math.exp(-1.8 * e));
  let y = s.rp;
  let f = (w) => Math.sin(i * (7 + w) + w * 2) * 0.35;
  let b = clamp(Math.asin(clamp(-n.v.dot(n.up) / Math.max(20, n.spd), -1, 1)) / DEG, -10, 30);
  d.asi(a);
  d.alt((n.agl % 1000) / 100);
  d.vvi(clamp(n.v.y / 10, -6, 6));
  d.aoaG(clamp(10 + b, 0, 30));
  d.fuel(5.4);
  d.flaps(n.gear * 20);
  d.hyL(t.hp < 70 ? 1.4 : 3.05);
  d.hyR(t.hp < 45 ? 1.2 : 3.1);
  d.lox(4.2);
  d.cab(clamp(n.p.y / 300, 0, 30));
  d.clock((i / 3600) % 12);
  d.gM(n.g);
  s.eng.forEach((w, p) => {
    let C = p & 1 ? 0.985 : 1;
    w(
      [
        430 + y * 390,
        430 + y * 390,
        32 + y * 66,
        32 + y * 66,
        58 + y * 40,
        58 + y * 40,
        6 + y * 34,
        6 + y * 34,
        44 + y * 22,
        45 + y * 22,
        0,
        0.6,
      ][p] *
        C +
        (p < 8 ? f(p) * (p < 2 ? 4 : 1) : 0),
    );
  });
  let v = n.gear > 0.5 && !n.ground;
  let M = [0.035, 0.035, 0.035];
  s.aoa[0].color.setRGB(...(v && b > 9 ? [3, 0.3, 0.1] : M));
  s.aoa[1].color.setRGB(...(v && b > 4 && b <= 11 ? [0.3, 2.4, 0.5] : M));
  s.aoa[2].color.setRGB(...(v && b <= 6 ? [2.6, 1.7, 0.15] : M));
  s.refuel[0].color.setRGB(0.05, 0.16, 0.22);
  s.refuel[1].color.setRGB(...(n.ground ? [0.3, 2.2, 0.5] : M));
  s.refuel[2].color.setRGB(...(r.locked || r.gps ? [2.8, 0.9, 0.1] : M));
  if ((s.wait -= e) > 0) {
    return;
  }
  s.wait = 0.024;
  let g = !s.key;
  let E = (s.turn = (s.turn + 1) % 8);
  if (!s.drawn && t.hud.w.lowImg) {
    s.drawn = true;
    let w = s.chart;
    let p = w.g;
    t.hud.w.radarMap(p, 0, 0, 1, 0.001);
    p.save();
    p.translate(256, 384);
    p.globalAlpha = 0.85;
    t.hud.w.radarMap(p, -6000, 15000, 470, 470 / 21000);
    p.restore();
    p.fillStyle = 'rgba(222,222,196,.24)';
    p.fillRect(0, 0, 512, 768);
    p.strokeStyle = 'rgba(40,60,90,.5)';
    p.lineWidth = 2;
    for (let C = 0; C < 9; C++) {
      p.beginPath();
      p.moveTo(C * 64, 0);
      p.lineTo(C * 64, 768);
      p.moveTo(0, C * 96);
      p.lineTo(512, C * 96);
      p.stroke();
    }
    p.fillStyle = 'rgba(30,30,30,.18)';
    p.fillRect(168, 0, 8, 768);
    p.fillRect(338, 0, 8, 768);
    w.t.needsUpdate = true;
  }
  if (g || E === 0 || E === 4) {
    let w = s.left;
    let p = w.g;
    let C = 512;
    let A = 205 / 7000;
    let N = 290;
    p.fillStyle = '#030605';
    p.fillRect(0, 0, C, C);
    p.save();
    p.beginPath();
    p.rect(56, 40, C - 112, C - 80);
    p.clip();
    p.translate(256, N);
    p.save();
    p.rotate(-l);
    p.globalAlpha = 0.62;
    t.hud.w.radarMap(p, n.p.x, n.p.z, 370, A);
    p.globalAlpha = 1;
    p.strokeStyle = A10_RED;
    p.lineWidth = 3;
    p.strokeRect((MAP.x0 + 500 - n.p.x) * A, (MAP.z0 + 500 - n.p.z) * A, (MAP.w - 1000) * A, (MAP.h - 1000) * A);
    p.restore();
    p.strokeStyle = 'rgba(82,255,134,.8)';
    p.lineWidth = 2.5;
    for (let F of [102, 205]) {
      p.beginPath();
      p.arc(0, 0, F, 0, 7);
      p.stroke();
    }
    for (let F = 0; F < 12; F++) {
      let I = F * 30 * DEG - l;
      p.beginPath();
      p.moveTo(Math.sin(I) * 205, -Math.cos(I) * 205);
      p.lineTo(Math.sin(I) * 192, -Math.cos(I) * 192);
      p.stroke();
      if (F % 3 === 0) {
        p.fillStyle = A10_GREEN;
        textStyle(p, 28, 'center');
        p.textBaseline = 'middle';
        p.fillText('NESW'[F / 3], Math.sin(I) * 174, -Math.cos(I) * 174);
      }
    }
    let R = Math.cos(-l);
    let L = Math.sin(-l);
    let P = 0;
    for (let F of t.targets.list) {
      let I = (F.p.x - n.p.x) * A;
      let V = (F.p.z - n.p.z) * A;
      if (I * I + V * V > 90000) {
        continue;
      }
      P++;
      let O = I * R - V * L;
      let z = I * L + V * R;
      let q = F === r.t;
      p.fillStyle = q ? '#fff' : F.kind === 'rainbow' ? '#ff80de' : F.air ? A10_YELLOW : A10_RED;
      if (F.air) {
        p.beginPath();
        p.arc(O, z, q ? 7 : 4.5, 0, 7);
        p.fill();
      } else {
        p.fillRect(O - 5.5, z - 5.5, 11, 11);
      }
      if (q) {
        p.strokeStyle = '#fff';
        p.lineWidth = 3;
        p.strokeRect(O - 16, z - 16, 32, 32);
      }
    }
    p.strokeStyle = A10_BLUE;
    p.lineWidth = 3.5;
    p.beginPath();
    p.moveTo(0, -20);
    p.lineTo(0, 18);
    p.moveTo(-19, -1);
    p.lineTo(19, -1);
    p.moveTo(-9, 15);
    p.lineTo(9, 15);
    p.stroke();
    p.restore();
    p.textBaseline = 'middle';
    keyFrame(
      p,
      C,
      ['CNTL', 'BULL', 'EXP1', 'CEN', 'OWN'],
      ['', 'SPI', '', 'NET', ''],
      ['TAD', 'TGP', 'DSMS', 'STAT', 'DCLT'],
      ['\u25B2', '7', '\u25BC', '', 'MAP'],
      'TAD',
    );
    p.fillStyle = A10_GREEN;
    textStyle(p, 28);
    p.fillText('TGT ' + P, 62, 446);
    textStyle(p, 28, 'right');
    if (r.t) {
      p.fillStyle = r.locked ? A10_RED : A10_YELLOW;
      p.fillText((r.t.p.distanceTo(n.p) / 1000).toFixed(1) + ' KM', C - 62, 446);
    } else {
      p.fillText(padded(c) + '\xB0', C - 62, 446);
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
    p.fillStyle = '#030605';
    p.fillRect(0, 0, C, C);
    p.textBaseline = 'middle';
    keyFrame(
      p,
      C,
      ['WPNS', 'PROF', 'MSL', 'INV', 'SJET'],
      ['', '', '', '', ''],
      ['TAD', 'TGP', 'DSMS', 'STAT', r.flare.r > 0 ? 'FLR LD' : 'FLR'],
      ['', '', '', '', ''],
      'DSMS',
    );
    let A = [
      [1, 'AIM-9', 0],
      [2, 'EMPTY', 0],
      [3, 'AGM-65', 'agm'],
      [4, 'TK600', 0],
      [5, 'EMPTY', 0],
      [6, 'NUKE', 'nuke'],
      [7, 'EMPTY', 0],
      [8, 'TK600', 0],
      [9, 'AGM-65', 'agm'],
      [10, 'TGP', 0],
      [11, 'ECM', 0],
    ];
    let N = r.st.agm ? r.st.agm.n : 0;
    let R = r.st.nuke ? r.st.nuke.n : 0;
    A.forEach(([P, F, I]) => {
      let V = P - 6;
      let O = 256 + V * 41;
      let z = 262 - Math.abs(V) * 34;
      let q = I && r.cur === I;
      let X = I === 'agm' ? (P === 3 ? Math.ceil(N / 2) : Math.floor(N / 2)) : I === 'nuke' ? R : -1;
      let et = 39;
      let it = 74;
      p.lineWidth = q ? 4 : 2.5;
      p.strokeStyle = q ? '#fff' : I ? A10_GREEN : 'rgba(82,255,134,.45)';
      if (q) {
        p.fillStyle = A10_GREEN;
        p.fillRect(O - et / 2, z - it / 2, et, it);
      }
      p.strokeRect(O - et / 2, z - it / 2, et, it);
      p.fillStyle = q ? '#041008' : I ? (r.st[I] && r.st[I].r > 0 ? A10_YELLOW : A10_GREEN) : 'rgba(82,255,134,.55)';
      textStyle(p, 21, 'center');
      p.fillText(P, O, z - 25);
      p.save();
      p.translate(O, z + 8);
      p.rotate(-Math.PI / 2);
      p.font = `600 19px ${FONT}`;
      p.fillText(F, X >= 0 ? 6 : 0, -7);
      if (X >= 0) {
        textStyle(p, 24, 'center');
        p.fillText('x' + X, 6, 12);
      }
      p.restore();
    });
    let L = (P, F, I, V) => {
      let O = r.cur === P;
      let z = r.st[P] && r.st[P].r > 0;
      if (O) {
        p.fillStyle = A10_GREEN;
        p.fillRect(96, F - 20, 320, 40);
      }
      p.fillStyle = O ? '#041008' : z ? A10_YELLOW : A10_GREEN;
      textStyle(p, 34);
      p.fillText(`${r.A[P].key}  ${I}`, 106, F + 1);
      textStyle(p, 34, 'right');
      p.fillText(V, 406, F + 1);
    };
    L('gun', 336, 'GAU-8 30MM', r.jam > 0 ? 'HOT' : Math.round(1174 * (1 - r.heat)) + ' HEI');
    if (r.st.nuke) {
      L('nuke', 380, 'SMALL NUKE', r.st.nuke.r > 0 ? 'LOADING' : R + ' READY');
    }
    if (r.st.agm) {
      L('agm', 424, 'MAVERICK', r.st.agm.r > 0 ? 'LOADING' : N + ' READY');
    }
    p.fillStyle = r.locked || r.gps ? A10_RED : A10_GREEN;
    textStyle(p, 32, 'center');
    p.fillText(r.st[r.cur].r > 0 ? 'LOADING' : r.locked || r.gps ? 'LOCKED  RDY' : 'ARM  CCIP', 256, 60);
    w.t.needsUpdate = true;
  }
  if (g || E & 1) {
    let w = s.adi;
    let p = w.g;
    let C = 400;
    let A = 200;
    let N = u * 330;
    p.fillStyle = '#0d0f12';
    p.fillRect(0, 0, C, C);
    p.save();
    p.beginPath();
    p.arc(A, A, 150, 0, 7);
    p.clip();
    p.translate(A, A);
    p.rotate(m);
    let R = p.createLinearGradient(0, N - 220, 0, N);
    R.addColorStop(0, '#5d7484');
    R.addColorStop(1, '#a9bcc2');
    p.fillStyle = R;
    p.fillRect(-400, N - 1000, 800, 1000);
    let L = p.createLinearGradient(0, N, 0, N + 220);
    L.addColorStop(0, '#1b2126');
    L.addColorStop(1, '#0c0f12');
    p.fillStyle = L;
    p.fillRect(-400, N, 800, 1000);
    p.strokeStyle = '#e9ece2';
    p.lineWidth = 3;
    p.beginPath();
    p.moveTo(-400, N);
    p.lineTo(400, N);
    p.stroke();
    p.textBaseline = 'middle';
    for (let I = -80; I <= 80; I += 5) {
      if (!I) {
        continue;
      }
      let V = N - I * DEG * 330;
      if (Math.abs(V) > 160) {
        continue;
      }
      let O = I % 10 ? 12 : I % 20 ? 24 : 38;
      p.strokeStyle = p.fillStyle = I > 0 ? '#1b2126' : '#e9ece2';
      p.lineWidth = 2.5;
      p.beginPath();
      p.moveTo(-O, V);
      p.lineTo(O, V);
      p.stroke();
      if (I % 10 === 0) {
        textStyle(p, 22, 'center');
        p.fillText(Math.abs(I), O + 18, V);
      }
    }
    p.restore();
    let P = p.createRadialGradient(A - 40, A - 50, 60, A, A, 152);
    P.addColorStop(0, 'rgba(255,255,255,.05)');
    P.addColorStop(0.7, 'rgba(0,0,0,.05)');
    P.addColorStop(1, 'rgba(0,0,0,.62)');
    p.fillStyle = P;
    p.beginPath();
    p.arc(A, A, 151, 0, 7);
    p.fill();
    p.strokeStyle = '#e9ece2';
    for (let I = -90; I <= 90; I += 10) {
      p.lineWidth = I % 30 ? 2.5 : 5;
      p.beginPath();
      p.moveTo(A + Math.sin(I * DEG) * 156, A + Math.cos(I * DEG) * 156);
      p.lineTo(A + Math.sin(I * DEG) * (I % 30 ? 168 : 176), A + Math.cos(I * DEG) * (I % 30 ? 168 : 176));
      p.stroke();
    }
    p.save();
    p.translate(A, A);
    p.rotate(m);
    p.fillStyle = '#e9ece2';
    p.beginPath();
    p.moveTo(0, 152);
    p.lineTo(8, 136);
    p.lineTo(-8, 136);
    p.fill();
    p.restore();
    p.strokeStyle = '#ffcf33';
    p.lineWidth = 5;
    p.beginPath();
    p.moveTo(A - 92, A);
    p.lineTo(A - 34, A);
    p.moveTo(A + 92, A);
    p.lineTo(A + 34, A);
    p.moveTo(A - 26, A);
    p.lineTo(A - 13, A + 14);
    p.lineTo(A, A);
    p.lineTo(A + 13, A + 14);
    p.lineTo(A + 26, A);
    p.stroke();
    p.lineWidth = 3;
    let F = r.t ? clamp(((Math.atan2(r.t.p.x - n.p.x, -(r.t.p.z - n.p.z)) - l + 9.4248) % 6.2832) - 3.1416, -0.5, 0.5) * 180 : 0;
    if (r.t) {
      p.beginPath();
      p.moveTo(A + F, A - 96);
      p.lineTo(A + F, A + 96);
      p.stroke();
    }
    p.fillStyle = '#e9ece2';
    for (let I of [-24, 0, 24]) {
      p.fillRect(A + I - 8, 372, 16, 12);
    }
    p.fillStyle = '#0b0c0d';
    p.beginPath();
    p.arc(A + clamp(-n.cr * 14, -26, 26), 378, 7, 0, 7);
    p.fill();
    p.strokeStyle = '#8c9294';
    p.lineWidth = 2;
    p.strokeRect(A - 40, 368, 80, 20);
    w.t.needsUpdate = true;
  }
  if (g || E === 2 || E === 6) {
    let w = s.hsi;
    let p = w.g;
    let C = 320;
    p.fillStyle = '#0a0c0d';
    p.fillRect(0, 0, C, C);
    p.save();
    p.translate(160, 168);
    p.rotate(-l);
    p.strokeStyle = p.fillStyle = '#f0f3ea';
    p.textBaseline = 'middle';
    for (let I = 0; I < 72; I++) {
      p.save();
      p.rotate(I * 5 * DEG);
      p.lineWidth = I % 2 ? 2.5 : 4;
      p.beginPath();
      p.moveTo(0, -128);
      p.lineTo(0, I % 2 ? -119 : -111);
      p.stroke();
      if (I % 6 === 0) {
        textStyle(p, 30, 'center');
        p.fillText(['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'][I / 6], 0, -93);
      }
      p.restore();
    }
    if (r.t) {
      p.save();
      p.rotate(Math.atan2(r.t.p.x - n.p.x, -(r.t.p.z - n.p.z)));
      p.strokeStyle = p.fillStyle = '#ff4a2a';
      p.lineWidth = 5;
      p.beginPath();
      p.moveTo(0, -74);
      p.lineTo(0, -40);
      p.moveTo(0, 40);
      p.lineTo(0, 74);
      p.stroke();
      p.beginPath();
      p.moveTo(0, -84);
      p.lineTo(10, -66);
      p.lineTo(-10, -66);
      p.fill();
      p.restore();
    }
    p.restore();
    p.strokeStyle = p.fillStyle = '#f0f3ea';
    p.lineWidth = 4.5;
    p.beginPath();
    p.moveTo(160, 140);
    p.lineTo(160, 200);
    p.moveTo(132, 166);
    p.lineTo(188, 166);
    p.moveTo(147, 196);
    p.lineTo(173, 196);
    p.stroke();
    p.beginPath();
    p.moveTo(160, 42);
    p.lineTo(170, 22);
    p.lineTo(150, 22);
    p.fill();
    textStyle(p, 30);
    p.textBaseline = 'middle';
    p.fillText(r.t ? padded(r.t.p.distanceTo(n.p) / 100, 3).replace(/(\d)$/, '.$1') : '---', 8, 20);
    textStyle(p, 30, 'right');
    p.fillText(padded(c), C - 8, 20);
    textStyle(p, 18);
    p.fillText('KM', 8, 44);
    textStyle(p, 18, 'right');
    p.fillText('HDG', C - 8, 44);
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
    let R = s.compass;
    let L = R.g;
    let P = R.c.width;
    let F = R.c.height;
    L.fillStyle = '#0b0c0d';
    L.fillRect(0, 0, P, F);
    L.strokeStyle = L.fillStyle = '#eef1e6';
    L.textBaseline = 'middle';
    for (let I = -40; I <= 40; I += 5) {
      let V = Math.round(c / 5) * 5 + I;
      let O = P / 2 + (V - c) * 3.4;
      let z = ((V % 360) + 360) % 360;
      L.lineWidth = 4;
      L.beginPath();
      L.moveTo(O, F * 0.62);
      L.lineTo(O, F * (z % 10 ? 0.78 : 0.9));
      L.stroke();
      if (z % 30 === 0) {
        textStyle(L, 56, 'center');
        L.fillText(
          {
            0: 'N',
            90: 'E',
            180: 'S',
            270: 'W',
          }[z] || z / 10,
          O,
          F * 0.32,
        );
      }
    }
    L.fillStyle = '#ff5a3a';
    L.fillRect(P / 2 - 2, 0, 4, F);
    R.t.needsUpdate = true;
  }
  if (g || E === 3) {
    let w = s.rwr;
    let p = w.g;
    let C = 300;
    let A = 150;
    let N = 146;
    p.fillStyle = '#04100a';
    p.fillRect(0, 0, C, C);
    let R = p.createRadialGradient(A, A, 10, A, A, N);
    R.addColorStop(0, 'rgba(34,110,60,.55)');
    R.addColorStop(1, 'rgba(8,26,14,.7)');
    p.fillStyle = R;
    p.fillRect(0, 0, C, C);
    p.strokeStyle = '#5fdc8c';
    p.lineWidth = 3;
    for (let q of [0.13, 0.52]) {
      p.beginPath();
      p.arc(A, A, N * q, 0, 7);
      p.stroke();
    }
    p.beginPath();
    p.moveTo(4, A);
    p.lineTo(C - 4, A);
    p.moveTo(A, 4);
    p.lineTo(A, C - 4);
    p.stroke();
    for (let q = 0; q < 24; q++) {
      let X = q * 15 * DEG;
      p.beginPath();
      p.moveTo(A + Math.sin(X) * N * 0.86, A - Math.cos(X) * N * 0.86);
      p.lineTo(A + Math.sin(X) * N * 0.97, A - Math.cos(X) * N * 0.97);
      p.stroke();
    }
    p.textBaseline = 'middle';
    let L = (q, X, et, it) => {
      let bt = q.x - n.p.x;
      let It = q.z - n.p.z;
      let k = Math.atan2(bt, -It) - l;
      let U = N * clamp(Math.hypot(bt, It) / 7000, 0.16, 0.8);
      p.fillStyle = et;
      textStyle(p, it, 'center');
      p.fillText(X, A + Math.sin(k) * U, A - Math.cos(k) * U);
    };
    let P = 0;
    for (let q of t.targets.list) {
      if (!(q.air || q.road || P > 7)) {
        if (Math.hypot(q.p.x - n.p.x, q.p.z - n.p.z) < 7000) {
          P++;
          L(q.p, 'A', '#9dffbe', 36);
        }
      }
    }
    for (let q of r.incoming()) {
      if (o) {
        L(q.p, 'M', '#ff6a4a', 58);
      }
    }
    w.t.needsUpdate = true;
    let F = s.cmsc;
    let I = F.g;
    let V = F.c.width;
    let O = F.c.height;
    let z = t.warn === 'missile';
    I.fillStyle = '#0b1210';
    I.fillRect(0, 0, V, O);
    I.textBaseline = 'middle';
    [
      ['JMR', z ? 'ACTIVE' : 'STANDBY', 0, 0],
      ['MWS', z ? 'LAUNCH' : 'ACTIVE', 0, 1],
      ['CHAFF', '240', 1, 0],
      ['FLARE', r.flare.r > 0 ? 'LOAD ' + Math.ceil(r.flare.r) : 'READY', 1, 1],
    ].forEach(([q, X, et, it]) => {
      let bt = 10 + (et * V) / 2;
      let It = 8 + (it * O) / 2;
      I.fillStyle = '#0f5a3e';
      I.fillRect(bt + 84, It, V / 2 - 104, O / 2 - 16);
      I.fillStyle = '#c9d2cc';
      textStyle(I, 34);
      I.fillText(q, bt, It + O / 4 - 6);
      I.fillStyle = z && X === 'LAUNCH' && o ? '#ff8a5a' : A10_LIME;
      textStyle(I, 46, 'center');
      I.fillText(X, bt + 84 + (V / 2 - 104) / 2, It + O / 4 - 5);
    });
    F.t.needsUpdate = true;
  }
  if (g || E === 5) {
    let w = s.cdu;
    let p = w.g;
    let C = w.c.width;
    let A = w.c.height;
    let N = (i % 86400) | 0;
    let R = 36.335 - n.p.z / 110960;
    let L = 94.1 - n.p.x / 89800;
    let P = (F) => `${F | 0}\xB0${((F % 1) * 60).toFixed(2).padStart(5, '0')}`;
    p.fillStyle = '#06100a';
    p.fillRect(0, 0, C, A);
    p.fillStyle = A10_GREEN;
    p.textBaseline = 'middle';
    [
      ['POS INFO', `${padded((N / 3600) | 0, 2)}:${padded(((N / 60) | 0) % 60, 2)}:${padded(N % 60, 2)}`],
      ['N ' + P(R), 'GS ' + Math.round(a)],
      ['W ' + P(L), 'MH ' + padded(c)],
      ['EL ' + Math.round(n.p.y - n.agl) + 'M', 'G ' + n.g.toFixed(1)],
      ['EGI  READY', 'M ' + (n.spd / 340).toFixed(2)],
    ].forEach(([F, I], V) => {
      let O = 28 + (V * (A - 48)) / 4.1;
      textStyle(p, 44);
      p.fillText(F, 16, O);
      textStyle(p, 44, 'right');
      p.fillText(I, C - 16, O);
    });
    w.t.needsUpdate = true;
  }
  if (!g && E !== 7) {
    return;
  }
  let T = A10_CAUTIONS.map(([, , w]) => !!w(n, r, t, o));
  let S = T.join();
  if (S !== s.key) {
    s.key = S;
    cautionPanel(s.caution, A10_CAUTIONS, 4, T, 34);
  }
}
