// Fold Probe: measures what the browser reports on a foldable phone (viewport, safe
// areas, display mode, Viewport Segments, Device Posture), and lets you mark the
// physical crease by hand. The report it copies is what the arcade's layout code
// will be designed from.

import { computeLayout } from '../kit/layout.js';
import { vault, PLATFORM } from '../kit/vault.js';

const VERSION = 'probe v2';
const CREASE_KEY = 'probe.crease';   // this device only (vault.js)
const LOG_MAX = 200;

const $ = (sel) => document.querySelector(sel);
const canvas = $('#overlay');
const ctx = canvas.getContext('2d');
const creaseEl = $('#crease');
const creaseLabel = $('#crease-label');

const state = {
  log: [],
  lastSig: '',
  pointers: new Map(),   // pointerId -> {x, y}
  maxTouches: 0,
  axis: 'horizontal',    // crease marker axis
  creaseFrac: 0.5,       // crease position as a fraction of viewport height (or width)
  draggingCrease: false,
  gamepads: [],
};

// ---------------------------------------------------------------- measuring

const px = (v) => Math.round(parseFloat(v) * 100) / 100;

function readSafeArea() {
  const cs = getComputedStyle($('#m-safe'));
  return { top: px(cs.paddingTop), right: px(cs.paddingRight), bottom: px(cs.paddingBottom), left: px(cs.paddingLeft) };
}

function readEnvSegment(id) {
  const cs = getComputedStyle($(id));
  const r = { top: px(cs.marginTop), left: px(cs.marginLeft), width: px(cs.width), height: px(cs.height) };
  return r.width > 0 && r.height > 0 ? r : null;
}

// A media feature the browser does not understand parses to "not all".
function mqSupported(query) { return matchMedia(query).media !== 'not all'; }
function mq(query) { return mqSupported(query) ? matchMedia(query).matches : 'unsupported'; }

function rectOf(r) {
  return { x: px(r.x ?? r.left), y: px(r.y ?? r.top), width: px(r.width), height: px(r.height) };
}

function readJsSegments() {
  if ('viewport' in window && window.viewport && 'segments' in window.viewport) {
    const segs = window.viewport.segments;
    return segs ? Array.from(segs, rectOf) : [];
  }
  return 'unsupported';
}

function readLegacySegments() {
  if (typeof window.getWindowSegments === 'function') {
    try { return Array.from(window.getWindowSegments(), rectOf); } catch (e) { return 'error: ' + e.message; }
  }
  return 'unsupported';
}

function displayMode() {
  for (const m of ['fullscreen', 'standalone', 'minimal-ui', 'browser']) {
    if (matchMedia(`(display-mode: ${m})`).matches) return m;
  }
  return 'unknown';
}

function orientationKind() {
  return innerWidth >= innerHeight ? 'landscape' : 'portrait';
}

// Works out where the fold is from whatever the browser exposes.
function deriveFold(jsSegs, envSegs) {
  let segs = Array.isArray(jsSegs) && jsSegs.length >= 2 ? jsSegs : null;
  let source = 'window.viewport.segments';
  if (!segs) {
    const env = [envSegs.s00, envSegs.s01 || envSegs.s10].filter(Boolean);
    if (env.length === 2) {
      segs = env.map((r) => ({ x: r.left, y: r.top, width: r.width, height: r.height }));
      source = 'env(viewport-segment-*)';
    }
  }
  if (!segs) return { known: false };
  const [a, b] = segs;
  if (a.y + a.height <= b.y + 0.5) {
    return { known: true, source, layout: 'stacked (hinge horizontal)', axis: 'horizontal',
      hingeStart: px(a.y + a.height), hingeEnd: px(b.y), segments: segs };
  }
  return { known: true, source, layout: 'side-by-side (hinge vertical)', axis: 'vertical',
    hingeStart: px(a.x + a.width), hingeEnd: px(b.x), segments: segs };
}

// What the arcade's own layout code decides on this screen right now.
function arcadeLayout() {
  try {
    const L = computeLayout();
    const r = (x) => x && `${Math.round(x.x)},${Math.round(x.y)} ${Math.round(x.w)}×${Math.round(x.h)}`;
    return {
      mode: L.mode,
      'layout size': `${L.width}×${L.height}`,
      split: L.crease ? `${Math.round(L.crease.y)}px (${L.crease.source})` : 'none',
      game: r(L.game),
      pad: r(L.pad) || 'none',
    };
  } catch (e) { return { error: e.message }; }
}

function snapshot() {
  const vv = window.visualViewport;
  const jsSegs = readJsSegments();
  const envSegs = { s00: readEnvSegment('#m-seg00'), s01: readEnvSegment('#m-seg01'), s10: readEnvSegment('#m-seg10') };
  const posture = navigator.devicePosture;
  return {
    viewport: {
      inner: `${innerWidth}×${innerHeight}`,
      client: `${document.documentElement.clientWidth}×${document.documentElement.clientHeight}`,
      visual: vv ? `${px(vv.width)}×${px(vv.height)} scale ${px(vv.scale)} offset ${px(vv.offsetLeft)},${px(vv.offsetTop)}` : 'unsupported',
      screen: `${screen.width}×${screen.height} (avail ${screen.availWidth}×${screen.availHeight})`,
      devicePixelRatio: devicePixelRatio,
      '100dvh / svh / lvh': `${px($('#m-dvh').getBoundingClientRect().height)} / ${px($('#m-svh').getBoundingClientRect().height)} / ${px($('#m-lvh').getBoundingClientRect().height)}`,
    },
    orientation: {
      kind: orientationKind(),
      'screen.orientation': screen.orientation ? `${screen.orientation.type} ${screen.orientation.angle}°` : 'unsupported',
      'window.orientation': 'orientation' in window ? window.orientation : 'unsupported',
    },
    display: {
      'display-mode': displayMode(),
      'navigator.standalone': 'standalone' in navigator ? navigator.standalone : 'unsupported',
    },
    safeArea: readSafeArea(),
    fold: deriveFold(jsSegs, envSegs),
    arcade: arcadeLayout(),
    segments: {
      'window.viewport.segments': jsSegs,
      'getWindowSegments() (old)': readLegacySegments(),
      '(vertical-viewport-segments: 2)': mq('(vertical-viewport-segments: 2)'),
      '(horizontal-viewport-segments: 2)': mq('(horizontal-viewport-segments: 2)'),
      'env seg 0 0': envSegs.s00 || 'none',
      'env seg 0 1 (bottom)': envSegs.s01 || 'none',
      'env seg 1 0 (right)': envSegs.s10 || 'none',
    },
    posture: {
      'navigator.devicePosture': posture ? posture.type : 'unsupported',
      '(device-posture: folded)': mq('(device-posture: folded)'),
      '(device-posture: continuous)': mq('(device-posture: continuous)'),
    },
    input: {
      maxTouchPoints: navigator.maxTouchPoints,
      'most simultaneous touches seen': state.maxTouches,
      '(pointer: coarse)': matchMedia('(pointer: coarse)').matches,
      '(hover: hover)': matchMedia('(hover: hover)').matches,
      'navigator.vibrate': 'vibrate' in navigator,
      gamepads: state.gamepads.length ? state.gamepads : 'none connected',
    },
    crease: creaseInfo(),
  };
}

// One-line fingerprint of the layout-relevant state, used to log changes.
function signature(s) {
  const f = s.fold.known ? `${s.fold.layout} @${s.fold.hingeStart}-${s.fold.hingeEnd}` : 'no fold info';
  const sa = s.safeArea;
  return `${s.viewport.inner} ${s.orientation.kind} ${s.display['display-mode']} | ${f} | posture ${s.posture['navigator.devicePosture']} | safe ${sa.top}/${sa.right}/${sa.bottom}/${sa.left}`;
}

// ---------------------------------------------------------------- crease marker

function creaseKey() { return `${orientationKind()}-${innerWidth}x${innerHeight}`; }

function loadSavedCreases() {
  const c = vault.get(PLATFORM, 'device', CREASE_KEY, {});
  return c && typeof c === 'object' ? c : {};
}

function creaseInfo() {
  const len = state.axis === 'horizontal' ? innerHeight : innerWidth;
  const pos = state.creaseFrac * len;
  return {
    axis: state.axis,
    px: px(pos),
    percent: px(state.creaseFrac * 100),
    'offset from 50%': px(pos - len / 2),
    'saved for this size': loadSavedCreases()[creaseKey()] || 'no',
  };
}

function applySavedCrease() {
  const saved = loadSavedCreases()[creaseKey()];
  if (saved) { state.axis = saved.axis; state.creaseFrac = saved.frac; }
  else {
    // Start the marker where the arcade would split, so you can check it against the crease.
    let L = null;
    try { L = computeLayout(); } catch { /* ignore */ }
    if (L && L.crease) { state.axis = 'horizontal'; state.creaseFrac = Math.min(1, L.crease.y / innerHeight); }
  }
  placeCrease();
}

function placeCrease() {
  const horiz = state.axis === 'horizontal';
  creaseEl.classList.toggle('vertical', !horiz);
  creaseEl.style.top = horiz ? `${state.creaseFrac * 100}%` : '0';
  creaseEl.style.left = horiz ? '0' : `${state.creaseFrac * 100}%`;
  const c = creaseInfo();
  creaseLabel.textContent = `crease ${horiz ? 'y' : 'x'}=${c.px}px (${c.percent}%, ${c['offset from 50%'] >= 0 ? '+' : ''}${c['offset from 50%']}px from middle)`;
  $('#btn-axis').textContent = `Crease: ${state.axis}`;
}

const handle = creaseEl.querySelector('.crease-handle');
handle.addEventListener('pointerdown', (e) => {
  state.draggingCrease = true;
  handle.setPointerCapture(e.pointerId);
  e.stopPropagation();
});
handle.addEventListener('pointermove', (e) => {
  if (!state.draggingCrease) return;
  const frac = state.axis === 'horizontal' ? e.clientY / innerHeight : e.clientX / innerWidth;
  state.creaseFrac = Math.min(1, Math.max(0, frac));
  placeCrease();
});
const endDrag = () => { if (state.draggingCrease) { state.draggingCrease = false; refresh('crease moved'); } };
handle.addEventListener('pointerup', endDrag);
handle.addEventListener('pointercancel', endDrag);

// ---------------------------------------------------------------- overlay drawing

function resizeCanvas() {
  canvas.width = Math.round(innerWidth * devicePixelRatio);
  canvas.height = Math.round(innerHeight * devicePixelRatio);
}

function draw(s) {
  const W = innerWidth, H = innerHeight;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.font = '11px -apple-system, system-ui, sans-serif';

  // 50% guides
  ctx.strokeStyle = '#3fb7ff88';
  ctx.setLineDash([2, 6]);
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke();
  ctx.fillStyle = '#3fb7ff';
  ctx.fillText('50%', 4, H / 2 - 4);

  // safe area
  const sa = s.safeArea;
  ctx.strokeStyle = '#ffd34d';
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(sa.left + 0.5, sa.top + 0.5, W - sa.left - sa.right - 1, H - sa.top - sa.bottom - 1);
  ctx.setLineDash([]);

  // reported segments and hinge
  if (s.fold.known) {
    ctx.fillStyle = '#5fe0a022';
    ctx.strokeStyle = '#5fe0a0';
    for (const r of s.fold.segments) { ctx.fillRect(r.x, r.y, r.width, r.height); ctx.strokeRect(r.x + 1, r.y + 1, r.width - 2, r.height - 2); }
    ctx.fillStyle = '#ff4d6d55';
    const { hingeStart: a, hingeEnd: b } = s.fold;
    if (s.fold.axis === 'horizontal') ctx.fillRect(0, a, W, Math.max(1, b - a));
    else ctx.fillRect(a, 0, Math.max(1, b - a), H);
  }

  // touches
  for (const [, p] of state.pointers) {
    ctx.fillStyle = '#ffffff33';
    ctx.strokeStyle = '#fff';
    ctx.beginPath(); ctx.arc(p.x, p.y, 28, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff';
    const label = `${Math.round(p.x)},${Math.round(p.y)} (${Math.round((p.y / H) * 100)}% down)`;
    ctx.fillText(label, Math.min(p.x + 32, W - ctx.measureText(label).width - 4), Math.max(p.y - 32, 12));
  }
}

canvas.addEventListener('pointerdown', (e) => {
  state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (state.pointers.size > state.maxTouches) { state.maxTouches = state.pointers.size; scheduleRefresh(); }
  draw(lastSnapshot);
});
canvas.addEventListener('pointermove', (e) => {
  if (!state.pointers.has(e.pointerId)) return;
  state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  draw(lastSnapshot);
});
for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
  canvas.addEventListener(type, (e) => { state.pointers.delete(e.pointerId); draw(lastSnapshot); });
}

// ---------------------------------------------------------------- panel rendering

function fmt(v) {
  if (v === null || v === undefined) return String(v);
  if (typeof v === 'object') return JSON.stringify(v).replace(/"/g, '').replace(/,/g, ', ');
  return String(v);
}

function renderPanel(s) {
  const mode = s.display['display-mode'];
  const fold = s.fold.known
    ? `<span class="good">fold reported: ${s.fold.layout}, hinge ${s.fold.hingeStart}–${s.fold.hingeEnd}px (${s.fold.source})</span>`
    : `<span class="bad">fold not reported by the browser</span>`;
  const a = s.arcade;
  const arcade = a.mode === 'split' ? `arcade splits at ${a.split}` : `arcade layout: ${a.mode}`;
  $('#summary').innerHTML =
    `${s.viewport.inner} · ${s.orientation.kind} · ${mode}<br>${fold}<br>${escapeHtml(arcade)}<br>posture: ${s.posture['navigator.devicePosture']}`;

  const rows = [];
  for (const [group, obj] of Object.entries(s)) {
    rows.push(`<tr><td class="group" colspan="2">${group}</td></tr>`);
    for (const [k, v] of Object.entries(obj)) rows.push(`<tr><td>${k}</td><td>${escapeHtml(fmt(v))}</td></tr>`);
  }
  $('#details').innerHTML = rows.join('');

  $('#log').innerHTML = state.log.slice().reverse()
    .map((l) => `<li>${l.time} <b>${escapeHtml(l.event)}</b><br>${escapeHtml(l.sig)}</li>`).join('');
}

function escapeHtml(str) {
  return str.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
}

// ---------------------------------------------------------------- refresh loop

let lastSnapshot = null;
let pendingEvents = [];
let rafId = 0;

function scheduleRefresh(eventName) {
  if (eventName) pendingEvents.push(eventName);
  if (!rafId) rafId = requestAnimationFrame(() => { rafId = 0; refresh(); });
}

function refresh(eventName) {
  if (eventName) pendingEvents.push(eventName);
  resizeCanvas();
  placeCrease();
  const s = snapshot();
  lastSnapshot = s;
  const sig = signature(s);
  const events = [...new Set(pendingEvents)];
  pendingEvents = [];
  // Log layout changes, plus notable events (posture, orientation, saves) even when nothing moved.
  const notable = events.some((e) => !/resize|visible/.test(e));
  if (sig !== state.lastSig || notable) {
    state.log.push({ time: new Date().toLocaleTimeString(), event: events.join(', ') || 'change', sig });
    if (state.log.length > LOG_MAX) state.log.shift();
    state.lastSig = sig;
  }
  draw(s);
  renderPanel(s);
}

function onLayoutEvent(name) {
  return () => {
    // Orientation and fold changes settle over a few frames on iOS: measure now and again shortly after.
    scheduleRefresh(name);
    setTimeout(() => { applySavedCrease(); scheduleRefresh(); }, 350);
  };
}

addEventListener('resize', onLayoutEvent('resize'));
addEventListener('orientationchange', onLayoutEvent('orientationchange'));
screen.orientation?.addEventListener?.('change', onLayoutEvent('screen.orientation change'));
visualViewport?.addEventListener('resize', onLayoutEvent('visualViewport resize'));
navigator.devicePosture?.addEventListener?.('change', onLayoutEvent('devicePosture change'));
for (const q of ['(vertical-viewport-segments: 2)', '(horizontal-viewport-segments: 2)',
  '(device-posture: folded)', '(display-mode: standalone)']) {
  if (mqSupported(q)) matchMedia(q).addEventListener('change', onLayoutEvent(`media ${q}`));
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleRefresh('visible'); });

function readGamepads() {
  state.gamepads = Array.from(navigator.getGamepads?.() || []).filter(Boolean)
    .map((g) => `${g.id} (${g.mapping || 'no mapping'}, ${g.buttons.length} buttons, ${g.axes.length} axes)`);
}
addEventListener('gamepadconnected', () => { readGamepads(); scheduleRefresh('gamepad connected'); });
addEventListener('gamepaddisconnected', () => { readGamepads(); scheduleRefresh('gamepad disconnected'); });

// Block pinch-zoom and double-tap zoom on iOS (user-scalable=no is not enough).
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

// ---------------------------------------------------------------- buttons

function report() {
  return JSON.stringify({
    version: VERSION,
    at: new Date().toISOString(),
    userAgent: navigator.userAgent,
    now: snapshot(),
    savedCreases: loadSavedCreases(),
    log: state.log,
  }, null, 2);
}

function flash(btn, text) {
  const old = btn.textContent;
  btn.textContent = text;
  setTimeout(() => { btn.textContent = old; }, 1400);
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  const ok = document.execCommand('copy');
  ta.remove();
  return ok;
}

$('#btn-copy').addEventListener('click', async (e) => {
  flash(e.currentTarget, (await copyText(report())) ? 'Copied ✓' : 'Copy failed');
});

$('#btn-share').addEventListener('click', async (e) => {
  const text = report();
  if (navigator.share) {
    try { await navigator.share({ title: 'Fold Probe report', text }); return; } catch (err) { if (err.name === 'AbortError') return; }
  }
  flash(e.currentTarget, (await copyText(text)) ? 'Copied instead ✓' : 'Share failed');
});

$('#btn-split').addEventListener('click', (e) => {
  const split = $('#split');
  split.hidden = !split.hidden;
  e.currentTarget.classList.toggle('on', !split.hidden);
});

$('#btn-axis').addEventListener('click', () => {
  state.axis = state.axis === 'horizontal' ? 'vertical' : 'horizontal';
  state.creaseFrac = 0.5;
  refresh('crease axis changed');
});

$('#btn-save').addEventListener('click', (e) => {
  const all = loadSavedCreases();
  all[creaseKey()] = { axis: state.axis, frac: Math.round(state.creaseFrac * 10000) / 10000, px: creaseInfo().px };
  vault.set(PLATFORM, 'device', CREASE_KEY, all);
  refresh('crease saved');
  flash(e.currentTarget, 'Saved ✓');
});

$('#btn-clear').addEventListener('click', () => { state.log = []; state.lastSig = ''; refresh('log cleared'); });

$('#btn-hide').addEventListener('click', () => { $('#panel').hidden = true; $('#btn-show').hidden = false; });
$('#btn-show').addEventListener('click', () => { $('#panel').hidden = false; $('#btn-show').hidden = true; });

// ---------------------------------------------------------------- start

$('#version').textContent = VERSION;
readGamepads();
applySavedCrease();
refresh('start');

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
