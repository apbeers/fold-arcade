// Ask, the part that knows what words mean: a text becomes 384 numbers, and texts that mean the same have numbers that
// point the same way ("the plants got squashed" and "falling onto tilled soil tramples it"). It only finds the right
// part of the guide; it can't write, so it can't make anything up. The words' part is ask-guide.js.
//
// Model: all-MiniLM-L6-v2 (sentence-transformers, Apache-2.0), packed into one file by tools/ask.mjs, which also works
// out a guide's numbers ahead of time (its games/<id>/guide.vec): only the question is left to do on a phone, in plain
// JavaScript. No page here: Node runs it as it is (kit/tests/ask-meaning.mjs).
//
//   openModel(ArrayBuffer) → { embed(text) → Float32Array(384), length 1 }
//   openVectors(ArrayBuffer, guide) → near(numbers) → for each piece of the guide, how near it is: 1 the same, 0 nothing to do
//                                     with it; null: no numbers for it (its text changed: node tools/ask.mjs guides)
//
// The file: the header's length (uint32), the header (JSON: parts, words), then the numbers. A part is [name, rows, cols,
// bits, at]: a scale for every row (float32), then its numbers in 8 or 4 bits; 32: plain float32. A guide's: the header is
// the keys of its pieces, then 384 numbers of 8 bits for each.

import { pieces } from './ask-guide.js';

export const DIM = 384;
const HEADS = 12, LAYERS = 6, EACH = DIM / HEADS, MOST = 256;          // (what the model was made for)

const header = (buffer) => { const n = new DataView(buffer).getUint32(0, true); return [JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n))), 4 + n]; };

export function openModel(buffer) {
  const [head, from] = header(buffer);
  const ids = new Map(head.words.map((w, i) => [w, i])), W = {};
  for (const [name, rows, cols, bits, at] of head.parts) {
    if (bits === 32) { W[name] = new Float32Array(buffer.slice(from + at, from + at + rows * cols * 4)); continue; }
    const scale = new Float32Array(buffer.slice(from + at, from + at + rows * 4)), start = from + at + rows * 4;
    W[name] = { v: new Int8Array(buffer, start, rows * cols * bits / 8), scale, rows, cols };
  }

  // ---------------------------------------------------------------- words to their numbers (WordPiece)
  function tokens(text) {
    const out = [ids.get('[CLS]')];
    for (const w of String(text).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) || []) {
      const cut = [];
      for (let s = 0, e; s < w.length; s = e) {
        for (e = w.length; e > s && !ids.has((s ? '##' : '') + w.slice(s, e)); e--);
        if (e === s) { cut.length = 0; cut.push(ids.get('[UNK]')); break; }
        cut.push(ids.get((s ? '##' : '') + w.slice(s, e)));
      }
      out.push(...cut);
    }
    return [...out.slice(0, MOST - 1), ids.get('[SEP]')];
  }

  // ---------------------------------------------------------------- the network (BERT)
  // x: T rows; every row times the matrix, plus the bias
  function times(x, T, name) {
    const { v, scale, rows, cols } = W[`${name}.weight`], b = W[`${name}.bias`], out = new Float32Array(T * rows);
    for (let t = 0; t < T; t++) for (let r = 0; r < rows; r++) {
      let a0 = 0, a1 = 0, a2 = 0, a3 = 0;
      for (let c = 0, i = t * cols, j = r * cols; c < cols; c += 4, i += 4, j += 4) { a0 += x[i] * v[j]; a1 += x[i + 1] * v[j + 1]; a2 += x[i + 2] * v[j + 2]; a3 += x[i + 3] * v[j + 3]; }
      out[t * rows + r] = (a0 + a1 + a2 + a3) * scale[r] + b[r];
    }
    return out;
  }
  function norm(x, T, name) {
    const g = W[`${name}.weight`], b = W[`${name}.bias`];
    for (let t = 0; t < T; t++) {
      const at = t * DIM;
      let mean = 0, va = 0;
      for (let d = 0; d < DIM; d++) mean += x[at + d];
      mean /= DIM;
      for (let d = 0; d < DIM; d++) va += (x[at + d] - mean) ** 2;
      const s = 1 / Math.sqrt(va / DIM + 1e-12);
      for (let d = 0; d < DIM; d++) x[at + d] = (x[at + d] - mean) * s * g[d] + b[d];
    }
    return x;
  }
  const gelu = (x) => {            // (x times how much of a bell curve lies below it)
    const z = Math.abs(x) / Math.SQRT2, t = 1 / (1 + 0.3275911 * z);
    const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
    return x * 0.5 * (1 + (x < 0 ? -erf : erf));
  };
  function attend(x, T, at) {
    const q = times(x, T, `${at}.q`), k = times(x, T, `${at}.k`), v = times(x, T, `${at}.v`), out = new Float32Array(T * DIM), w = new Float32Array(T);
    for (let h = 0; h < HEADS; h++) for (let t = 0; t < T; t++) {
      let most = -Infinity, sum = 0;
      for (let u = 0; u < T; u++) {
        let s = 0;
        for (let d = 0, i = t * DIM + h * EACH, j = u * DIM + h * EACH; d < EACH; d++) s += q[i + d] * k[j + d];
        w[u] = s / Math.sqrt(EACH); most = Math.max(most, w[u]);
      }
      for (let u = 0; u < T; u++) sum += (w[u] = Math.exp(w[u] - most));
      for (let u = 0; u < T; u++) for (let d = 0, f = w[u] / sum, i = t * DIM + h * EACH, j = u * DIM + h * EACH; d < EACH; d++) out[i + d] += f * v[j + d];
    }
    return times(out, T, `${at}.o`);
  }
  function embed(text) {
    const id = tokens(text), T = id.length, words = W.words, places = W.places, kind = W.kind;
    let x = new Float32Array(T * DIM);
    for (let t = 0; t < T; t++) for (let d = 0; d < DIM; d++) {
      const two = words.v[(id[t] * DIM + d) >> 1], v = d & 1 ? two >> 4 : (two << 28) >> 28;        // (4 bits: two in a byte)
      x[t * DIM + d] = v * words.scale[id[t]] + places[t * DIM + d] + kind[d];
    }
    norm(x, T, 'n');
    for (let l = 0; l < LAYERS; l++) {
      const a = attend(x, T, l);
      for (let i = 0; i < x.length; i++) x[i] += a[i];
      norm(x, T, `${l}.n1`);
      const up = times(x, T, `${l}.up`);
      for (let i = 0; i < up.length; i++) up[i] = gelu(up[i]);
      const down = times(up, T, `${l}.down`);
      for (let i = 0; i < x.length; i++) x[i] += down[i];
      norm(x, T, `${l}.n2`);
    }
    const out = new Float32Array(DIM);          // the middle of all its words, made length 1
    for (let i = 0; i < x.length; i++) out[i % DIM] += x[i];
    const len = Math.hypot(...out) || 1;
    return out.map((n) => n / len);
  }
  return { embed, tokens };
}

// ---------------------------------------------------------------- a guide's numbers
export const textOf = (piece) => `${piece.title}: ${piece.text}`;
export function keyOf(piece) {          // (FNV-1a: which text the numbers are of)
  let n = 0x811c9dc5;
  for (const c of textOf(piece)) n = Math.imul(n ^ c.codePointAt(0), 0x01000193);
  return (n >>> 0).toString(36);
}
export function openVectors(buffer, guide) {
  const [keys, from] = header(buffer), at = new Map(keys.map((k, i) => [k, i])), all = new Int8Array(buffer, from);
  const rows = pieces(guide).map((p) => { const i = at.get(keyOf(p)); return i === undefined ? null : all.subarray(i * DIM, (i + 1) * DIM); });
  return (e) => rows.map((v) => { if (!v) return null; let s = 0, l = 0; for (let d = 0; d < DIM; d++) { s += e[d] * v[d]; l += v[d] * v[d]; } return s / Math.sqrt(l || 1); });
}
