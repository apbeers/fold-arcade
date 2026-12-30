// The F-22's cockpit.

import { FONT } from './font.js';
import {
  BLACK_PAINT,
  BRIGHT_PAINT,
  DARK_PAINT,
  LIGHT_PAINT,
  PANEL_PAINT,
  THROTTLES,
  canopyGlass,
  canopyShine,
  cockpitKit,
  cutCorners,
  ejectionSeat,
  frame,
  panelFont,
  placed,
  plate,
  rectShape,
  seatHandle,
  shapes,
  showArms,
} from './cockpit-parts.js';
import { boxAt } from './jets.js';
import { hash } from './light.js';
import { DEG, MAP, clamp, mix, smooth, vec } from './maths.js';
import { GLASS_BLEND, makeSolid, merge, tint } from './mesh.js';
import { Hand, pilotBody } from './pilot.js';
import { KNOTS } from './places.js';
import { THREE } from './three.js';

export const F22_INK = '#ecf06c';
export const F22_DIM = '#8d923c';
export const F22_BACK = '#24250f';
export const F22_ORANGE = '#ff9b3d';
export const F22_WHITE = '#ffffd8';
export const F22_DASH = {
  x: 0,
  y: -0.4,
  z: -0.64,
  r: 0.655,
  w: 0.062,
};
export function buildF22Cockpit(s = true) {
  let t = new THREE.Scene();
  let e = cockpitKit();
  let { g: i, solid: n, glow: r, ink: a, put: o, lit: l, canvas: c, screen: h, decal: d, shine: u, at: m, toggle: x, led: y } = e;
  t.add(i);
  let { add: f, block: b, tube: v, screw: M, square: g, dial: E, guard: _, cap: T, painted: S, ring: w } = shapes(e);
  let p = placed(0, -0.326, -0.74, -0.16);
  let C = new THREE.Group();
  C.applyMatrix4(p);
  i.add(C);
  f(
    plate(
      [
        [0.74, -0.56],
        [0.74, -0.03],
        [0.6, 0.012],
        [0.165, 0.098],
        [-0.165, 0.098],
        [-0.6, 0.012],
        [-0.74, -0.03],
        [-0.74, -0.56],
      ],
      0.022,
      0.003,
      PANEL_PAINT,
      3818054,
      -0.022,
    ),
    p,
  );
  o(boxAt(1.5, 0.03, 2, 0, -0.9, 0.05), 790031);
  o(boxAt(1.5, 0.5, 0.03, 0, -0.8, -0.86), 790031);
  for (let nt of [1, -1]) {
    f(plate(rectShape(0.17, 0.1), 0.03, 0.006, 2830644, LIGHT_PAINT), placed(0.17 * nt, -0.855, -0.7, -0.75));
    for (let Ct = 0; Ct < 5; Ct++) {
      o(boxAt(0.15, 0.006, 0.004, 0, -0.036 + Ct * 0.018, 0.031), 1382426, placed(0.17 * nt, -0.855, -0.7, -0.75));
    }
  }
  {
    let nt = [];
    let Ct = [];
    let Yt = [];
    let ni = new THREE.Color();
    for (let Ve = 0; Ve <= 12; Ve++) {
      for (let Gi = 0; Gi <= 40; Gi++) {
        let We = Ve / 12;
        let Ke = (Gi / 40) * 2 - 1;
        let ki = Math.abs(Ke);
        let Vi = mix(0.72, 0.2, smooth(0.04, 1, We));
        let B = -0.752 - We * 0.8;
        let at = mix(-0.222, -0.33, We ** 1.15);
        let ut = at - mix(0.128, 0.05, We) * ki ** 1.6 - (Ve ? 0 : 0.012);
        nt.push(Ke * Vi, ut, B + (Ve ? 0 : 0.004));
        ni.setHex(Ve < 2 ? 2304042 : 987410);
        Ct.push(ni.r, ni.g, ni.b);
      }
    }
    for (let Ve = 0; Ve < 12; Ve++) {
      for (let Gi = 0; Gi < 40; Gi++) {
        let We = Ve * 41 + Gi;
        let Ke = We + 1;
        let ki = We + 40 + 1;
        Yt.push(We, Ke, ki, Ke, ki + 1, ki);
      }
    }
    let _i = new THREE.BufferGeometry();
    _i.setAttribute('position', new THREE.Float32BufferAttribute(nt, 3));
    _i.setAttribute('color', new THREE.Float32BufferAttribute(Ct, 3));
    _i.setIndex(Yt);
    _i.computeVertexNormals();
    n.push(_i.toNonIndexed());
    let Ni = (Ve, Gi) => {
      let We = [];
      for (let Ke = 0; Ke <= 24; Ke++) {
        let ki = Ke / 12 - 1;
        We.push(vec(ki * 0.72, -0.222 - 0.128 * Math.abs(ki) ** 1.6 + Ve, -0.752 + Gi));
      }
      return We;
    };
    v(Ni(-0.004, 0.004), 0.0085, 1382683, 8, 90);
    v(Ni(0.0025, 0.0085), 0.0018, 8226956, 5, 90);
  }
  for (let nt of [1, -1]) {
    v(
      [
        vec(0.142 * nt, -0.186, -0.86),
        vec(0.27 * nt, -0.212, -0.8),
        vec(0.42 * nt, -0.248, -0.735),
        vec(0.56 * nt, -0.288, -0.65),
        vec(0.655 * nt, -0.305, -0.52),
        vec(0.692 * nt, -0.262, -0.36),
      ],
      0.012,
      856081,
      10,
      90,
    );
    v(
      [
        vec(0.142 * nt, -0.1755, -0.857),
        vec(0.27 * nt, -0.2015, -0.795),
        vec(0.42 * nt, -0.2375, -0.73),
        vec(0.56 * nt, -0.2775, -0.645),
        vec(0.647 * nt, -0.2965, -0.52),
        vec(0.682 * nt, -0.2545, -0.36),
      ],
      0.0022,
      10003367,
      5,
      90,
    );
    v(
      [
        vec(0.142 * nt, -0.238, -0.735),
        vec(0.2 * nt, -0.2465, -0.725),
        vec(0.33 * nt, -0.262, -0.715),
        vec(0.47 * nt, -0.276, -0.69),
        vec(0.6 * nt, -0.318, -0.63),
        vec(0.68 * nt, -0.4, -0.5),
      ],
      0.008,
      592652,
      12,
      80,
    );
    for (let [Ct, Yt, Te] of [
      [0.225, -0.249, -0.7225],
      [0.52, -0.29, -0.671],
    ]) {
      o(new THREE.TorusGeometry(0.0088, 0.0026, 8, 18).rotateY(Math.PI / 2), 7174011, placed(Ct * nt, Yt, Te, 0, -0.3 * nt));
    }
    for (let Ct = 0; Ct < 3; Ct++) {
      v(
        [
          vec((0.6 + Ct * 0.012) * nt, -0.4 - Ct * 0.006, -0.66),
          vec((0.655 + Ct * 0.008) * nt, -0.43 - Ct * 0.012, -0.5),
          vec((0.672 + Ct * 0.004) * nt, -0.41 - Ct * 0.016, -0.2),
          vec(0.676 * nt, -0.42 - Ct * 0.016, 0.3),
        ],
        0.0038,
        [1053204, 2757906, 1316890][Ct],
        7,
        60,
      );
    }
  }
  let A = 0.272;
  let N = p.clone().multiply(placed(0, 0, 0.036));
  f(
    plate(
      [
        [A / 2, -0.33],
        [A / 2, 0.168],
        [A / 2 - 0.022, 0.19],
        [-A / 2 + 0.022, 0.19],
        [-A / 2, 0.168],
        [-A / 2, -0.33],
      ],
      0.058,
      0.004,
      DARK_PAINT,
      5068635,
      -0.022,
    ),
    p,
  );
  f(
    plate(
      [
        [0.112, -0.02],
        [0.09, 0.026],
        [-0.09, 0.026],
        [-0.112, -0.02],
      ],
      0.1,
      0.005,
      BLACK_PAINT,
      2962487,
    ),
    p.clone().multiply(placed(0, 0.196, -0.052)),
  );
  for (let nt of [1, -1]) {
    for (let Ct of [0.172, 0.04, -0.012, -0.262]) {
      M(N, 0.126 * nt, Ct);
    }
  }
  let R = 0.112;
  let L = 0.122;
  f(plate(cutCorners(0.176, 0.16, 0.02), 0.004, 0.0012, 2106921, 4673620), m(N, 0, R));
  f(frame(cutCorners(0.164, 0.152, 0.02), cutCorners(L, L, 0.003), 0.015, 0.0026, 0.01, 3225916, 9411487), m(N, 0, R));
  let P = h(L, L, 0, R, 0.036 + 0.006, 512, C);
  u(L, L, 0, R, 0.036 + 0.0068, C);
  for (let nt of [1, -1]) {
    for (let Ct of [1, -1]) {
      M(m(N, 0, R, 0.015), nt * 0.071, Ct * 0.066, 0.0034);
    }
  }
  [
    [0.155, 'OFF'],
    [0.112, 'BRT'],
    [0.069, 'SYM'],
  ].forEach(([nt], Ct) => E(N, -0.1115, nt, 0.0082, [0.4, -1.1, 1.3][Ct], 0.016));
  for (let nt of [0.1335, 0.0905]) {
    l(new THREE.SphereGeometry(0.0024, 10, 8), 16774824, m(N, -0.1115, nt, 0.003), 2.4);
  }
  f(plate(cutCorners(0.021, 0.062, 0.003), 0.016, 0.003, 5923944, 11845570), m(N, 0.1125, 0.126));
  for (let [nt, Ct] of [
    [0.142, 0],
    [0.11, Math.PI],
  ]) {
    l(
      new THREE.CylinderGeometry(0.003, 0.003, 0.001, 3).rotateX(Math.PI / 2),
      16774840,
      m(N, 0.1125, nt, 0.0162).multiply(placed(0, 0, 0, 0, Ct)),
      1.6,
    );
  }
  let F = [-0.084, -0.028, 0.028, 0.084];
  F.forEach((nt, Ct) => E(N, nt, 0.0085, 0.0132, [0.7, -0.5, 1.9, -1.4][Ct], 0.025));
  let I = -0.142;
  let V = 0.196;
  let O = [-0.0784, -0.0392, 0, 0.0392, 0.0784];
  let z = -0.0295;
  f(frame(cutCorners(0.262, 0.226, 0.006), cutCorners(V, V, 0.002), 0.008, 0.0022, 0.007, 1382683, 4015946), m(N, 0, I - 0.006));
  let q = h(V, V, 0, I - 0.006, 0.036 + 0.0022, 640, C);
  u(V, V, 0, I - 0.006, 0.036 + 0.003, C);
  for (let nt of [1, -1]) {
    for (let Ct = 0; Ct < 5; Ct++) {
      g(m(N, 0, 0, 0.007), nt * 0.1165, I + 0.062 - Ct * 0.036, 0.0155);
    }
  }
  let X = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.55,
    metalness: 0.08,
  });
  let et = plate(rectShape(0.0205, 0.0145), 0.009, 0.0018, BRIGHT_PAINT, 13818330);
  let it = O.map((nt, Ct) => {
    f(plate(rectShape(0.0275, 0.0205), 0.003, 0.001, BLACK_PAINT, 3818054), m(N, nt, z, 0.004));
    let Yt = new THREE.Group();
    let Te = new THREE.MeshBasicMaterial({
      color: 2895120,
    });
    let ti = new THREE.Mesh(et, X);
    let ni = new THREE.Mesh(boxAt(0.012, 0.0022, 0.0007, 0, -0.0034, 0.0091), Te);
    Yt.add(ti, ni);
    Yt.position.set(nt, z, 0.036 + 0.005);
    Yt.userData = {
      lamp: Te,
      z: 0.041,
      x: nt,
    };
    C.add(Yt);
    return Yt;
  });
  S(
    0.272,
    0.36,
    m(N, 0, 0.01, 0.0006),
    1024,
    [
      ['PWR', -0.094, 0.1335, 5.4],
      ['BRT', -0.094, 0.0905, 5.4],
      ['SYM', -0.094, 0.0475, 5.4],
      ['VOL', -0.0555, 0.01, 5.4],
      ['TCN', 0.0005, 0.01, 5.4],
      ['DIM', 0.0565, 0.01, 5.4],
      ['MODE', 0.114, 0.01, 5.4],
    ],
    [],
    [
      [0, 0.102, 0.164, 0.152],
      ...F.map((nt) => [nt, -0.0015, 0.034, 0.034]),
      [0, -0.158, 0.262, 0.226],
      [-0.1115, 0.145, 0.02, 0.02],
      [-0.1115, 0.102, 0.02, 0.02],
      [-0.1115, 0.059, 0.02, 0.02],
      [0.1125, 0.116, 0.021, 0.062],
    ],
    0.95,
  );
  let bt = (nt) => {
    let Ct = 0.272 * nt;
    let Yt = -0.092;
    let Te = 0.178;
    let ti = m(p, Ct, Yt);
    f(frame(cutCorners(Te + 0.062, Te + 0.062, 0.012), cutCorners(Te, Te, 0.003), 0.022, 0.003, 0.01, 1777698, 5858666), ti);
    let ni = m(p, Ct, Yt, 0.021);
    for (let Ni = 0; Ni < 5; Ni++) {
      let Ve = (Ni - 2) * 0.0335;
      let Gi = Te / 2 + 0.0155;
      for (let [We, Ke] of [
        [Ve, Gi],
        [Ve, -Gi],
        [Gi, Ve],
        [-Gi, Ve],
      ]) {
        g(ni, We, Ke, 0.014);
      }
    }
    for (let Ni of [1, -1]) {
      for (let Ve of [1, -1]) {
        M(ni, Ni * (Te / 2 + 0.0155), Ve * (Te / 2 + 0.0155), 0.0034);
      }
    }
    let _i = h(Te, Te, Ct, Yt, 0.0142, 512, C);
    u(Te, Te, Ct, Yt, 0.015, C);
    return _i;
  };
  let It = bt(-1);
  let k = bt(1);
  let U = [];
  let Y = [
    [0.158, 0.064],
    [0.158, 0.046],
    [0.181, 0.056],
    [0.181, 0.04],
    [0.204, 0.046],
  ];
  for (let nt of [1, -1]) {
    Y.forEach(([Ct, Yt], Te) => {
      f(plate(rectShape(0.0195, 0.0125), 0.0052, 0.0012, BLACK_PAINT, 3818054), m(p, Ct * nt, Yt, 0));
      let ti = new THREE.MeshBasicMaterial({
        color: 1710858,
      });
      let ni = new THREE.Mesh(boxAt(0.0145, 0.0075, 0.0008, 0, 0, 0), ti);
      ni.position.set(Ct * nt, Yt, 0.0056);
      C.add(ni);
      U.push(ti);
    });
  }
  let j = -0.5;
  f(plate(cutCorners(0.15, 0.122, 0.006), 0.012, 0.002, BLACK_PAINT, 4871256), m(p, j, -0.052));
  let D = h(0.138, 0.11, j, -0.052, 0.0126, 512, C);
  u(0.138, 0.11, j, -0.052, 0.0132, C);
  f(plate(rectShape(0.034, 0.118), 0.006, 0.0016, BLACK_PAINT, 4015947), m(p, -0.622, -0.11));
  let G = new THREE.Group();
  G.position.set(-0.622, -0.11, 0.006);
  C.add(G);
  G.add(
    new THREE.Mesh(
      boxAt(0.008, 0.008, 0.062, 0, 0, 0.031),
      new THREE.MeshStandardMaterial({
        color: 11449527,
        roughness: 0.4,
        metalness: 0.7,
      }),
    ),
  );
  let Q = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 0.013, 24).rotateZ(Math.PI / 2).translate(0, 0, 0.068),
    new THREE.MeshBasicMaterial({
      color: 3346440,
    }),
  );
  G.add(Q);
  for (let nt = 0; nt < 8; nt++) {
    o(boxAt(0.003, 0.013, 0.013, -0.01 + nt * 0.0029, 0, 0), nt & 1 ? 1382426 : 12107456, p.clone().multiply(placed(-0.622, -0.11, -0.05)));
  }
  [-0.556, -0.518].forEach((nt) => _(p, nt, -0.15));
  x(p, -0.478, -0.15, false);
  x(p, -0.44, -0.15, true);
  [-0.556, -0.518, -0.478, -0.44].forEach((nt, Ct) => y(p, nt, -0.126, [16734780, 16757575, 10481772, 10481772][Ct], 1.7, 0.003));
  f(plate(cutCorners(0.04, 0.04, 0.01), 0.007, 0.002, 12165660, 15258474), m(p, -0.545, -0.215));
  o(new THREE.CylinderGeometry(0.0125, 0.0135, 0.012, 26).rotateX(Math.PI / 2), 10231574, m(p, -0.545, -0.215, 0.012));
  E(p, -0.48, -0.215, 0.0125, 0.9);
  E(p, -0.436, -0.215, 0.0125, -0.7);
  S(
    0.27,
    0.3,
    m(p, -0.53, -0.12, 0.0009),
    1024,
    [
      ['CAUTION', -0, 0.134, 4.6],
      ['MASTER ARM', -0.026 + 0.005, -0.052, 3.8],
      ['LASER', 0.012, -0.052, 3.8],
      ['CMDS', 0.052, -0.052, 3.8],
      ['ECM', 0.09, -0.052, 3.8],
      ['GEAR UP', -0.092, 0.078, 4],
      ['DOWN', -0.092, -0.056, 4],
      ['EMER JETT', -0.015, -0.124, 3.8],
      ['FLOOD', 0.05, -0.122, 3.8],
      ['PANEL', 0.094, -0.122, 3.8],
    ],
    [
      [
        [-0.054, -0.06],
        [0.12, -0.06],
        [0.12, 0.0055],
        [-0.054, 0.0055],
      ].slice(0, 0),
      [
        [-0.056, -0.018],
        [-0.056, -0.052],
      ],
      [
        [0.118, -0.018],
        [0.118, -0.052],
      ],
    ],
    [
      [0.03, 0.068, 0.15, 0.122],
      [-0.092, 0.01, 0.034, 0.118],
      [-0.026, -0.03, 0.024, 0.034],
      [0.012, -0.03, 0.024, 0.034],
      [-0.015, -0.095, 0.042, 0.042],
      [0.05, -0.095, 0.034, 0.034],
      [0.094, -0.095, 0.034, 0.034],
    ],
  );
  let K = 0.5;
  f(plate(cutCorners(0.15, 0.122, 0.006), 0.012, 0.002, BLACK_PAINT, 4871256), m(p, K, -0.052));
  let ot = h(0.138, 0.11, K, -0.052, 0.0126, 512, C);
  u(0.138, 0.11, K, -0.052, 0.0132, C);
  [0.44, 0.478, 0.516, 0.554].forEach((nt, Ct) => {
    if (Ct === 2) {
      _(p, nt, -0.15);
    } else {
      x(p, nt, -0.15, Ct !== 1);
    }
    y(p, nt, -0.126, [10481772, 10481772, 16734780, 16757575][Ct], 1.7, 0.003);
  });
  [0.436, 0.486, 0.536].forEach((nt, Ct) => E(p, nt, -0.215, 0.0125, [2.1, -0.9, 0.5][Ct]));
  for (let nt = 0; nt < 6; nt++) {
    T(
      p,
      0.608 + (nt & 1) * 0.03,
      -0.03 - (nt >> 1) * 0.026,
      0.025,
      0.021,
      [10481772, 16765498, 10481772, 16734780, 10481772, 16765498][nt],
      [1.5, 0.4, 1.5, 0.25, 1.5, 1.2][nt],
    );
  }
  S(
    0.27,
    0.3,
    m(p, 0.54, -0.12, 0.0009),
    1024,
    [
      ['STANDBY', -0.04, 0.134, 4.6],
      ['PITOT', -0.1, -0.052, 3.8],
      ['ANTI ICE', -0.062, -0.052, 3.8],
      ['APU', -0.024, -0.052, 3.8],
      ['BLEED', 0.014, -0.052, 3.8],
      ['HUD', -0.104, -0.122, 3.8],
      ['TEMP', -0.054, -0.122, 3.8],
      ['OXY', -0.004, -0.122, 3.8],
      ['GEN', 0.083, 0.106, 4],
    ],
    [
      [
        [-0.122, -0.018],
        [-0.122, -0.052],
      ],
      [
        [0.034, -0.018],
        [0.034, -0.052],
      ],
    ],
    [
      [-0.04, 0.068, 0.15, 0.122],
      [-0.104, -0.095, 0.034, 0.034],
      [-0.054, -0.095, 0.034, 0.034],
      [-0.004, -0.095, 0.034, 0.034],
      [0.083, 0.064, 0.06, 0.08],
    ],
  );
  {
    let nt = [];
    for (let Ct of [-0.66, -0.415, 0.415, 0.672]) {
      for (let Yt of [-0.004 - (Math.abs(Ct) - 0.4) * 0.09, -0.25]) {
        M(p, Ct, Yt);
      }
    }
  }
  let rt = c(1, 1, 128);
  {
    let nt = rt.g;
    let Ct = nt.createRadialGradient(64, 64, 20, 64, 64, 64);
    Ct.addColorStop(0, '#2c2c2c');
    Ct.addColorStop(0.3, '#303030');
    Ct.addColorStop(0.48, '#8c8c8c');
    Ct.addColorStop(1, '#000');
    nt.fillStyle = Ct;
    nt.fillRect(0, 0, 128, 128);
  }
  let Z = new THREE.MeshBasicMaterial({
    map: rt.t,
    color: 0,
    transparent: true,
    depthWrite: false,
    ...GLASS_BLEND,
  });
  for (let [nt, Ct, Yt, Te] of [
    [0, R, 0.3, 0.062],
    [0, I, 0.42, 0.056],
    [-0.272, -0.092, 0.4, 0.03],
    [0.272, -0.092, 0.4, 0.03],
    [-0.5, -0.052, 0.26, 0.022],
    [0.5, -0.052, 0.26, 0.022],
  ]) {
    let ti = new THREE.Mesh(new THREE.PlaneGeometry(Yt, Yt), Z);
    ti.position.set(nt, Ct, Te);
    C.add(ti);
  }
  let xt = placed(0, -0.195, -1, -0.16);
  let Rt = 0.315;
  let vt = 0.455;
  let Ft = 0.085;
  let zt = new THREE.Shape();
  zt.moveTo(-Rt + 0.02, 0);
  zt.lineTo(Rt - 0.02, 0);
  zt.lineTo(Rt, vt - Ft);
  zt.quadraticCurveTo(Rt, vt, Rt - Ft, vt);
  zt.lineTo(-Rt + Ft, vt);
  zt.quadraticCurveTo(-Rt, vt, -Rt, vt - Ft);
  zt.closePath();
  o(boxAt(0.4, 0.06, 0.22, 0, -0.232, -0.95), BLACK_PAINT);
  o(boxAt(0.62, 0.012, 0.026, 0, 0.002, 0), BLACK_PAINT, xt);
  for (let nt of [1, -1]) {
    f(
      plate(
        [
          [0.011, 0],
          [0.006, 0.2],
          [-0.006, 0.2],
          [-0.011, 0],
        ],
        0.02,
        0.003,
        DARK_PAINT,
        5858666,
        -0.01,
      ),
      xt.clone().multiply(placed(0.317 * nt, 0, 0)),
    );
    o(boxAt(0.022, 0.034, 0.05, 0.316 * nt, 0.012, 0.012), 2304300, xt);
    M(xt, 0.317 * nt, 0.05);
    M(xt, 0.317 * nt, 0.12);
  }
  let qt = zt.getPoints(12).flatMap((nt, Ct, Yt) => {
    let Te = Yt[(Ct + 1) % Yt.length];
    let ti = Math.max(1, Math.round(nt.distanceTo(Te) / 0.012));
    return Array.from(
      {
        length: ti,
      },
      (ni, _i) => vec(mix(nt.x, Te.x, _i / ti), mix(nt.y, Te.y, _i / ti), 0),
    );
  });
  let we = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(qt, true, 'centripetal'), 300, 0.0022, 5, true);
  we.applyMatrix4(xt);
  let Ye = new THREE.Mesh(
    we,
    new THREE.MeshStandardMaterial({
      color: 8362639,
      roughness: 0.2,
      metalness: 0.3,
      transparent: true,
      opacity: 0.62,
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.ZeroFactor,
    }),
  );
  i.add(Ye);
  let oe = new THREE.Mesh(
    new THREE.ShapeGeometry(zt, 10).applyMatrix4(xt),
    new THREE.MeshBasicMaterial({
      color: 10475716,
      transparent: true,
      opacity: 0.05,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  let Ht = new THREE.Mesh(
    oe.geometry,
    new THREE.MeshBasicMaterial({
      color: 398348,
      transparent: true,
      opacity: 0.23,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  i.add(oe, Ht);
  i.add(
    new THREE.Mesh(
      new THREE.CircleGeometry(0.075, 32).rotateX(-Math.PI / 2).translate(0, -0.2005, -0.94),
      new THREE.MeshStandardMaterial({
        color: 1773616,
        roughness: 0.03,
        metalness: 0.6,
        envMapIntensity: 3,
      }),
    ),
  );
  let he = [vec(-Rt + 0.012, 0.012, 0), vec(Rt - 0.012, vt - 0.012, 0)].map((nt) => nt.applyMatrix4(xt));
  let Ue = (nt, Ct) => {
    let Yt = nt.r;
    let Te = nt.w;
    w(
      nt,
      [
        [Yt, -0.03 * Ct, 724238],
        [Yt, 0.004 * Ct, 4410448],
        [Yt + 0.0035, 0.0085 * Ct, 921874],
        [Yt + Te * 0.7, 0.0085 * Ct, 2830901],
        [Yt + Te * 0.74, 0.0125 * Ct, 6187373],
        [Yt + Te * 0.8, 0.017 * Ct, 1316890],
        [Yt + Te * 0.93, 0.017 * Ct, 7174525],
        [Yt + Te, 0.01 * Ct, 921874],
        [Yt + Te, -0.03 * Ct],
      ],
      -0.62,
      Math.PI + 0.62,
    );
  };
  Ue(F22_DASH, 1);
  for (let nt = 0; nt < 37; nt++) {
    let Ct = mix(-0.18, Math.PI + 0.18, nt / 36);
    let Yt = new THREE.Matrix4()
      .makeBasis(vec(Math.cos(Ct), Math.sin(Ct), 0), vec(-Math.sin(Ct), Math.cos(Ct), 0), vec(0, 0, 1))
      .setPosition(F22_DASH.x + Math.cos(Ct) * (F22_DASH.r + 0.016), F22_DASH.y + Math.sin(Ct) * (F22_DASH.r + 0.016), F22_DASH.z + 0.0085);
    o(new THREE.CylinderGeometry(0.0072, 0.0072, 0.0018, 16).rotateX(Math.PI / 2).translate(0, 0, 0.0009), 3818054, Yt);
    let Te = new THREE.CylinderGeometry(0.0052, 0.0056, 0.0088, 6)
      .rotateX(Math.PI / 2)
      .rotateZ(hash(nt, 3) * 2)
      .translate(0, 0, 0.006);
    o(Te, 7371905, Yt);
    o(new THREE.CylinderGeometry(0.0026, 0.0026, 0.005, 8).rotateX(Math.PI / 2).translate(0, 0, 0.0125), 2304043, Yt);
  }
  Ue(
    {
      x: 0,
      y: -0.27,
      z: 0.47,
      r: 0.69,
      w: 0.05,
    },
    -1,
  );
  let Oi = canopyShine(new THREE.Vector4(F22_DASH.x, F22_DASH.y, F22_DASH.r + F22_DASH.w, 0.55));
  i.add(Oi);
  let te = [
    ['ENG L', 'ENG R', 'APU', 'START', 'FUEL', 'XFEED', 'DUMP', 'PROBE', 'BOOST', 'TANK', 'VENT', 'TEST'],
    ['TRIM', 'PITCH', 'ROLL', 'YAW', 'RESET', 'FLCS', 'GAIN', 'A/P', 'NWS', 'HOOK', 'BRAKE', 'SKID'],
    ['UHF', 'VHF', 'TONE', 'GUARD', 'IFF', 'M4', 'ZERO', 'LINK', 'INTER', 'ILS', 'TCN', 'COMM'],
    ['STROBE', 'NAV', 'FORM', 'TAXI', 'FLOOD', 'CONSL', 'INST', 'COVERT', 'AAR', 'MAP', 'CHART', 'NVG'],
    ['INS', 'GPS', 'ALIGN', 'RALT', 'RADAR', 'IRST', 'JAM', 'MAWS', 'CHAFF', 'FLARE', 'DECOY', 'AUTO'],
    ['OXY', 'FLOW', 'PRESS', 'TEMP', 'DEFOG', 'ECS', 'BLEED', 'SUIT', 'AVNX', 'COOL', 'SEAT', 'CANPY'],
  ];
  let Qe = [
    ['ENGINE', 'FLIGHT', '', 'COMM', 'EXT LIGHTS'],
    ['SENSORS', 'AIR', '', 'DEFENSE', 'NAV'],
  ];
  for (let nt of [1, -1]) {
    f(
      plate(
        [
          [0.03, -0.026],
          [0.03, 0.02],
          [0.014, 0.03],
          [-0.02, 0.03],
          [-0.032, 0.016],
          [-0.032, -0.026],
        ],
        1.75,
        0.004,
        1580062,
        5068635,
        -0.875,
      ),
      placed(0.7 * nt, -0.262, 0.12),
    );
    o(new THREE.CapsuleGeometry(0.0065, 1.68, 4, 10).rotateX(Math.PI / 2).translate(0.688 * nt, -0.229, 0.12), 395016);
    o(boxAt(0.0025, 0.0018, 1.7, 0.669 * nt, -0.243, 0.12), 8358542);
    o(boxAt(0.03, 0.66, 1.75, 0.722 * nt, -0.6, 0.12), 1185047);
    o(boxAt(0.26, 0.3, 1.42, 0.575 * nt, -0.66, -0.02), 1580062);
    v(
      [vec(0.664 * nt, -0.262, -0.3), vec(0.64 * nt, -0.258, -0.27), vec(0.638 * nt, -0.258, -0.14), vec(0.664 * nt, -0.262, -0.11)],
      0.0065,
      2106922,
      10,
      40,
    );
    for (let We of [-0.3, -0.11]) {
      o(new THREE.CylinderGeometry(0.013, 0.013, 0.006, 14).rotateZ(Math.PI / 2), 4871256, placed(0.667 * nt, -0.262, We));
    }
    let Ct = new THREE.Matrix4().makeRotationY((-Math.PI / 2) * nt).setPosition(0.704 * nt, -0.372, -0.3);
    f(plate(cutCorners(0.44, 0.15, 0.008), 0.006, 0.0016, PANEL_PAINT, 4608084), Ct);
    let Yt = m(Ct, 0, 0, 0.006);
    let Te = [];
    for (let We = 0; We < 11; We++) {
      for (let Ke = 0; Ke < 3; Ke++) {
        let ki = -0.195 + We * 0.039;
        let Vi = 0.048 - Ke * 0.044;
        let B = hash(We * 3 + nt, Ke * 5 + 2);
        if (B < 0.42) {
          o(new THREE.CylinderGeometry(0.0085, 0.0085, 0.005, 14).rotateX(Math.PI / 2), 790031, m(Yt, ki, Vi, 0.0025));
          o(new THREE.CylinderGeometry(0.0052, 0.0052, 0.013, 12).rotateX(Math.PI / 2), 2304043, m(Yt, ki, Vi, 0.008));
          l(new THREE.CylinderGeometry(0.0048, 0.0048, 0.0006, 12).rotateX(Math.PI / 2), 14673634, m(Yt, ki, Vi, 0.0148), 0.35);
        } else {
          if (B < 0.62) {
            x(Yt, ki, Vi, B < 0.54);
          } else {
            T(Yt, ki, Vi, 0.024, 0.019, B < 0.74 ? 16765498 : 12054636, hash(We, Ke + 9) < 0.5 ? 1.5 : 0.3);
          }
        }
        Te.push([te[(Ke + (nt > 0 ? 3 : 0)) % 6][We], ki, Vi - 0.0172, 3.3]);
      }
    }
    S(0.43, 0.145, m(Yt, 0, 0, 0.0005), 1024, Te, [], []);
    let ti = placed(0.575 * nt, -0.508, 0, -Math.PI / 2);
    let ni = [];
    let _i = [];
    let Ni = [];
    for (let We = 0; We < 5; We++) {
      let Ke = 0.545 - We * 0.238;
      if (We === (nt < 0, 2)) {
        f(plate(cutCorners(0.232, 0.226, 0.01), 0.01, 0.002, BLACK_PAINT, 3818054), m(ti, 0, Ke));
        continue;
      }
      f(plate(cutCorners(0.236, 0.23, 0.008), 0.009, 0.0022, PANEL_PAINT, 5068635), m(ti, 0, Ke));
      let ki = m(ti, 0, 0, 0.009);
      for (let Vi of [-0.107, 0.107]) {
        for (let B of [-0.104, 0.104]) {
          M(ki, Vi, Ke + B, 0.005);
        }
      }
      _i.push(
        [
          [-0.094, Ke + 0.07],
          [-0.094, Ke - 0.098],
          [0.094, Ke - 0.098],
          [0.094, Ke + 0.07],
        ],
        [
          [-0.094, Ke + 0.07],
          [-0.034, Ke + 0.07],
        ],
        [
          [0.034, Ke + 0.07],
          [0.094, Ke + 0.07],
        ],
      );
      ni.push([Qe[nt < 0 ? 0 : 1][We], 0, Ke + 0.07, 6.4]);
      for (let Vi = 0; Vi < 4; Vi++) {
        for (let B = 0; B < 3; B++) {
          let at = (Vi - 1.5) * 0.046;
          let ut = Ke + 0.04 - B * 0.05;
          let yt = hash(We * 7 + Vi + nt * 3, B * 5 + We * 2 + 1);
          if (yt < 0.2) {
            x(ki, at, ut, yt < 0.12);
          } else if (yt < 0.3) {
            _(ki, at, ut - 0.004);
          } else if (yt < 0.58) {
            E(ki, at, ut, 0.0125, yt * 14, 0.018);
            Ni.push([at, ut, 0.032, 0.032]);
            for (let dt = 0; dt < 7; dt++) {
              let At = (-140 + dt * 46.6) * DEG;
              let Bt = Math.sin(At);
              let Xt = Math.cos(At);
              _i.push([
                [at + Bt * 0.0185, ut + Xt * 0.0185],
                [at + Bt * 0.0215, ut + Xt * 0.0215],
              ]);
            }
          } else {
            T(
              ki,
              at,
              ut,
              0.03,
              0.024,
              yt < 0.68 ? 16734780 : yt < 0.82 ? 16765498 : 12054636,
              yt < 0.68 ? 0.5 : hash(Vi + We, B) < 0.55 ? 1.5 : 0.3,
            );
            Ni.push([at, ut, 0.03, 0.024]);
          }
          ni.push([te[(We + (nt > 0 ? 2 : 0) + (We > 2 ? 1 : 0)) % 6][Vi + B * 4], at, ut - (yt >= 0.3 && yt < 0.58 ? 0.0245 : 0.0205), 4]);
        }
      }
    }
    S(0.236, 1.24, m(ti, 0, 0.069, 0.0096), 1024, ni, _i, Ni);
    let Ve = c(0.1, 0.036, 384);
    Ve.g.fillStyle = '#c9a51f';
    Ve.g.fillRect(0, 0, 384, 140);
    Ve.g.fillStyle = '#14120a';
    Ve.g.fillRect(8, 8, 368, 124);
    Ve.g.fillStyle = '#ecc93a';
    Ve.g.textAlign = 'center';
    Ve.g.font = panelFont(44);
    Ve.g.fillText(nt > 0 ? 'CANOPY JETTISON' : 'EMERGENCY OXYGEN', 192, 60);
    Ve.g.font = panelFont(32);
    Ve.g.fillText(nt > 0 ? 'PULL HANDLE OUT, THEN BACK' : 'PULL GREEN RING', 192, 104);
    let Gi = new THREE.Mesh(
      new THREE.PlaneGeometry(0.1, 0.036),
      new THREE.MeshStandardMaterial({
        map: Ve.t,
        roughness: 0.7,
      }),
    );
    Gi.applyMatrix4(new THREE.Matrix4().makeRotationY((-Math.PI / 2) * nt).setPosition(0.7005 * nt, -0.345, 0.02));
    i.add(Gi);
  }
  for (let nt = 0; nt < 10; nt++) {
    o(boxAt(0.0125, 0.026, 0.02, 0.682, -0.262, 0.085 + nt * 0.0126), nt & 1 ? 1315338 : 14266908);
  }
  ejectionSeat(i, e);
  o(boxAt(1.36, 0.03, 0.55, 0, -0.3, 0.7), 1185047);
  for (let nt = 0; nt < 9; nt++) {
    o(boxAt(0.1, 0.004, 0.012, -0.42 + (nt % 3) * 0.42, -0.283, 0.62 + ((nt / 3) | 0) * 0.05), 2830901);
  }
  f(plate(cutCorners(0.26, 0.12, 0.01), 0.05, 0.004, 2106922, 5858666), placed(-0.4, -0.285, 0.66, -Math.PI / 2));
  f(plate(cutCorners(0.2, 0.16, 0.01), 0.06, 0.004, 1711905, 5858666), placed(0.42, -0.285, 0.68, -Math.PI / 2));
  let Fe = canopyGlass(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0,
    }),
  );
  let Si = canopyGlass(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.5,
      metalness: 0.3,
    }),
  );
  let Di = new THREE.Group();
  let tt = [
    plate(rectShape(0.02, 0.115), 0.024, 0.003, 5858154, 10727090, -0.012).translate(0, 0.05, 0),
    tint(new THREE.CapsuleGeometry(0.0235, 0.066, 8, 22).rotateZ(Math.PI / 2).translate(0, 0.118, 0), 1382426),
    tint(new THREE.CapsuleGeometry(0.0205, 0.058, 8, 22).rotateZ(Math.PI / 2).translate(0, 0.122, -0.026), 1382426),
  ];
  for (let [nt, Ct, Yt, Te, ti] of [
    [0.048, 0.142, -0.02, 0.0065, 11743263],
    [0.05, 0.126, -0.04, 0.006, LIGHT_PAINT],
    [0.05, 0.112, -0.018, 0.0062, 3818054],
    [0.04, 0.146, -0.004, 0.005, LIGHT_PAINT],
  ]) {
    tt.push(tint(new THREE.CylinderGeometry(Te, Te * 1.1, 0.01, 14).rotateZ(-0.7).translate(nt, Ct, Yt), ti));
  }
  Di.position.set(-0.56, -0.485, -0.2);
  Di.add(new THREE.Mesh(merge(tt), Si));
  i.add(Di);
  for (let nt of [-0.582, -0.538]) {
    o(boxAt(0.008, 0.004, 0.25, nt, -0.496, -0.255), 329223);
  }
  let Ii = new THREE.Group();
  let li = [tint(new THREE.CylinderGeometry(0.036, 0.046, 0.036, 24).translate(0, 0.012, 0), 790031)];
  for (let nt = 0; nt < 4; nt++) {
    li.push(
      tint(new THREE.TorusGeometry(0.04 - nt * 0.0045, 0.0045, 8, 26).rotateX(Math.PI / 2).translate(0, 0.03 + nt * 0.008, 0), 658188),
    );
  }
  li.push(
    tint(new THREE.CylinderGeometry(0.0185, 0.0235, 0.12, 20).translate(0, 0.108, 0), 1382426),
    tint(new THREE.SphereGeometry(1, 20, 14).scale(0.026, 0.032, 0.034).translate(-0.002, 0.184, -0.006), 1382426),
  );
  for (let [nt, Ct, Yt, Te, ti] of [
    [-0.013, 0.21, -0.008, 0.0068, 11743263],
    [0.01, 0.213, -0.012, 0.0062, LIGHT_PAINT],
    [-0.001, 0.216, 0.008, 0.005, 3818054],
    [0.016, 0.204, 0.01, 0.0046, 3818054],
  ]) {
    li.push(tint(new THREE.CylinderGeometry(Te, Te * 1.15, 0.012, 14).translate(nt, Ct, Yt), ti));
  }
  li.push(tint(new THREE.BoxGeometry(0.01, 0.034, 0.01).translate(-0.004, 0.16, -0.036), 11743263));
  Ii.position.set(0.56, -0.5, -0.24);
  Ii.add(new THREE.Mesh(merge(li), Si));
  i.add(Ii);
  let Ri = new Hand(i, Fe, Di, vec(0, 0.118, -0.004), Ii, vec(0, 0.125, 0));
  pilotBody(i, Fe);
  seatHandle(
    i,
    e,
    f,
    'RAPTOR STRIKE CARD',
    [
      '1  GUN',
      '3  FLARES',
      '4  CARPET BOMB',
      '5  AIR LOCK-ON',
      'F  NEXT WEAPON',
      'M  MAP     C  VIEW',
      'V  LOOK AROUND',
      'SPACE  LEVEL OUT',
    ],
    2,
  );
  let Qn = canopyGlass(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.52,
      metalness: 0.28,
      side: THREE.DoubleSide,
    }),
  );
  let In = new THREE.MeshBasicMaterial({
    vertexColors: true,
  });
  i.add(new THREE.Mesh(merge(n), Qn), new THREE.Mesh(merge(r), In));
  let tr = new THREE.HemisphereLight(12571882, 3817542, 2);
  let Zi = new THREE.DirectionalLight(16777215, 3);
  t.add(tr, Zi);
  if (s) {
    Zi.castShadow = true;
    Zi.shadow.mapSize.set(1024, 1024);
    Object.assign(Zi.shadow.camera, {
      left: -1.25,
      right: 1.25,
      top: 1.25,
      bottom: -1.25,
      near: 0.5,
      far: 9,
    });
    Zi.shadow.bias = -0.0012;
    Zi.shadow.normalBias = 0.005;
    i.traverse((nt) => {
      if (nt.isMesh && nt.material.vertexColors && !nt.material.isMeshBasicMaterial) {
        nt.castShadow = nt.receiveShadow = true;
      }
    });
  }
  for (let nt of [P, q, It, k, ot, D]) {
    nt.t.generateMipmaps = false;
    nt.t.minFilter = THREE.LinearFilter;
    nt.q.material.color.setScalar(1.18);
  }
  for (let nt of [Oi, oe, Ht, Ye]) {
    nt.layers.set(1);
  }
  tr.layers.enableAll();
  Zi.layers.enableAll();
  Zi.shadow.autoUpdate = false;
  Zi.shadow.needsUpdate = true;
  a.push([oe.material, 1, oe.material.color.clone()], [Ht.material, 1, Ht.material.color.clone()]);
  let jr = vec(0, 0, 1).transformDirection(p);
  let cr = O.map((nt) => vec(nt, z, 0.036 + 0.0142).applyMatrix4(p));
  makeSolid(t);
  return {
    raptor: true,
    kind: 'f22',
    brow: vec(0, 0.218, 0.046).applyMatrix4(p),
    fit() {
      Zi.shadow.needsUpdate = true;
    },
    glowAt(nt) {
      Z.visible = nt > 0;
      Z.color.setRGB(0.9, 0.92, 0.34).multiplyScalar(nt * 0.55 + 0.012);
    },
    ink: a,
    sc: t,
    g: i,
    crt: P,
    main: q,
    left: It,
    right: k,
    stby: ot,
    ann: D,
    gear: G,
    gl: Q,
    thr: Di,
    stick: Ii,
    sun: Zi,
    hemi: tr,
    bubble: Oi,
    glassAt: he,
    lampM: U,
    wpn: it,
    arms: Ri,
    face: jr,
    spots: cr,
    keyAt(nt, Ct) {
      return cr[Ct.order.indexOf(nt)];
    },
    tapped(nt, Ct, Yt) {
      let Te = cr.indexOf(nt);
      it.forEach((ti, ni) => {
        ti.position.z = ti.userData.z - (Te === ni ? Yt * 0.0042 : 0);
        ti.userData.tap = Te === ni ? Ct : 0;
      });
    },
    wait: 0,
    turn: 0,
    key: '',
  };
}
export const F22_CAUTIONS = [
  ['MASTER ARM', 'g', () => 1],
  ['BURNER', 'g', (s) => s.ab > 0.3],
  ['LOCK', 'r', (s, t) => t.locked || !!t.gps],
  ['SEEK', 'a', (s, t) => t.t && !t.locked],
  ['GEAR', 'g', (s) => s.gear > 0.5],
  ['FLARE', 'a', (s, t) => t.flare.r > 0],
  ['GUN HOT', 'a', (s, t) => t.heat > 0.7 || t.jam > 0],
  ['RELOAD', 'a', (s, t) => t.st[t.cur].r > 0],
  ['STALL', 'r', (s) => s.stall && !s.ground],
  ['PULL UP', 'r', (s, t, e) => e.warn === 'pull'],
  ['MISSILE', 'r', (s, t, e) => e.warn === 'missile'],
  ['DAMAGE', 'r', (s, t, e) => e.hp < 60],
];
export const f22Text = (s, t, e = 'left') => {
  s.font = `600 ${t}px ${FONT}`;
  s.textAlign = e;
};
export const three0 = (s) => String(Math.round(s)).padStart(3, '0');
export const f22Screen = (s, t) => {
  s.fillStyle = F22_BACK;
  s.fillRect(0, 0, t, t);
  let e = s.createRadialGradient(t / 2, t / 2, t * 0.1, t / 2, t / 2, t * 0.75);
  e.addColorStop(0, 'rgba(92,92,34,.42)');
  e.addColorStop(1, 'rgba(20,20,8,.35)');
  s.fillStyle = e;
  s.fillRect(0, 0, t, t);
  s.textBaseline = 'middle';
  s.fillStyle = s.strokeStyle = F22_INK;
  s.lineWidth = 2.5;
};
export const f22Boxed = (s, t, e, i, n, r = 'center') => {
  f22Text(s, n, r);
  let a = s.measureText(t).width;
  let o = r === 'center' ? e - a / 2 : r === 'right' ? e - a : e;
  s.lineWidth = 3;
  s.strokeRect(o - n * 0.22, i - n * 0.62, a + n * 0.44, n * 1.16);
  s.fillText(t, e, i + 1);
};
export const F22_ARMS = {
  gun: 'GUN',
  aam: 'AAM',
  carpet: 'GBU',
  ir: 'HEAT',
  jdam: 'JDAM',
  agm: 'AGM',
};
export const F22_ARM_NAMES = {
  aam: 'AIM-120',
  carpet: 'GBU CARPET',
  ir: 'HEAT SEEKER',
  jdam: 'JDAM',
  agm: 'AIR TO GROUND',
};
export function drawF22Cockpit(s, t, e, i) {
  let n = t.jet;
  let r = t.weapons;
  let a = n.spd * KNOTS;
  let o = (i * 2.6) % 1 < 0.55;
  let l = Math.atan2(n.f.x, -n.f.z);
  let c = (l / DEG + 360) % 360;
  showArms(s, r, e);
  s.stick.rotation.set(n.cp * 0.14, 0, -n.cr * 0.14);
  s.thr.position.z = mix(-0.14, -0.33, clamp(n.thr * 0.75 + n.ab * 0.25, 0, 1));
  s.gear.rotation.x = mix(-0.62, 0.62, smooth(0.1, 0.9, n.gear));
  s.gl.material.color.setRGB(...(n.gear > 0.04 && n.gear < 0.96 ? [4, 0.4, 0.15] : [0.16, 0.02, 0.01]));
  let h = n.gear > 0.95 ? [0.5, 2.2, 0.3] : n.gear > 0.04 ? [2.6, 0.5, 0.1] : [0.1, 0.11, 0.04];
  let d = (w, p) => (w ? p : [0.1, 0.11, 0.04]);
  let u = s.lampM;
  let m = [2.1, 2, 0.35];
  let x = [2.6, 1.1, 0.1];
  let y = [3, 0.35, 0.15];
  [
    h,
    h,
    h,
    d(n.ab > 0.3, m),
    d(n.brake > 0.1, x),
    d(r.locked || r.gps, o ? y : m),
    d(r.t && !r.locked, x),
    d(1, m),
    d(t.warn, o ? y : [0.1, 0.1, 0.04]),
    d(r.flare.r <= 0, m),
  ].forEach((w, p) => u[p].color.setRGB(...w));
  s.wpn.forEach((w, p) => {
    let C = r.order[p];
    let A = C === r.cur;
    let N = w.userData.tap || 0;
    w.userData.lamp.color.setRGB(...(A ? [2.4 + N * 3, 2.4 + N * 3, 0.5 + N * 2] : C ? [0.34, 0.35, 0.12] : [0.05, 0.055, 0.03]));
  });
  if ((s.wait -= e) > 0) {
    return;
  }
  s.wait = 0.026;
  let f = !s.key;
  let b = (s.turn = (s.turn + 1) % 6);
  if (f || b === 0 || b === 3) {
    let w = s.main;
    let p = w.g;
    let C = 640;
    let A = 300 / 7000;
    let N = 372;
    f22Screen(p, C);
    p.save();
    p.beginPath();
    p.rect(58, 62, C - 116, C - 124);
    p.clip();
    p.translate(320, N);
    p.save();
    p.rotate(-l);
    p.globalAlpha = 0.62;
    t.hud.w.radarMap(p, n.p.x, n.p.z, 480, A);
    p.globalAlpha = 1;
    p.restore();
    p.globalCompositeOperation = 'color';
    p.fillStyle = '#8f9030';
    p.fillRect(-320, -N, C, C);
    p.globalCompositeOperation = 'multiply';
    p.fillStyle = '#a8a860';
    p.fillRect(-320, -N, C, C);
    p.globalCompositeOperation = 'source-over';
    p.rotate(-l);
    p.strokeStyle = F22_ORANGE;
    p.lineWidth = 4;
    p.strokeRect((MAP.x0 + 500 - n.p.x) * A, (MAP.z0 + 500 - n.p.z) * A, (MAP.w - 1000) * A, (MAP.h - 1000) * A);
    p.rotate(l);
    p.strokeStyle = 'rgba(236,240,108,.55)';
    p.lineWidth = 2;
    for (let X of [100, 200, 300]) {
      p.beginPath();
      p.arc(0, 0, X, 0, 7);
      p.stroke();
    }
    for (let X = 0; X < 36; X++) {
      let et = X * 10 * DEG - l;
      let it = X % 3 ? 9 : 18;
      p.beginPath();
      p.moveTo(Math.sin(et) * 300, -Math.cos(et) * 300);
      p.lineTo(Math.sin(et) * (300 - it), -Math.cos(et) * (300 - it));
      p.stroke();
      if (X % 9 === 0) {
        f22Text(p, 32, 'center');
        p.fillStyle = F22_INK;
        p.fillText('NESW'[X / 9], Math.sin(et) * 264, -Math.cos(et) * 264);
      }
    }
    let R = Math.sin(i * 1.9) * 0.95;
    p.strokeStyle = 'rgba(236,240,108,.35)';
    p.lineWidth = 3;
    p.beginPath();
    p.moveTo(0, 0);
    p.lineTo(Math.sin(R) * 330, -Math.cos(R) * 330);
    p.stroke();
    let L = Math.cos(-l);
    let P = Math.sin(-l);
    let F = 0;
    for (let X of t.targets.list) {
      let et = (X.p.x - n.p.x) * A;
      let it = (X.p.z - n.p.z) * A;
      if (et * et + it * it > 98000) {
        continue;
      }
      F++;
      let bt = et * L - it * P;
      let It = et * P + it * L;
      let k = X === r.t;
      let U = k ? 11 : 6.5;
      p.strokeStyle = p.fillStyle = k ? F22_WHITE : X.air ? F22_INK : F22_ORANGE;
      p.lineWidth = 2.6;
      if (X.kind === 'rainbow') {
        p.beginPath();
        p.moveTo(bt, It - U - 2);
        p.lineTo(bt + U + 2, It);
        p.lineTo(bt, It + U + 2);
        p.lineTo(bt - U - 2, It);
        p.closePath();
        p.fill();
      } else {
        if (X.air) {
          p.beginPath();
          p.arc(bt, It, U, 0, 7);
          if (k) {
            p.fill();
          } else {
            p.stroke();
          }
        } else {
          p.fillRect(bt - 5, It - 5, 10, 10);
        }
      }
      if (k) {
        p.lineWidth = 3;
        p.strokeRect(bt - 20, It - 20, 40, 40);
      }
    }
    p.fillStyle = p.strokeStyle = F22_WHITE;
    p.lineWidth = 3;
    p.beginPath();
    p.moveTo(0, -24);
    p.lineTo(5, -4);
    p.lineTo(22, 10);
    p.lineTo(5, 9);
    p.lineTo(4, 18);
    p.lineTo(-4, 18);
    p.lineTo(-5, 9);
    p.lineTo(-22, 10);
    p.lineTo(-5, -4);
    p.closePath();
    p.fill();
    p.restore();
    p.fillStyle = p.strokeStyle = F22_INK;
    let I = (X) => 320 + (X - 2) * 128;
    r.order.forEach((X, et) => {
      if (X === r.cur) {
        p.fillRect(I(et) - 46, 10, 92, 42);
        p.fillStyle = F22_BACK;
        f22Text(p, 36, 'center');
        p.fillText(F22_ARMS[X] || r.A[X].short, I(et), 32);
        p.fillStyle = F22_INK;
      } else {
        f22Text(p, 36, 'center');
        p.fillText(F22_ARMS[X] || r.A[X].short, I(et), 32);
      }
    });
    f22Text(p, 36, 'center');
    if (r.order.length < 4) {
      p.fillText('FLR', I(3), 32);
      p.fillText('SIT', I(4), 32);
    }
    let V = (X) => 100 + X * 118;
    f22Text(p, 27);
    ['MAP', 'TWS', 'RNG', '7KM', 'DCL'].forEach((X, et) => p.fillText(X, 8, V(et)));
    f22Text(p, 27, 'right');
    ['NAV', 'WPT', 'TGT', String(F), 'MK'].forEach((X, et) =>
      et === 3 ? f22Boxed(p, X, C - 14, V(et), 27, 'right') : p.fillText(X, C - 8, V(et)),
    );
    let O = 36.335 - n.p.z / 110960;
    let z = 94.1 - n.p.x / 89800;
    let q = (X, et) => `${X | 0}\xB0${((X % 1) * 60).toFixed(2).padStart(5, '0')}'${et}`;
    f22Text(p, 30);
    p.fillText(q(O, 'N'), 14, C - 28);
    f22Text(p, 30, 'center');
    p.fillText('HDG ' + three0(c), 320, C - 28);
    f22Text(p, 30, 'right');
    p.fillText(q(z, 'W'), C - 14, C - 28);
    w.t.needsUpdate = true;
  }
  if (f || b === 1) {
    let w = s.crt;
    let p = w.g;
    let C = 512;
    f22Screen(p, C);
    f22Text(p, 26, 'center');
    p.fillText('SYS', 150, 22);
    p.fillText('BIT', 256, 22);
    f22Boxed(p, 'DATA', 362, 22, 26);
    let A = t.warn === 'missile' ? 'MISSILE' : t.warn === 'pull' ? 'PULL UP' : n.stall && !n.ground ? 'STALL' : '';
    if (A) {
      p.fillStyle = o ? F22_ORANGE : F22_INK;
      p.fillRect(40, 46, C - 80, 72);
      p.fillStyle = F22_BACK;
      f22Text(p, 66, 'center');
      p.fillText(A, 256, 85);
      p.fillStyle = F22_INK;
    } else {
      f22Text(p, 34, 'center');
      p.fillText('SYSTEM STATUS', 256, 66);
      f22Text(p, 24, 'center');
      p.fillText('F-22A  RAPTOR 01', 256, 98);
    }
    let N = r.st[r.cur];
    [
      ['SPD', Math.round(a)],
      ['MACH', (n.spd / 340).toFixed(2)],
      ['ALT', Math.round(n.p.y)],
      ['AGL', Math.round(n.agl)],
      ['HDG', three0(c)],
      ['G', n.g.toFixed(1)],
      ['THR', Math.round(n.thr * 100)],
      ['A/B', n.ab > 0.1 ? 'ON' : 'OFF'],
      ['GEAR', n.gear > 0.5 ? 'DN' : 'UP'],
      ['HULL', Math.round(t.hp)],
      ['WPN', F22_ARMS[r.cur]],
      ['RDY', r.cur === 'gun' ? Math.round(100 - r.heat * 100) + '%' : N.r > 0 ? 'LOAD' : N.n],
      ['TGT', r.t ? 'TRK' : '---'],
      ['RNG', r.t ? (r.t.p.distanceTo(n.p) / 1000).toFixed(1) : '---'],
      ['LOCK', r.locked || r.gps ? 'YES' : 'NO'],
      ['FLR', r.flare.r > 0 ? 'LOAD' : 'RDY'],
      ['FUEL', '100'],
      ['ENG', 'OK'],
      ['HYD', 'OK'],
      ['ELEC', 'OK'],
      ['OXY', '98'],
      ['IFF', 'M4'],
      ['INS', 'GPS'],
      ['EW', 'AUTO'],
    ].forEach(([P, F], I) => {
      let V = 20 + ((I / 8) | 0) * 162;
      let O = 146 + (I % 8) * 41;
      p.fillStyle = F22_INK;
      f22Text(p, 36);
      p.fillText(P, V, O);
      f22Text(p, 36, 'right');
      p.fillText(F, V + 148, O);
    });
    p.fillStyle = F22_INK;
    f22Text(p, 24, 'center');
    let L = (i % 86400) | 0;
    p.fillText('MENU', 130, C - 18);
    p.fillText(`${three0((L / 3600) | 0).slice(1)}:${three0(((L / 60) | 0) % 60).slice(1)}:${three0(L % 60).slice(1)}`, 256, C - 18);
    p.fillText('NEXT', 382, C - 18);
    w.t.needsUpdate = true;
  }
  if (f || b === 2 || b === 5) {
    let w = s.left;
    let p = w.g;
    let C = 512;
    let A = Math.asin(clamp(n.f.y, -1, 1));
    let N = Math.atan2(n.rt.y, n.up.y);
    f22Screen(p, C);
    f22Text(p, 27, 'center');
    ['ADI', 'ENG', 'FUEL', 'CHK', 'HUD'].forEach((I, V) => (V ? p.fillText(I, 256 + (V - 2) * 96, 22) : f22Boxed(p, I, 64, 22, 27)));
    p.save();
    p.beginPath();
    p.arc(178, 214, 140, 0, 7);
    p.clip();
    p.translate(178, 214);
    p.rotate(N);
    p.fillStyle = '#6f7130';
    p.fillRect(-300, -600 + A * 260, 600, 600);
    p.fillStyle = '#191a08';
    p.fillRect(-300, A * 260, 600, 600);
    p.strokeStyle = F22_INK;
    p.lineWidth = 4;
    p.beginPath();
    p.moveTo(-300, A * 260);
    p.lineTo(300, A * 260);
    p.stroke();
    p.lineWidth = 2.5;
    p.fillStyle = F22_INK;
    for (let I = -80; I <= 80; I += 10) {
      if (!I) {
        continue;
      }
      let V = A * 260 - I * DEG * 260;
      if (Math.abs(V) > 150) {
        continue;
      }
      let O = I % 20 ? 24 : 48;
      p.beginPath();
      p.moveTo(-O, V);
      p.lineTo(O, V);
      p.stroke();
      if (I % 20 === 0) {
        f22Text(p, 22, 'center');
        p.fillText(Math.abs(I), O + 20, V);
      }
    }
    p.restore();
    p.strokeStyle = F22_INK;
    p.lineWidth = 4;
    p.beginPath();
    p.arc(178, 214, 141, 0, 7);
    p.stroke();
    p.strokeStyle = F22_WHITE;
    p.lineWidth = 6;
    p.beginPath();
    p.moveTo(98, 214);
    p.lineTo(148, 214);
    p.lineTo(158, 226);
    p.moveTo(258, 214);
    p.lineTo(208, 214);
    p.lineTo(198, 226);
    p.stroke();
    for (let I = -60; I <= 60; I += 15) {
      p.lineWidth = 3;
      p.strokeStyle = F22_INK;
      p.beginPath();
      p.moveTo(178 + Math.sin(I * DEG) * 144, 214 - Math.cos(I * DEG) * 144);
      p.lineTo(178 + Math.sin(I * DEG) * 158, 214 - Math.cos(I * DEG) * 158);
      p.stroke();
    }
    let R = clamp(n.thr * 0.88 + n.ab * 0.12 + Math.sin(i * 7) * 0.004, 0, 1);
    let L = 340 + R * 520;
    let P = (I, V, O, z) => {
      p.strokeStyle = F22_INK;
      p.lineWidth = 3;
      p.strokeRect(I, 82, 34, 240);
      p.fillStyle = V > 0.93 ? F22_ORANGE : F22_INK;
      p.fillRect(I + 4, 318 - 232 * V, 26, 232 * V);
      p.fillStyle = F22_INK;
      f22Text(p, 23, 'center');
      p.fillText(O, I + 17, 64);
      p.fillText(z, I + 17, 344);
    };
    P(352, 0.22 + R * 0.76, 'RPM L', Math.round(62 + R * 38));
    P(402, 0.22 + R * 0.757, 'R', Math.round(62 + R * 38));
    P(456, L / 1000, 'EGT', Math.round(L));
    p.fillStyle = F22_INK;
    f22Text(p, 32);
    [
      ['SPD', Math.round(a) + ' KT'],
      ['ALT', Math.round(n.agl) + ' M'],
      ['G', n.g.toFixed(1)],
      ['HDG', three0(c)],
    ].forEach(([I, V], O) => {
      let z = O & 1 ? 270 : 22;
      let q = 400 + (O >> 1) * 42;
      f22Text(p, 32);
      p.fillStyle = F22_DIM;
      p.fillText(I, z, q);
      p.fillStyle = F22_INK;
      p.fillText(V, z + 70, q);
    });
    f22Text(p, 27, 'center');
    p.fillText('NOZ L', 90, C - 20);
    p.fillText('AUTO', 256, C - 20);
    p.fillText('NOZ R', 422, C - 20);
    w.t.needsUpdate = true;
  }
  let v = [
    r.cur,
    r.jam > 0,
    Math.round(r.heat * 20),
    r.flare.r > 0,
    r.locked,
    ...r.order.map((w) => r.st[w].n + (r.st[w].r > 0 ? 'r' : '')),
  ].join();
  if (f || (b === 4 && v !== s.sk)) {
    s.sk = v;
    let w = s.right;
    let p = w.g;
    let C = 512;
    f22Screen(p, C);
    f22Text(p, 27, 'center');
    ['STORES', 'A/A', 'A/G', 'JETT', 'CHK'].forEach((V, O) =>
      O === (r.cur === 'gun' || r.A[r.cur].kind === 'air' ? 1 : 2)
        ? f22Boxed(p, V, 256 + (O - 2) * 96, 22, 27)
        : p.fillText(V, 256 + (O - 2) * 96 + (O ? 0 : -8), 22),
    );
    let A = THROTTLES[s.kind] || THROTTLES.f22;
    let N = r.order.filter((V) => V !== 'gun');
    let R = N.length > 2 ? 0.76 : 1;
    p.save();
    p.translate(256, 58);
    p.scale(R, R);
    p.lineJoin = 'round';
    p.strokeStyle = F22_INK;
    for (let V of [1, -1]) {
      p.lineWidth = 3;
      p.beginPath();
      A.half.forEach(([O, z], q) => (q ? p.lineTo(O * V, z) : p.moveTo(O * V, z)));
      p.stroke();
      p.lineWidth = 2;
      p.beginPath();
      for (let [O, z] of A.more) {
        p.moveTo(O[0] * V, O[1]);
        p.lineTo(z[0] * V, z[1]);
      }
      p.stroke();
    }
    p.lineWidth = 3;
    p.beginPath();
    p.ellipse(0, 54, 8, 22, 0, 0, 7);
    p.stroke();
    let L = (V, O, z, q, X) => {
      let et = r.cur === z;
      p.strokeStyle = p.fillStyle = et ? F22_WHITE : F22_INK;
      p.lineWidth = 3;
      p.beginPath();
      p.moveTo(V, O - (X ? 26 : 30));
      p.lineTo(V + (X ? 8 : 5), O - 14);
      p.lineTo(V + (X ? 8 : 5), O + 22);
      p.lineTo(V + (X ? 13 : 11), O + 30);
      p.lineTo(V - (X ? 13 : 11), O + 30);
      p.lineTo(V - (X ? 8 : 5), O + 22);
      p.lineTo(V - (X ? 8 : 5), O - 14);
      p.closePath();
      if (q) {
        p.fill();
      } else {
        p.stroke();
      }
    };
    for (let V of N) {
      (A.at[V] || []).slice(0, r.A[V].mag).forEach(([O, z], q) => L(O, z, V, q < r.st[V].n, V === 'carpet' || V === 'jdam'));
    }
    p.restore();
    let P = (V, O, z, q, X) => {
      let et = r.cur === V;
      if (et) {
        p.fillStyle = F22_INK;
        p.fillRect(12, O - 20, C - 24, 40);
      }
      p.fillStyle = et ? F22_BACK : X ? F22_ORANGE : F22_INK;
      f22Text(p, 33);
      p.fillText(z, 24, O + 1);
      f22Text(p, 33, 'right');
      p.fillText(q, C - 24, O + 1);
    };
    p.fillStyle = F22_INK;
    f22Text(p, 27);
    p.fillText('GUN', 18, 84);
    f22Text(p, 30);
    p.fillText(r.jam > 0 ? 'HOT' : Math.round(100 - r.heat * 100) + '%', 18, 114);
    if (r.cur === 'gun') {
      p.lineWidth = 3;
      p.strokeStyle = F22_INK;
      p.strokeRect(10, 64, 74, 68);
    }
    f22Text(p, 27, 'right');
    p.fillText('FLR', C - 18, 84);
    p.fillText(r.flare.r > 0 ? 'LOAD' : 'READY', C - 18, 114);
    let F = N.length > 2 ? 41 : 44;
    let I = 484 - (N.length - 1) * F;
    N.forEach((V, O) => {
      let z = r.st[V];
      P(V, I + O * F, `${r.A[V].key}  ${F22_ARM_NAMES[V] || r.A[V].short}`, z.r > 0 ? 'LOADING' : z.n + ' READY', z.r > 0);
    });
    w.t.needsUpdate = true;
  }
  if (f || b === 4) {
    let w = s.stby;
    let p = w.g;
    let C = w.c.width;
    let A = w.c.height;
    let N = Math.asin(clamp(n.f.y, -1, 1));
    let R = Math.atan2(n.rt.y, n.up.y);
    p.fillStyle = '#0b0c07';
    p.fillRect(0, 0, C, A);
    p.save();
    p.beginPath();
    p.rect(122, 14, C - 244, A - 28);
    p.clip();
    p.translate(C / 2, A / 2);
    p.rotate(R);
    p.fillStyle = '#75783a';
    p.fillRect(-400, -600 + N * 300, 800, 600);
    p.fillStyle = '#201c0c';
    p.fillRect(-400, N * 300, 800, 600);
    p.strokeStyle = F22_INK;
    p.lineWidth = 4;
    p.beginPath();
    p.moveTo(-400, N * 300);
    p.lineTo(400, N * 300);
    for (let P = -60; P <= 60; P += 10) {
      let F = N * 300 - P * DEG * 300;
      p.moveTo(-(P % 20 ? 22 : 44), F);
      p.lineTo(P % 20 ? 22 : 44, F);
    }
    p.stroke();
    p.restore();
    p.strokeStyle = F22_WHITE;
    p.lineWidth = 7;
    p.beginPath();
    p.moveTo(C / 2 - 86, A / 2);
    p.lineTo(C / 2 - 30, A / 2);
    p.moveTo(C / 2 + 30, A / 2);
    p.lineTo(C / 2 + 86, A / 2);
    p.stroke();
    p.fillStyle = F22_WHITE;
    p.fillRect(C / 2 - 5, A / 2 - 5, 10, 10);
    p.textBaseline = 'middle';
    let L = (P, F, I, V) => {
      p.save();
      p.beginPath();
      p.rect(P, 14, 108, A - 28);
      p.clip();
      p.fillStyle = F22_INK;
      p.strokeStyle = F22_DIM;
      p.lineWidth = 3;
      f22Text(p, 32, V);
      let O = Math.floor(F / I) * I;
      for (let z = -4; z < 6; z++) {
        let q = O + z * I;
        let X = A / 2 - ((q - F) / I) * 62;
        if (!(q < 0)) {
          p.fillText(q, V === 'right' ? P + 86 : P + 24, X);
          p.beginPath();
          p.moveTo(V === 'right' ? P + 92 : P + 16, X);
          p.lineTo(V === 'right' ? P + 108 : P, X);
          p.stroke();
        }
      }
      p.fillStyle = F22_INK;
      p.fillRect(P, A / 2 - 27, 108, 54);
      p.fillStyle = '#0b0c07';
      f22Text(p, 40, 'center');
      p.fillText(Math.round(F), P + 54, A / 2 + 2);
      p.restore();
    };
    L(6, a, 50, 'right');
    L(C - 114, Math.max(0, n.agl), 50, 'left');
    w.t.needsUpdate = true;
  }
  if (!f && b !== 1) {
    return;
  }
  let M = F22_CAUTIONS.map(([, w, p]) => !!p(n, r, t) && (w !== 'r' || o));
  let g = M.join();
  if (g === s.key) {
    return;
  }
  s.key = g;
  let E = s.ann;
  let _ = E.g;
  let T = E.c.width / 2;
  let S = E.c.height / 6;
  _.fillStyle = '#000';
  _.fillRect(0, 0, T * 2, S * 6);
  _.textBaseline = 'middle';
  F22_CAUTIONS.forEach(([w, p], C) => {
    let A = (C % 2) * T;
    let N = ((C / 2) | 0) * S;
    let R = {
      g: '#b7f05a',
      a: '#ffb52e',
      r: '#ff4a30',
    }[p];
    _.fillStyle = M[C] ? R : '#181b17';
    _.fillRect(A + 5, N + 4, T - 10, S - 8);
    _.fillStyle = M[C] ? '#0a0d0b' : '#6b7158';
    _.font = `700 42px ${FONT}`;
    _.textAlign = 'center';
    _.fillText(w, A + T / 2, N + S / 2 + 3);
  });
  E.t.needsUpdate = true;
}
