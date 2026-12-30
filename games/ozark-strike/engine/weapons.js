// The cannon, missiles, bombs and flares: aiming, locking on, reloading, hitting.

import { bombModel } from './jets.js';
import { clamp, mix, rand, vec } from './maths.js';
import { THREE } from './three.js';

const DEG = Math.PI / 180;
export const ARMS = {
  gun: {
    key: '1',
    name: '20mm HE cannon',
    short: '20MM',
    v0: 1150,
    life: 2.1,
    dmg: 10,
    gnd: 9,
    R: 9,
    splash: 7,
    rate: 62,
    spread: 0.0022,
    heat: 5.2,
  },
  ir: {
    key: '2',
    name: 'Heat-seeking missiles',
    short: 'HEAT',
    kind: 'air',
    mag: 4,
    reload: 2.2,
    range: 3600,
    cone: 14 * DEG,
    lock: 0.75,
    speed: 640,
    turn: 2.1,
    gap: 0.3,
    dmg: 170,
    R: 24,
    life: 9,
  },
  aam: {
    key: '5',
    name: 'Air lock-on missiles',
    short: 'RADAR',
    kind: 'air',
    mag: 4,
    reload: 2.8,
    range: 9000,
    cone: 21 * DEG,
    lock: 1.35,
    speed: 1000,
    turn: 1.7,
    gap: 0.45,
    dmg: 340,
    R: 32,
    life: 13,
  },
  agm: {
    key: '6',
    name: 'Ground lock-on missiles',
    short: 'GROUND',
    kind: 'gnd',
    mag: 4,
    reload: 2.8,
    range: 6500,
    cone: 18 * DEG,
    lock: 1.1,
    speed: 540,
    turn: 1.5,
    gap: 0.45,
    dmg: 110,
    R: 24,
    life: 16,
  },
  jdam: {
    key: '4',
    name: 'JDAM guided bomb',
    short: 'JDAM',
    kind: 'gps',
    mag: 2,
    reload: 3,
    gap: 0.55,
    dmg: 640,
    R: 185,
    life: 40,
  },
  carpet: {
    key: '4',
    name: 'Carpet bomb, 5 GBUs',
    short: 'CARPET',
    kind: 'gps',
    mag: 5,
    reload: 6,
    gap: 2.4,
    dmg: 460,
    R: 85,
    life: 40,
    step: 62,
  },
  nuke: {
    key: '4',
    name: 'Small nuke',
    short: 'NUKE',
    kind: 'gps',
    mag: 1,
    reload: 14,
    gap: 3,
    dmg: 6000,
    R: 1150,
    life: 90,
  },
};
export const SHOTS_MAX = 16;
export class Weapons {
  constructor(t) {
    Object.assign(this, t);
    this.cur = 'gun';
    this.heat = 0;
    this.jam = 0;
    this.bul = [];
    this.mis = [];
    this.acc = 0;
    this.side = 1;
    this.t = null;
    this.prog = 0;
    this.locked = false;
    this.cool = 0;
    this.st = {};
    this.order = ['gun'];
    this.A = {
      gun: ARMS.gun,
    };
    this.model = null;
    this.stick = null;
    this.fronts = [];
    this.hung = 0;
    this.noLimits = false;
    this.pool = {};
    this.mm = new THREE.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.3,
      roughness: 0.5,
    });
    this.geo = {};
    for (let e in ARMS) {
      if (e !== 'gun') {
        this.geo[e] = bombModel(e);
      }
    }
    this.chuteG = new THREE.SphereGeometry(2.3, 20, 8, 0, 6.2832, 0, 1.35).rotateX(Math.PI / 2).translate(0, 0, 4.4);
    this.chuteM = new THREE.MeshStandardMaterial({
      color: 14277846,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    this.ccip = vec(0, 0, 0);
    this.ctof = 0;
    this.gps = null;
    this.flare = {
      n: 1,
      r: 0,
      t: 9,
    };
    this.flares = [];
  }
  setJet(t, e) {
    this.model = e;
    this.label = t.short;
    this.order = t.arms;
    this.A = {};
    this.st = {};
    for (let i of t.arms) {
      this.A[i] = {
        ...ARMS[i],
        ...t.tune?.[i],
      };
      this.st[i] = {
        n: this.A[i].mag,
        r: 0,
      };
    }
    if (!this.A[this.cur]) {
      this.cur = 'gun';
    }
    this.clear();
  }
  select(t) {
    if (t !== this.cur) {
      this.cur = t;
      this.t = null;
      this.prog = 0;
      this.locked = false;
      this.audio.ui('swap');
    }
  }
  cycle(t) {
    let e = this.order;
    this.select(e[(e.indexOf(this.cur) + t + e.length) % e.length]);
  }
  reload() {
    if (this.stick) {
      return;
    }
    let t = this.A[this.cur];
    let e = this.st[this.cur];
    if (t.mag && e.n < t.mag && e.r <= 0) {
      e.r = t.reload;
      this.audio.ui('reload');
    }
  }
  visible(t, e) {
    let i = t.distanceTo(e);
    let n = Math.min(24, Math.ceil(i / 160));
    let r = vec(0, 0, 0);
    for (let a = 1; a < n; a++) {
      r.lerpVectors(t, e, a / n);
      if (r.y < this.world.heightAt(r.x, r.z)) {
        return false;
      }
    }
    return true;
  }
  seek(t) {
    let e = this.A[this.cur];
    let i = this.jet;
    this.gps = null;
    if (!e.range) {
      this.t = null;
      this.prog = 0;
      this.locked = false;
      return;
    }
    let n = (l) => {
      let c = vec(0, 0, 0).subVectors(l.p, i.p);
      let h = c.length();
      return h > e.range || h < 40 ? 9 : Math.acos(clamp(c.dot(i.f) / h, -1, 1));
    };
    let r = null;
    let a = 9;
    let o = (l) => (e.kind === 'air' ? l.air : !l.air);
    if (this.t && this.t.alive && o(this.t) && n(this.t) < e.cone * 1.35) {
      r = this.t;
      a = n(r) * 0.55;
    } else {
      this.t = null;
    }
    for (let l of this.targets.list) {
      if (!o(l) || l === this.t) {
        continue;
      }
      let c = n(l);
      if (c < e.cone && c < a && (this.t == null || c < a - 2 * DEG)) {
        r = l;
        a = c;
      }
    }
    if (r && r !== this.t) {
      if (this.visible(i.p, r.p)) {
        if (r !== this.t) {
          this.prog = 0;
          this.locked = false;
        }
      } else {
        r = this.t;
      }
    }
    this.t = r;
    if (r) {
      this.prog = Math.min(1, this.prog + t / e.lock);
      if (this.prog >= 1 && !this.locked) {
        this.locked = true;
      }
    } else {
      this.prog = 0;
      this.locked = false;
    }
  }
  fall(t, e, i, n) {
    if (t === 'nuke' && e > 0.9) {
      let r = Math.exp(-1.15 * n);
      i.x *= r;
      i.z *= r;
      i.y += (-64 - i.y) * (1 - Math.exp(-1.5 * n));
    } else {
      i.y -= SHOTS_MAX * n;
    }
  }
  predict() {
    let t = this.cur;
    let e = t === 'nuke';
    let i = e ? 40 : 0;
    let n = this.jet.p.clone();
    let r = this.jet.v.clone().addScaledVector(this.jet.up, -5);
    let a = e ? 0.2 : 0.14;
    let o = 0;
    for (; o < (e ? 80 : 26); o += a) {
      this.fall(t, o, r, a);
      n.addScaledVector(r, a);
      let h = this.world.heightAt(n.x, n.z);
      if (n.y < h + i) {
        n.y = h;
        break;
      }
    }
    this.ccip.copy(n);
    this.ctof = o;
    let l = null;
    let c = t === 'carpet' ? 95 : 190;
    for (let h of this.targets.list) {
      if (!h.air && !this.stick?.used.has(h)) {
        let d = Math.hypot(h.p.x - n.x, h.p.z - n.z);
        if (d < c) {
          c = d;
          l = h;
        }
      }
    }
    this.gps = l;
  }
  trigger(t, e, i) {
    let n = this.cur;
    let r = this.A[n];
    let a = this.jet;
    this.cool -= i;
    this.jam -= i;
    let o = false;
    if (n === 'gun') {
      if (t && this.jam <= 0) {
        for (o = true, this.acc += i * r.rate; this.acc >= 1;) {
          this.acc--;
          this.shoot();
        }
        if (!this.noLimits) {
          this.heat += i / r.heat;
          if (this.heat >= 1) {
            this.heat = 1;
            this.jam = 1.8;
            this.audio.ui('over');
          }
        }
      } else {
        this.acc = 0;
      }
    } else if (e || (t && this.noLimits)) {
      let l = this.st[n];
      if (!(this.cool > 0 || this.stick)) {
        if (l.r > 0 || l.n <= 0) {
          if (e) {
            this.audio.ui('deny');
          }
        } else {
          if (r.range && n !== 'ir' && !this.locked) {
            if (e) {
              this.audio.ui('deny');
              this.hud.note('No lock');
            }
          } else {
            if (n === 'carpet') {
              this.stick = {
                n: l.n,
                last: null,
                used: new Set(),
              };
              this.cool = 1;
              this.hud.note('Bombs away', 1.2);
            } else {
              this.launch(n);
              this.cool = n === 'nuke' ? r.gap : this.noLimits ? 0.14 : r.gap;
              if (!this.noLimits && --l.n <= 0) {
                l.r = r.reload;
              }
            }
          }
        }
      }
    }
    if (!o) {
      this.heat = Math.max(0, this.heat - i / (this.jam > 0 ? 2.4 : 1.7));
    }
    this.audio.gun(o);
    this.firing = o;
    for (let l of this.order) {
      let c = this.st[l];
      if (c.r > 0) {
        c.r -= i;
        if (c.r <= 0) {
          c.n = this.A[l].mag;
          if (l === n) {
            this.audio.ui('ready');
          }
        }
      }
    }
    this.flare.r -= i;
    if (this.flare.r <= 0) {
      this.flare.n = 1;
    }
    this.flare.t += i;
  }
  muzzle(t, e, i) {
    return vec(t, e, i).applyQuaternion(this.jet.q).add(this.jet.p);
  }
  shoot() {
    let t = this.jet;
    let e = this.A.gun;
    let [i, n, r] = this.model.muzzle;
    let a = this.muzzle(i, n, r);
    let o = t.p.clone().addScaledVector(t.f, 900);
    let l = o.sub(a).normalize();
    let c = e.spread;
    l.x += rand(-1, 1) * c;
    l.y += rand(-1, 1) * c;
    l.z += rand(-1, 1) * c;
    this.bul.push({
      p: a,
      v: l.normalize().multiplyScalar(e.v0).add(t.v),
      t: e.life,
      k: (this.n = (this.n || 0) + 1),
    });
    let h = t.v;
    this.fx.p.add(this.muzzle(i, n, r - 0.8), h, 0.04, rand(0.4, 0.8) * (e.big ? 2 : 1), 0.4, 0, 0, 16760944, 1, 2);
    if (this.n % (e.big ? 2 : 5) === 0) {
      this.fx.puff(a, h.clone().multiplyScalar(0.8), e.big ? 0.8 : 0.5, 0.3, e.big ? 3 : 1.6, 14211288, e.big ? 0.34 : 0.25, 2);
    }
    this.fx.shake = Math.max(this.fx.shake, e.big ? 0.17 : 0.1);
  }
  launch(t) {
    let e = this.A[t];
    let i = this.jet;
    let n = e.kind === 'gps';
    let r = this.model.hard[t];
    let a = r[(this.noLimits ? this.hung++ : Math.max(0, this.st[t].n - 1)) % r.length];
    let o = this.muzzle(a[0], a[1] - 0.2, a[2]);
    let l = null;
    let c = null;
    if (n) {
      let u = this.cur;
      this.cur = t;
      this.predict();
      this.cur = u;
      l = t === 'nuke' ? null : this.gps;
      c = this.ccip.clone();
      if (this.stick && l) {
        this.stick.used.add(l);
      }
    } else {
      l = this.locked ? this.t : null;
    }
    let h = (this.pool[t] ||= []).pop() || new THREE.Mesh(this.geo[t], this.mm);
    h.visible = true;
    this.scene.add(h);
    if (t === 'nuke' && !h.children.length) {
      h.add(new THREE.Mesh(this.chuteG, this.chuteM));
    }
    if (t === 'nuke') {
      h.children[0].visible = false;
      this.hud.note('Nuke away. Turn and get clear', 2.4);
    }
    let d = i.v.clone().addScaledVector(i.up, n ? -5 : -7);
    this.mis.push({
      c: t,
      a: e,
      p: o,
      v: d,
      d: i.f.clone(),
      s: i.spd,
      m: h,
      tgt: l,
      pt: c,
      t: 0,
      tr: 0,
      last: o.clone(),
      who: 'me',
      tof: n ? this.ctof : 0,
    });
    this.audio.launch(t, o);
    if (!n) {
      this.fx.glow(o, 0.16, 5, 16763024, 0.8, i.v);
      this.fx.shake = Math.max(this.fx.shake, 0.22);
    }
    this.shots = (this.shots || 0) + 1;
  }
  sam(t) {
    let e = t.p.clone().add(vec(0, 5, 0));
    let i = (this.pool.aam ||= []).pop() || new THREE.Mesh(this.geo.aam, this.mm);
    i.visible = true;
    this.scene.add(i);
    this.mis.push({
      c: 'aam',
      a: {
        speed: 470,
        turn: 0.95,
        life: 13,
        R: 18,
        dmg: 45,
      },
      p: e,
      v: vec(0, 60, 0),
      d: this.jet.p.clone().sub(e).normalize(),
      s: 60,
      m: i,
      tgt: this.jet,
      t: 0,
      tr: 0,
      last: e.clone(),
      who: 'sam',
    });
    this.audio.launch('aam', e, true);
  }
  popFlares() {
    if (this.flare.r > 0) {
      this.audio.ui('deny');
      return;
    }
    this.flare.r = this.noLimits ? 1 : 6;
    this.flare.n = 0;
    this.flare.t = 0;
    this.audio.flares();
    let t = this.jet;
    for (let e = 0; e < 12; e++) {
      let i = e & 1 ? 1 : -1;
      this.flares.push({
        p: this.muzzle(i * 1.2, -0.6, 5),
        v: t.v
          .clone()
          .multiplyScalar(0.72)
          .addScaledVector(t.rt, i * rand(22, 55))
          .addScaledVector(t.up, rand(-34, 6)),
        t: 3.4,
        w: e * 0.055,
      });
    }
  }
  update(t) {
    let e = this.fx;
    let i = this.targets;
    let n = e.s;
    let r = vec(0, 0, 0);
    let a = this.A.gun;
    if (this.stick) {
      let o = this.stick;
      let l = this.jet;
      if (!o.last || l.p.distanceTo(o.last) >= ARMS.carpet.step) {
        this.launch('carpet');
        o.last = l.p.clone();
        let c = this.st.carpet;
        if (!this.noLimits) {
          c.n--;
        }
        if (--o.n <= 0) {
          this.stick = null;
          if (!this.noLimits) {
            c.r = this.A.carpet.reload;
          }
        }
      }
    }
    for (let o of this.fronts) {
      o.t += t;
      let l = 240 + 430 * o.t;
      let c = 0;
      for (let d of i.hit) {
        if (!d.alive || o.hit.has(d) || c > 3) {
          continue;
        }
        let u = d.p.distanceTo(o.p) - d.r;
        if (u < Math.min(l, ARMS.nuke.R)) {
          o.hit.add(d);
          c++;
          i.damage(d, u < 750 ? 6000 : mix(900, 130, clamp((u - 750) / 400, 0, 1)), 'nuke');
        }
      }
      let h = this.jet.p.distanceTo(o.p);
      if (!o.felt && h < l) {
        o.felt = true;
        e.shake = Math.max(e.shake, clamp(1.7 - h / 2600, 0, 1.5));
        if (h < 720) {
          this.onhurt?.((1 - h / 720) * 175, true);
        }
      }
    }
    this.fronts = this.fronts.filter((o) => o.t < 6);
    for (let o of this.bul) {
      o.t -= t;
      o.v.y -= 9.8 * t;
      let l = o.v.length() * t;
      r.copy(o.p).addScaledVector(o.v, t);
      for (let c of i.hit) {
        let h = c.air ? 0 : 1.5;
        let d = c.p.x - o.p.x;
        let u = c.p.y + h - o.p.y;
        let m = c.p.z - o.p.z;
        let x = c.r * (c.air ? 1.02 : 1);
        let y = l + x;
        if (Math.abs(d) > y || Math.abs(u) > y || Math.abs(m) > y) {
          continue;
        }
        let f = clamp((d * o.v.x + u * o.v.y + m * o.v.z) / o.v.lengthSq(), 0, t);
        let b = d - o.v.x * f;
        let v = u - o.v.y * f;
        let M = m - o.v.z * f;
        if (b * b + v * v + M * M < x * x) {
          let g = o.p.clone().addScaledVector(o.v, f);
          e.shell(g, c.v, false, true, a.big);
          let E = i.damage(c, c.air ? a.dmg : a.gnd, 'gun');
          i.splash(g, a.R, a.splash, c);
          this.audio.shell(g);
          if (!E) {
            this.hud.hit(false);
          }
          this.audio.hit();
          o.t = 0;
          break;
        }
      }
      if (o.t > 0) {
        let c = this.world.surfaceAt(r.x, r.z, o.p.y);
        if (r.y < c) {
          r.y = c;
          let h = this.world.hitBuilding;
          e.shell(r, null, !h && this.world.isWater(r.x, r.z), h, a.big);
          if (i.splash(r, a.R, a.splash)) {
            this.hud.hit(false);
          }
          this.audio.shell(r);
          o.t = 0;
        }
      }
      o.p.copy(r);
      if (o.t > 0 && o.k % 2 === 0) {
        let c = Math.min(0.0175, a.life - o.t);
        r.addScaledVector(o.v, -c).addScaledVector(this.jet.v, c);
        n.put(r, o.p, a.big ? 0.085 : 0.058, 0.82 + 0.36 * ((o.k * 0.618) % 1));
      }
    }
    this.bul = this.bul.filter((o) => o.t > 0);
    for (let o of this.flares) {
      o.w -= t;
      if (o.w > 0) {
        o.p.addScaledVector(this.jet.v, t);
        continue;
      }
      o.t -= t;
      o.v.y -= 14 * t;
      o.v.multiplyScalar(1 - 0.9 * t);
      o.p.addScaledVector(o.v, t);
      e.p.add(o.p, vec(0, 0, 0), 0.05, 1.9, 1.5, 0, 0, 16767392, 0.8, 2);
      e.puff(o.p, vec(rand(-2, 2), 1, rand(-2, 2)), 2.2, 0.7, 4, 16777215, 0.4, 1);
    }
    this.flares = this.flares.filter((o) => o.t > 0);
    for (let o of this.mis) {
      o.t += t;
      let l = o.a;
      o.last.copy(o.p);
      if (l.kind === 'gps') {
        let d = o.tgt && o.tgt.alive ? o.tgt.p : o.pt;
        let u = Math.max(1, o.p.y - d.y);
        let m = Math.max(0.12, (o.v.y + Math.sqrt(Math.max(0, o.v.y * o.v.y + 2 * SHOTS_MAX * u))) / SHOTS_MAX);
        if (o.t > 0.35 && o.c !== 'nuke') {
          let x = (d.x - o.p.x) / m - o.v.x;
          let y = (d.z - o.p.z) / m - o.v.z;
          let f = Math.hypot(x, y);
          let b = Math.min(1, (42 * t) / Math.max(f, 0.001));
          o.v.x += x * b;
          o.v.z += y * b;
        }
        this.fall(o.c, o.t, o.v, t);
        if (o.c === 'nuke') {
          o.m.children[0].visible = o.t > 0.9;
          o.m.children[0].scale.setScalar(clamp((o.t - 0.9) * 2.2, 0.1, 1));
          if (o.t > 2.4 && this.hud.mt < 0.3) {
            this.hud.note(`Detonation in ${Math.max(1, Math.ceil(o.tof - o.t))}`, 0.25);
          }
        }
        o.p.addScaledVector(o.v, t);
        o.d.copy(o.v).normalize();
        if (o.t > 0.2 && Math.random() < t * 26) {
          e.puff(o.p, vec(0, 0, 0), 1.6, 0.5, 2.2, 16777215, 0.22, 1);
        }
      } else if (o.who === 'me' && o.t < 0.22) {
        o.p.addScaledVector(o.v, t);
        o.d.copy(this.jet.f);
      } else {
        o.s = Math.min(l.speed + (o.who === 'me' ? 60 : 0), o.s + t * (o.c === 'agm' ? 420 : 900));
        if (o.who === 'me' && (!o.tgt || !o.tgt.alive)) {
          o.tgt = null;
          let y = 14 * DEG;
          for (let f of i.list) {
            if (o.c === 'agm' ? f.air : !f.air) {
              continue;
            }
            r.subVectors(f.p, o.p);
            let b = r.length();
            if (b > 2600) {
              continue;
            }
            let v = Math.acos(clamp(r.dot(o.d) / b, -1, 1));
            if (v < y) {
              y = v;
              o.tgt = f;
            }
          }
        }
        if (o.who === 'sam' && this.flare.t < 2.2 && o.t > 0.8 && !o.fooled && Math.random() < t * 4) {
          o.fooled = true;
          o.tgt = null;
        }
        if (o.tgt) {
          let y = o.p.distanceTo(o.tgt.p);
          r.copy(o.tgt.p).addScaledVector(o.tgt.v, Math.min(4, y / o.s));
          if (!o.tgt.air && o.who === 'me') {
            r.y += 1.5 + clamp((y - 500) * 0.06, 0, 90);
          }
          r.sub(o.p).normalize();
          let f = o.d.angleTo(r);
          if (f > 0.0001) {
            o.d.lerp(r, Math.min(1, ((l.turn * t) / f) * (y < 300 ? 1.8 : 1))).normalize();
          }
          if (o.t > 1.2 && f > 1.9) {
            o.tgt = null;
          }
        }
        o.v.copy(o.d).multiplyScalar(o.s);
        o.p.addScaledVector(o.v, t);
        let u = o.last.distanceTo(o.p);
        o.tr += u;
        let m = o.p.clone().addScaledVector(o.d, -2);
        let x = 0;
        for (; o.tr > 5.5 && x++ < 9;) {
          o.tr -= 5.5;
          let y = m.clone().addScaledVector(o.d, -x * 5.5);
          e.puff(y, vec(rand(-1.4, 1.4), rand(-1, 1.6), rand(-1.4, 1.4)), rand(2.4, 3.6), 0.75, rand(3.6, 5.4), 15921906, 0.55, 0.7);
        }
        e.p.add(m, o.v, 0.035, 1.7, 1.4, 0, 0, 16756848, 1, 2);
      }
      o.m.position.copy(o.p);
      o.m.quaternion.setFromUnitVectors(vec(0, 0, -1), o.d);
      let c = false;
      if (o.who === 'sam') {
        if (this.jet.p.distanceTo(o.p) < 16) {
          c = true;
          this.onhurt?.(l.dmg);
        }
      } else {
        let d = r.subVectors(o.p, o.last);
        let u = Math.max(0.000001, d.lengthSq());
        for (let m of i.hit) {
          if (o.t < 0.25) {
            break;
          }
          let x = m.p.x - o.last.x;
          let y = m.p.y - o.last.y;
          let f = m.p.z - o.last.z;
          let b = m.r + (m === o.tgt ? 5 : 1.5);
          if (Math.abs(x) > b + 40 || Math.abs(f) > b + 40) {
            continue;
          }
          let v = clamp((x * d.x + y * d.y + f * d.z) / u, 0, 1);
          let M = x - d.x * v;
          let g = y - d.y * v;
          let E = f - d.z * v;
          if (M * M + g * g + E * E < b * b) {
            o.p.copy(o.last).addScaledVector(d, v);
            c = true;
            break;
          }
        }
      }
      let h = this.world.surfaceAt(o.p.x, o.p.z, o.last.y) + (o.c === 'nuke' ? 40 : 0);
      if (!c && o.p.y < h) {
        o.p.y = h;
        c = true;
        o.gnd = true;
      }
      if (c || o.t > l.life) {
        o.dead = true;
        let d = o.p.y - this.world.heightAt(o.p.x, o.p.z) < 14;
        let u = this.world.isWater(o.p.x, o.p.z);
        let m = this.jet.p.distanceTo(o.p);
        if (o.c === 'nuke') {
          let x = vec(o.p.x, this.world.heightAt(o.p.x, o.p.z), o.p.z);
          e.nuke(x, u);
          if (!u) {
            this.world.scar(x.x, x.z);
            this.onscar?.();
          }
          this.fronts.push({
            p: x,
            t: 0,
            hit: new Set(),
          });
          this.audio.nuke(x);
          o.p.copy(x);
          i.traffic.scare(x, 3000);
        } else {
          if (o.c === 'jdam') {
            e.jdam(o.p, u && d);
            e.shake = Math.max(e.shake, clamp(1.5 - m / 1500, 0, 1.3));
          } else {
            if (o.c === 'carpet') {
              e.gbu(o.p, u && d);
              e.shake = Math.max(e.shake, clamp(1.1 - m / 1200, 0, 0.9));
            } else {
              e.boom(o.p, o.c === 'agm' ? 1.25 : 1, !d);
              e.shake = Math.max(e.shake, clamp(0.7 - m / 500, 0, 0.6));
            }
          }
        }
        if (o.c !== 'nuke') {
          this.audio.boom(o.p, o.c === 'jdam' ? 3 : o.c === 'carpet' ? 2 : 1);
        }
        if (o.who === 'me' && o.c !== 'nuke') {
          if (i.blast(o.p, l.R, l.dmg, o.c)) {
            this.hud.hit(false);
          }
          if (o.c === 'jdam' && m < 130) {
            this.onhurt?.(90, true);
          }
          if (o.c === 'carpet' && m < 70) {
            this.onhurt?.(60, true);
          }
        }
      }
    }
    for (let o of this.mis) {
      if (o.dead) {
        this.scene.remove(o.m);
        this.pool[o.c].push(o.m);
      }
    }
    this.mis = this.mis.filter((o) => !o.dead);
  }
  incoming() {
    return this.mis.filter((t) => t.who === 'sam' && t.tgt);
  }
  clear() {
    for (let t of this.mis) {
      this.scene.remove(t.m);
      this.pool[t.c].push(t.m);
    }
    this.mis = [];
    this.bul = [];
    this.flares = [];
    this.stick = null;
    this.heat = 0;
    this.jam = 0;
    this.t = null;
    this.prog = 0;
    this.locked = false;
    this.cool = 0;
    for (let t of this.order) {
      this.st[t].n = this.A[t].mag;
      this.st[t].r = 0;
    }
  }
}
