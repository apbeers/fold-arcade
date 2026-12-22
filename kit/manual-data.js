// The Guide's text: loading a game's manual and finding the right page. No DOM here, so the Node tests
// (tools/tests/bots/manual.mjs) can use it too.
//
// Every game ships games/<id>/manual.js:   export const MANUAL = [{ title, body }, ...]
// Plain text, short sections, shown and searched by the Guide (manual.js).

const cache = new Map();

// The game's manual as [{ title, body }], or null if the game has none (or it doesn't load).
export function loadManual(id) {
  if (!/^[a-z0-9_-]+$/i.test(id || '')) return Promise.resolve(null);
  if (!cache.has(id)) {
    cache.set(id, import(`../games/${id}/manual.js`)
      .then((m) => normalize(m.MANUAL))
      .catch(() => { cache.delete(id); return null; }));
  }
  return cache.get(id);
}

// Checks the shape and trims it: [{ title, body }] with text in both, or null.
export function normalize(manual) {
  if (!Array.isArray(manual)) return null;
  const out = manual
    .filter((s) => s && typeof s.title === 'string' && typeof s.body === 'string' && s.title.trim() && s.body.trim())
    .map((s) => ({ title: s.title.trim(), body: s.body.trim() }));
  return out.length ? out : null;
}

// ---------------------------------------------------------------- words
const STOP = new Set(('a an the and or but if of to in on at by for with from as is are was were be been it its this that these those ' +
  'i you he she we they me my your our their what which who whom how why when where do does did can could should would will shall ' +
  'may might not no yes so than then there here about into over under up down off out more most some any all each get got make ' +
  'game play just there way thing things work works use many much need want know tell please').split(' '));
// Words that differ only by an ending count as the same word (flip / flips / flipping, save / saving).
function stem(w) {
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
  else if (w.length > 3 && w.endsWith('es') && /(sh|ch|x|ss)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}
export function terms(text) {
  return (String(text).toLowerCase().normalize('NFKD').match(/[\p{L}\p{N}]+/gu) || [])
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);
}

// ---------------------------------------------------------------- ranking
// BM25 over the sections, for the query's words (or `q`, words already stemmed); a section's title counts three
// times, and one named by (half of) the words asked for comes first ("the garage": the section called Garage).
export function rankSections(manual, query, q = [...new Set(terms(query))]) {
  const words = [...new Set(terms(query))];
  const docs = manual.map((s) => [...terms(s.title), ...terms(s.title), ...terms(s.title), ...terms(s.body)]);
  const avg = docs.reduce((a, d) => a + d.length, 0) / Math.max(1, docs.length);
  const df = new Map();
  for (const d of docs) for (const w of new Set(d)) df.set(w, (df.get(w) || 0) + 1);
  const N = docs.length;
  return manual.map((section, i) => {
    const d = docs[i];
    const tf = new Map();
    for (const w of d) tf.set(w, (tf.get(w) || 0) + 1);
    let score = 0;
    for (const w of q) {
      const f = tf.get(w);
      if (!f) continue;
      const idf = Math.log(1 + (N - df.get(w) + 0.5) / (df.get(w) + 0.5));
      score += (idf * f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (d.length / avg)));
    }
    const name = terms(section.title);
    if (name.length && name.length * 2 >= words.length && name.every((w) => words.includes(w))) score *= 2;
    return { i, section, score };
  }).sort((a, b) => b.score - a.score || a.i - b.i);
}

// Other words people use for what the Guide calls something else .
const ALSO = Object.fromEntries(Object.entries({
  multiplayer: ['together'], coop: ['together'], wifi: ['internet', 'connection'], sync: ['cloud'], login: ['sign'], account: ['player', 'sign'],
  password: ['private', 'code'], username: ['name'], volume: ['sound'], mute: ['sound'], gamepad: ['controller'], joystick: ['controller', 'stick'],
  remap: ['swap', 'change'], fps: ['stats'], slow: ['graphics', 'smooth'], lag: ['graphics', 'smooth'], update: ['version'], backup: ['save'], uninstall: ['backup'], quit: ['home'], exit: ['home'],
  internet: ['offline', 'connection'], delete: ['erase', 'remove'],
}).map(([w, also]) => [stem(w), also.map(stem)]));

// The Guide's search box, from a word to a whole question ("how do I play with a friend"): the pages that match,
// best first. Small words don't count, the word being typed matches by its beginning, and a page needs at least
// half of the words the Guide knows. Nothing typed: every page, in order.
export function searchManual(manual, query) {
  const all = manual.map((section, i) => ({ i, section }));
  const typed = String(query).toLowerCase().normalize('NFKD').match(/[\p{L}\p{N}]+/gu) || [];
  if (!typed.length) return all;
  const words = [...new Set(terms(query))];
  if (!words.length) {                                    // only small words ("play", "up"): as they are
    const hay = manual.map((s) => ` ${s.title}\n${s.body}`.toLowerCase());
    return all.filter(({ i }) => typed.every((w) => hay[i].includes(` ${w}`)));
  }
  const docs = manual.map((s) => new Set(terms(`${s.title} ${s.body}`)));
  const vocab = new Set(docs.flatMap((d) => [...d]));
  // each word asked for, as the words of this Guide it stands for
  // (the one still being typed, or one it doesn't have, stands for the words it begins)
  const begins = (w) => (w.length > 2 && (w === words.at(-1) || !vocab.has(w)) ? [...vocab].filter((v) => v !== w && v.startsWith(w)) : []);
  const asked = words.map((w) => [w, ...(ALSO[w] || []), ...begins(w)].filter((v) => vocab.has(v))).filter((vs) => vs.length);
  const hits = docs.map((d) => asked.filter((vs) => vs.some((v) => d.has(v))).length);
  const need = Math.max(1, Math.ceil(asked.length / 2));
  return rankSections(manual, query, [...new Set(asked.flat())]).filter(({ i }) => hits[i] >= need).map(({ i, section }) => ({ i, section }));
}
