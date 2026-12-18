// Turns a song's lead line into the notes to play: one note per lead note (Easy and Normal
// leave out the fastest ones), on the lane that follows the melody's shape: higher notes to
// the right, lower to the left, phrase by phrase. On Hard, the lead's two-note chords are two
// frets at once.

export const DIFFS = [
  { id: 'easy', name: 'Easy', lanes: 3, minGap: 0.36, chords: false, travel: 1.9, window: 0.1 },
  { id: 'normal', name: 'Normal', lanes: 4, minGap: 0.2, chords: false, travel: 1.5, window: 0.09 },
  { id: 'hard', name: 'Hard', lanes: 4, minGap: 0, chords: true, travel: 1.15, window: 0.08 },
];

export function buildChart(song, diff) {
  const L = diff.lanes;
  // Lanes by phrase: spread the phrase's pitch range over the lanes.
  const byPhrase = new Map();
  for (const n of song.lead) {
    const p = byPhrase.get(n.phrase) || { lo: Infinity, hi: -Infinity };
    p.lo = Math.min(p.lo, n.deg); p.hi = Math.max(p.hi, n.deg);
    byPhrase.set(n.phrase, p);
  }
  const notes = [];
  let lastT = -Infinity, prev = null;
  song.lead.forEach((n, i) => {
    if (n.t - lastT < diff.minGap - 1e-6) return;
    const { lo, hi } = byPhrase.get(n.phrase);
    let lane = hi > lo ? Math.round(((n.deg - lo) / (hi - lo)) * (L - 1)) : Math.floor(L / 2);
    // a new pitch gets a new lane, so the hand moves when the melody does
    if (prev && prev.phrase === n.phrase && n.deg !== prev.deg && lane === prev.lane) {
      const dir = n.deg > prev.deg ? 1 : -1;
      if (lane + dir >= 0 && lane + dir < L) lane += dir;
    }
    let lanes = [lane];
    if (diff.chords && n.dyad) lanes = lane >= L - 1 ? [L - 2, L - 1] : [lane, lane + 1];
    notes.push({ t: n.t, lanes, star: n.star, lead: i, state: 0 });   // state: 0 coming, 1 hit, -1 missed
    prev = { phrase: n.phrase, deg: n.deg, lane };
    lastT = n.t;
  });
  return notes;
}
