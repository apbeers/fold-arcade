// Gives back the space a removed feature took on this phone. Run by startApp on the home screen and Settings,
// after the migrations; it does nothing (one look at the settings) on a phone that has nothing left over.
//
// Ask's language model (removed 2026-12-22, and again on 2026-12-23: it made things up), about 290 MB, sat in WebLLM's
// caches ("webllm/…"), its state in 'platform/device/helper.*' and 'ask.*'. Those records are what says this arcade
// downloaded it, and they go last, so a clean-up that is cut short runs again next time and a finished one never does.
// Only the arcade's own two models are removed: the caches are shared by every page of this site that uses WebLLM.
// Never touches a save. (Can go when no phone can still have the model.)

import { vault as defaultVault, PLATFORM } from './vault.js';

const KEYS = ['helper.off', 'helper.done', 'helper.model', 'ask.off', 'ask.starting', 'ask.model'];
const MINE = /^https:\/\/(huggingface\.co\/mlc-ai\/Qwen2\.5-0\.5B-Instruct-q4f(16|32)_1-MLC\/|raw\.githubusercontent\.com\/mlc-ai\/binary-mlc-llm-libs\/.*\/Qwen2-0\.5B-Instruct-q4f(16|32)_1_cs1k-webgpu\.wasm$)/;
const CODE = /\/kit\/(chat\.js|helper\.js|helper-worker\.js|ask-model\.js|ask-worker\.js|vendor\/web-llm\/)/;    // copies the service worker kept

// Resolves to true when it cleaned something up. Never rejects.
export async function clearRetired({ vault = defaultVault, caches = globalThis.caches } = {}) {
  try {
    if (!caches || !KEYS.some((key) => vault.get(PLATFORM, 'device', key, null) !== null)) return false;
    const names = await caches.keys();
    for (const [name, which] of [['webllm/model', MINE], ['webllm/config', MINE], ['webllm/wasm', MINE], ['fa-runtime', CODE]]) {
      if (!names.includes(name)) continue;
      const c = await caches.open(name);
      let left = 0;
      for (const req of await c.keys()) if (which.test(req.url)) await c.delete(req); else left++;
      if (!left && which === MINE) await caches.delete(name);
    }
    for (const key of KEYS) vault.del(PLATFORM, 'device', key);
    return true;
  } catch (e) { console.warn('left-over files not cleared (tried again next time)', e); return false; }
}
