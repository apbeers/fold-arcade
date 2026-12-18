// Strumline's band: a small song composer. A song is drums, bass, rhythm chords and a lead
// line, all generated from a style and a seed, so the same seed always gives the same song.
// The notes the player strums are the lead line itself (chart.js), so the chart always
// matches what is heard.
//
//   makeSong({ id, name, style, seed })  ->  { bpm, step, bars, length, drums, bass, chords, lead }
//
// Every time is in seconds from the song's first beat; a "step" is a 16th note.

export const NOTE_HZ = (n) => 440 * Math.pow(2, (n - 69) / 12);

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Lead rhythms, one bar each: [step, length in steps].
const R = {
  quarters: [[0, 4], [4, 4], [8, 4], [12, 4]],
  rockA: [[0, 2], [2, 2], [4, 4], [8, 2], [10, 2], [12, 4]],
  rockB: [[0, 3], [3, 3], [6, 2], [8, 4], [12, 2], [14, 2]],
  sparse: [[0, 4], [6, 2], [8, 2], [10, 2], [12, 4]],
  eighths: [[0, 2], [2, 2], [4, 2], [6, 2], [8, 2], [10, 2], [12, 2], [14, 2]],
  push: [[0, 6], [6, 2], [8, 6], [14, 2]],
  long: [[0, 8], [8, 4], [12, 4]],
  run: [[0, 1], [1, 1], [2, 1], [3, 1], [4, 2], [6, 2], [8, 4], [12, 4]],
  gallop: [[0, 2], [3, 1], [4, 2], [7, 1], [8, 4], [12, 2], [14, 2]],
  half: [[0, 8], [8, 8]],
};

// Drum bars: [step, 'k' kick | 's' snare | 'h' hat]
const beat = (kicks, snares, hats) => [...kicks.map((s) => [s, 'k']), ...snares.map((s) => [s, 's']), ...hats.map((s) => [s, 'h'])];
const every = (n, from = 0) => Array.from({ length: Math.ceil((16 - from) / n) }, (_, i) => from + i * n);

export const STYLES = {
  rock: {
    name: 'Rock', bpm: [126, 140], key: [52, 57], scale: [0, 3, 5, 7, 10], harmony: [0, 2, 3, 5, 7, 8, 10],
    progs: [[0, -2, -4, -2], [0, 5, 7, 5], [0, 3, 5, 3], [0, -4, -2, 0]], power: true, sec: 6,
    rhythms: ['rockA', 'rockB', 'sparse', 'push', 'long'], solo: ['eighths', 'rockA', 'run'],
    drums: beat([0, 8, 10], [4, 12], every(2)), bass: 'eighths', dyad: 0.55,
    lead: { type: 'square', vol: 0.06 }, rhythm: { type: 'sawtooth', vol: 0.018 },
  },
  punk: {
    name: 'Punk', bpm: [168, 186], key: [55, 60], scale: [0, 2, 4, 7, 9], harmony: [0, 2, 4, 5, 7, 9, 11],
    progs: [[0, 7, 9, 5], [0, 5, 7, 5], [0, 9, 5, 7], [5, 7, 0, 0]], power: true, sec: 8,
    rhythms: ['eighths', 'rockA', 'sparse', 'quarters', 'long'], solo: ['eighths', 'rockA'],
    drums: beat([0, 6, 8], [4, 12], every(2)), bass: 'eighths', dyad: 0.6,
    lead: { type: 'square', vol: 0.055 }, rhythm: { type: 'sawtooth', vol: 0.02 },
  },
  surf: {
    name: 'Surf', bpm: [148, 160], key: [57, 62], scale: [0, 2, 4, 5, 7, 9, 10], harmony: [0, 2, 4, 5, 7, 9, 10],
    progs: [[0, 0, 5, 7], [0, 5, 7, 5], [0, 10, 5, 7]], power: false, sec: 8,
    rhythms: ['eighths', 'rockB', 'run', 'rockA', 'push'], solo: ['run', 'eighths'],
    drums: beat([0, 8], [4, 12], [...every(2), 15]), bass: 'walk', dyad: 0.3,
    lead: { type: 'triangle', vol: 0.11 }, rhythm: { type: 'square', vol: 0.012 },
  },
  metal: {
    name: 'Metal', bpm: [100, 116], key: [50, 55], scale: [0, 1, 3, 5, 7, 8, 10], harmony: [0, 1, 3, 5, 7, 8, 10],
    progs: [[0, 1, 0, -2], [0, 3, 1, 0], [0, -4, -2, 1]], power: true, sec: 4,
    rhythms: ['gallop', 'rockB', 'run', 'rockA'], solo: ['run', 'gallop', 'eighths'],
    drums: beat([0, 1, 2, 3, 8, 9, 10, 11], [4, 12], every(4)), bass: 'gallop', dyad: 0.65,
    lead: { type: 'sawtooth', vol: 0.05 }, rhythm: { type: 'sawtooth', vol: 0.02 },
  },
  ballad: {
    name: 'Ballad', bpm: [72, 84], key: [60, 65], scale: [0, 2, 4, 5, 7, 9, 11], harmony: [0, 2, 4, 5, 7, 9, 11],
    progs: [[0, 7, 9, 5], [0, 5, 9, 7], [9, 5, 0, 7]], power: false, sec: 4,
    rhythms: ['quarters', 'sparse', 'push', 'long', 'half'], solo: ['rockA', 'sparse', 'quarters'],
    drums: beat([0, 10], [8], every(2)), bass: 'half', dyad: 0.25,
    lead: { type: 'triangle', vol: 0.12 }, rhythm: { type: 'triangle', vol: 0.03 },
  },
};

// Our own songs, fixed seeds.
export const SONGS = [
  { id: 'gravel', name: 'Neon Gravel', style: 'rock', seed: 1101 },
  { id: 'comet', name: 'Backseat Comet', style: 'punk', seed: 2207 },
  { id: 'riptide', name: 'Riptide Radio', style: 'surf', seed: 3313 },
  { id: 'lantern', name: 'Iron Lantern', style: 'metal', seed: 4421 },
  { id: 'paper', name: 'Paper Moonlight', style: 'ballad', seed: 5531 },
  { id: 'static', name: 'Static Hearts', style: 'rock', seed: 6643 },
  { id: 'salt', name: 'Saltwater Getaway', style: 'surf', seed: 7759 },
  { id: 'cinder', name: 'Cinder Throne', style: 'metal', seed: 8861 },
];

const WORDS1 = ['Velvet', 'Rusty', 'Midnight', 'Copper', 'Lucky', 'Hollow', 'Electric', 'Paper', 'Wild', 'Silver', 'Broken', 'Golden'];
const WORDS2 = ['Highway', 'Lantern', 'Comet', 'Arcade', 'Harbor', 'Engine', 'Thunder', 'Garden', 'Signal', 'Rocket', 'Canyon', 'Parade'];

// A random song: a new seed and style every time, with a made-up name.
export function randomSong(seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0) {
  const r = rng(seed);
  const styles = Object.keys(STYLES);
  const style = styles[Math.floor(r() * styles.length)];
  return { id: 'random', name: `${WORDS1[Math.floor(r() * WORDS1.length)]} ${WORDS2[Math.floor(r() * WORDS2.length)]}`, style, seed, random: true };
}

const pick = (r, a) => a[Math.floor(r() * a.length)];

export function makeSong(def) {
  const st = STYLES[def.style];
  const r = rng(def.seed);
  const bpm = Math.round(st.bpm[0] + r() * (st.bpm[1] - st.bpm[0]));
  const key = Math.round(st.key[0] + r() * (st.key[1] - st.key[0]));
  const step = 60 / bpm / 4;
  const n = st.scale.length;
  const pitchOf = (d) => key + 12 * Math.floor(d / n) + st.scale[((d % n) + n) % n];
  const top = n * 2;   // two octaves of lead range

  // Song form: intro, verse, chorus, verse, chorus, solo, chorus, outro
  const progA = pick(r, st.progs), progB = pick(r, st.progs.filter((p) => p !== progA)) || progA;
  const form = [['intro', 2, progA], ['A', st.sec, progA], ['B', st.sec, progB], ['A', st.sec, progA], ['B', st.sec, progB],
    ['solo', Math.max(4, st.sec - 2), progA], ['B', st.sec, progB], ['end', 2, progA]];

  // One phrase is two bars of lead.
  function phrase(rhythms, chordRoots, startDeg) {
    const notes = [];
    let d = startDeg;
    for (let bar = 0; bar < 2; bar++) {
      const pat = R[pick(r, rhythms)];
      const root = chordRoots[bar];
      for (const [s, len] of pat) {
        if (s === 0 || s === 8) {
          // strong beats land on a note of the chord (root, third or fifth)
          const pc = (x) => (((root + x) % 12) + 12) % 12;
          const chordPcs = [0, st.power ? 7 : st.harmony.includes(pc(4)) ? 4 : 3, 7].map(pc);
          let best = d, bd = 99;
          for (let c = Math.max(0, d - 3); c <= Math.min(top, d + 3); c++) {
            const pc = (((pitchOf(c) - key) % 12) + 12) % 12;
            if (chordPcs.includes(pc) && Math.abs(c - d) < bd) { bd = Math.abs(c - d); best = c; }
          }
          d = best;
        } else {
          const mv = pick(r, [-2, -1, -1, 1, 1, 2, 0, 1, -1, 3, -3]);
          d = Math.max(1, Math.min(top - 1, d + mv));
        }
        notes.push({ s: bar * 16 + s, len, d, dyad: len >= 4 && (s === 0 || s === 8) && r() < st.dyad });
      }
    }
    return notes;
  }

  const drums = [], bass = [], chords = [], lead = [];
  let bar = 0, phraseIx = 0, deg = Math.floor(n * 0.8);
  for (const [part, len, prog] of form) {
    const roots = (b) => prog[b % prog.length];
    // the section's phrases: verses and choruses repeat theirs (the third time a little changed)
    let main = null;
    for (let b = 0; b < len; b++) {
      const t0 = (bar + b) * 16;
      // drums
      for (const [s, kind] of st.drums) drums.push({ t: (t0 + s) * step, kind: part === 'end' && b === 1 && s > 0 ? null : kind });
      if (b === 0) drums.push({ t: t0 * step, kind: 'c' });
      if (b === len - 1 && part !== 'end') for (const s of [12, 13, 14, 15]) drums.push({ t: (t0 + s) * step, kind: 's' });
      // bass and chords
      const root = roots(b);
      const low = key - 24 + root, rc = key - 12 + root;
      const bs = part === 'end' && b === 1 ? [[0, 16, 0]]
        : st.bass === 'eighths' ? every(2).map((s) => [s, 2, 0])
          : st.bass === 'walk' ? [[0, 4, 0], [4, 4, 7], [8, 4, 12], [12, 4, 7]]
            : st.bass === 'gallop' ? [0, 3, 4, 7, 8, 11, 12, 15].map((s) => [s, s % 4 === 3 ? 1 : 2, 0])
              : [[0, 8, 0], [8, 8, 7]];
      for (const [s, l, iv] of bs) bass.push({ t: (t0 + s) * step, dur: l * step, midi: low + iv });
      const third = st.harmony.includes(((root + 4) % 12 + 12) % 12) ? 4 : 3;
      const notes = st.power ? [rc, rc + 7, rc + 12] : [rc, rc + third, rc + 7];
      const hits = part === 'end' && b === 1 ? [[0, 16]] : st.power ? [[0, 6], [6, 2], [8, 6], [14, 2]] : [[0, 8], [8, 8]];
      for (const [s, l] of hits) chords.push({ t: (t0 + s) * step, dur: l * step, midis: notes });
    }
    // lead: phrases of two bars
    if (part !== 'intro') {
      for (let b = 0; b < len; b += 2) {
        let ph;
        if (part === 'end') {
          ph = [{ s: 0, len: 16, d: Math.round(deg / n) * n, dyad: true }];
        } else if (part === 'solo') {
          ph = phrase(st.solo, [roots(b), roots(b + 1)], deg);
        } else {
          if (!main) main = phrase(st.rhythms, [roots(b), roots(b + 1)], deg);
          ph = main;
          if (b / 2 === 2) { ph = [...main.filter((x) => x.s < 16), ...phrase(st.rhythms, [roots(b), roots(b + 1)], main[main.length - 1].d).filter((x) => x.s >= 16)]; }
        }
        const star = phraseIx % 5 === 3;
        for (const x of ph) {
          lead.push({ t: ((bar + b) * 16 + x.s) * step, dur: x.len * step, midi: pitchOf(x.d), deg: x.d, dyad: x.dyad, star, phrase: phraseIx });
        }
        deg = ph[ph.length - 1].d;
        phraseIx++;
      }
    }
    bar += len;
  }
  drums.sort((a, b) => a.t - b.t);
  return { ...def, styleName: st.name, bpm, key, step, bars: bar, length: bar * 16 * step, drums: drums.filter((d) => d.kind), bass, chords, lead, voice: { lead: st.lead, rhythm: st.rhythm } };
}
