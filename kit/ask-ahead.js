// Ask's small model (ask-meaning.js) on this phone: one file of 17 MB from the arcade's own address, got once in the
// background (updates.js on the home screen, kit.js a little after a game has started), then used with no connection. It is
// no part of the offline list: a new version of the arcade never waits for it. Until it's here, Ask goes by words alone.
//
//   modelAhead(busy)       gets it, if it isn't here; busy() true: not now (playing with others)
//   model()                → { embed } or null: not here, or broken (then it goes, and is got again another time)

export const MODEL = new URL('./vendor/minilm/v1.bin', import.meta.url).href;      // (other contents: another name)
const CACHE = 'fa-runtime';        // (the service worker looks here too)
const ROOM = 150e6;                // left free for saves and games

const kept = async () => (await caches.open(CACHE)).match(MODEL);

export async function modelAhead(busy = () => false) {
  try {
    const net = navigator.connection;
    if (!globalThis.caches || navigator.onLine === false || net?.saveData || net?.type === 'cellular' || busy() || await kept()) return;
    // (one page at a time: the arcade may be open twice)
    if (navigator.locks) await navigator.locks.request('fa-ask-model', { ifAvailable: true }, (lock) => (lock ? get() : null)); else await get();
  } catch (e) { console.warn('Ask’s model wasn’t got ahead of time', e); }
}
async function get() {
  const space = await navigator.storage?.estimate?.().catch(() => null);
  if (space?.quota && space.quota - space.usage < ROOM) return;
  const res = await fetch(`${MODEL}?check=1`);       // (past the service worker, which would keep it under another name)
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bytes = await res.arrayBuffer();              // (whole, or not at all)
  await (await caches.open(CACHE)).put(MODEL, new Response(bytes));
}

export async function model() {
  const res = globalThis.caches && await kept();
  if (!res) return null;
  try { return (await import('./ask-meaning.js')).openModel(await res.arrayBuffer()); } catch (e) {
    console.warn('Ask’s model is broken: it is got again', e);
    await (await caches.open(CACHE)).delete(MODEL);
    return null;
  }
}
