// The three jets: how they fly (perf), what they carry (arms), their models.

import { shared } from './light.js';
import { A10_PAINT, F22_PAINT, LIVERIES, VECTOR_PAINT, nozzlePaint, paintBay, paintVent, panelPaint } from './livery.js';
import { mix } from './maths.js';
import { GLASS_BLEND, merge, tint } from './mesh.js';
import { Skin, sections } from './skin.js';
import { THREE } from './three.js';

export function tubeOf(s, t, e = true) {
  let i = [];
  let n = [];
  for (let a of s) {
    for (let o = 0; o < t; o++) {
      let l = (o / t) * Math.PI * 2;
      let c = Math.cos(l);
      let h = Math.sin(l);
      let d = 2 / a.e;
      i.push((a.x || 0) + a.w * Math.sign(c) * Math.abs(c) ** d, a.y + (h > 0 ? a.t : a.b) * Math.sign(h) * Math.abs(h) ** d, a.z);
    }
  }
  for (let a = 0; a < s.length - 1; a++) {
    for (let o = 0; o < t; o++) {
      let l = a * t + o;
      let c = a * t + ((o + 1) % t);
      n.push(l, c, l + t, c, c + t, l + t);
    }
  }
  if (e) {
    for (let a of [0, s.length - 1]) {
      let o = i.length / 3;
      let l = s[a];
      i.push(l.x || 0, l.y, l.z);
      for (let c = 0; c < t; c++) {
        let h = a * t + c;
        let d = a * t + ((c + 1) % t);
        if (a) {
          n.push(o, h, d);
        } else {
          n.push(o, d, h);
        }
      }
    }
  }
  let r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.Float32BufferAttribute(i, 3));
  r.setIndex(n);
  r.computeVertexNormals();
  return r;
}
export const cleanMesh = (s) => {
  let t = s.index ? s.toNonIndexed() : s.clone();
  let e = t.attributes.position;
  let i = e.array;
  for (let n = 0; n < i.length; n += 9) {
    for (let r = 0; r < 9; r += 3) {
      i[n + r] *= -1;
    }
    for (let r = 0; r < 3; r++) {
      let a = i[n + 3 + r];
      i[n + 3 + r] = i[n + 6 + r];
      i[n + 6 + r] = a;
    }
  }
  t.computeVertexNormals();
  return t;
};
export const boxAt = (s, t, e, i, n, r) => new THREE.BoxGeometry(s, t, e).translate(i, n, r);
export function bombModel(s) {
  if (s === 'nuke') {
    let r = [
      tint(new THREE.CylinderGeometry(0.25, 0.25, 2.2, 18).rotateX(Math.PI / 2).translate(0, 0, 0.1), 12173250),
      tint(
        new THREE.SphereGeometry(0.25, 18, 12, 0, 6.2832, 0, 1.5708)
          .scale(1, 3, 1)
          .rotateX(-Math.PI / 2)
          .translate(0, 0, -1),
        10104610,
      ),
      tint(new THREE.CylinderGeometry(0.25, 0.17, 0.7, 18).rotateX(-Math.PI / 2).translate(0, 0, 1.55), 9278616),
      tint(new THREE.CylinderGeometry(0.254, 0.254, 0.12, 18).rotateX(Math.PI / 2).translate(0, 0, -0.55), 14201392),
      tint(new THREE.CylinderGeometry(0.254, 0.254, 0.12, 18).rotateX(Math.PI / 2).translate(0, 0, 0.35), 14201392),
    ];
    for (let a = 0; a < 4; a++) {
      r.push(tint(new THREE.BoxGeometry(0.34, 0.025, 0.72).translate(0.36, 0, 1.45).rotateZ((a * Math.PI) / 2 + Math.PI / 4), 8357514));
    }
    return merge(r);
  }
  if (s === 'carpet') {
    s = 'jdam';
  }
  let t = s === 'ir' ? 3 : s === 'aam' ? 3.7 : s === 'agm' ? 2.7 : 3.5;
  let e = s === 'ir' ? 0.075 : s === 'aam' ? 0.1 : s === 'agm' ? 0.16 : 0.24;
  let i = s === 'jdam' ? 6055000 : 13225166;
  let n = [];
  n.push(tint(new THREE.CylinderGeometry(e, e, t * 0.8, 12).rotateX(Math.PI / 2), i));
  n.push(
    tint(
      new THREE.ConeGeometry(e, t * 0.16, 12).rotateX(-Math.PI / 2).translate(0, 0, -t * 0.48),
      s === 'ir' ? 2303530 : s === 'agm' ? 1382428 : 10330790,
    ),
  );
  n.push(
    tint(
      new THREE.CylinderGeometry(e * 1.02, e * 1.02, 0.09, 12).rotateX(Math.PI / 2).translate(0, 0, -t * 0.2),
      s === 'jdam' ? 14201392 : 11040796,
    ),
  );
  for (let r = 0; r < 4; r++) {
    for (let [a, o, l] of s === 'jdam'
      ? [
          [t * 0.4, 0.26, 0.55],
          [0, 0.08, 1.3],
        ]
      : [
          [t * 0.34, 0.22, 0.36],
          [s === 'agm' ? 0.1 : -t * 0.27, s === 'agm' ? 0.2 : 0.14, s === 'agm' ? 1 : 0.28],
        ]) {
      n.push(
        tint(
          new THREE.BoxGeometry(o, 0.02, l).translate(e + o / 2, 0, a).rotateZ((r * Math.PI) / 2 + Math.PI / 4),
          s === 'jdam' ? 4870472 : 9409946,
        ),
      );
    }
  }
  return merge(n);
}
export const FLAME_GLSL = {
  v: 'varying vec3 vP; varying vec3 vN2,vV; void main(){ vP=position; vec4 m=modelViewMatrix*vec4(position,1.); vN2=normalMatrix*normal; vV=-m.xyz; gl_Position=projectionMatrix*m; }',
  f: `varying vec3 vP,vN2,vV; uniform float k,t,s; void main(){ float z=clamp(vP.z,0.,1.); float f=pow(abs(dot(normalize(vN2),normalize(vV))),1.6);
      float d=.5+.5*cos(z*34.-1.2); float fl=.85+.15*sin(t*90.+z*20.); vec3 c=mix(vec3(.55,.75,1.9),vec3(1.7,.55,.14),smoothstep(.0,.6,z)); c+=vec3(2.6,1.7,1.)*pow(d,6.)*(1.-z)*1.2*k;
      gl_FragColor=vec4(c*f*(1.-z)*(1.-z)*fl*k*s,1.); }`,
};
export const flameShape = (s, t) => {
  let e = [];
  for (let i = 0; i <= 18; i++) {
    let n = i / 18;
    e.push(new THREE.Vector2(s * (1 + 0.22 * Math.sin(n * 3)) * (1 - n * n * (1 - t)) + 0.001, n));
  }
  return new THREE.LatheGeometry(e, 22).rotateX(Math.PI / 2);
};
export function burnerFlame(s, t, e, i, n, r = [1, 1], a = new THREE.CircleGeometry(0.52, 24)) {
  let o = () =>
    new THREE.ShaderMaterial({
      vertexShader: FLAME_GLSL.v,
      fragmentShader: FLAME_GLSL.f,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      ...GLASS_BLEND,
      uniforms: {
        k: {
          value: 0,
        },
        t: shared.uT,
        s: {
          value: 1,
        },
      },
    });
  let l = new THREE.Mesh(
    a,
    new THREE.ShaderMaterial({
      uniforms: {
        c: {
          value: new THREE.Color(),
        },
      },
      vertexShader: 'varying vec2 u; void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 u; uniform vec3 c; void main(){float r=length(u),a=atan(u.y,u.x); float k=(.25+.75*smoothstep(.95,.1,r))*(.82+.18*cos(a*22.))*(r>.24&&r<.30?.45:1.)*(r>.56&&r<.61?.5:1.); gl_FragColor=vec4(c*k,0.);}',
    }),
  );
  l.position.z = i;
  s.add(l);
  let c = new THREE.Mesh(flameShape(t, 0.15).scale(r[0], r[1], 1), o());
  let h = new THREE.Mesh(flameShape(e, 0.1).scale(r[0], r[1], 1), o());
  c.position.z = h.position.z = n;
  s.add(c, h);
  h.material.uniforms.s.value = 1.6;
  return {
    a: c,
    b: h,
    disc: l,
  };
}
export function buildVector() {
  let s = new THREE.Group();
  let t = {
    value: 0,
  };
  let e = new Skin(LIVERIES.vector, t);
  let i = new THREE.MeshStandardMaterial({
    color: 2829873,
    metalness: 0.8,
    roughness: 0.5,
    side: THREE.DoubleSide,
  });
  let n = new THREE.MeshStandardMaterial({
    color: 329223,
    roughness: 1,
  });
  for (let z of [i, n]) {
    z.onBeforeCompile = (q) => {
      q.uniforms.uInside = t;
      q.fragmentShader = q.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uInside;`,
        )
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
float zIn=vViewPosition.z-2.*fwidth(vViewPosition.z); if(uInside>.5&&zIn<2.1)discard;`,
        );
    };
  }
  let r = (z, q, X = s) => {
    let et = new THREE.Mesh(z, q);
    et.castShadow = et.receiveShadow = true;
    X.add(et);
    return et;
  };
  let a = (z, q, X, et, it, bt) => ({
    z: z,
    w: q,
    y: X,
    t: et,
    b: it,
    e: bt,
  });
  e.loft(
    [
      a(-9.7, 0.015, -0.14, 0.015, 0.015, 2),
      a(-9.1, 0.19, -0.13, 0.13, 0.12, 1.8),
      a(-8.1, 0.42, -0.1, 0.31, 0.27, 1.7),
      a(-7, 0.66, -0.06, 0.47, 0.42, 1.65),
      a(-5.8, 0.88, -0.01, 0.6, 0.54, 1.7),
      a(-4.6, 1.06, 0.04, 0.7, 0.62, 1.8),
      a(-3.2, 1.35, 0.07, 0.78, 0.7, 2.1),
      a(-1.6, 1.95, 0.08, 0.84, 0.78, 2.8),
      a(0.6, 2.25, 0.08, 0.84, 0.8, 3),
      a(3, 2.25, 0.08, 0.76, 0.74, 3),
      a(5.2, 2.05, 0.08, 0.62, 0.62, 2.9),
      a(7, 1.8, 0.06, 0.46, 0.48, 2.8),
      a(7.9, 1.62, 0.06, 0.32, 0.34, 2.6),
    ],
    {
      n: 64,
      draw: VECTOR_PAINT.body,
    },
  );
  e.loft(
    [
      a(-2.9, 0.42, 0.72, 0.42, 0.2, 2),
      a(-1.2, 0.5, 0.74, 0.38, 0.2, 2),
      a(1.5, 0.46, 0.74, 0.26, 0.2, 2),
      a(4.6, 0.25, 0.62, 0.16, 0.2, 2),
      a(6.6, 0.06, 0.45, 0.06, 0.1, 2),
    ],
    {
      n: 32,
      draw: VECTOR_PAINT.spine,
    },
  );
  let o = [
    r(
      tubeOf(
        [
          a(-7, 0.04, 0.36, 0.05, 0.05, 2),
          a(-6.5, 0.33, 0.42, 0.28, 0.1, 2),
          a(-5.7, 0.5, 0.52, 0.55, 0.1, 2),
          a(-4.8, 0.55, 0.6, 0.66, 0.1, 2),
          a(-3.8, 0.52, 0.68, 0.55, 0.1, 2),
          a(-3, 0.44, 0.74, 0.38, 0.1, 2),
          a(-2.7, 0.4, 0.74, 0.33, 0.1, 2),
        ],
        24,
      ),
      new THREE.MeshStandardMaterial({
        color: 3812114,
        metalness: 0.95,
        roughness: 0.07,
      }),
    ),
    r(tubeOf([a(-4.02, 0.56, 0.67, 0.6, 0.1, 2), a(-3.9, 0.555, 0.68, 0.585, 0.1, 2)], 24, false), i),
  ];
  let l = [
    [1.05, 0.34, -4],
    [1.95, 0.22, -3.5],
    [2, -0.62, -3],
    [1.02, -0.72, -3.3],
  ];
  let c = [
    [1.05, 0.5, -0.6],
    [2.24, 0.32, -0.6],
    [2.24, -0.6, -0.6],
    [1.05, -0.74, -0.6],
  ];
  let h = 0.06;
  let d = [
    [1.05 + h, 0.34 - h, -3.86],
    [1.95 - h, 0.22 - h, -3.38],
    [2 - h, -0.62 + h, -2.9],
    [1.02 + h, -0.72 + h, -3.16],
  ];
  let u = new THREE.BufferGeometry();
  u.setAttribute('position', new THREE.Float32BufferAttribute([...d[0], ...d[2], ...d[1], ...d[0], ...d[3], ...d[2]], 3));
  u.computeVertexNormals();
  e.mirror(
    e.duct(l, c, {
      draw: VECTOR_PAINT.intake,
    }),
  );
  r(u, n).material.side = THREE.DoubleSide;
  r(cleanMesh(u), n);
  let m = (z, q) => [z[0], z[2]];
  let x = [
    [1.8, 0.06, -2.4, 5, 0.34],
    [6.75, -0.06, 2.85, 4.25, 0.07],
  ];
  let [y, f] = e.wing(x, {
    uv: m,
    draw: VECTOR_PAINT.wing(1),
  });
  e.drop(
    e.wing(x, {
      side: -1,
      uv: m,
      draw: VECTOR_PAINT.wing(-1),
    })[1],
  );
  e.mirror(f);
  let b = [1, -1].map((z) => {
    let q = new THREE.Group();
    q.position.set(1.72 * z, 0.02, 6.9);
    s.add(q);
    return q;
  });
  e.mirror(
    e.wing(
      [
        [0, 0, -1.9, 1.75, 0.17],
        [2.75, -0.04, 0.35, 1.6, 0.05],
      ],
      {
        uv: m,
        parent: b[0],
        draw: VECTOR_PAINT.stab,
      },
    ),
    b[1],
  );
  let v = 0.46;
  let M = [1, -1].map((z) => {
    let q = new THREE.Group();
    q.position.set(1.62 * z, 0.34, 4.9);
    q.rotation.z = -v * z;
    s.add(q);
    return q;
  });
  e.copy(
    e.wing(
      [
        [0, 0, -1.75, 1.95, 0.2],
        [0, 2.75, 0.55, 2.2, 0.06],
      ],
      {
        up: [1, 0, 0],
        span: 1,
        uv: (z, q) => [q ? -z[2] : z[2], -z[1]],
        parent: M[0],
        draw: VECTOR_PAINT.fin,
      },
    ),
    M[1],
  );
  let g = [];
  let E = [];
  let _ = () =>
    new THREE.ShaderMaterial({
      vertexShader: FLAME_GLSL.v,
      fragmentShader: FLAME_GLSL.f,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      ...GLASS_BLEND,
      uniforms: {
        k: {
          value: 0,
        },
        t: shared.uT,
        s: {
          value: 1,
        },
      },
    });
  let T = (z, q) => {
    let X = [];
    for (let et = 0; et <= 18; et++) {
      let it = et / 18;
      X.push(new THREE.Vector2(z * (1 + 0.22 * Math.sin(it * 3)) * (1 - it * it * (1 - q)) + 0.001, it));
    }
    return new THREE.LatheGeometry(X, 22).rotateX(Math.PI / 2);
  };
  let S = T(0.5, 0.15);
  let w = T(0.27, 0.1);
  let p;
  let C;
  for (let z of [1, -1]) {
    let q = new THREE.Group();
    q.position.set(0.8 * z, 0.05, 7.5);
    s.add(q);
    E.push(q);
    if (p) {
      e.copy(p, q);
    } else {
      p = e.loft([a(-0.055, 0.7, 0, 0.7, 0.7, 2), a(0.42, 0.645, 0, 0.645, 0.645, 2), a(0.895, 0.56, 0, 0.56, 0.56, 2)], {
        n: 40,
        sub: 1,
        caps: false,
        parent: q,
        draw: nozzlePaint(26, -0.055, 0.895),
      });
    }
    for (let bt = 0; bt < 13; bt++) {
      let It = e.plate(new THREE.BoxGeometry(0.2, 0.035, 0.7), (k) => [k[0], k[2]], {
        parent: q,
        draw: paintVent,
        isl: C,
        m: new THREE.Matrix4()
          .makeRotationZ((bt / 13) * Math.PI * 2)
          .multiply(new THREE.Matrix4().makeRotationX(0.09))
          .multiply(new THREE.Matrix4().makeTranslation(0, 0.6, 1.05)),
      });
      C ||= It.isl;
    }
    let X = new THREE.Mesh(
      new THREE.CircleGeometry(0.52, 24),
      new THREE.ShaderMaterial({
        uniforms: {
          c: {
            value: new THREE.Color(),
          },
        },
        vertexShader: 'varying vec2 u; void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:
          'varying vec2 u; uniform vec3 c; void main(){float r=length(u),a=atan(u.y,u.x); float k=(.25+.75*smoothstep(.95,.1,r))*(.82+.18*cos(a*22.))*(r>.24&&r<.30?.45:1.)*(r>.56&&r<.61?.5:1.); gl_FragColor=vec4(c*k,0.);}',
      }),
    );
    X.position.z = 0.72;
    q.add(X);
    let et = new THREE.Mesh(S, _());
    let it = new THREE.Mesh(w, _());
    et.position.z = it.position.z = 1.2;
    q.add(et, it);
    it.material.uniforms.s.value = 1.6;
    g.push({
      a: et,
      b: it,
      disc: X,
    });
  }
  let A = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.3,
    roughness: 0.5,
  });
  let N = {
    ir: [],
    aam: [],
    agm: [],
    jdam: [],
  };
  let R = (z, q, X, et) => {
    let it = r(bombModel(z), A);
    it.position.set(q, X, et);
    N[z].push(it);
    r(new THREE.BoxGeometry(0.09, 0.3, 1.2).translate(q, X + 0.28, et), i);
  };
  R('ir', 6, -0.34, 2.9);
  R('ir', -6, -0.34, 2.9);
  R('agm', 4.6, -0.48, 2.2);
  R('agm', -4.6, -0.48, 2.2);
  R('jdam', 3.2, -0.62, 1.4);
  R('jdam', -3.2, -0.62, 1.4);
  R('aam', 1.35, -0.98, 1.2);
  R('aam', -1.35, -0.98, 1.2);
  let L = new THREE.Group();
  let P = new THREE.MeshStandardMaterial({
    color: 14014682,
    roughness: 0.5,
    metalness: 0.4,
  });
  let F = new THREE.MeshStandardMaterial({
    color: 1513498,
    roughness: 0.9,
  });
  s.add(L);
  let I;
  for (let [z, q, X] of [
    [0, -5.6, 0.34],
    [1.75, 2, 0.46],
    [-1.75, 2, 0.46],
  ]) {
    r(new THREE.CylinderGeometry(0.075, 0.075, 1.75, 10).translate(z, -1.35, q), P, L);
    r(new THREE.CylinderGeometry(X, X, 0.28, 20).rotateZ(Math.PI / 2).translate(z + (z ? Math.sign(z) * 0.22 : 0), -2.3 + X, q), F, L);
    I = e.plate(boxAt(0.03, 0.7, 0.9, z + (z ? Math.sign(z) * 0.4 : 0.25), -1, q), (et) => [et[2] - q, et[1] + 1], {
      parent: L,
      draw: paintBay,
      isl: I,
    }).isl;
  }
  let V = (z, q, X, et, it = 0.09) => {
    let bt = new THREE.Mesh(
      new THREE.SphereGeometry(it, 8, 6),
      new THREE.MeshBasicMaterial({
        color: z,
      }),
    );
    bt.material.color.multiplyScalar(5);
    bt.position.set(q, X, et);
    s.add(bt);
    return bt;
  };
  V(16722456, -6.8, -0.05, 3.4);
  V(1703768, 6.8, -0.05, 3.4);
  let O = V(16777215, 0, 0.72, 5.4, 0.1);
  e.finish(s);
  return {
    inside: t,
    root: s,
    skin: e,
    tail: b,
    rud: M,
    noz: E,
    flames: g,
    rails: N,
    gear: L,
    strobe: O,
    canopy: o,
    tips: [6.7, -0.05, 4],
    muzzle: [1.25, 0.35, -5.2],
    heat: [0, 0.05, 8.6, 1],
    cam: 1,
    hard: {
      ir: [
        [6, -0.8, 1.5],
        [-6, -0.8, 1.5],
      ],
      aam: [
        [1.35, -0.8, 1.5],
        [-1.35, -0.8, 1.5],
      ],
      agm: [
        [4.6, -0.8, 1.5],
        [-4.6, -0.8, 1.5],
      ],
      jdam: [
        [3.2, -0.8, 1.5],
        [-3.2, -0.8, 1.5],
      ],
    },
  };
}
export function moveJetParts(s, t, e) {
  s.tail[0].rotation.x = -t.cp * 0.32 - t.cr * 0.22;
  s.tail[1].rotation.x = -t.cp * 0.32 + t.cr * 0.22;
  for (let n of s.noz) {
    n.rotation.x = t.cp * 0.22;
    n.rotation.y = t.cy * 0.1;
  }
  let i = t.ab;
  for (let n of s.flames) {
    let r = mix(0.8, 6.2, i) * (1 + 0.05 * Math.sin(e * 71));
    n.a.scale.set(mix(0.8, 1, i), mix(0.8, 1, i), r);
    n.b.scale.set(1, 1, r * 0.55);
    n.a.material.uniforms.k.value = 0.05 + 0.1 * t.thr + i * 0.95;
    n.b.material.uniforms.k.value = 0.04 + 0.1 * t.thr + i * 0.9;
    n.disc.material.uniforms.c.value.setRGB(0.25 + 1.3 * t.thr + i * 6, 0.05 + 0.34 * t.thr + i * 3, 0.01 + 0.05 * t.thr + i * 1.5);
  }
  s.gear.visible = t.gear > 0.02;
  s.gear.position.y = (1 - t.gear) * 1.5;
  s.gear.scale.y = Math.max(0.05, t.gear);
  s.strobe.visible = (e * 1.1) % 1 < 0.08;
}
export const JETS = {
  vector: {
    name: 'Vector Mk1',
    short: 'VECTOR MK1',
    line: 'Cannon, heat seekers, air and ground lock-on, JDAM. The all-rounder.',
    arms: ['gun', 'ir', 'jdam', 'aam', 'agm'],
    perf: {
      cruise: 165,
      fast: 238,
      boost: 400,
      brake: 72,
      push: 1,
      cs: 1,
      pitch: 1,
      roll: 1,
      vec: 1,
      stall: 84,
      max: 470,
      span: 6.6,
      to: 1,
      start: 200,
      burner: true,
      armor: 1,
    },
  },
  f22: {
    name: 'F-22 Raptor',
    short: 'F-22',
    line: 'Cannon, air lock-on, 5-bomb carpet. Fastest, and turns the hardest.',
    arms: ['gun', 'carpet', 'aam'],
    tune: {
      aam: {
        mag: 6,
      },
    },
    perf: {
      cruise: 175,
      fast: 262,
      boost: 440,
      brake: 70,
      push: 1.2,
      cs: 0.96,
      pitch: 1.15,
      roll: 1.1,
      vec: 1.2,
      stall: 76,
      max: 510,
      span: 6.6,
      to: 1,
      start: 215,
      burner: true,
      armor: 1,
    },
  },
  a10: {
    name: 'A-10 Thunderbolt II',
    short: 'A-10',
    line: '30mm cannon, ground lock-on, small nuke. Slow, steady and tough.',
    arms: ['gun', 'nuke', 'agm'],
    tune: {
      gun: {
        name: '30mm Avenger cannon',
        short: '30MM',
        v0: 1050,
        life: 2.3,
        dmg: 16,
        gnd: 26,
        R: 11,
        splash: 16,
        rate: 65,
        spread: 0.0034,
        big: 1,
        heat: 6.5,
      },
    },
    perf: {
      cruise: 125,
      fast: 165,
      boost: 208,
      brake: 62,
      push: 0.7,
      cs: 1.45,
      pitch: 1,
      roll: 0.8,
      vec: 1,
      stall: 58,
      max: 262,
      span: 8.6,
      to: 0.8,
      start: 150,
      burner: false,
      armor: 0.5,
    },
  },
};
export const section = (s, t, e, i, n, r) => ({
  z: s,
  w: t,
  y: e,
  t: i,
  b: n,
  e: r,
});
export function triangles(s) {
  let t = new THREE.BufferGeometry();
  t.setAttribute('position', new THREE.Float32BufferAttribute([...s[0], ...s[2], ...s[1], ...s[0], ...s[3], ...s[2]], 3));
  t.computeVertexNormals();
  return t;
}
export function jetBase(s) {
  let t = new THREE.Group();
  let e = {
    value: 0,
  };
  let i = new Skin(s, e);
  let n = new THREE.MeshStandardMaterial({
    color: 2829873,
    metalness: 0.8,
    roughness: 0.5,
    side: THREE.DoubleSide,
  });
  let r = new THREE.MeshStandardMaterial({
    color: 329223,
    roughness: 1,
    side: THREE.DoubleSide,
  });
  let a = (b) => {
    b.onBeforeCompile = (v) => {
      v.uniforms.uInside = e;
      v.fragmentShader = v.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uInside;`,
        )
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
float zIn=vViewPosition.z-2.*fwidth(vViewPosition.z); if(uInside>.5&&zIn<2.1)discard;`,
        );
    };
    return b;
  };
  [n, r].forEach(a);
  let o = (b, v, M = t) => {
    let g = new THREE.Mesh(b, v);
    g.castShadow = g.receiveShadow = true;
    M.add(g);
    return g;
  };
  let l = new THREE.MeshStandardMaterial({
    color: 14014682,
    roughness: 0.5,
    metalness: 0.4,
  });
  let c = new THREE.MeshStandardMaterial({
    color: 1513498,
    roughness: 0.9,
  });
  let h = new THREE.Group();
  t.add(h);
  let d = (b) => {
    for (let [v, M, g, E] of b) {
      o(new THREE.CylinderGeometry(0.075, 0.075, E + 2.2, 10).translate(v, (E - 2.2) / 2, M), l, h);
      o(new THREE.CylinderGeometry(g, g, 0.28, 20).rotateZ(Math.PI / 2).translate(v + (v ? Math.sign(v) * 0.22 : 0), -2.3 + g, M), c, h);
    }
  };
  let u = (b, v, M, g, E = 0.09) => {
    let _ = new THREE.Mesh(
      new THREE.SphereGeometry(E, 8, 6),
      new THREE.MeshBasicMaterial({
        color: b,
      }),
    );
    _.material.color.multiplyScalar(5);
    _.position.set(v, M, g);
    t.add(_);
    return _;
  };
  let m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.3,
    roughness: 0.5,
  });
  let x = {};
  let y = {};
  return {
    root: t,
    skin: i,
    dark: n,
    black: r,
    inside: e,
    cut: a,
    add: o,
    gear: h,
    wheels: d,
    light: u,
    rails: x,
    hard: y,
    hang: (b, v, M = b) => {
      y[b] = v;
      x[b] = v.map(([g, E, _]) => {
        let T = o(bombModel(M), m);
        T.position.set(g, E, _);
        o(new THREE.BoxGeometry(0.1, 0.34, 1.3).translate(g, E + 0.3, _), n);
        return T;
      });
    },
  };
}
export function buildF22() {
  let s = jetBase(LIVERIES.f22);
  let { root: t, skin: e, dark: i, black: n, add: r } = s;
  let a = (_) => [_[0], _[2]];
  let o = (_, T) => [T ? -_[2] : _[2], -_[1]];
  e.loft(
    [
      section(-9.6, 0.03, -0.13, 0.03, 0.03, 1.6),
      section(-9.35, 0.19, -0.13, 0.13, 0.11, 1.4),
      section(-8.9, 0.37, -0.125, 0.23, 0.19, 1.3),
      section(-8.1, 0.62, -0.11, 0.35, 0.29, 1.24),
      section(-7.1, 0.84, -0.08, 0.48, 0.38, 1.24),
      section(-5.9, 1.08, -0.04, 0.61, 0.5, 1.3),
      section(-4.7, 1.24, 0, 0.72, 0.6, 1.42),
      section(-3.4, 1.62, 0.02, 0.8, 0.7, 1.8),
      section(-2, 2.12, 0.03, 0.84, 0.76, 2.5),
      section(0.4, 2.36, 0.03, 0.84, 0.78, 2.9),
      section(3, 2.36, 0.03, 0.77, 0.72, 3),
      section(5.2, 2.2, 0.03, 0.64, 0.6, 3),
      section(6.8, 1.78, 0.03, 0.48, 0.46, 3),
      section(7.5, 1.56, 0.03, 0.4, 0.4, 3.2),
    ],
    {
      n: 64,
      draw: F22_PAINT.body,
    },
  );
  e.loft(
    [
      section(-3.2, 0.46, 0.7, 0.46, 0.2, 2),
      section(-1.4, 0.56, 0.72, 0.36, 0.2, 2.1),
      section(1.5, 0.54, 0.7, 0.24, 0.2, 2.1),
      section(4.6, 0.34, 0.58, 0.14, 0.2, 2),
      section(6.8, 0.1, 0.42, 0.04, 0.1, 2),
    ],
    {
      n: 32,
      draw: F22_PAINT.spine,
    },
  );
  let l = new THREE.MeshStandardMaterial({
    color: 5913872,
    metalness: 0.96,
    roughness: 0.06,
  });
  let c = [
    r(
      tubeOf(
        [
          section(-7.35, 0.05, 0.33, 0.05, 0.05, 2),
          section(-6.8, 0.36, 0.4, 0.28, 0.1, 2),
          section(-6, 0.53, 0.49, 0.53, 0.1, 2),
          section(-5, 0.58, 0.58, 0.66, 0.1, 2),
          section(-4, 0.55, 0.66, 0.58, 0.1, 2),
          section(-3.2, 0.46, 0.72, 0.42, 0.1, 2),
          section(-2.7, 0.38, 0.74, 0.32, 0.1, 2),
        ],
        26,
      ),
      l,
    ),
  ];
  let h = [
    [1.12, 0.3, -4.75],
    [2.1, 0.12, -3.75],
    [2.02, -0.64, -3.25],
    [1.08, -0.68, -4.05],
  ];
  let d = [
    [1.08, 0.5, -0.6],
    [2.36, 0.24, -0.6],
    [2.32, -0.58, -0.6],
    [1.08, -0.74, -0.6],
  ];
  let u = triangles([
    [1.17, 0.24, -4.5],
    [2.04, 0.08, -3.6],
    [1.96, -0.58, -3.1],
    [1.14, -0.62, -3.85],
  ]);
  e.mirror(
    e.duct(h, d, {
      draw: F22_PAINT.intake,
    }),
  );
  r(u, n);
  r(cleanMesh(u), n);
  e.mirror(
    e.wing(
      [
        [1.08, 0.1, -5.35, -1, 0.1],
        [2.18, 0.1, -3.1, -1, 0.05],
      ],
      {
        uv: a,
        draw: F22_PAINT.chine,
      },
    ),
  );
  let m = [
    [1.9, 0.04, -2.75, 5.35, 0.36],
    [6.78, -0.1, 1.75, 3.75, 0.06],
  ];
  let x = e.wing(m, {
    uv: a,
    draw: F22_PAINT.wing(1),
  })[1];
  e.drop(
    e.wing(m, {
      side: -1,
      uv: a,
      draw: F22_PAINT.wing(-1),
    })[1],
  );
  e.mirror(x);
  let y = (_, T, S, w = 0) =>
    [1, -1].map((p) => {
      let C = new THREE.Group();
      C.position.set(_ * p, T, S);
      C.rotation.z = -w * p;
      t.add(C);
      return C;
    });
  let f = y(2.05, 0, 6.75);
  let b = y(1.86, 0.36, 4.55, 0.489);
  e.mirror(
    e.wing(
      [
        [0, 0, -2.45, 1.95, 0.17],
        [2.6, -0.05, -0.1, 1.15, 0.05],
      ],
      {
        uv: a,
        parent: f[0],
        draw: F22_PAINT.stab,
      },
    ),
    f[1],
  );
  e.copy(
    e.wing(
      [
        [0, 0, -2.35, 2.15, 0.24],
        [0, 2.85, -0.85, 1.05, 0.07],
      ],
      {
        up: [1, 0, 0],
        span: 1,
        uv: o,
        parent: b[0],
        draw: F22_PAINT.fin,
      },
    ),
    b[1],
  );
  let v = [];
  let M = [];
  let g;
  for (let _ of [1, -1]) {
    let T = new THREE.Group();
    T.position.set(0.76 * _, 0.03, 7.35);
    t.add(T);
    v.push(T);
    if (g) {
      e.copy(g, T);
    } else {
      g = e.duct(
        [
          [-0.7, 0.43, 0],
          [0.7, 0.43, 0],
          [0.7, -0.43, 0],
          [-0.7, -0.43, 0],
        ],
        [
          [-0.58, 0.17, 1.45],
          [0.58, 0.17, 1.45],
          [0.58, -0.17, 1.45],
          [-0.58, -0.17, 1.45],
        ],
        {
          parent: T,
          draw: (S, w) => nozzlePaint(24, 0, 1.45)(S, (p, C) => w(p, (C + 1) * 1.9999)),
        },
      );
    }
    for (let S = -2; S <= 2; S++) {
      for (let w of [1, -1]) {
        r(new THREE.BoxGeometry(0.018, 0.03, 1.42).rotateX(0.18 * w).translate(S * 0.25, 0.31 * w, 0.72), n, T);
      }
    }
    M.push(burnerFlame(T, 0.44, 0.24, 0.95, 1.32, [1.18, 0.4], new THREE.PlaneGeometry(1.12, 0.42)));
  }
  s.hard.aam = [
    [0.95, -1, 0.6],
    [-0.95, -1, 0.6],
  ];
  s.hard.carpet = [
    [0.45, -1, 1.2],
    [-0.45, -1, 1.2],
  ];
  s.wheels([
    [0, -5.4, 0.34, -0.4],
    [1.6, 1.9, 0.46, -0.5],
    [-1.6, 1.9, 0.46, -0.5],
  ]);
  s.light(16722456, -6.8, -0.1, 2.6);
  s.light(1703768, 6.8, -0.1, 2.6);
  let E = s.light(16777215, 0, 0.66, 5.6, 0.1);
  e.finish(t);
  return {
    ...s,
    tail: f,
    rud: b,
    noz: v,
    flames: M,
    canopy: c,
    strobe: E,
    tips: [6.75, -0.08, 3.4],
    muzzle: [1.35, 0.42, -4.2],
    heat: [0, 0.05, 8.8, 1],
    cam: 1,
  };
}
export function sharkMouth() {
  let s = new OffscreenCanvas(1, 1);
  s.width = 1024;
  s.height = 512;
  let t = s.getContext('2d');
  let e = (n = 0) => {
    t.beginPath();
    t.moveTo(40 + n, 250);
    t.bezierCurveTo(260, 262 + n, 560, 236 + n, 850 - n * 2, 150 + n);
    t.bezierCurveTo(800, 330 - n, 560, 452 - n, 60 + n, 440 - n);
    t.closePath();
  };
  e();
  t.fillStyle = '#15181b';
  t.fill();
  e(12);
  t.fillStyle = '#8c1d18';
  t.fill();
  t.save();
  e(10);
  t.clip();
  t.fillStyle = '#f0efe8';
  for (let n = 0; n < 11; n++) {
    let r = 60 + n * 74;
    let a = 250 - Math.max(0, r - 300) ** 1.6 * 0.0032;
    t.beginPath();
    t.moveTo(r, a - 4);
    t.lineTo(r + 72, a - 14);
    t.lineTo(r + 30, a + 74 - n * 3);
    t.fill();
    t.beginPath();
    t.moveTo(r - 10, 456 - n * n * 1.6);
    t.lineTo(r + 62, 452 - n * n * 1.9);
    t.lineTo(r + 18, 380 - n * n * 1);
    t.fill();
  }
  t.restore();
  t.fillStyle = '#f0efe8';
  t.beginPath();
  t.ellipse(560, 118, 62, 34, -0.25, 0, 7);
  t.fill();
  t.fillStyle = '#15181b';
  t.beginPath();
  t.arc(546, 122, 20, 0, 7);
  t.fill();
  let i = new THREE.CanvasTexture(s);
  i.colorSpace = THREE.SRGBColorSpace;
  i.anisotropy = 4;
  return i;
}
export function buildA10() {
  let s = jetBase(LIVERIES.a10);
  let { root: t, skin: e, dark: i, black: n, add: r } = s;
  let a = (E) => [E[0], E[2]];
  let o = (E, _) => [_ ? -E[2] : E[2], -E[1]];
  let l = [
    section(-8.3, 0.1, -0.14, 0.1, 0.1, 2),
    section(-8.05, 0.33, -0.12, 0.3, 0.28, 2),
    section(-7.5, 0.54, -0.08, 0.47, 0.45, 2.1),
    section(-6.6, 0.69, -0.02, 0.6, 0.62, 2.3),
    section(-5.4, 0.77, 0.04, 0.68, 0.75, 2.5),
    section(-3.6, 0.82, 0.08, 0.76, 0.84, 2.6),
    section(-1, 0.85, 0.1, 0.8, 0.88, 2.7),
    section(1.5, 0.82, 0.12, 0.76, 0.82, 2.6),
    section(3.8, 0.66, 0.22, 0.62, 0.58, 2.4),
    section(6, 0.42, 0.36, 0.42, 0.36, 2.2),
    section(7.9, 0.12, 0.46, 0.16, 0.12, 2),
  ];
  e.loft(l, {
    n: 56,
    draw: A10_PAINT.body,
  });
  let c = tubeOf(
    sections(l, 3)
      .filter((E) => E.z < -5.39)
      .map((E) => ({
        ...E,
        w: E.w * 1.012,
        t: E.t * 1.012,
        b: E.b * 1.012,
      })),
    56,
    false,
  );
  let h = c.attributes.position;
  let d = new Float32Array(h.count * 2);
  for (let E = 0; E < h.count; E++) {
    d[E * 2] = (h.getZ(E) + 8.3) / 3;
    d[E * 2 + 1] = (h.getY(E) + 0.82) / 1.5;
  }
  c.setAttribute('uv', new THREE.BufferAttribute(d, 2));
  r(
    c,
    s.cut(
      new THREE.MeshStandardMaterial({
        map: sharkMouth(),
        transparent: true,
        roughness: 0.6,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    ),
  ).castShadow = false;
  r(new THREE.CylinderGeometry(0.19, 0.23, 0.9, 18).rotateX(Math.PI / 2).translate(-0.06, -0.36, -8.05), i);
  for (let E = 0; E < 7; E++) {
    let _ = (E / 7) * 6.283;
    r(
      new THREE.CylinderGeometry(0.045, 0.045, 0.5, 8)
        .rotateX(Math.PI / 2)
        .translate(-0.06 + Math.cos(_) * 0.115, -0.36 + Math.sin(_) * 0.115, -8.42),
      n,
    );
  }
  let u = new THREE.MeshStandardMaterial({
    color: 1845804,
    metalness: 0.9,
    roughness: 0.08,
  });
  let m = (E) => r(tubeOf([section(E, 0.575, 0.62, 0.69, 0.1, 2), section(E + 0.11, 0.575, 0.625, 0.69, 0.1, 2)], 24, false), i);
  let x = [
    r(
      tubeOf(
        [
          section(-6.85, 0.05, 0.44, 0.05, 0.05, 2),
          section(-6.35, 0.4, 0.5, 0.36, 0.1, 2),
          section(-5.6, 0.53, 0.58, 0.6, 0.1, 2),
          section(-4.7, 0.56, 0.64, 0.68, 0.1, 2),
          section(-3.9, 0.52, 0.7, 0.55, 0.1, 2),
          section(-3.2, 0.4, 0.76, 0.3, 0.1, 2),
        ],
        26,
      ),
      u,
    ),
    m(-5.45),
    m(-4),
  ];
  e.loft(
    [
      section(-3.6, 0.45, 0.66, 0.42, 0.2, 2),
      section(-2, 0.5, 0.7, 0.28, 0.2, 2.1),
      section(1.4, 0.4, 0.7, 0.2, 0.2, 2),
      section(3.4, 0.2, 0.66, 0.1, 0.2, 2),
    ],
    {
      n: 28,
      draw: A10_PAINT.spine,
    },
  );
  let y = [
    [0, -0.46, -1.45, 1.8, 0.46],
    [2.8, -0.46, -1.45, 1.8, 0.44],
    [8.2, 0.2, -1.05, 1.15, 0.26],
    [8.74, -0.06, -0.75, 1.05, 0.08],
  ];
  let f = e.wing(y, {
    uv: a,
    draw: A10_PAINT.wing(1),
  })[1];
  e.drop(
    e.wing(y, {
      side: -1,
      uv: a,
      draw: A10_PAINT.wing(-1),
    })[1],
  );
  e.mirror(f);
  e.mirror(
    e.loft(
      [
        section(-2.5, 0.05, -0.66, 0.05, 0.05, 2),
        section(-2.1, 0.24, -0.67, 0.2, 0.24, 2),
        section(-1, 0.34, -0.68, 0.26, 0.34, 2),
        section(0.6, 0.33, -0.68, 0.26, 0.32, 2),
        section(1.5, 0.1, -0.62, 0.1, 0.1, 2),
      ].map((E) => ({
        ...E,
        x: 2.75,
      })),
      {
        n: 28,
        draw: A10_PAINT.pod,
      },
    ),
  );
  e.copy(
    e.loft(
      [
        [1, 0.62],
        [1.05, 0.66],
        [1.18, 0.72],
        [1.8, 0.79],
        [2.8, 0.77],
        [3.9, 0.64],
        [4.8, 0.5],
      ].map(([E, _]) => ({
        ...section(E, _, 1.34, _, _, 2),
        x: 1.62,
      })),
      {
        n: 48,
        caps: false,
        draw: A10_PAINT.engine,
      },
    ),
    undefined,
    -3.24,
  );
  e.mirror(
    e.loft(
      [
        [4.7, 0.492],
        [4.95, 0.47],
        [5.2, 0.44],
      ].map(([E, _]) => ({
        ...section(E, _, 1.34, _, _, 2),
        x: 1.62,
      })),
      {
        n: 36,
        sub: 1,
        caps: false,
        draw: nozzlePaint(18, 4.7, 5.2),
      },
    ),
  );
  e.mirror(
    e.wing(
      [
        [0.55, 0.72, 1.7, 4, 0.34],
        [1.05, 1.16, 1.7, 4.2, 0.34],
      ],
      {
        uv: a,
        draw: panelPaint([0.55, 1.05], [[0, 0.3, 0.65, 1]]),
      },
    ),
  );
  for (let E of [1, -1]) {
    r(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 18).rotateZ(Math.PI / 2).translate(2.75 * E, -0.92, -0.6), n);
    r(new THREE.CylinderGeometry(0.62, 0.62, 0.5, 28, 1, true).rotateX(Math.PI / 2).translate(1.62 * E, 1.34, 1.25), n);
    let _ = r(new THREE.CircleGeometry(0.62, 28).rotateY(Math.PI).translate(1.62 * E, 1.34, 1.45), n);
    for (let T = 0; T < 18; T++) {
      r(
        new THREE.BoxGeometry(0.05, 0.5, 0.05)
          .translate(0, 0.33, 0)
          .rotateZ((T / 18) * 6.283)
          .translate(1.62 * E, 1.34, 1.4),
        i,
      );
    }
    r(new THREE.ConeGeometry(0.16, 0.36, 16).rotateX(-Math.PI / 2).translate(1.62 * E, 1.34, 1.24), i);
    _.castShadow = false;
    r(new THREE.CircleGeometry(0.44, 26).translate(1.62 * E, 1.34, 4.8), n);
    r(new THREE.ConeGeometry(0.24, 0.95, 18).rotateX(Math.PI / 2).translate(1.62 * E, 1.34, 5.15), i);
  }
  e.mirror(
    e.wing(
      [
        [0, 0.44, 5.55, 7.15, 0.22],
        [2.86, 0.44, 5.55, 7.15, 0.2],
      ],
      {
        uv: a,
        draw: A10_PAINT.tailplane,
      },
    ),
  );
  let b = (E, _, T) =>
    [1, -1].map((S) => {
      let w = new THREE.Group();
      w.position.set(E * S, _, T);
      t.add(w);
      return w;
    });
  let v = b(0, 0.44, 7.15);
  let M = b(2.92, -0.42, 6.45);
  e.mirror(
    e.wing(
      [
        [0.12, 0, 0, 0.62, 0.14],
        [2.74, 0, 0, 0.62, 0.12],
      ],
      {
        uv: a,
        parent: v[0],
        draw: A10_PAINT.elevator,
      },
    ),
    v[1],
  );
  e.copy(
    e.wing(
      [
        [0, 0, -1.15, 1.15, 0.2],
        [0, 2.75, -0.62, 0.92, 0.12],
      ],
      {
        up: [1, 0, 0],
        span: 1,
        uv: o,
        parent: M[0],
        draw: A10_PAINT.fin,
      },
    ),
    M[1],
  );
  s.hang('agm', [
    [3.7, -1.05, 0.2],
    [-3.7, -1.05, 0.2],
    [5.1, -0.9, 0.2],
    [-5.1, -0.9, 0.2],
  ]);
  s.hang('nuke', [[0, -1.32, 0.3]]);
  s.wheels([
    [0.25, -5.6, 0.32, -0.5],
    [2.75, -0.4, 0.46, -0.6],
    [-2.75, -0.4, 0.46, -0.6],
  ]);
  s.light(16722456, -8.75, -0.05, 0);
  s.light(1703768, 8.75, -0.05, 0);
  let g = s.light(16777215, 0, 0.74, 7.7, 0.1);
  e.finish(t);
  return {
    ...s,
    tail: v,
    rud: M,
    noz: [],
    flames: [],
    canopy: x,
    strobe: g,
    tips: [8.7, -0.04, 0.9],
    muzzle: [-0.06, -0.36, -8.8],
    heat: [0, 1.3, 5.3, 0.5],
    cam: 1.06,
  };
}
export const BUILD_JET = {
  vector: buildVector,
  f22: buildF22,
  a10: buildA10,
};
