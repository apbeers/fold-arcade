// Ask's language model: getting it onto this device, and running it.
//
// It is got ahead of time, in the background (ahead(), started by ask-ahead.js), from the last whole file each time a page
// was left. Not when the player stopped or removed it (until they tap to get it), on a connection the browser says is
// cellular or saving data (iPhones never say), or without plenty of room: saves and games come first.
//
// Engine: WebLLM 0.2.89 (Apache-2.0, vendor/web-llm/, 6.8 MB: not in the offline file list, fetched with the model),
// in a worker (ask-worker.js), on the GPU through WebGPU.
// Model: Qwen2.5-0.5B-Instruct, 4-bit, the mlc-ai build: about 290 MB to download, about 950 MB of graphics memory with
// a 4k context. The smallest that keeps to a text it is given. GPUs without 16-bit shaders get its f32 build.
// Files go where WebLLM looks for them: Cache Storage "webllm/model|config|wasm", by address. Other pages of this site
// may use the same caches: only this model's files are ever removed.
//
// A question or an answer never leaves the device: the only requests here are for the files above.
//
//   status() { state, bytes, total, error }   on(fn) → off   look()   ahead(busy)   get()   stop()   remove()
//     state: 'none' not here · 'part' some of it is · 'getting' · 'ready' · 'no' this device can't run it
//   engine(onProgress) → { chat(messages, { signal, onText }) → text } or null   release()
// This device's own notes: 'platform/device/ask.*' (off: the player doesn't want it; model: which build;
// starting: it was being loaded, so if that is still there the next time, loading it closed the game).
// (The real model runs on no test machine: after a change here, try it on a phone, with a world open.)
// Tests: globalThis.__FA_ASK_ENGINE__ = { chat } stands in for the model.

import { vault, PLATFORM } from './vault.js';

const MODELS = {
  f16: { id: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC', url: 'https://huggingface.co/mlc-ai/Qwen2.5-0.5B-Instruct-q4f16_1-MLC', bytes: 290875248, vram: 945,
    lib: 'https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/Qwen2-0.5B-Instruct-q4f16_1_cs1k-webgpu.wasm' },
  f32: { id: 'Qwen2.5-0.5B-Instruct-q4f32_1-MLC', url: 'https://huggingface.co/mlc-ai/Qwen2.5-0.5B-Instruct-q4f32_1-MLC', bytes: 335000000, vram: 1060,
    lib: 'https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/Qwen2-0.5B-Instruct-q4f32_1_cs1k-webgpu.wasm' },
};
const OWN = ['./ask-worker.js', './vendor/web-llm/index.js'].map((f) => new URL(f, import.meta.url).href);
const RUNTIME = 'fa-runtime';          // (where the service worker looks with no connection)
const ROOM = 150e6, PLENTY = 1e9;      // left free for saves and games: when a player asked for it, and when nobody did
const RETRY = 15000;                   // ms
const note = {
  get: (key) => vault.get(PLATFORM, 'device', `ask.${key}`, null),
  set: (key, v) => { if (v == null) vault.del(PLATFORM, 'device', `ask.${key}`); else vault.set(PLATFORM, 'device', `ask.${key}`, v); },
};

let now = { state: 'none', bytes: 0, total: MODELS.f16.bytes, error: '' };
const listeners = new Set();
const set = (s) => { now = { ...now, ...s }; for (const fn of listeners) fn(now); };
export const status = () => now;
export const on = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const standIn = () => globalThis.__FA_ASK_ENGINE__ || null;

// ---------------------------------------------------------------- the device
let gpu = null;
const device = () => (gpu ||= (async () => {
  try {
    if (!navigator.gpu || !globalThis.caches) return null;
    const a = await navigator.gpu.requestAdapter();
    if (!a || (a.limits?.maxStorageBufferBindingSize || Infinity) < 128 * 1048576) return null;
    return MODELS[a.features?.has('shader-f16') ? 'f16' : 'f32'];
  } catch { return null; }
})());
const pick = async () => { const d = await device(), had = note.get('model'); return d && (Object.values(MODELS).find((m) => m.id === had) || d); };

// ---------------------------------------------------------------- its files: [{ cache, url, bytes, exact }]
const has = async (f) => { try { return !!(await (await caches.open(f.cache)).match(f.url)); } catch { return false; } };
const json = async (cache, url) => { try { return await (await (await caches.open(cache)).match(url)).json(); } catch { return null; } };
async function files(m) {
  const base = `${m.url}/resolve/main/`, index = { cache: 'webllm/model', url: `${base}tensor-cache.json`, bytes: 60000 };
  const parts = await json(index.cache, index.url);          // (which parts the model is in: known once this file is here)
  return {
    whole: !!parts?.records,
    list: [
      ...OWN.map((url, i) => ({ cache: RUNTIME, url, bytes: i ? 6800000 : 1000 })),
      { cache: 'webllm/config', url: `${base}mlc-chat-config.json`, bytes: 2000 }, index,
      { cache: 'webllm/model', url: `${base}tokenizer.json`, bytes: 7000000 }, { cache: 'webllm/wasm', url: m.lib, bytes: 4000000 },
      ...(parts?.records || []).map((r) => ({ cache: 'webllm/model', url: new URL(r.dataPath, base).href, bytes: r.nbytes || 0, exact: !!r.nbytes })),
    ],
  };
}
async function stored(m) {
  const { list, whole } = await files(m);
  let bytes = 0, all = whole;
  for (const f of list) if (await has(f)) bytes += f.bytes; else all = false;
  return { bytes, total: whole ? list.reduce((n, f) => n + f.bytes, 0) : m.bytes, all };
}

// What is here now.
export async function look() {
  if (going) return;
  if (standIn()) { set({ state: 'ready', error: '' }); return; }
  const m = await pick();
  if (!m) { set({ state: 'no' }); return; }
  const s = await stored(m);
  if (going) return;
  set({ state: s.all ? 'ready' : s.bytes > 1e6 ? 'part' : 'none', bytes: s.bytes, total: s.total });
}

// Gets it in the background, or the rest of it, unless something speaks against it. busy(): wait for a better moment.
const metered = () => { const c = navigator.connection; return !!c && (c.saveData || c.type === 'cellular'); };
export async function ahead(busy = () => false) {
  await look();
  if (going || now.state === 'ready' || now.state === 'no' || note.get('off') || metered() || navigator.onLine === false) return;
  const run = async () => {
    for (let i = 0; i < 4 && !going && !left && !note.get('off'); i++) {              // (a connection that drops: again, a little later)
      if (i) await new Promise((r) => setTimeout(r, RETRY * i));
      if (going || left || note.get('off')) return;
      await start({ quiet: true, busy });
      if (now.state === 'ready' || now.state === 'no' || /room/.test(now.error)) return;
    }
  };
  // (one page at a time: the arcade may be open twice)
  await (navigator.locks ? navigator.locks.request('fa-ask-model', { ifAvailable: true }, (lock) => (lock ? run() : null)) : run());
}

// ---------------------------------------------------------------- the download
let going = null, abort = null, asked = false, left = false;
function start({ quiet = false, busy = null } = {}) {
  asked = !quiet;
  going ||= fetchAll(() => !asked && !!busy?.()).finally(() => { going = abort = null; });
  return going;
}
export function get() { note.set('off', null); return start(); }          // the player's own tap
export function stop() { note.set('off', true); abort?.abort(); }
addEventListener('pagehide', () => { left = true; abort?.abort(); });                         // (nothing of a page stays behind: leaving.js)

async function fetchAll(wait) {
  const m = await pick();
  if (!m) { set({ state: 'no' }); return; }
  abort = new AbortController();
  const signal = abort.signal;
  note.set('model', m.id);
  set({ state: 'getting', error: '' });
  try {
    const start = await stored(m), space = await navigator.storage?.estimate?.().catch(() => null);
    if (space?.quota && space.quota - space.usage < start.total - start.bytes + (asked ? ROOM : PLENTY)) throw new Error('room');
    for (let round = 0; round < 2; round++) {                // the small files first: they say which parts there are
      const { list, whole } = await files(m), total = whole ? list.reduce((n, f) => n + f.bytes, 0) : m.bytes, todo = [];
      let bytes = 0;
      for (const f of list) if (await has(f)) bytes += f.bytes; else todo.push(f);
      set({ bytes, total });
      for (const f of todo) {
        signal.throwIfAborted();
        await fetchOne(f, signal, wait, (n) => set({ bytes: Math.min(total, bytes + n) }));
        bytes += f.bytes;
      }
    }
    if (!(await stored(m)).all) throw new Error('room');     // (the browser didn't keep it)
    set({ state: 'ready', bytes: now.total });
  } catch (e) {
    const full = e?.message === 'room' || e?.name === 'QuotaExceededError';
    if (e?.name === 'QuotaExceededError' && !asked) await drop();        // (saves need the room more than half a download)
    const s = await stored(m);
    set({ state: s.bytes > 1e6 ? 'part' : 'none', bytes: s.bytes, total: s.total,
      error: signal.aborted ? '' : full ? 'There isn’t enough room on this device for it.' : navigator.onLine === false ? 'No internet. It carries on by itself later.' : 'The download stopped. Tap to carry on.' });
  }
}
async function fetchOne(f, signal, wait, onBytes) {
  const res = await fetch(f.url, { signal });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.getReader(), parts = [];
  let n = 0;
  for (;;) {
    while (wait() && !signal.aborted) await new Promise((r) => setTimeout(r, 1000));       // (unread, the network waits too)
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); n += value.length; onBytes(Math.min(n, f.bytes));
  }
  if (f.exact && n !== f.bytes) throw new Error('cut short');
  await (await caches.open(f.cache)).put(f.url, new Response(new Blob(parts), { headers: { 'Content-Type': res.headers.get('Content-Type') || 'application/octet-stream', 'Content-Length': String(n) } }));
}

async function drop() {
  for (const m of Object.values(MODELS)) for (const f of (await files(m)).list) { try { await (await caches.open(f.cache)).delete(f.url); } catch { /* not there */ } }
}
// Gives its space back (a player's choice).
export async function remove() {
  stop();
  await going;
  await release();
  await drop();
  note.set('model', null); note.set('starting', null);
  await look();
}

// ---------------------------------------------------------------- running it
let running = null;
addEventListener('pagehide', () => { if (running) note.set('starting', null); });      // (left by the player, not closed by the phone)
export const closedTheGame = () => !!note.get('starting') && !running;
export const tryAgain = () => note.set('starting', null);

export async function engine(onProgress) {
  if (standIn()) return standIn();
  if (now.state !== 'ready' || closedTheGame()) return null;
  running ||= load(await pick(), onProgress);
  const mine = running;
  try { return await mine; } catch (e) { if (running === mine) running = null; throw e; }
}
// Its memory goes back when Ask closes.
export async function release() {
  const was = running;
  running = null;
  try { (await was)?.end(); } catch { /* it never started */ }
  if (was) note.set('starting', null);
}
async function load(m, onProgress) {
  note.set('starting', Date.now());
  await vault.idle();                              // (written before the memory is taken: iOS may close the game without a word)
  let worker = null;
  try {
    const lib = await import('./vendor/web-llm/index.js');
    worker = new Worker(new URL('./ask-worker.js', import.meta.url), { type: 'module' });
    const failed = new Promise((_, no) => { worker.onerror = (e) => no(new Error(e.message || 'the helper stopped')); });
    failed.catch(() => {});
    const eng = await Promise.race([failed, lib.CreateWebWorkerMLCEngine(worker, m.id, {
      appConfig: { cacheBackend: 'cache', model_list: [{ model: m.url, model_id: m.id, model_lib: m.lib, low_resource_required: true, vram_required_MB: m.vram,
        overrides: { context_window_size: 4096 }, required_features: m === MODELS.f16 ? ['shader-f16'] : [] }] },
      initProgressCallback: (r) => onProgress?.(r.progress || 0),
    })]);
    return {
      async chat(messages, { signal, onText } = {}) {
        const halt = () => { try { eng.interruptGenerate(); } catch { /* done */ } };
        signal?.addEventListener('abort', halt);
        let text = '';
        const write = async () => {
          for await (const c of await eng.chat.completions.create({ messages, stream: true, temperature: 0.2, top_p: 0.9, max_tokens: 320 })) {
            if (signal?.aborted) break;
            text += c.choices?.[0]?.delta?.content || '';
            onText?.(text);
          }
          return text;
        };
        try { return await Promise.race([failed, write()]); } finally { signal?.removeEventListener('abort', halt); note.set('starting', null); }
      },
      end() { worker.terminate(); },               // (the worker and all its memory at once)
    };
  } catch (e) { worker?.terminate(); note.set('starting', null); throw e; }
}
