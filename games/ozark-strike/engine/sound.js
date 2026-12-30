// The engine's sounds, all made here with the kit's sound tools (k.sound): no recordings. The engine calls these by
// name (core.js: nn.gun, nn.boom, nn.ui …). The jet's hum follows its speed, the cannon rattles while it fires, and a
// threat warning beeps while one is on the jet.

export function createSounds(k) {
  const S = k.sound;
  let hum = null;        // the jet's engine, while flying
  let roar = null;       // the cannon, while it fires
  let beepLeft = 0;      // seconds until the next warning beep
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  return {
    on: true,
    rain: false,
    load() {},
    start() {},
    tune() {},
    volume() {},
    ui(name) {
      if (name === 'deny') S.tone({ freq: 180, dur: 0.12, type: 'square', vol: 0.12 });
      else if (name === 'tap') S.play('select');
      else S.play('select');
    },
    gun(on) {
      if (on && !roar) roar = S.loop({ noise: true, filter: 2600, vol: 0.05 });
      if (!on && roar) { roar.stop(); roar = null; }
    },
    // a missile or a bomb leaves the jet
    launch() { S.tone({ freq: 900, to: 220, dur: 0.45, type: 'sawtooth', vol: 0.1 }); S.noise({ dur: 0.3, vol: 0.12, filter: 1400 }); },
    // something blows up: a crack, then a low thump
    boom() {
      S.noise({ dur: 0.5, vol: 0.3, filter: 1800 });
      S.tone({ freq: 110, to: 38, dur: 0.6, type: 'sawtooth', vol: 0.22 });
    },
    // a balloon or a small target pops
    pop() { S.tone({ freq: 760, to: 1400, dur: 0.07, vol: 0.12 }); S.tone({ freq: 420, to: 180, dur: 0.14, delay: 0.05, vol: 0.1 }); },
    kill() { S.play('coin'); },
    crash() { S.play('die'); },
    // the wheels touch the ground: harder landings thud louder
    touch(speed) { S.noise({ dur: 0.22, vol: clamp(0.04 + speed * 0.012, 0.05, 0.3), filter: 500 }); },
    frame(gt, ze, flying, cockpit, s, warn) {
      if (flying && !hum) hum = S.loop({ noise: true, filter: 500, vol: 0.02 });
      if (!flying && hum) { hum.stop(); hum = null; }
      if (hum) {
        const speed = Math.abs(gt?.spd || 0);
        hum.set({ filter: clamp(400 + speed * 6, 400, 2200), vol: clamp(0.015 + speed * 0.00006, 0.015, 0.05) });
      }
      // a threat warning: two quick beeps, repeated while it lasts
      if (flying && warn) {
        beepLeft -= 1 / 60;
        if (beepLeft <= 0) { S.tone({ freq: 1200, dur: 0.06, type: 'square', vol: 0.09 }); beepLeft = 0.4; }
      } else beepLeft = 0;
    },
  };
}
