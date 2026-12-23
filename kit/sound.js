// Tiny synth for retro sound effects. No audio files needed.
//
//   sound.tone({ freq: 660, to: 990, dur: 0.08, type: 'square', vol: 0.2 })
//   sound.noise({ dur: 0.3, vol: 0.3 })   (filter: 800 makes it duller)
//   sound.play('coin')   ready-made effects, see PRESETS below
//
// iOS only allows audio after a touch, so the kit calls unlock() on each one.
//
// The ringer switch: with Sound on the app is heard even on silent, as a video is (owner's choice: most people keep the
// ringer off, and the app has a Sound setting of its own). iOS then stops other apps' music, so that is asked for only
// while Sound is on: with it off nothing here runs, and the player's own music or podcast carries on.

let ac = null;
let muted = false;
let touched = false;     // the player has touched the page: sound may start

const stopped = () => ac && ac.state !== 'running' && ac.state !== 'closed';   // suspended, or iOS's "interrupted" (a call, a lock, a trip Home)
function wake() { if (stopped()) ac.resume()?.catch?.(() => { /* not allowed yet: the next touch asks again */ }); }

export function unlock() {
  touched = true;
  try { if (navigator.audioSession) navigator.audioSession.type = muted ? 'ambient' : 'playback'; } catch { /* not supported */ }
  if (muted) return;
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
  }
  wake();
}

// For music.js: the audio context (null before the first touch) and whether sound should be silent now.
export const audio = () => (ac && ac.state === 'running' ? ac : null);
export const quiet = () => muted || loopsPaused;

export const waiting = () => !muted && !!stopped();      // asked for, and the browser hasn't let it start
export function suspend() { if (ac && ac.state === 'running') ac.suspend(); }
export function resume() { if (!muted) wake(); }

function envelope(vol, dur, at) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  g.connect(ac.destination);
  return g;
}

export function tone({ freq = 440, to = null, dur = 0.1, type = 'square', vol = 0.15, delay = 0 } = {}) {
  if (muted || !ac || ac.state !== 'running') return;
  const at = ac.currentTime + delay;
  const osc = ac.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, at + dur);
  osc.connect(envelope(vol, dur, at));
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

// filter: a low-pass cutoff in Hz, for a duller, softer noise (left out: the full hiss).
export function noise({ dur = 0.25, vol = 0.2, delay = 0, filter = 0 } = {}) {
  if (muted || !ac || ac.state !== 'running') return;
  const at = ac.currentTime + delay;
  const src = ac.createBufferSource(), out = envelope(vol, dur, at);
  src.buffer = noiseBuffer();
  src.loop = true;
  if (filter) {
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = filter;
    src.connect(lp).connect(out);
  } else src.connect(out);
  src.start(at, Math.random() * 1.9);      // anywhere in the two seconds, so it's never the same twice
  src.stop(at + dur + 0.02);
}
// Two seconds of hiss, made once: every noise plays a piece of it.
let noiseBuf = null;
function noiseBuffer() {
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

// ---------------------------------------------------------------- settings and presets
export function setMuted(m) {
  muted = !!m;
  if (muted) suspend();
  if (touched) unlock();       // the other kind of sound, at once
  loops.forEach((l) => l.apply());
}

// Ready-made effects so games sound alike: k.sound.play('coin')
const PRESETS = {
  start:  () => tone({ freq: 440, to: 880, dur: 0.12, vol: 0.12 }),
  select: () => tone({ freq: 660, dur: 0.04, vol: 0.1 }),
  coin:   () => { tone({ freq: 880, dur: 0.05, vol: 0.12 }); tone({ freq: 1320, dur: 0.08, vol: 0.12, delay: 0.05 }); },
  power:  () => [660, 990, 1320].forEach((f, i) => tone({ freq: f, dur: 0.07, vol: 0.12, delay: i * 0.06 })),
  hit:    () => tone({ freq: 300, dur: 0.05, type: 'triangle', vol: 0.15 }),
  bump:   () => tone({ freq: 220, dur: 0.03, vol: 0.06 }),
  jump:   () => tone({ freq: 300, to: 700, dur: 0.12, vol: 0.12 }),
  shoot:  () => tone({ freq: 900, to: 300, dur: 0.08, type: 'sawtooth', vol: 0.07 }),
  explode:() => noise({ dur: 0.35, vol: 0.22 }),
  die:    () => { noise({ dur: 0.4, vol: 0.2 }); tone({ freq: 300, to: 60, dur: 0.5, type: 'sawtooth', vol: 0.12 }); },
  clear:  () => [0, 1, 2, 3].forEach((i) => tone({ freq: 523 * Math.pow(1.26, i), dur: 0.12, vol: 0.12, delay: i * 0.08 })),
};
export function play(name) { PRESETS[name]?.(); }

// ---------------------------------------------------------------- looping sounds
// A sound that keeps playing until stopped, like an engine. Change it every step:
//   const engine = k.sound.loop({ type: 'sawtooth', freq: 60, vol: 0.04 });
//   engine.set({ freq: 60 + speed, vol: 0.04 });   engine.stop();
// The kit silences loops while the pause menu is open and when the app is hidden.
const loops = new Set();
let loopsPaused = false;

// noise: true makes a hiss (wind, water, rain) instead of a note; filter is its low-pass cutoff in Hz.
export function loop({ type = 'sawtooth', freq = 80, vol = 0.05, filter = 900, noise: isNoise = false } = {}) {
  const l = {
    type, freq, vol, filter, osc: null, gain: null, lp: null,
    set({ freq: f, vol: v, filter: fl } = {}) {
      if (f != null) l.freq = f;
      if (v != null) l.vol = v;
      if (fl != null) l.filter = fl;
      l.apply();
    },
    apply() {
      if (!ac || ac.state !== 'running') return;
      if (!l.osc) {
        if (isNoise) {
          l.osc = ac.createBufferSource();
          l.osc.buffer = noiseBuffer(); l.osc.loop = true;
        } else {
          l.osc = ac.createOscillator();
          l.osc.type = l.type;
        }
        l.lp = ac.createBiquadFilter();
        l.lp.type = 'lowpass';
        l.lp.frequency.value = l.filter;
        l.gain = ac.createGain();
        l.gain.gain.value = 0;
        l.osc.connect(l.lp).connect(l.gain).connect(ac.destination);
        l.osc.start();
      }
      const t = ac.currentTime;
      if (!isNoise) l.osc.frequency.setTargetAtTime(Math.max(20, l.freq), t, 0.03);
      l.lp.frequency.setTargetAtTime(Math.max(40, l.filter), t, 0.1);
      l.gain.gain.setTargetAtTime(muted || loopsPaused ? 0 : l.vol, t, 0.04);
    },
    stop() {
      if (l.osc) { l.gain.gain.setTargetAtTime(0, ac.currentTime, 0.03); l.osc.stop(ac.currentTime + 0.3); l.osc = null; }
      loops.delete(l);
    },
  };
  loops.add(l);
  return l;
}

export function pauseLoops(paused) {
  loopsPaused = paused;
  loops.forEach((l) => l.apply());
}
