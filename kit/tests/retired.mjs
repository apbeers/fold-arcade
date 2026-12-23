// Giving back the space of the removed Ask helper (kit/retired.js): its model and state go, once; other pages'
// models in the same caches, saves and settings stay; a clean-up cut short runs again.
//
//   node kit/tests/retired.mjs

import { fakeCaches } from './lib/fakecaches.mjs';
import { check, done } from '../../tools/tests/lib/kit-stub.mjs';
import { clearRetired } from '../retired.js';

const MODEL = 'https://huggingface.co/mlc-ai/Qwen2.5-0.5B-Instruct-q4f16_1-MLC/resolve/main/params_shard_0.bin';
const WASM = 'https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_80/Qwen2-0.5B-Instruct-q4f16_1_cs1k-webgpu.wasm';
const OTHER = 'https://huggingface.co/mlc-ai/Llama-3.2-1B-Instruct-q4f16_1-MLC/resolve/main/params_shard_0.bin';
const makeVault = (o) => {
  const m = new Map(Object.entries(o));
  return { m, get: (s, st, k, d) => (m.has(`${s}/${st}/${k}`) ? m.get(`${s}/${st}/${k}`) : d), del: (s, st, k) => { m.delete(`${s}/${st}/${k}`); } };
};
const phone = async (extra = []) => {
  const caches = fakeCaches();
  const put = async (name, ...urls) => { const c = await caches.open(name); for (const u of urls) await c.put(u, new Response('x')); };
  await put('webllm/model', MODEL, ...extra); await put('webllm/config', MODEL.replace(/params.*/, 'tokenizer.json')); await put('webllm/wasm', WASM);
  await put('fa-runtime', 'https://x.test/kit/helper.js', 'https://x.test/kit/vendor/web-llm/index.js', 'https://x.test/icons/a.png');
  await put('fa-platform-abc', 'https://x.test/kit/kit.js');
  const vault = makeVault({ 'platform/device/helper.off': false, 'platform/device/helper.done': true, 'platform/device/helper.model': 'Qwen', 'platform/device/keys': { a: 1 }, 'dots/save/slot': { v: 1 } });
  return { caches, vault };
};
const urls = async (caches, name) => ((await caches.keys()).includes(name) ? (await (await caches.open(name)).keys()).map((r) => r.url || r) : null);

{
  const { caches, vault } = await phone();
  check('it cleans up a phone that had the model', (await clearRetired({ vault, caches })) === true);
  check('the model’s caches are gone', !(await caches.keys()).some((n) => n.startsWith('webllm')), (await caches.keys()).join());
  check('the platform’s own files stay, the helper’s old code goes', (await urls(caches, 'fa-platform-abc')).length === 1 && (await urls(caches, 'fa-runtime')).join() === 'https://x.test/icons/a.png', (await urls(caches, 'fa-runtime')).join());
  check('only the helper’s own records go: saves and settings stay', [...vault.m.keys()].join() === 'platform/device/keys,dots/save/slot', [...vault.m.keys()].join());
  check('it does nothing the next time', (await clearRetired({ vault, caches })) === false);
}
{
  const { caches, vault } = await phone([OTHER]);
  await clearRetired({ vault, caches });
  check('a model of another page on the same site stays', (await urls(caches, 'webllm/model'))?.join() === OTHER);
}
{
  const { caches, vault } = await phone();
  const warn = console.warn; console.warn = () => {};
  const broken = { keys: () => caches.keys(), delete: (n) => caches.delete(n), open: async (n) => { if (n === 'webllm/wasm') throw new Error('storage busy'); return caches.open(n); } };
  const first = await clearRetired({ vault, caches: broken });
  console.warn = warn;
  check('a clean-up cut short never throws and is remembered', first === false && vault.m.has('platform/device/helper.done'));
  check('…and finishes at the next start', (await clearRetired({ vault, caches })) === true && !(await caches.keys()).some((n) => n.startsWith('webllm')) && !vault.m.has('platform/device/helper.done'));
}
{
  let looked = false;
  const caches = { keys: async () => { looked = true; return ['webllm/model']; } };
  check('a phone that never had it: nothing is even looked at', (await clearRetired({ vault: makeVault({ 'dots/save/slot': 1 }), caches })) === false && !looked);
  check('no cache storage at all is fine', (await clearRetired({ vault: makeVault({ 'platform/device/helper.done': true }), caches: undefined })) === false);
}
{
  const { caches, vault } = await phone();
  for (const k of [...vault.m.keys()]) if (k.includes('helper.')) vault.m.delete(k);
  vault.m.set('platform/device/ask.model', 'Qwen').set('platform/device/ask.off', true);
  const run = await caches.open('fa-runtime');
  for (const f of ['ask-worker.js', 'vendor/minilm/v1.bin']) await run.put(`https://x.test/kit/${f}`, new Response('x'));
  await clearRetired({ vault, caches });
  check('the model Ask had the second time goes too, its records last', !(await caches.keys()).some((n) => n.startsWith('webllm')) && ![...vault.m.keys()].some((k) => k.includes('ask.')));
  check('…the small one it has now stays', (await urls(caches, 'fa-runtime')).filter((u) => /kit/.test(u)).join() === 'https://x.test/kit/vendor/minilm/v1.bin', (await urls(caches, 'fa-runtime')).join());
}
done();
