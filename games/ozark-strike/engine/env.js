// The engine's stand-in for the browser page: the names it reads (document, window, localStorage, fetch, the
// input events, the frame callback) are objects made here, in the game's own folder. Nothing reaches the real page.
// The kit gives the real things: its canvas (the 3D view), its storage (k.store, sync cached), its sound (k.sound) and
// its controller (k.input, turned into the same events the engine listens for, in game.js).
//
//   const env = createEnv(k, THREE)   — env.names are listed in core.js's prelude
//   env.frame(now)                    — the kit's step: runs the frame callback the engine asked for
//   env.dispatch(type, event)         — deliver an event to the engine's listeners (keydown, mousemove, …)
//   env.elements                      — the stand-in screens by id (the engine's own DOM, kept in memory)
//   env.loadCache(data)               — the saved settings and scores, read once when the game opens

const ASSETS = new URL('../assets/', import.meta.url);

export function createEnv(k, THREE) {
  const listeners = new Map();          // event type -> [fn]
  const elements = new Map();           // id -> stand-in element
  const cache = new Map();              // localStorage: key -> string (loaded once, written through to k.store)
  let frameCb = null;
  let lockEl = null;

  const listen = (map) => (type, fn) => {
    if (!map.has(type)) map.set(type, []);
    map.get(type).push(fn);
  };

  const stand = (id = '', tag = 'div') => {
    const list = new Map();
    let kids = null, parent = null;
    const el = {
      id, tag, textContent: '', innerHTML: '', value: '', checked: false, disabled: false, hidden: false,
      style: {}, dataset: {}, firstElementChild: null, onclick: null,
      get parentElement() { return parent || (parent = stand()); },
      get children() { return kids || (kids = Array.from({ length: 6 }, () => stand())); },
      classList: { add() {}, remove() {}, toggle() { return false; }, contains() { return false; } },
      addEventListener(type, fn) { if (!list.has(type)) list.set(type, []); list.get(type).push(fn); },
      removeEventListener() {},
      fire(type, ev) { for (const fn of list.get(type) || []) fn(ev); },
      focus() {}, blur() {}, click() { if (el.onclick) el.onclick({}); }, remove() {}, appendChild(c) { return c; },
      setAttribute() {}, getAttribute() { return null; }, querySelector(sel) { return stand(sel); },
      querySelectorAll() { return []; }, setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture() { return false; },
      getBoundingClientRect() { return { left: 0, top: 0, right: k.view.w, bottom: k.view.h, width: k.view.w, height: k.view.h }; },
      play() { return Promise.resolve(); }, pause() {}, load() {},
    };
    return el;
  };
  // The 3D view: the kit's canvas, reached through a stand stand-in so its listeners stay in here.
  const view = (() => {
    const real = k.three.canvas;
    const el = stand('view', 'canvas');
    el.getContext = (...args) => real.getContext(...args);
    Object.defineProperties(el, {
      width: { get: () => real.width, set: (v) => { real.width = v; } },
      height: { get: () => real.height, set: (v) => { real.height = v; } },
      clientWidth: { get: () => k.view.w }, clientHeight: { get: () => k.view.h },
    });
    return el;
  })();
  // The HUD canvas: drawn off the page, and the kit draws it over the 3D view each frame (game.js: draw).
  const hudCanvas = new OffscreenCanvas(640, 450);
  const hud = (() => {
    const el = stand('hud', 'canvas');
    el.getContext = (...args) => hudCanvas.getContext(...args);
    Object.defineProperties(el, {
      width: { get: () => hudCanvas.width, set: (v) => { hudCanvas.width = v; } },
      height: { get: () => hudCanvas.height, set: (v) => { hudCanvas.height = v; } },
    });
    return el;
  })();
  const byId = (id) => {
    if (id === 'view') return view;
    if (id === 'hud') return hud;
    if (id.startsWith('f:')) return null;            // the embedded files: none here, the engine fetches its own
    if (!elements.has(id)) elements.set(id, stand(id));
    return elements.get(id);
  };
  const body = stand('body', 'body');
  const documentElement = stand('html', 'html');
  const onDoc = listen(listeners);

  const document = {
    body, documentElement, hidden: false, fonts: null, pointerLockElement: null,
    fullscreenElement: null,
    createElement(tag) {
      if (tag === 'canvas') return new OffscreenCanvas(1, 1);   // off the page: pictures drawn in code
      return stand('', tag);
    },
    getElementById: byId,
    querySelector(sel) { return stand(sel); },
    querySelectorAll() { return []; },
    addEventListener: onDoc,
    exitPointerLock() { if (lockEl) { lockEl = null; env.dispatch('pointerlockchange', {}); } },
    exitFullscreen() {},
  };
  Object.defineProperty(document, 'pointerLockElement', { get: () => lockEl });
  documentElement.addEventListener = listen(listeners);   // (the mouse leaving the window: listened on the stand-in)
  documentElement.requestFullscreen = () => {};

  const storage = {
    getItem(key) { return cache.has(key) ? cache.get(key) : null; },
    setItem(key, value) {
      cache.set(key, String(value));
      k.store.set(key, String(value));                  // the kit's save: synced, retried, never silent
    },
    removeItem(key) { cache.delete(key); k.store.remove(key); },
  };

  const window = {
    AudioContext: undefined, webkitAudioContext: undefined,
    OfflineAudioContext: undefined, webkitOfflineAudioContext: undefined,
  };

  const navigator = { hardwareConcurrency: 4, getGamepads: () => [] };
  const self = { OZMAP: null };

  let nextId = 1;
  const requestAnimationFrame = (fn) => { frameCb = fn; return nextId++; };
  const cancelAnimationFrame = () => { frameCb = null; };
  const matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  const addEventListener = onDoc;                        // (a bare name: the window's listeners, here)

  // The engine's own asset reader: its files, by the names the engine asks for ('t/x.webp').
  const fetch = (name) => new Promise((resolve, reject) => {
    new THREE.FileLoader().setResponseType('arraybuffer').load(
      String(new URL(name, ASSETS)),
      (buf) => resolve({
        ok: true, status: 200,
        // a one-piece stream: the engine reads it the way it reads a download (its JSON is parsed there)
        body: { getReader() { let sent = false; return { read: async () => (sent ? { done: true } : (sent = true, { done: false, value: new Uint8Array(buf) })) }; } },
        arrayBuffer: async () => buf,
        blob: async () => new Blob([buf]),
        json: async () => JSON.parse(new TextDecoder().decode(buf)),
        text: async () => new TextDecoder().decode(buf),
      }),
      undefined,
      (err) => reject(err),
    );
  });

  const env = {
    document, window, kitStorage: storage, navigator, self, matchMedia, fetch,
    requestAnimationFrame, cancelAnimationFrame, addEventListener,
    innerWidth: 1000, innerHeight: 1000,               // the engine's own mouse maths: game.js sends points in these
    elements,
    hudCanvas,
    dispatch(type, ev) { for (const fn of listeners.get(type) || []) fn(ev); },
    frame(now) { const cb = frameCb; frameCb = null; if (cb) cb(now); },
    // Lock the mouse to the view (desktop look) and say so, the way the page would.
    lock(on) {
      const next = on ? k.three.canvas : null;
      if (next === lockEl) return;
      lockEl = next;
      env.dispatch('pointerlockchange', {});
    },
    loadCache(entries) { for (const [key, value] of Object.entries(entries)) cache.set(key, value); },
  };
  return env;
}
