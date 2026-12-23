// Ask's small model (kit/ask-meaning.js has the file formats).
//
//   node tools/ask.mjs guides          after a change to a guide (games/<id>/guide.js, GUIDE): works out the numbers of the
//                                      paragraphs that are new, about a second each, into guide.vec beside it
//   node tools/ask.mjs pack <folder>   makes kit/vendor/minilm/v1.bin again from the published model.safetensors and vocab.txt
//                                      (huggingface.co/sentence-transformers/all-MiniLM-L6-v2). Its words are kept in 4 bits
//                                      and only the English ones, the rest in 8: as good at finding, 17 MB for 91
import { existsSync, globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DIM, keyOf, openModel, textOf } from '../kit/ask-meaning.js';
import { pieces } from '../kit/ask-guide.js';

const ROOT = join(import.meta.dirname, '..'), BIN = join(ROOT, 'kit/vendor/minilm/v1.bin');
const bufferOf = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
function file(head, data) {
  let h = Buffer.from(JSON.stringify(head));
  h = Buffer.concat([h, Buffer.alloc((4 - (h.length % 4)) % 4, 32)]);
  const len = Buffer.alloc(4);
  len.writeUInt32LE(h.length);
  return Buffer.concat([len, h, ...data]);
}

async function guides() {
  let model = null;
  for (const f of globSync(['games/*/guide.js', 'kit/tests/games/*/guide.js'], { cwd: ROOT })) {
    const out = join(ROOT, f.replace(/js$/, 'vec')), had = new Map(), list = pieces((await import(pathToFileURL(join(ROOT, f)))).GUIDE);
    if (existsSync(out)) { const b = readFileSync(out), n = b.readUInt32LE(0); JSON.parse(b.subarray(4, 4 + n)).forEach((k, i) => had.set(k, b.subarray(4 + n + i * DIM, 4 + n + (i + 1) * DIM))); }
    const fresh = list.filter((p) => !had.has(keyOf(p)));
    if (fresh.length) model ||= openModel(bufferOf(readFileSync(BIN)));
    for (const p of fresh) {
      const e = model.embed(textOf(p)), top = Math.max(...e.map(Math.abs));
      had.set(keyOf(p), Buffer.from(Int8Array.from(e, (x) => Math.round(x / top * 127)).buffer));
    }
    writeFileSync(out, file(list.map(keyOf), list.map((p) => had.get(keyOf(p)))));
    console.log(`${f}: ${list.length} paragraphs, ${fresh.length} new`);
  }
}

function pack(dir) {
  const raw = readFileSync(`${dir}/model.safetensors`), n = Number(raw.readBigUInt64LE(0)), head = JSON.parse(raw.subarray(8, 8 + n));
  const get = (name) => { const { data_offsets: [a, b], shape } = head[name] || head[`bert.${name}`]; return { f: new Float32Array(raw.buffer.slice(raw.byteOffset + 8 + n + a, raw.byteOffset + 8 + n + b)), shape }; };
  const all = readFileSync(`${dir}/vocab.txt`, 'utf8').split('\n'), keep = all.map((w, i) => [w, i]).filter(([w]) => /^((##)?[a-z0-9]+|[!-~]|\[(CLS|SEP|UNK)\])$/.test(w));
  const parts = [], data = []; let at = 0;
  const put = (name, rows, cols, bits, ...bufs) => { parts.push([name, rows, cols, bits, at]); for (const b of bufs) { data.push(Buffer.from(b.buffer, b.byteOffset, b.byteLength)); at += b.byteLength; } };
  const plain = (name, from, rows) => { const { f, shape } = get(from), c = shape.at(-1), r = rows || (shape.length > 1 ? shape[0] : 1); put(name, r, c, 32, f.subarray(0, r * c)); };
  const small = (name, f, rows, cols, bits) => {
    const top = 2 ** (bits - 1) - 1, scale = new Float32Array(rows), v = new Int8Array(rows * cols);
    for (let r = 0; r < rows; r++) {
      const row = f.subarray(r * cols, (r + 1) * cols), m = row.reduce((a, x) => Math.max(a, Math.abs(x)), 1e-9);
      let best = Infinity;
      for (const k of bits === 8 ? [1] : [1, 0.9, 0.8, 0.7, 0.6, 0.5]) { const s = m * k / top; let e = 0; for (const x of row) e += (x - s * Math.max(-top, Math.min(top, Math.round(x / s)))) ** 2; if (e < best) { best = e; scale[r] = s; } }
      for (let c = 0; c < cols; c++) v[r * cols + c] = Math.max(-top, Math.min(top, Math.round(row[c] / scale[r])));
    }
    if (bits === 8) put(name, rows, cols, 8, scale, v);
    else { const p = new Uint8Array(v.length / 2); for (let i = 0; i < p.length; i++) p[i] = (v[2 * i] & 15) | ((v[2 * i + 1] & 15) << 4); put(name, rows, cols, 4, scale, p); }
  };
  const E = get('embeddings.word_embeddings.weight').f, D = 384, w = new Float32Array(keep.length * D);
  keep.forEach(([, i], r) => w.set(E.subarray(i * D, (i + 1) * D), r * D));
  small('words', w, keep.length, D, 4); plain('places', 'embeddings.position_embeddings.weight', 256); plain('kind', 'embeddings.token_type_embeddings.weight', 1);
  plain('n.weight', 'embeddings.LayerNorm.weight'); plain('n.bias', 'embeddings.LayerNorm.bias');
  for (let l = 0; l < 6; l++) { const L = `encoder.layer.${l}.`;
    for (const [to, from] of Object.entries({ q: 'attention.self.query', k: 'attention.self.key', v: 'attention.self.value', o: 'attention.output.dense', up: 'intermediate.dense', down: 'output.dense' })) { const { f, shape } = get(`${L}${from}.weight`); small(`${l}.${to}.weight`, f, shape[0], shape[1], 8); plain(`${l}.${to}.bias`, `${L}${from}.bias`); }
    for (const [to, from] of Object.entries({ n1: 'attention.output.LayerNorm', n2: 'output.LayerNorm' })) for (const k of ['weight', 'bias']) plain(`${l}.${to}.${k}`, `${L}${from}.${k}`); }
  return file({ parts, words: keep.map(([x]) => x) }, data);
}

const [what, dir] = process.argv.slice(2);
if (what === 'guides') await guides();
else if (what === 'pack' && dir) { mkdirSync(join(BIN, '..'), { recursive: true }); writeFileSync(BIN, pack(dir)); console.log('packed: every guide.vec has to be made anew if the numbers changed'); }
else { console.log('node tools/ask.mjs guides | pack <folder>'); process.exitCode = 1; }
