// The engine's sounds, made by the kit (k.sound): the same events the flight sound reacted to, with no recordings.
// The engine calls these by name (core.js: nn.gun, nn.boom, nn.ui …); each one plays a short made sound.

export function createSounds(k) {
  const S = k.sound;
  let hum = null;        // the jet's engine, while flying
  let gun = null;        // the cannon, while it fires
  return {
    on: true,
    rain: false,
    load() {},
    start() {},
    tune() {},
    volume() {},
    ui(name) {
      if (name === 'deny') S.play('bump');
      else S.play('select');
    },
    gun(on) {
      if (on && !gun) gun = S.loop({ type: 'sawtooth', freq: 140, vol: 0.025 });
      if (!on && gun) { gun.stop(); gun = null; }
    },
    boom() { S.play('explode'); },
    pop() { S.tone({ freq: 700, to: 200, dur: 0.12, vol: 0.12 }); },
    kill() { S.play('coin'); },
    crash() { S.play('die'); },
    touch(speed) { S.noise({ dur: 0.2, vol: Math.min(0.2, 0.05 + speed * 0.01) }); },
    frame(gt, ze, flying) {
      if (flying && !hum) hum = S.loop({ noise: true, filter: 600, vol: 0.02 });
      if (!flying && hum) { hum.stop(); hum = null; }
    },
  };
}
