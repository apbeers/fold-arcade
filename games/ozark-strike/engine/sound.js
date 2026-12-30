// The game's sounds, all made with the kit's sound tools (k.sound): no recordings. The engine asks for them by name. The
// jet's hum follows its speed, the cannon rattles while it fires, a threat beeps while it lasts, and what happens
// far away is quieter and duller.

import { clamp } from './maths.js';

export function createSounds(k) {
  const S = k.sound;
  let hum = null, roar = null, wet = null;      // the jet, the cannon, the rain: while there are any
  let beepLeft = 0, shells = 0, ear = null;     // seconds to the next warning beep; when the last shell burst was heard; the camera
  // how loud something at p is: 1 beside it, half some 400 m away
  const near = (p) => (p && ear ? clamp(400 / (400 + p.distanceTo(ear)), 0, 1) : 1);
  const stop = (l) => { l?.stop(); return null; };
  return {
    rain: 0,
    tune() {},
    ui(name) {
      if (name === 'deny' || name === 'over') S.tone({ freq: 180, dur: 0.12, type: 'square', vol: 0.1 });
      else if (name === 'reload') S.tone({ freq: 260, to: 340, dur: 0.08, type: 'triangle', vol: 0.1 });
      else if (name === 'ready') S.tone({ freq: 620, to: 780, dur: 0.07, type: 'triangle', vol: 0.09 });
      else S.play('select');
    },
    gun(on) {
      if (on && !roar) roar = S.loop({ noise: true, filter: 2600, vol: 0.05 });
      if (!on) roar = stop(roar);
    },
    launch() { S.tone({ freq: 900, to: 220, dur: 0.45, type: 'sawtooth', vol: 0.08 }); S.noise({ dur: 0.5, vol: 0.12, filter: 1400 }); },
    flares() { for (let i = 0; i < 4; i++) S.noise({ dur: 0.14, vol: 0.09, filter: 2400, delay: i * 0.09 }); },
    // the cannon's shells bursting where they land
    shell(p) {
      const t = performance.now(), v = near(p);
      if (t - shells < 90 || v < 0.06) return;
      shells = t;
      S.noise({ dur: 0.12, vol: 0.13 * v, filter: 500 + 900 * v });
    },
    hit() { S.tone({ freq: 1150, dur: 0.03, type: 'triangle', vol: 0.07 }); },
    boom(p, size = 1) {
      const v = near(p);
      S.noise({ dur: 0.5 + size * 0.25, vol: Math.min(0.3, 0.16 + size * 0.06) * v, filter: 500 + 1400 * v });
      S.tone({ freq: 110, to: 34, dur: 0.6 + size * 0.2, type: 'sawtooth', vol: 0.18 * v });
    },
    nuke(p) {
      const v = Math.max(0.45, near(p));
      S.noise({ dur: 5, vol: 0.32 * v, filter: 420 });
      S.tone({ freq: 70, to: 22, dur: 4, type: 'sawtooth', vol: 0.24 * v });
      S.noise({ dur: 3, vol: 0.16 * v, filter: 220, delay: 2.4 });
    },
    pop(p) { const v = near(p); S.tone({ freq: 760, to: 1400, dur: 0.07, vol: 0.12 * v }); S.tone({ freq: 420, to: 180, dur: 0.14, delay: 0.05, vol: 0.1 * v }); },
    kill() { S.play('coin'); },
    crash() { S.play('die'); },
    // the wheels meet the runway: harder is louder
    touch(speed) { S.noise({ dur: 0.22, vol: clamp(0.04 + speed * 0.012, 0.05, 0.3), filter: 500 }); },
    // once a picture: what goes on all the time
    frame(jet, weapons, flying, cockpit, dt, warn, camera) {
      ear = camera.position;
      if (!flying) { hum = stop(hum); roar = stop(roar); wet = stop(wet); beepLeft = 0; return; }
      hum ||= S.loop({ noise: true, filter: 500, vol: 0.02 });
      const push = jet.thr * 0.5 + jet.ab, inside = cockpit ? 0.6 : 1;
      hum.set({ filter: clamp((300 + jet.spd * 4 + push * 700) * inside, 200, 2600), vol: clamp(0.012 + jet.spd * 0.00005 + push * 0.018, 0.012, 0.06) * inside });
      if (this.rain && !wet) wet = S.loop({ noise: true, filter: 3200, vol: 0.012 * (1 + this.rain) });
      if (!this.rain) wet = stop(wet);
      if (!warn) { beepLeft = 0; return; }
      beepLeft -= dt;
      if (beepLeft <= 0) { S.tone({ freq: warn === 'missile' ? 1250 : 820, dur: 0.06, type: 'square', vol: 0.08 }); beepLeft = warn === 'missile' ? 0.24 : 0.45; }
    },
  };
}
