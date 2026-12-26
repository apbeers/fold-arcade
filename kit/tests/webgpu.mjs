// The 3D view of a `renderer: 'webgpu'` game (kit/webgpu.js) opens whatever the browser can do: WebGPU, WebGL where there
// is none or it doesn't start, and WebGL from then on once it was lost while playing.
//
//   node kit/tests/webgpu.mjs
const tab = new Map();
globalThis.sessionStorage = { getItem: (k) => tab.get(k) ?? null, setItem: (k, v) => tab.set(k, String(v)), removeItem: (k) => tab.delete(k) };
globalThis.document = { createElement: () => ({}), addEventListener() {}, visibilityState: 'visible' };
globalThis.location = { search: '', href: 'http://x/', pathname: '/' };
const nav = { gpu: {} };
Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true });
const { openGpu, gpuLost } = await import('../webgpu.js');

let bad = 0, n = 0;
const check = (what, ok, more = '') => { n++; if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${more ? `  (${more})` : ''}`); };
const T = (starts) => ({ WebGPURenderer: class { constructor(o) { this.o = o; this.info = {}; this.backend = { isWebGPUBackend: !o.forceWebGL }; } async init() { if (!this.o.forceWebGL && !starts) throw new Error('no adapter'); } } });
console.warn = () => {};

check('WebGPU where there is WebGPU', (await openGpu(T(true))).gpu === true);
check('WebGL where it does not start', (await openGpu(T(false))).gpu === false);
nav.gpu = undefined;
check('WebGL where there is none', (await openGpu(T(true))).gpu === false);
nav.gpu = {};
gpuLost({ gpu: false });
check('losing WebGL says nothing about WebGPU', (await openGpu(T(true))).gpu === true);
gpuLost({ gpu: true });
check('lost while playing: WebGL when the page opens again', (await openGpu(T(true))).gpu === false);
console.log(`\n${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
