// Tiny synth for retro sound effects. No audio files needed.
//
//   sound.tone({ freq: 660, to: 990, dur: 0.08, type: 'square', vol: 0.2 })
//   sound.noise({ dur: 0.3, vol: 0.3 })
//   sound.play('coin')   ready-made effects, see PRESETS below
//
// iOS only allows audio after a touch, so the kit calls unlock() on the first one.

let ac = null;
let muted = false;

export function unlock() {
  // "ambient" respects the silent switch and mixes with the user's music, like most games.
  try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* not supported */ }
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
  }
  if (ac.state === 'suspended') ac.resume();
}

// For music.js: the audio context (null before the first touch) and whether sound should be silent now.
export const audio = () => (ac && ac.state === 'running' ? ac : null);
export const quiet = () => muted || loopsPaused;

export function suspend() { if (ac && ac.state === 'running') ac.suspend(); }
export function resume() { if (ac && ac.state === 'suspended') ac.resume(); }

// Where a sound goes: straight out, or through a stereo pan (-1 left .. 1 right) where the browser has one.
function out(node, pan) {
  if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node.connect(p).connect(ac.destination); }
  else node.connect(ac.destination);
}
function envelope(vol, dur, at, pan = 0, attack = 0.005) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  out(g, pan);
  return g;
}

// pan: -1 (left) .. 1 (right), optional; attack: seconds to full volume (a soft swell), optional.
export function tone({ freq = 440, to = null, dur = 0.1, type = 'square', vol = 0.15, delay = 0, pan = 0, attack = 0.005 } = {}) {
  if (muted || !ac || ac.state !== 'running') return;
  const at = ac.currentTime + delay;
  const osc = ac.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, at + dur);
  osc.connect(envelope(vol, dur, at, pan, Math.min(attack, dur * 0.8)));
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

// filter: a low-pass cutoff in Hz (a distant rumble, a muffled thud), optional; pan and attack as for tone.
export function noise({ dur = 0.25, vol = 0.2, delay = 0, filter = 0, pan = 0, attack = 0.005 } = {}) {
  if (muted || !ac || ac.state !== 'running') return;
  const at = ac.currentTime + delay;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buf;
  const env = envelope(vol, dur, at, pan, Math.min(attack, dur * 0.8));
  if (filter > 0) { const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = filter; src.connect(lp).connect(env); }
  else src.connect(env);
  src.start(at);
}

// ---------------------------------------------------------------- settings and presets
export function setMuted(m) { muted = !!m; loops.forEach((l) => l.apply()); }
export function isMuted() { return muted; }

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
export const PRESET_NAMES = Object.keys(PRESETS);

// ---------------------------------------------------------------- looping sounds
// A sound that keeps playing until stopped, like an engine. Change it every step:
//   const engine = k.sound.loop({ type: 'sawtooth', freq: 60, vol: 0.04 });
//   engine.set({ freq: 60 + speed, vol: 0.04 });   engine.stop();
// The kit silences loops while the pause menu is open and when the app is hidden.
const loops = new Set();
let loopsPaused = false;

// noise: true makes a hiss (wind, water, rain) instead of a note; filter is its low-pass cutoff in Hz;
// pan (-1 left .. 1 right, optional) places it, and can change with set() (wind from one side).
let noiseBuf = null;
export function loop({ type = 'sawtooth', freq = 80, vol = 0.05, filter = 900, noise: isNoise = false, pan = 0 } = {}) {
  const l = {
    type, freq, vol, filter, pan, osc: null, gain: null, lp: null, pn: null,
    set({ freq: f, vol: v, filter: fl, pan: pa } = {}) {
      if (f != null) l.freq = f;
      if (v != null) l.vol = v;
      if (fl != null) l.filter = fl;
      if (pa != null) l.pan = pa;
      l.apply();
    },
    apply() {
      if (!ac || ac.state !== 'running') return;
      if (!l.osc) {
        if (isNoise) {
          if (!noiseBuf) {
            noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
            const d = noiseBuf.getChannelData(0);
            for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
          }
          l.osc = ac.createBufferSource();
          l.osc.buffer = noiseBuf; l.osc.loop = true;
        } else {
          l.osc = ac.createOscillator();
          l.osc.type = l.type;
        }
        l.lp = ac.createBiquadFilter();
        l.lp.type = 'lowpass';
        l.lp.frequency.value = l.filter;
        l.gain = ac.createGain();
        l.gain.gain.value = 0;
        l.osc.connect(l.lp).connect(l.gain);
        if (ac.createStereoPanner) { l.pn = ac.createStereoPanner(); l.gain.connect(l.pn).connect(ac.destination); }
        else l.gain.connect(ac.destination);
        l.osc.start();
      }
      const t = ac.currentTime;
      if (l.pn) l.pn.pan.setTargetAtTime(Math.max(-1, Math.min(1, l.pan || 0)), t, 0.2);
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
