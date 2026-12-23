// Ask (kit/ask.js), the part that only thinks about words: which pieces of a game's guide fit a question (BM25, with
// ask-meaning.js's help when it's here), and where the game's little pictures go in a text. No page here,
// so plain Node tests it (kit/tests/ask-guide.mjs).
//
// A guide: [[title, text], ...], paragraphs split by \n. Pieces are its paragraphs, each with its topic's title.

// ---------------------------------------------------------------- words
const STOP = new Set(('a an the and or but if of to in on at by for with from as is are was were be been it its this that these those ' +
  'i you he she we they me my your our their what which who whom how why when where do does did can could should would will shall ' +
  'may might not no yes so than then there here about into over under up down out more most some any all each get got make ' +
  'game play just way thing things work works use many much need want know tell please').split(' '));
// Words that differ only by an ending count as the same word (flip / flips / flipping).
const SAME = { died: 'die', dies: 'die', dying: 'die', dead: 'die', death: 'die' };
function stem(w) {
  if (SAME[w]) return SAME[w];
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
  else if (w.length > 3 && w.endsWith('es') && /(sh|ch|x|ss)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  return w;
}
export function terms(text) {
  return (String(text).toLowerCase().normalize('NFKD').match(/[\p{L}\p{N}]+/gu) || []).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);
}

// ---------------------------------------------------------------- the pieces that fit a question
export const pieces = (guide) => guide.flatMap(([title, body], topic) => String(body).split('\n').filter((t) => t.trim()).map((text) => ({ topic, title, text: text.trim() })));

// means: a player's word → the guide's words for it ({ wheat: 'grain', laggy: 'graphics smooth' }), looked for as well
const widen = (question, means) => { const had = terms(question); return [...new Set([...had, ...Object.entries(means || {}).filter(([w]) => terms(w).every((t) => had.includes(t))).flatMap(([, to]) => terms(to))])]; };
export function rank(list, question, means) {
  const q = widen(question, means);
  // (a title counts twice: a question about the forge finds the topic called Forge first)
  const docs = list.map((p) => { const t = terms(p.title); return [...t, ...t, ...terms(p.text)]; });
  const avg = docs.reduce((a, d) => a + d.length, 0) / Math.max(1, docs.length), df = new Map();
  for (const d of docs) for (const w of new Set(d)) df.set(w, (df.get(w) || 0) + 1);
  return list.map((p, i) => {
    let score = 0;
    for (const w of q) {
      const f = docs[i].reduce((n, x) => n + (x === w), 0);
      if (f) score += (Math.log(1 + (docs.length - df.get(w) + 0.5) / (df.get(w) + 0.5)) * f * 2.2) / (f + 1.2 * (0.6 + 0.4 * docs[i].length / avg));
    }
    return { ...p, i, score };
  }).sort((a, b) => b.score - a.score || a.i - b.i);
}

// The answer: the guide's own words. The pieces that fit best, by topic: [{ topic, title, text: [paragraphs] }], or none.
//   near: how near each piece's meaning is to the question's (ask-meaning.js), when the model is here. Words still count:
//   the model has never heard of a Workbench. (Weighed on 102 questions, 42 of them written to share no word with the
//   guide: the right piece is on the screen for 91 of them, by words alone for 75.)
const WORDS = 0.4, CLOSE = 0.55, FAR = 0.18;
//   skip: titles of topics to leave out, unless the question names them.
// "Is there X?" is answered by paragraphs that name X, or by nothing: the ones nearest in meaning would only mislead.
const IS_THERE = /^\W*(?:(?:does|do|did) (?:the game|this game|this|it|you|we|they|[\p{L}]+) have|(?:is|are) there)\b(.*)/iu;
export function guideAnswer(guide, question, { max = 3, means, near, skip = [] } = {}) {
  const list = pieces(guide), thing = terms(question.match(IS_THERE)?.[1] || '');
  const asked = terms(question), left = new Set(skip.filter((t) => !terms(t).some((w) => asked.includes(w))));
  const named = thing.length && widen(thing.join(' '), means);
  let ranked = rank(list, question, means).filter((p) => !left.has(p.title) && (!named || terms(`${p.title} ${p.text}`).some((w) => named.includes(w))));
  if (!ranked.length) return [];
  if (near?.some((n) => n != null)) {
    const all = ranked.map((p) => near[p.i]).filter((n) => n != null).sort((a, b) => b - a), best = all[0], wide = best - all[all.length >> 1] || 1, most = Math.max(ranked[0].score, 4);
    if (best < FAR && !(ranked[0].score > 0)) return [];                               // (nothing to do with the game)
    ranked = ranked.map((p) => ({ ...p, score: 1 + ((near[p.i] ?? best - wide) - best) / wide + WORDS * p.score / most })).sort((a, b) => b.score - a.score || a.i - b.i);
    ranked = ranked.filter((p) => p.score > ranked[0].score - CLOSE);
  } else ranked = ranked.filter((r) => r.score > 0 && r.score >= ranked[0].score * 0.6);
  const out = [];
  for (const p of ranked.slice(0, max)) {
    const at = out.find((o) => o.topic === p.topic);
    if (at) at.text.push(p.text); else out.push({ topic: p.topic, title: p.title, text: [p.text] });
  }
  return out;
}

// ---------------------------------------------------------------- the pictures in a text
// A text cut where a picture goes: strings, and { thing: id, text } (its picture goes beside its name), { button: 'a', text }
// and { key: 'Space', text } (drawn in place of the words). Each thing once a paragraph.
//   things: [{ id, name, also: ['wool'], exact }]   plurals and small letters count too (exact: only as written, for a
//                                   name that is an everyday word as well)
//   plain:  ['left stick', ...]     words that look like a thing and aren't
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function plurals(name) {
  const last = name.split(' ').pop();
  if (/s$/i.test(last)) return /ies$/i.test(last) ? [name, name.replace(/ies$/, 'y')] : [name];
  if (/[^aeiou]y$/i.test(last)) return [name, name.slice(0, -1) + 'ies'];
  if (/(sh|ch|x|z)$/i.test(last)) return [name, name + 'es'];
  if (/fe?$/i.test(last)) return [name, name + 's', name.replace(/fe?$/, 'ves')];
  return [name, name + 's'];
}
// (a capital on its own is a key or a button; "A" and "I" are words too, so those need more around them)
const BUTTON = '(?:SELECT|START|L / R|ZL|ZR|[BXY])(?![\\w/+])|A(?=[:)])|(?<=[a-z,/] ?)A(?= (?![A-Z])|[,.])';
const KEY = 'W A S D|Ctrl[+][A-Z]|(?:Space|Shift|Ctrl|Enter|Tab|Esc|F\\d{1,2})(?=:| or |, or )|(?<= or )(?:Enter|Esc)|(?:F\\d{1,2}|[C-HJ-WZ])(?![\\w+’\'])';
export function marker({ things = [], plain = [] } = {}) {
  const by = new Map();
  for (const t of things) for (const n of t.exact ? [t.name] : [t.name, ...(t.also || [])].flatMap(plurals)) if (!by.has(n.toLowerCase())) by.set(n.toLowerCase(), t);
  const alt = (list) => list.sort((a, b) => b.length - a.length).map(esc).join('|');
  const words = new RegExp(`(?<![\\p{L}\\p{N}])(?:(?<plain>${alt([...plain]) || '(?!)'})|(?<thing>${alt([...by.keys()]) || '(?!)'}))(?![\\p{L}\\p{N}])`, 'giu');
  const signs = new RegExp(`(?<![\\p{L}\\p{N}'’])(?:(?<button>${BUTTON})|(?<key>${KEY}))`, 'gu');
  return (paragraph) => {
    const found = [];
    for (const m of paragraph.matchAll(signs)) found.push({ at: m.index, text: m[0], ...(m.groups.key ? { key: m[0] } : { button: m[0] === 'L / R' ? 'lr' : m[0].toLowerCase() }) });
    const seen = new Set();
    for (const m of paragraph.matchAll(words)) {
      const t = m.groups.thing && by.get(m[0].toLowerCase());
      if (!t || seen.has(t.id) || (t.exact && m[0] !== t.name)) continue;
      seen.add(t.id); found.push({ at: m.index, text: m[0], thing: t.id });
    }
    found.sort((a, b) => a.at - b.at || b.text.length - a.text.length);
    const out = [];
    let at = 0;
    for (const { at: i, ...f } of found) {
      if (i < at) continue;
      if (i > at) out.push(paragraph.slice(at, i));
      out.push(f); at = i + f.text.length;
    }
    if (at < paragraph.length) out.push(paragraph.slice(at));
    return out;
  };
}
