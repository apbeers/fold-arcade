// Generated background music: calm, never the same twice, no audio files.
// A piece is a few minutes of soft chords, a slow bass and a sparse melody over a chord progression,
// with a pause of silence between pieces. A game picks the mood and can change it at any time:
//
//   k.music.play({ mood: 'day' })          // start (or keep playing) with this mood
//   k.music.set({ mood: 'night' })         // change mood; the next chord picks it up
//   k.music.set({ duck: 0.4 })             // play quieter (0..1 of full; 1 again to come back): a storm, a cutscene
//   k.music.stop()                         // fade out
//
// Moods: 'day', 'night', 'cave', 'title' (see MOODS), or your own object of the same shape.
// It follows the Music setting and the kit's mute, pause menu and hidden app. With battery saver on
// (kit/eco.js: the kit calls setLean) it plays leaner: no reverb (the costliest part), two-note chords,
// no bell overtones.

import { audio, quiet } from './sound.js';
import { settings } from './storage.js';

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);   // MIDI note number to Hz

// Scales as steps from the key note; chords as scale degrees (0-based).
const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  minor: [0, 2, 3, 5, 7, 8, 10],
};
export const MOODS = {
  title: { key: 62, scale: 'lydian', tempo: 58, prog: [[0, 4, 5, 3], [0, 5, 3, 4]], density: 0.35, bright: 0.7, bell: 0.2 },
  day: { key: 60, scale: 'major', tempo: 64, prog: [[0, 5, 3, 4], [0, 3, 5, 4], [3, 4, 0, 5], [0, 2, 3, 4]], density: 0.4, bright: 0.65, bell: 0.15 },
  night: { key: 57, scale: 'dorian', tempo: 52, prog: [[0, 3, 6, 4], [0, 6, 3, 4], [0, 2, 3, 0]], density: 0.25, bright: 0.4, bell: 0.35 },
  cave: { key: 55, scale: 'minor', tempo: 46, prog: [[0, 5, 3, 4], [0, 6, 5, 4]], density: 0.18, bright: 0.25, bell: 0.5 },
};

let state = null;        // { mood, timer, nextBeat, beat, chordI, prog, playing, restUntil, pieceEnd, last }
let bus = null;          // master gain -> destination, with a soft reverb send
let lean = false;        // battery saver: fewer voices, no reverb
export function setLean(v) { lean = !!v; }
export const isLean = () => lean;

function makeBus(ac) {
  const master = ac.createGain();
  master.gain.value = 0;
  master.connect(ac.destination);
  // reverb: a convolver with a few seconds of decaying noise
  const len = Math.floor(ac.sampleRate * 3.2);
  const ir = ac.createBuffer(2, len, ac.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
  }
  const verb = ac.createConvolver();
  verb.buffer = ir;
  const wet = ac.createGain(); wet.gain.value = 0.55;
  const dry = ac.createGain(); dry.gain.value = 0.8;
  const tone = ac.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 2400;
  tone.connect(dry).connect(master);
  verb.connect(wet).connect(master);
  return { ac, master, input: tone, tone, verb, verbOn: false };
}

function voice(at, freq, { type = 'triangle', vol = 0.05, attack = 0.02, hold = 0.1, release = 1.2, cutoff = 1800, detune = 0 }) {
  const { ac, input } = bus;
  const o = ac.createOscillator();
  o.type = type; o.frequency.value = freq; o.detune.value = detune;
  const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(vol, at + attack);
  g.gain.setValueAtTime(vol, at + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold + release);
  o.connect(f).connect(g).connect(input);
  o.start(at); o.stop(at + attack + hold + release + 0.05);
}

const moodOf = (m) => (typeof m === 'string' ? MOODS[m] || MOODS.day : m || MOODS.day);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

function degreeNote(mood, deg, octave = 0) {
  const sc = SCALES[mood.scale] || SCALES.major;
  const o = Math.floor(deg / sc.length);
  return mood.key + sc[((deg % sc.length) + sc.length) % sc.length] + 12 * (o + octave);
}

// Schedule everything due in the next little while. Called on a timer.
function tick() {
  const ac = audio();
  if (!state) return;
  const on = !!ac && !quiet() && settings.get('music') !== false && !document.hidden;
  if (!ac) return;
  if (!bus) bus = makeBus(ac);
  // the reverb is only in the graph while it's wanted (a convolver costs even when silent)
  if (bus.verbOn === lean) { if (lean) bus.tone.disconnect(bus.verb); else bus.tone.connect(bus.verb); bus.verbOn = !lean; }
  const now = ac.currentTime;
  bus.master.gain.setTargetAtTime(on && !state.stopping ? 0.9 * (state.duck ?? 1) : 0, now, on ? 0.8 : 0.25);
  if (!on) { state.nextBeat = Math.max(state.nextBeat, now + 0.2); return; }
  if (state.stopping) return;

  const m = moodOf(state.mood);
  bus.tone.frequency.setTargetAtTime(900 + m.bright * 2600, now, 2);
  const beatLen = 60 / m.tempo;
  if (state.nextBeat < now) state.nextBeat = now + 0.1;

  while (state.nextBeat < now + 0.8) {
    const at = state.nextBeat;
    if (at < state.restUntil) { state.nextBeat = state.restUntil; state.beat = 0; continue; }
    if (state.pieceEnd == null) {                       // a new piece
      state.pieceEnd = at + rnd(110, 170);
      state.prog = pick(m.prog); state.chordI = 0; state.beat = 0; state.last = 2;
    }
    const bar = Math.floor(state.beat / 4), inBar = state.beat % 4;
    if (inBar === 0 && bar % 2 === 0) {                 // a chord every two bars
      if (at > state.pieceEnd) {                         // end of the piece: rest a while
        state.pieceEnd = null; state.restUntil = at + rnd(30, 75); state.nextBeat = state.restUntil;
        continue;
      }
      const deg = state.prog[state.chordI % state.prog.length];
      state.chordI++;
      if (state.chordI % (state.prog.length * 2) === 0) state.prog = pick(m.prog);
      const chordLen = beatLen * 8;
      (lean ? [0, 4] : [0, 2, 4]).forEach((d, i) => voice(at + i * 0.04, NOTE(degreeNote(m, deg + d, 0)),
        { type: 'triangle', vol: 0.018, attack: 1.4, hold: chordLen - 2.2, release: 2.4, cutoff: 600 + m.bright * 900, detune: (i - 1) * 4 }));
      voice(at, NOTE(degreeNote(m, deg, -1)), { type: 'sine', vol: 0.05, attack: 0.3, hold: chordLen * 0.5, release: 2.5, cutoff: 500 });
      state.chord = deg;
    }
    // melody: a soft pluck on some beats, stepping near the last note, leaning on chord tones
    if (Math.random() < m.density * (inBar === 0 ? 1.4 : inBar === 2 ? 1.1 : 0.7)) {
      const chordTones = [0, 2, 4].map((d) => state.chord + d);
      let n = state.last + pick([-2, -1, -1, 0, 1, 1, 2]);
      if (Math.random() < 0.45) n = chordTones.reduce((a, c) => (Math.abs(c + 7 - n) < Math.abs(a - n) ? c + 7 : a), n);
      n = Math.max(4, Math.min(13, n));
      state.last = n;
      const off = Math.random() < 0.25 ? beatLen / 2 : 0;
      const bell = Math.random() < m.bell;
      voice(at + off, NOTE(degreeNote(m, n, 0)), bell
        ? { type: 'sine', vol: 0.035, attack: 0.005, hold: 0.02, release: 2.6, cutoff: 4000 }
        : { type: 'triangle', vol: 0.05, attack: 0.01, hold: 0.05, release: 1.4, cutoff: 1200 + m.bright * 1400 });
      if (bell && !lean) voice(at + off, NOTE(degreeNote(m, n, 1)) * 1.002, { type: 'sine', vol: 0.012, attack: 0.005, hold: 0.01, release: 1.8, cutoff: 5000 });
    }
    state.beat++;
    state.nextBeat = at + beatLen;
  }
}

export function play({ mood = 'day', restFirst = 0 } = {}) {
  if (state && !state.stopping) { state.mood = mood; return; }
  if (state?.timer) clearInterval(state.timer);
  state = { mood, timer: setInterval(tick, 200), nextBeat: 0, beat: 0, chordI: 0, prog: null, restUntil: 0, pieceEnd: null, last: 2, chord: 0 };
  const ac = audio();
  if (ac && restFirst) state.restUntil = ac.currentTime + restFirst;
  tick();
}

export function set({ mood, duck } = {}) { if (state && mood) state.mood = mood; if (state && duck != null) state.duck = Math.max(0, Math.min(1, +duck || 0)); }

export function stop() {
  if (!state) return;
  state.stopping = true;
  const s = state;
  setTimeout(() => { clearInterval(s.timer); if (state === s) state = null; }, 1500);
  tick();
}

export const playing = () => !!state && !state.stopping;
