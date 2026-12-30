// Shadows of buildings and trees on the land.

import { shared } from './light.js';
import { smooth } from './maths.js';
import { THREE } from './three.js';

export const TO_TEXTURE = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
export class GroundShadows {
  constructor(t, e) {
    this.r = t;
    this.w = e;
    this.on = false;
    this.maps = [
      [860, 2048, 110, 'N'],
      [4300, 2048, 520, 'F'],
    ].map(([i, n, r, a]) => {
      let o = new THREE.DepthTexture(n, n, THREE.UnsignedIntType);
      o.compareFunction = THREE.LessEqualCompare;
      o.minFilter = o.magFilter = THREE.LinearFilter;
      let l = new THREE.WebGLRenderTarget(n, n, {
        depthTexture: o,
        format: THREE.RedFormat,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        generateMipmaps: false,
      });
      let c = i / 2;
      let h = new THREE.OrthographicCamera(-c, c, c, -c, 10, 3200);
      t.setRenderTarget(l);
      t.clear();
      t.setRenderTarget(null);
      (a === 'N' ? shared.uShN : shared.uShF).value = o;
      return {
        size: i,
        step: r,
        rt: l,
        cam: h,
        k: a,
        at: null,
      };
    });
  }
  set(t) {
    this.on = t;
    if (!t) {
      shared.uShK.value.set(0, 0);
    }
    this.reset();
  }
  reset() {
    for (let t of this.maps) {
      t.at = null;
    }
  }
  update(t, e) {
    if (!this.on) {
      return;
    }
    if (shared.uRain.value > 0) {
      if (shared.uShK.value.y) {
        shared.uShK.value.set(0, 0);
        this.reset();
      }
      return;
    }
    let i = t.y - this.w.heightAt(t.x, t.z);
    let n = shared.uSun.value;
    shared.uShK.value.set(1 - smooth(900, 1500, i), 1 - smooth(2600, 3800, i));
    for (let r of this.maps) {
      if (r.k === 'N' ? shared.uShK.value.x <= 0 : shared.uShK.value.y <= 0) {
        continue;
      }
      let a = Math.hypot(e.x, e.z) || 1;
      let o = t.x + (e.x / a) * r.size * 0.24;
      let l = t.z + (e.z / a) * r.size * 0.24;
      if (!(r.at && Math.hypot(o - r.at[0], l - r.at[1]) < r.step)) {
        this.draw(r, o, l, n, t);
        r.at = [o, l];
        break;
      }
    }
  }
  draw(t, e, i, n, r) {
    let a = this.w;
    let o = t.cam;
    let l = a.heightAt(e, i);
    let c = this.r;
    let h = a.scene;
    o.position.set(e + n.x * 1500, l + n.y * 1500, i + n.z * 1500);
    o.up.set(0, 1, 0);
    o.lookAt(e, l, i);
    o.updateMatrixWorld();
    a.eye.value.copy(r);
    let d = [];
    let u = (f, b) => {
      d.push([f, f.material]);
      f.material = b;
    };
    for (let f of a.houses) {
      if (f.visible) {
        u(f, a.dHouse);
      }
    }
    for (let f of a.bigs) {
      u(f, a.dBig);
    }
    for (let f of a.cells.values()) {
      if (f.visible) {
        u(f, a.dTree);
      }
    }
    for (let f of a.hwy.solids) {
      if (f.visible) {
        u(f, a.hwy.dMat);
      }
    }
    let m = [];
    for (let f of h.children) {
      if (f.visible && !f.userData.cast) {
        m.push(f);
        f.visible = false;
      }
    }
    let x = c.shadowMap.autoUpdate;
    let y = c.autoClear;
    c.shadowMap.autoUpdate = false;
    c.autoClear = false;
    c.setRenderTarget(t.rt);
    c.clear();
    c.render(h, o);
    c.setRenderTarget(null);
    c.shadowMap.autoUpdate = x;
    c.autoClear = y;
    for (let [f, b] of d) {
      f.material = b;
    }
    for (let f of m) {
      f.visible = true;
    }
    (t.k === 'N' ? shared.uShNm : shared.uShFm).value.copy(TO_TEXTURE).multiply(o.projectionMatrix).multiply(o.matrixWorldInverse);
    (t.k === 'N' ? shared.uShN : shared.uShF).value = t.rt.depthTexture;
  }
}
