// The game helper's language model: downloading it in the background, and running it.
//
// The helper (chat.js) answers questions about a game from its manual (manual-data.js). With
// this model it writes the answer in its own words; without it (no WebGPU on the phone, not
// downloaded yet, turned off) it shows the matching manual sections instead, so it always
// works offline.
//
// Engine: WebLLM 0.2.89 (Apache-2.0, kit/vendor/web-llm/, copied from the owner's
// browser-local-model-chatbot), running in a worker (helper-worker.js) on the GPU through WebGPU.
//
// Model: Qwen2.5-1.5B-Instruct, 4-bit (q4f16_1), the mlc-ai build on Hugging Face: about 0.9 GB to
// download and about 1.6 GB of GPU memory with a 4k context. One model does both jobs: answering
// questions from a manual (chat.js) and writing structured JSON for games (generate(): Cragmoor's
// world maker writes world recipes and stories with it). Why this one: the 0.5B it replaces sticks to
// a manual well but writes thin, repetitive worlds and loses track of a story's people and places;
// the 1.5B writes varied, coherent ones, decodes at roughly 10-20 words a second on phones from the
// last three years, and still fits the ~2 GB of GPU memory iPhone Safari allows. Phones without
// 16-bit float shaders get the f32 build of the same model (about 1.9 GB of GPU memory).
//
// Phones that had the old 0.5B keep using it for Ask while the 1.5B downloads in the background;
// once the 1.5B is whole, the 0.5B's files are deleted to free the space. A phone whose GPU can't
// hold the 1.5B (it fails to load for lack of memory) falls back to the 0.5B for Ask, for good
// (until the helper is deleted in Settings), and generate() says it's unavailable there, with why.
//
// Download: the files go straight into WebLLM's own Cache Storage ("webllm/model", "webllm/config",
// "webllm/wasm", keyed by URL, exactly as WebLLM stores them), one file at a time, so a
// download that stops (app closed, offline) carries on from the last whole file next time.
// They are cross-origin and never pass through the arcade's service worker (sw.js).
// Nothing here ever blocks the app: every step is in the background and fails quietly.
//
// Tests replace the engine: window.__FA_HELPER_ENGINE__ = { chat, generate? } (see chat.js),
// or setEngineFactory(fn).

import { makeStore } from './storage.js';

const HF = 'https://huggingface.co/mlc-ai/';
const LIBS = 'https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/';
// bytes: the whole download, an estimate until the model's tensor-cache.json lists the real shards
// (WebLLM 0.2.89's prebuilt list has these four, with the same libraries and memory needs).
export const MODELS = {
  f16: { id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', lib: LIBS + 'Qwen2-1.5B-Instruct-q4f16_1_cs1k-webgpu.wasm', bytes: 930000000, vramMB: 1630, f16: true, label: 'Qwen2.5 1.5B', big: true },
  f32: { id: 'Qwen2.5-1.5B-Instruct-q4f32_1-MLC', lib: LIBS + 'Qwen2-1.5B-Instruct-q4f32_1_cs1k-webgpu.wasm', bytes: 1040000000, vramMB: 1889, f16: false, label: 'Qwen2.5 1.5B', big: true },
};
// The model before: kept for Ask while the 1.5B downloads, and the fallback for phones that can't hold it.
export const SMALL_MODELS = {
  f16: { id: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC', lib: LIBS + 'Qwen2-0.5B-Instruct-q4f16_1_cs1k-webgpu.wasm', bytes: 290875248, vramMB: 945, f16: true, label: 'Qwen2.5 0.5B', big: false },
  f32: { id: 'Qwen2.5-0.5B-Instruct-q4f32_1-MLC', lib: LIBS + 'Qwen2-0.5B-Instruct-q4f32_1_cs1k-webgpu.wasm', bytes: 335000000, vramMB: 1060, f16: false, label: 'Qwen2.5 0.5B', big: false },
};
const ALL_MODELS = [...Object.values(MODELS), ...Object.values(SMALL_MODELS)];
export const MODEL_LABEL = 'Qwen2.5 1.5B';
export const CONTEXT_TOKENS = 4096;
const modelUrl = (m) => `${HF}${m.id}/resolve/main/`;

const store = makeStore('helper');     // fold-arcade.helper.*: { off, done, model, fallback }
// state: the model being downloaded or used; usable: a model Ask can use right now (the 1.5B, or the
// 0.5B from before while the 1.5B downloads); fallback: why this phone uses the 0.5B ('' if it doesn't)
let status = { state: 'checking', progress: 0, bytes: 0, total: MODELS.f16.bytes, error: '', model: MODEL_LABEL, usable: false, fallback: store.get('fallback', '') || '' };
const listeners = new Set();
function setStatus(s) {
  status = { ...status, ...s };
  for (const fn of listeners) { try { fn(status); } catch { /* a closed panel */ } }
}
export const helperStatus = () => status;
export function onHelperStatus(fn) { listeners.add(fn); fn(status); return () => listeners.delete(fn); }

export const helperDownloadEnabled = () => !store.get('off', false);
export function setHelperDownloadEnabled(on) {
  store.set('off', !on);
  if (on) startHelperDownload();
  else { stopHelperDownload(); refreshStatus(); }
}

// ---------------------------------------------------------------- the device
let gpuInfo = null;
// { ok, f16, reason }: can this phone run the model at all?
export function checkDevice() {
  gpuInfo ||= (async () => {
    if (typeof navigator === 'undefined' || !navigator.gpu) return { ok: false, reason: 'This browser has no WebGPU.' };
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) return { ok: false, reason: 'No GPU is available to the browser.' };
      const maxBuf = adapter.limits?.maxStorageBufferBindingSize || 0;
      if (maxBuf && maxBuf < 128 * 1048576) return { ok: false, reason: 'The GPU is too small for the helper.' };
      return { ok: true, f16: adapter.features?.has('shader-f16') || false };
    } catch (e) {
      return { ok: false, reason: 'WebGPU did not start.' };
    }
  })();
  return gpuInfo;
}
// The model this phone downloads and uses: the 1.5B, or the 0.5B on a phone whose GPU couldn't hold it.
async function pickModel() {
  const d = await checkDevice();
  const set = store.get('fallback', '') ? SMALL_MODELS : MODELS;
  return d.f16 ? set.f16 : set.f32;
}
// The 0.5B this phone may have from before (Ask uses it while the 1.5B downloads).
const smallModel = async () => ((await checkDevice()).f16 ? SMALL_MODELS.f16 : SMALL_MODELS.f32);

// ---------------------------------------------------------------- what is stored
const hasCaches = () => typeof caches !== 'undefined';
async function cached(scope, url) {
  try { return !!(await (await caches.open(scope)).match(url)); } catch { return false; }
}
async function cachedJSON(scope, url) {
  try { const r = await (await caches.open(scope)).match(url); return r ? await r.json() : null; } catch { return null; }
}
// Every file the model needs: [{ scope, url, bytes }] (shards known once tensor-cache.json is in).
async function fileList(m) {
  const base = modelUrl(m);
  const files = [{ scope: 'webllm/config', url: base + 'mlc-chat-config.json', bytes: 2000 }, { scope: 'webllm/model', url: base + 'tensor-cache.json', bytes: 60000 }];
  const config = await cachedJSON('webllm/config', base + 'mlc-chat-config.json');
  const tok = config?.tokenizer_files || ['tokenizer.json'];
  files.push({ scope: 'webllm/model', url: base + (tok.includes('tokenizer.json') ? 'tokenizer.json' : 'tokenizer.model'), bytes: 7000000 });
  files.push({ scope: 'webllm/wasm', url: m.lib, bytes: 6200000 });
  const tensors = await cachedJSON('webllm/model', base + 'tensor-cache.json');
  if (tensors?.records) for (const r of tensors.records) files.push({ scope: 'webllm/model', url: new URL(r.dataPath, base).href, bytes: r.nbytes || 0 });
  return { files, complete: !!tensors?.records };
}

// How much of a model (the one this phone uses, unless given) is on the phone: { bytes, total, done }.
export async function storedModel(m = null) {
  m ||= await pickModel();
  if (!hasCaches()) return { bytes: 0, total: m.bytes, done: false };
  const { files, complete } = await fileList(m);
  let bytes = 0, all = complete;
  for (const f of files) { if (await cached(f.scope, f.url)) bytes += f.bytes; else all = false; }
  const total = complete ? files.reduce((a, f) => a + f.bytes, 0) : m.bytes;
  return { bytes, total, done: all };
}
// Removes these models' files from the phone.
async function deleteFiles(models) {
  for (const m of models) {
    const base = modelUrl(m);
    for (const scope of ['webllm/model', 'webllm/config', 'webllm/wasm']) {
      try {
        const c = await caches.open(scope);
        for (const req of await c.keys()) if (req.url.startsWith(base) || req.url === m.lib) await c.delete(req);
      } catch { /* nothing stored */ }
    }
  }
}

let refreshing = null;
export function refreshStatus() {
  refreshing ||= (async () => {
    const d = await checkDevice();
    if (!d.ok) { setStatus({ state: 'unavailable', error: d.reason, usable: false }); return; }
    const m = await pickModel();
    const s = await storedModel(m);
    const usable = s.done || (m.big && (await storedModel(await smallModel())).done);
    store.set('done', s.done);
    const fallback = store.get('fallback', '') || '';
    if (downloading) { setStatus({ usable, fallback, model: m.label }); return; }
    setStatus({ state: s.done ? 'ready' : !helperDownloadEnabled() ? 'off' : s.bytes ? 'paused' : 'none', bytes: s.bytes, total: s.total, progress: s.total ? s.bytes / s.total : 0, usable, fallback, model: m.label });
  })().finally(() => { refreshing = null; });
  return refreshing;
}

// ---------------------------------------------------------------- background download
let downloading = null;
let abort = null;

// Starts (or carries on with) the model download, once, in the background. Safe to call on
// every launch: it does nothing when the model is already here, the switch is off, the phone
// can't run it, or a download is already going. When the 1.5B is whole, the 0.5B from before goes.
export function startHelperDownload() {
  if (downloading || typeof window === 'undefined') return downloading;
  if (!helperDownloadEnabled()) { refreshStatus(); return null; }
  downloading = (async () => {
    const d = await checkDevice();
    if (!d.ok) { setStatus({ state: 'unavailable', error: d.reason }); return; }
    if (!hasCaches()) { setStatus({ state: 'unavailable', error: 'This browser cannot store the helper.' }); return; }
    const m = await pickModel();
    store.set('model', m.id);
    abort = new AbortController();
    try {
      // The helper's own code, so the arcade's service worker has it for offline use.
      for (const f of ['./chat.js', './helper-worker.js', './vendor/web-llm/index.js']) {
        const url = new URL(f, import.meta.url).href;
        if (!(await caches.match(url).catch(() => null))) await fetch(url).catch(() => {});
      }
      const usable = m.big && (await storedModel(await smallModel())).done;
      let { files } = await fileList(m);
      // Small files first: after them the shard list (tensor-cache.json) is known.
      for (let pass = 0; pass < 2; pass++) {
        const have = [];
        for (const f of files) have.push(await cached(f.scope, f.url));
        let done = files.reduce((a, f, i) => a + (have[i] ? f.bytes : 0), 0);
        const total = pass ? files.reduce((a, f) => a + f.bytes, 0) : m.bytes;
        setStatus({ state: 'downloading', bytes: done, total, progress: done / total, error: '', model: m.label, usable });
        for (let i = 0; i < files.length; i++) {
          if (have[i]) continue;
          if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('offline');
          await fetchInto(files[i], abort.signal, (n) => setStatus({ bytes: done + n, progress: Math.min(1, (done + n) / total) }));
          done += files[i].bytes;
        }
        if (pass === 0) files = (await fileList(m)).files;
      }
      store.set('done', true);
      // the 0.5B from before isn't needed any more: free its space
      if (m.big) await deleteFiles(Object.values(SMALL_MODELS));
      setStatus({ state: 'ready', progress: 1, usable: true });
    } catch (e) {
      const offline = e?.message === 'offline' || (typeof navigator !== 'undefined' && navigator.onLine === false);
      if (e?.name === 'AbortError') { downloading = null; await refreshStatus(); }
      else setStatus({ state: 'paused', error: offline ? 'Waiting for a connection.' : `Download stopped (${e?.message || e}). It carries on next time.` });
    } finally {
      downloading = null; abort = null;
    }
  })();
  return downloading;
}

export function stopHelperDownload() { abort?.abort(); }

// One file into WebLLM's cache, counting bytes as they arrive.
async function fetchInto(f, signal, onBytes) {
  const res = await fetch(f.url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  let body = res;
  if (res.body && onBytes) {
    const reader = res.body.getReader(), parts = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); n += value.length; onBytes(n);
    }
    body = new Response(new Blob(parts), { headers: res.headers });
  }
  await (await caches.open(f.scope)).put(f.url, body);
}

// Removes the model from the phone (the switch stays as it is). A phone that had fallen back to the
// 0.5B tries the 1.5B again next time.
export async function deleteHelper() {
  stopHelperDownload();
  await unloadEngine();
  await deleteFiles(ALL_MODELS);
  store.set('done', false);
  store.remove('model');
  store.remove('fallback');
  setStatus({ fallback: '', usable: false });
  await refreshStatus();
}

// ---------------------------------------------------------------- running it
// An engine is { chat(messages, { signal, onToken, maxTokens, temperature }) -> Promise<text>,
// generate?(messages, { schema, maxTokens, temperature, signal, onToken }) -> Promise<text>, stop(), unload() }.
let factory = null;
let engine = null;
let engineModel = null;
export function setEngineFactory(fn) { factory = fn; engine = null; engineModel = null; }

// A load that failed because the GPU hasn't the memory for the model.
const TOO_BIG = /memory|OOM|allocat|exceed|too large|vram|device (was )?lost|maxBufferSize|maxStorageBuffer/i;
async function fallBack(e) {
  const reason = 'This phone’s graphics chip hasn’t the memory for the bigger helper';
  console.warn('helper: the 1.5B did not fit, using the 0.5B', e);
  store.set('fallback', reason);
  store.set('done', false);
  await deleteFiles(Object.values(MODELS));
  setStatus({ fallback: reason });
  await refreshStatus();
  startHelperDownload();      // the 0.5B (nothing to fetch if it's still here)
}

// The engine, loaded onto the GPU (seconds the first time), or null if there's no model. Ask takes any
// model there is (the 0.5B while the 1.5B downloads); big: only the 1.5B will do (generate()).
export async function getEngine(onProgress, { big = false } = {}) {
  if (factory) return (engine ||= await factory(onProgress));
  const d = await checkDevice();
  if (!d.ok) return null;
  const m = await pickModel();
  let want = (await storedModel(m)).done ? m : null;
  if (!want && !big && m.big) { const sm = await smallModel(); if ((await storedModel(sm)).done) want = sm; }
  if (!want || (big && !want.big)) return null;
  if (engine && engineModel === want.id) return await engine;
  if (engine) await unloadEngine();
  engineModel = want.id;
  try {
    engine = createWebLLM(want, onProgress);
    return (engine = await engine);
  } catch (e) {
    engine = null; engineModel = null;
    if (want.big && TOO_BIG.test(`${e?.name} ${e?.message}`)) { await fallBack(e); if (!big) return getEngine(onProgress); }
    throw e;
  }
}
export async function unloadEngine() {
  const e = await Promise.resolve(engine).catch(() => null);
  engine = null; engineModel = null;
  try { await e?.unload?.(); } catch { /* already gone */ }
}

async function createWebLLM(m, onProgress) {
  const lib = await import('./vendor/web-llm/index.js');
  const worker = new Worker(new URL('./helper-worker.js', import.meta.url), { type: 'module' });
  const appConfig = {
    model_list: [{
      model: `${HF}${m.id}`, model_id: m.id, model_lib: m.lib, low_resource_required: true, vram_required_MB: m.vramMB,
      overrides: { context_window_size: CONTEXT_TOKENS }, required_features: m.f16 ? ['shader-f16'] : [],
    }],
    cacheBackend: 'cache',
  };
  let eng;
  try {
    eng = await lib.CreateWebWorkerMLCEngine(worker, m.id, { appConfig, initProgressCallback: (r) => onProgress?.(r.progress || 0, r.text || '') });
  } catch (e) { worker.terminate(); throw e; }
  const stop = () => { try { eng.interruptGenerate(); } catch { /* done */ } };
  // One streamed request: the text so far goes to onToken; a signal's abort stops it.
  async function run(messages, { signal, onToken, maxTokens = 320, temperature = 0.2, format = null }) {
    const stream = await eng.chat.completions.create({ messages, stream: true, temperature, top_p: 0.9, max_tokens: maxTokens, ...(format ? { response_format: format } : {}) });
    let text = '';
    signal?.addEventListener('abort', stop);
    try {
      for await (const c of stream) {
        const t = c.choices?.[0]?.delta?.content || '';
        if (t) { text += t; onToken?.(t, text); }
        if (signal?.aborted) break;
      }
    } finally { signal?.removeEventListener('abort', stop); }
    return text;
  }
  return {
    model: m,
    chat: (messages, opts = {}) => run(messages, opts),
    // JSON held to a JSON Schema as it's written (WebLLM's xgrammar). A schema the grammar compiler
    // can't take falls back to plain JSON (the caller repairs what it gets).
    async generate(messages, { schema = null, maxTokens = 800, temperature = 0.7, signal, onToken } = {}) {
      const opts = { signal, onToken, maxTokens, temperature };
      if (!schema) return run(messages, { ...opts, format: { type: 'json_object' } });
      try {
        return await run(messages, { ...opts, format: { type: 'json_object', schema: typeof schema === 'string' ? schema : JSON.stringify(schema) } });
      } catch (e) {
        if (signal?.aborted || !/grammar|schema/i.test(`${e?.name} ${e?.message}`)) throw e;
        console.warn('helper: the schema could not be compiled, writing plain JSON', e);
        return run(messages, { ...opts, format: { type: 'json_object' } });
      }
    },
    stop,
    async unload() { try { await eng.unload(); } catch { /* gone */ } worker.terminate(); },
  };
}

// ---------------------------------------------------------------- structured generation, for games (k.helper)
// What generate() can do now: { state: 'ready' | 'downloading' | 'unavailable' | 'checking', progress, reason, model }.
// Only the 1.5B writes for games: while it downloads it's 'downloading' (even if Ask uses the 0.5B from
// before), and a phone that fell back to the 0.5B is 'unavailable', with why.
export function generateStatus(s = status) {
  if (globalThis.__FA_HELPER_ENGINE__ || factory) return { state: 'ready', progress: 1, reason: '', model: MODEL_LABEL };
  const pct = s.progress || 0;
  if (s.fallback) return { state: 'unavailable', progress: 0, reason: `${s.fallback}.`, model: s.model };
  switch (s.state) {
    case 'ready': return { state: 'ready', progress: 1, reason: '', model: s.model };
    case 'downloading': return { state: 'downloading', progress: pct, reason: `The helper is downloading (${Math.floor(pct * 100)}%).`, model: s.model };
    case 'paused': return { state: 'downloading', progress: pct, reason: s.error || `The helper’s download is paused at ${Math.floor(pct * 100)}%.`, model: s.model };
    case 'none': return { state: 'downloading', progress: 0, reason: 'The helper hasn’t downloaded yet: it starts from the arcade’s home screen.', model: s.model };
    case 'off': return { state: 'unavailable', progress: 0, reason: 'The helper’s download is off (Settings → Game helper).', model: s.model };
    case 'unavailable': return { state: 'unavailable', progress: 0, reason: s.error || 'This phone can’t run the helper.', model: s.model };
    default: return { state: 'checking', progress: 0, reason: 'Checking the helper…', model: s.model };
  }
}

// JSON from a model's text, forgiving: code fences, words around it, trailing commas, and an answer cut
// off part way (closed where it stopped, or at the last whole item). undefined if there's nothing.
export function parseLooseJSON(text) {
  let s = String(text ?? '').replace(/```(?:json)?/gi, '').trim();
  const i = s.search(/[{[]/);
  if (i < 0) return undefined;
  s = s.slice(i);
  const tidy = (t) => t.replace(/,\s*([}\]])/g, '$1');
  for (const t of [s, ...closings(s)]) { try { return JSON.parse(tidy(t)); } catch { /* the next */ } }
  return undefined;
}
function closings(s) {
  const stack = [], commas = [];
  let str = false, esc = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (str) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') str = false; continue; }
    if (c === '"') str = true;
    else if (c === '{' || c === '[') stack.push(c === '{' ? '}' : ']');
    else if (c === '}' || c === ']') { stack.pop(); if (!stack.length) return [s.slice(0, i + 1)]; }
    else if (c === ',') commas.push([i, stack.join('')]);
  }
  const close = (st) => [...st].reverse().join('');
  const out = [s + (str ? '"' : '') + close(stack.join(''))];
  for (let j = commas.length - 1; j >= 0 && out.length < 80; j--) out.push(s.slice(0, commas[j][0]) + close(commas[j][1]));
  return out;
}

const stopped = () => Object.assign(new Error('Stopped'), { name: 'AbortError' });
// Writes JSON with the helper model, held to a JSON Schema while it's written, in the helper's worker
// (the game keeps running). Resolves to the parsed JSON; rejects with name 'AbortError' (signal),
// 'HelperUnavailable' (no model: .reason says why) or 'HelperJSONError' (.text: an answer that
// couldn't be read even forgivingly). onProgress({ phase: 'loading', progress } | { phase: 'writing', tokens, text }).
export async function generate({ system = '', prompt = '', messages = null, schema = null, maxTokens = 800, temperature = 0.7, onProgress = null, signal = null } = {}) {
  const msgs = messages || [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: String(prompt) }];
  if (signal?.aborted) throw stopped();
  let eng = globalThis.__FA_HELPER_ENGINE__ || null;
  if (!eng) {
    if (status.state === 'checking' && typeof window !== 'undefined') await refreshStatus();
    const st = generateStatus();
    const none = (reason) => Object.assign(new Error(reason), { name: 'HelperUnavailable', reason });
    if (st.state !== 'ready') throw none(st.reason || 'The helper isn’t ready yet.');
    eng = await getEngine((p, text) => onProgress?.({ phase: 'loading', progress: p, text }), { big: true });
    if (!eng) throw none(generateStatus().reason || 'The helper isn’t ready yet.');
  }
  if (signal?.aborted) throw stopped();
  let pieces = 0;
  onProgress?.({ phase: 'writing', tokens: 0, text: '' });
  const opts = { schema, maxTokens, temperature, signal, onToken: (_t, all) => { pieces++; onProgress?.({ phase: 'writing', tokens: pieces, text: all }); } };
  const text = eng.generate ? await eng.generate(msgs, opts) : await eng.chat(msgs, opts);
  if (signal?.aborted) throw stopped();
  const json = parseLooseJSON(text);
  if (json === undefined) throw Object.assign(new Error('The helper’s answer couldn’t be read'), { name: 'HelperJSONError', text });
  return json;
}

// k.helper: what a game gets (kit.js).
export const helperApi = {
  status: () => generateStatus(),
  refresh: async () => { if (typeof window !== 'undefined') await refreshStatus(); return generateStatus(); },
  onStatus: (fn) => onHelperStatus(() => fn(generateStatus())),
  generate,
  parseJSON: parseLooseJSON,
  get contextTokens() { return CONTEXT_TOKENS; },
};
