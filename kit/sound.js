// Tiny synth for retro sound effects. No audio files needed.
//
//   sound.tone({ freq: 660, to: 990, dur: 0.08, type: 'square', vol: 0.2 })
//   sound.noise({ dur: 0.3, vol: 0.3 })
//
// iOS only allows audio after a touch, so the kit calls unlock() on the first one.

let ac = null;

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

export function suspend() { if (ac && ac.state === 'running') ac.suspend(); }
export function resume() { if (ac && ac.state === 'suspended') ac.resume(); }

function envelope(vol, dur, at) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  g.connect(ac.destination);
  return g;
}

export function tone({ freq = 440, to = null, dur = 0.1, type = 'square', vol = 0.15, delay = 0 } = {}) {
  if (!ac || ac.state !== 'running') return;
  const at = ac.currentTime + delay;
  const osc = ac.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, at + dur);
  osc.connect(envelope(vol, dur, at));
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

export function noise({ dur = 0.25, vol = 0.2, delay = 0 } = {}) {
  if (!ac || ac.state !== 'running') return;
  const at = ac.currentTime + delay;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.connect(envelope(vol, dur, at));
  src.start(at);
}
