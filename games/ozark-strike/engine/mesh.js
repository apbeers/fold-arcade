// Building shapes: joining, colouring and instancing them.

import { THREE } from './three.js';

export function fromBase64(s) {
  let t = atob(s);
  let e = new Uint8Array(t.length);
  for (let i = 0; i < e.length; i++) {
    e[i] = t.charCodeAt(i);
  }
  return e;
}
export const BLEND = {
  blending: THREE.CustomBlending,
  blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
};
export const GLASS_BLEND = {
  ...BLEND,
  blendDstAlpha: THREE.OneFactor,
};
export function makeSolid(s, t) {
  s.traverse((e) => {
    let i = e.material;
    if (!i || i === t || !(i.isMeshStandardMaterial || i.isMeshBasicMaterial) || i.transparent || i.userData.solid) {
      return;
    }
    i.userData.solid = 1;
    let n = i.onBeforeCompile;
    i.onBeforeCompile = (a, o) => {
      n.call(i, a, o);
      a.fragmentShader = a.fragmentShader.replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
gl_FragColor.a=0.;`,
      );
    };
    let r = n.toString();
    i.customProgramCacheKey = () => 'solid' + r;
  });
}
export function merge(s) {
  let t = 0;
  let e = 0;
  s = s.map((c) => (c.index ? c.toNonIndexed() : c));
  for (let c of s) {
    t += c.attributes.position.count;
  }
  let i = new Float32Array(t * 3);
  let n = new Float32Array(t * 3);
  let r = new Float32Array(t * 2);
  let a = new Float32Array(t * 3).fill(1);
  let o = 0;
  for (let c of s) {
    i.set(c.attributes.position.array, o * 3);
    if (c.attributes.normal) {
      n.set(c.attributes.normal.array, o * 3);
    }
    if (c.attributes.uv) {
      r.set(c.attributes.uv.array, o * 2);
    }
    if (c.attributes.color) {
      a.set(c.attributes.color.array, o * 3);
    }
    o += c.attributes.position.count;
  }
  let l = new THREE.BufferGeometry();
  l.setAttribute('position', new THREE.BufferAttribute(i, 3));
  l.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  l.setAttribute('uv', new THREE.BufferAttribute(r, 2));
  l.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return l;
}
export function tint(s, t) {
  s = s.index ? s.toNonIndexed() : s;
  let e = new THREE.Color(t);
  let i = s.attributes.position.count;
  let n = new Float32Array(i * 3);
  for (let r = 0; r < i; r++) {
    n[r * 3] = e.r;
    n[r * 3 + 1] = e.g;
    n[r * 3 + 2] = e.b;
  }
  s.setAttribute('color', new THREE.BufferAttribute(n, 3));
  return s;
}
