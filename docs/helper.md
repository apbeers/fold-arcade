# The game helper's model (`kit/helper.js`)

The kit's map: [`kit/AGENTS.md`](../kit/AGENTS.md).

One on-device model does both jobs: Ask (`chat.js`) and writing JSON for games (`k.helper.generate`).

- **The model.** Qwen2.5-1.5B-Instruct, 4-bit (`q4f16_1`, or `q4f32_1` on GPUs without shader-f16), the mlc-ai
  builds on Hugging Face, with WebLLM 0.2.89's prebuilt libraries (`v0_2_87/base/Qwen2-1.5B-Instruct-*_cs1k-webgpu.wasm`).
  About 0.9 GB (f16) or 1.0 GB (f32) to download (`MODELS[...].bytes` is an estimate until the model's
  `tensor-cache.json` lists the shards), about 1.6 GB (f16) or 1.9 GB (f32) of GPU memory with a 4,096-token
  context. Downloaded once, in the background, into WebLLM's own Cache Storage; works offline after.
- **Phones that had the 0.5B** (`SMALL_MODELS`) keep using it for Ask while the 1.5B downloads (`status.usable`);
  when the 1.5B is whole, the 0.5B's files are deleted. **A GPU that can't hold the 1.5B** (its load fails for
  lack of memory) falls back to the 0.5B for Ask, recorded in `fold-arcade.helper.fallback` (`status.fallback`
  says why); `k.helper.status()` is then `unavailable` with that reason, so games show their no-model path.
  Settings → Game helper → Delete clears it (the next download tries the 1.5B again).
- **`k.helper.generate(opts)`** runs in the helper's worker (`helper-worker.js`), so the game keeps its frame
  rate. `schema` (a JSON Schema object) goes to WebLLM as `response_format: { type: 'json_object', schema }`:
  xgrammar holds every token to it, so the answer always parses and follows the shape (a schema its compiler
  can't take falls back to plain JSON mode). Properties are written in the schema's order: put what decides
  the rest (a name, a theme) first. `messages` (system, user, assistant turns: worked examples as earlier turns
  work well) or `system` + `prompt`; `maxTokens` (the prompt and the answer share 4,096 tokens: keep prompts
  under about 3,000); `temperature` (0.7 default); `onProgress({ phase: 'loading', progress } | { phase:
  'writing', tokens, text })`; `signal` (an AbortController's: Cancel). Rejects with `name` `'AbortError'`,
  `'HelperUnavailable'` (`.reason`, in words for players) or `'HelperJSONError'` (`.text`, the raw answer). The
  answer is read forgivingly (`parseJSON`: code fences, trailing commas, an answer cut off at `maxTokens` closed
  at its last whole item); a game should still repair what it gets (Cragmoor: `repairRecipe`).
- **Tests** stand in for the model: `window.__FA_HELPER_ENGINE__ = { chat(messages, opts), generate(messages,
  { schema, maxTokens, signal, onToken }) }` returning text (canned JSON, or nonsense to test the fallbacks), or
  `setEngineFactory(fn)`. With a stand-in, `status()` is `ready`. `browser/manual.cjs` (download, the 0.5B
  handover), `browser/cragmoor-maker.cjs` (generate through a game's pages).

