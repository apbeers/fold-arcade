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
// Model: Qwen2.5-0.5B-Instruct, 4-bit (q4f16_1), the mlc-ai build on Hugging Face: about
// 291 MB to download and about 950 MB of GPU memory with a 4k context. Why this one: it is the
// smallest model that reliably sticks to a text it is given and says when the text doesn't
// cover something (SmolLM2-360M is smaller, 212 MB, but wanders off the manual far more often),
// it decodes at roughly 20-40 words a second on phones from the last three years (iPhone 13 and
// later, recent Pixels and Galaxies), and it fits the ~2 GB of GPU memory iPhone Safari allows.
// Phones without 16-bit float shaders get the f32 build of the same model.
//
// Download: the files go straight into WebLLM's own Cache Storage ("webllm/model", "webllm/config",
// "webllm/wasm", keyed by URL, exactly as WebLLM stores them), one file at a time, so a
// download that stops (app closed, offline) carries on from the last whole file next time.
// They are cross-origin and never pass through the arcade's service worker (sw.js).
// Nothing here ever blocks the app: every step is in the background and fails quietly.
//
// Tests replace the engine: window.__FA_HELPER_ENGINE__ = { status, chat } (see chat.js),
// or setEngineFactory(fn).

import { vault, PLATFORM } from './vault.js';

const HF = 'https://huggingface.co/mlc-ai/';
const LIBS = 'https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/';
export const MODELS = {
  f16: { id: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC', lib: LIBS + 'Qwen2-0.5B-Instruct-q4f16_1_cs1k-webgpu.wasm', bytes: 290875248, vramMB: 945, f16: true },
  f32: { id: 'Qwen2.5-0.5B-Instruct-q4f32_1-MLC', lib: LIBS + 'Qwen2-0.5B-Instruct-q4f32_1_cs1k-webgpu.wasm', bytes: 335000000, vramMB: 1060, f16: false },
};
export const MODEL_LABEL = 'Qwen2.5 0.5B';
export const CONTEXT_TOKENS = 4096;
const modelUrl = (m) => `${HF}${m.id}/resolve/main/`;

// this phone only ('platform/device/helper.<key>', vault.js): off, done, model. (The model's files themselves
// are kept by WebLLM in the browser's caches, like the offline files: downloads, not saves.)
const store = {
  get: (k, f) => vault.get(PLATFORM, 'device', `helper.${k}`, f),
  set: (k, v) => vault.set(PLATFORM, 'device', `helper.${k}`, v),
  remove: (k) => vault.del(PLATFORM, 'device', `helper.${k}`),
};
let status = { state: 'checking', progress: 0, bytes: 0, total: MODELS.f16.bytes, error: '' };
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
async function pickModel() {
  const d = await checkDevice();
  const saved = store.get('model', null);
  if (saved && Object.values(MODELS).some((m) => m.id === saved)) return Object.values(MODELS).find((m) => m.id === saved);
  return d.f16 ? MODELS.f16 : MODELS.f32;
}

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
  files.push({ scope: 'webllm/wasm', url: m.lib, bytes: 4000000 });
  const tensors = await cachedJSON('webllm/model', base + 'tensor-cache.json');
  if (tensors?.records) for (const r of tensors.records) files.push({ scope: 'webllm/model', url: new URL(r.dataPath, base).href, bytes: r.nbytes || 0 });
  return { files, complete: !!tensors?.records };
}

// How much of the model is on the phone: { bytes, total, done }.
export async function storedModel() {
  if (!hasCaches()) return { bytes: 0, total: MODELS.f16.bytes, done: false };
  const m = await pickModel();
  const { files, complete } = await fileList(m);
  let bytes = 0, all = complete;
  for (const f of files) { if (await cached(f.scope, f.url)) bytes += f.bytes; else all = false; }
  const total = complete ? files.reduce((a, f) => a + f.bytes, 0) : m.bytes;
  return { bytes, total, done: all };
}

let refreshing = null;
export function refreshStatus() {
  refreshing ||= (async () => {
    const d = await checkDevice();
    if (!d.ok) { setStatus({ state: 'unavailable', error: d.reason }); return; }
    const s = await storedModel();
    store.set('done', s.done);
    if (downloading) return;
    setStatus({ state: s.done ? 'ready' : !helperDownloadEnabled() ? 'off' : s.bytes ? 'paused' : 'none', bytes: s.bytes, total: s.total, progress: s.total ? s.bytes / s.total : 0 });
  })().finally(() => { refreshing = null; });
  return refreshing;
}

// ---------------------------------------------------------------- background download
let downloading = null;
let abort = null;

// Starts (or carries on with) the model download, once, in the background. Safe to call on
// every launch: it does nothing when the model is already here, the switch is off, the phone
// can't run it, or a download is already going.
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
      let { files } = await fileList(m);
      // Small files first: after them the shard list (tensor-cache.json) is known.
      for (let pass = 0; pass < 2; pass++) {
        const have = [];
        for (const f of files) have.push(await cached(f.scope, f.url));
        let done = files.reduce((a, f, i) => a + (have[i] ? f.bytes : 0), 0);
        const total = pass ? files.reduce((a, f) => a + f.bytes, 0) : m.bytes;
        setStatus({ state: 'downloading', bytes: done, total, progress: done / total, error: '' });
        for (let i = 0; i < files.length; i++) {
          if (have[i]) continue;
          if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('offline');
          await fetchInto(files[i], abort.signal, (n) => setStatus({ bytes: done + n, progress: Math.min(1, (done + n) / total) }));
          done += files[i].bytes;
        }
        if (pass === 0) files = (await fileList(m)).files;
      }
      store.set('done', true);
      setStatus({ state: 'ready', progress: 1 });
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

// Removes the model from the phone (the switch stays as it is).
export async function deleteHelper() {
  stopHelperDownload();
  await unloadEngine();
  for (const m of Object.values(MODELS)) {
    const base = modelUrl(m);
    for (const scope of ['webllm/model', 'webllm/config', 'webllm/wasm']) {
      try {
        const c = await caches.open(scope);
        for (const req of await c.keys()) if (req.url.startsWith(base) || req.url === m.lib) await c.delete(req);
      } catch { /* nothing stored */ }
    }
  }
  store.set('done', false);
  store.remove('model');
  await refreshStatus();
}

// ---------------------------------------------------------------- running it
// An engine is { chat(messages, { signal, onToken }) -> Promise<text>, stop(), unload() }.
let factory = null;
let engine = null;
export function setEngineFactory(fn) { factory = fn; engine = null; }

// The engine, loaded onto the GPU (seconds the first time), or null if there's no model.
export async function getEngine(onProgress) {
  if (engine) return engine;
  if (factory) return (engine = await factory(onProgress));
  const d = await checkDevice();
  if (!d.ok) return null;
  const s = await storedModel();
  if (!s.done) return null;
  engine = createWebLLM(await pickModel(), onProgress).catch((e) => { engine = null; throw e; });
  return (engine = await engine);
}
export async function unloadEngine() {
  const e = await Promise.resolve(engine).catch(() => null);
  engine = null;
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
  const eng = await lib.CreateWebWorkerMLCEngine(worker, m.id, {
    appConfig, initProgressCallback: (r) => onProgress?.(r.progress || 0, r.text || ''),
  });
  return {
    async chat(messages, { signal, onToken } = {}) {
      const stream = await eng.chat.completions.create({ messages, stream: true, temperature: 0.2, top_p: 0.9, max_tokens: 320 });
      let text = '';
      const stop = () => { try { eng.interruptGenerate(); } catch { /* done */ } };
      signal?.addEventListener('abort', stop);
      try {
        for await (const c of stream) {
          const t = c.choices?.[0]?.delta?.content || '';
          if (t) { text += t; onToken?.(t, text); }
          if (signal?.aborted) break;
        }
      } finally { signal?.removeEventListener('abort', stop); }
      return text;
    },
    stop() { try { eng.interruptGenerate(); } catch { /* done */ } },
    async unload() { try { await eng.unload(); } catch { /* gone */ } worker.terminate(); },
  };
}
