// Game manuals: loading them and finding the right section. No DOM here, so the Node tests
// (tools/tests/bots/manual.mjs) can use it too.
//
// Every game ships games/<id>/manual.js:   export const MANUAL = [{ title, body }, ...]
// Plain text, short sections. That one text powers both the Manual viewer (manual.js) and the
// game helper (chat.js): the helper's model only ever sees sections of it, picked here by
// keyword ranking (BM25, as in the owner's browser-local-model-chatbot "documents" feature),
// so the knowledge is never copied anywhere else.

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
  'may might not no yes so than then there here about into over under up down out more most some any all each get got make ' +
  'game play just there way thing things work works use many much need want know tell please').split(' '));
// Words that differ only by an ending count as the same word (flip / flips / flipping).
function stem(w) {
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
  else if (w.length > 3 && w.endsWith('es') && /(sh|ch|x|ss)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  return w;
}
export function terms(text) {
  return (String(text).toLowerCase().normalize('NFKD').match(/[\p{L}\p{N}]+/gu) || [])
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);
}

// ---------------------------------------------------------------- ranking
// BM25 over the sections; a section's title counts three times (a question about "the
// garage" should find the section called Garage first).
export function rankSections(manual, query) {
  const q = [...new Set(terms(query))];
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
    return { i, section, score };
  }).sort((a, b) => b.score - a.score || a.i - b.i);
}

// The viewer's search box: sections that contain every typed word (or its stem), best first.
export function searchManual(manual, query) {
  const words = String(query).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  if (!words.length) return manual.map((section, i) => ({ i, section }));
  const hay = manual.map((s) => `${s.title}\n${s.body}`.toLowerCase());
  const hits = manual.map((section, i) => ({ i, section })).filter(({ i }) => words.every((w) => hay[i].includes(w) || hay[i].includes(stem(w))));
  const rank = new Map(rankSections(manual, query).map((r, n) => [r.i, n]));
  return hits.sort((a, b) => rank.get(a.i) - rank.get(b.i));
}

// The manual text the helper's model gets for a question: the best-matching sections, best
// first, that fit in budget characters (about 3.5 characters a token). With no matching
// words at all, the first sections (the goal and the controls).
export function contextFor(manual, query, budget = 3000) {
  const ranked = rankSections(manual, query);
  const picked = [];
  let used = 0;
  const list = ranked[0]?.score > 0 ? ranked.filter((r) => r.score > 0) : ranked;
  for (const r of list) {
    const text = `## ${r.section.title}\n${r.section.body}`;
    if (used + text.length > budget) { if (picked.length) continue; picked.push({ ...r, text: text.slice(0, budget) }); break; }
    picked.push({ ...r, text });
    used += text.length + 2;
  }
  return { text: picked.map((p) => p.text).join('\n\n'), sections: picked.map((p) => p.i) };
}

// The instructions the model gets, with the manual text after them.
export function systemPrompt(gameTitle, manualText) {
  return `You are the helper inside the game "${gameTitle}". Answer the player's question using ONLY the game manual below. ` +
    'Keep answers short and friendly: one to four sentences, or a short list of steps. ' +
    'If the manual does not cover the question, say that the manual does not cover it and suggest a related topic it does cover. ' +
    'Never make up controls, items or features that are not in the manual.\n\n' +
    `GAME MANUAL (${gameTitle}):\n${manualText}`;
}

// What the helper says without a model (no WebGPU, not downloaded yet, or the model failed):
// the best-matching sections, straight from the manual.
export function manualAnswer(manual, question, max = 2) {
  const ranked = rankSections(manual, question).filter((r) => r.score > 0);
  if (!ranked.length) return { found: false, sections: [], text: 'I couldn\'t find that in the manual. Try other words, or open the Manual to browse every topic.' };
  // A second section only when it matches nearly as well as the first.
  const top = ranked.slice(0, max).filter((r, n) => n === 0 || r.score >= ranked[0].score * 0.6);
  return { found: true, sections: top.map((r) => r.i), text: top.map((r) => `${r.section.title}\n${r.section.body}`).join('\n\n') };
}
