// Villagers' talk: barks. A few words in a bubble over a villager's head as you pass: the weather, your
// armour at night, a fire nearby, you hitting their hen, a friend's hello, the news they've heard; and now
// and then two neighbours chatting (overheard). No model: the game's own lines (lines.js), at once. Each
// phone shows its own, rate-limited (one every few seconds, each villager once a minute; the world
// recipe's talk.chattiness scales how often, 0: never).
//
//   tickBarks(dt)     the 'barks' system (every phone, sched.js)
//   bark(m, text)     a bubble over villager or creature m for a few seconds
//   drawBarks(ctx)    the bubbles (game.js's HUD, beside pets' names)

import { S, T, kk } from '../state.js';
import { LOOK } from '../climate.js';
import { fireDebug } from '../fire.js';
import { settings, vkey, hashOf, now } from './store.js';
import { personOf } from './people.js';
import { bondOf } from './bonds.js';
import { newsFor } from './gossip.js';
import { barkOf, chatterPair, newsLine } from './lines.js';
import { onEvent } from './events.js';
import { speak } from './voice.js';
import { effOpts } from '../eco.js';

const NEAR = 7, SHOW = 4.2;
export const bubbles = new Map();         // mob id -> { text, t, m }
const lastBy = new Map();                 // villager key -> when (game seconds)
let gcd = 2, t = 0, chatT = 20, pending = null, scanT = 0;
export const stats = { ms: 0, barks: 0, chats: 0 };
const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

const mobList = () => (T?.guest ? [...(T.mobs?.values?.() || [])] : S.mobs);
const isVillager = (m) => m && m.type === 'villager' && m.village && m.prof !== 'story';

export function bark(m, text, { force = false } = {}) {
  if (!m || !text) return false;
  bubbles.set(m.id, { text, t: SHOW + Math.min(3, text.length / 30), m });
  lastBy.set(m.village ? vkey(m) : m.id, t);
  stats.barks++;
  speak(text, m, { quiet: !force });
  return true;
}
// A harm to a town's animal: the nearest of its people says something at once (the host's event)
onEvent((ev) => {
  if (ev.k !== 'harm' || settings().chattiness <= 0) return;
  const m = nearestVillager(ev.x, ev.z, 20);
  if (m) bark(m, barkOf('harm', vkey(m), ev.i), { force: true });
});

export function tickBarks(dt) {
  if (!S || S.phase !== 'play' || T?.dedicated) return;
  const t0 = clock();
  t += dt;
  for (const [id, b] of bubbles) if ((b.t -= dt) <= 0) bubbles.delete(id);
  if (pending && (pending.t -= dt) <= 0) { bark(pending.m, pending.text); pending = null; }
  const ch = Math.max(0, Math.min(2, settings().chattiness ?? 1));
  if (!ch || S.reader || S.ui || effOpts(S.opts)?.villagers === 'quiet') { stats.ms += clock() - t0; return; }
  gcd -= dt; chatT -= dt;
  if ((scanT -= dt) > 0) { stats.ms += clock() - t0; return; }
  scanT = 0.5;
  const P = S.player;
  let near = null, nd = NEAR;
  for (const m of mobList()) {
    if (!isVillager(m) || bubbles.has(m.id)) continue;
    const d = Math.hypot(m.x - P.x, m.z - P.z);
    if (d < nd && Math.abs(m.y - P.y) < 4) { nd = d; near = m; }
  }
  if (near && gcd <= 0 && t - (lastBy.get(vkey(near)) ?? -1e9) > 60) {
    const text = barkFor(near);
    if (text) { bark(near, text); gcd = 8 / ch; }
  }
  if (chatT <= 0) { chatT = (40 + hashOf(now(), 'chat') * 40) / ch; overheard(); }
  stats.ms += clock() - t0;
}

// What villager m says as you pass, or null (often nothing: a nod is enough)
function barkFor(m) {
  const key = vkey(m), P = S.player, w = S.weather, form = w && (w.amt || 0) > 0.4 ? LOOK[w.kind]?.form : null;
  const night = (S.daylight ?? 1) < 0.25, armoured = (P.armor || []).some(Boolean);
  const salt = Math.floor(now() * 4);
  const fires = fireDebug.queue?.(), burning = (fires?.size ?? fires?.length ?? 0) > 0 && fireNear(m);
  if (burning) return barkOf('fire', key, salt);
  if (w?.kind === 'storm' && w.amt > 0.4) return barkOf('storm', key, salt);
  const p = personOf(m), b = bondOf(m);
  if (b.f <= -3) return barkOf('cross', key, salt);
  if (form === 'rain' || form === 'snow') return hashOf(key, salt) < 0.7 ? barkOf(form === 'rain' ? 'rain' : 'snow', key, salt) : null;
  if (night) return barkOf(armoured ? 'night' : 'nightBare', key, salt);
  if (b.f >= 3 && b.met >= 0) return barkOf('friend', key, salt);
  // the news they've heard (big or new to them)
  const news = newsFor(m, 1);
  if (news[0] && news[0].ev.imp >= 2 && now() - news[0].ev.d < 2 && hashOf(key, news[0].ev.i) < 0.6) return shortNews(newsLine(news[0], undefined, p));
  if (armoured && hashOf(key, salt) < 0.3) return barkOf('armour', key, salt);
  if (news[0]?.ev.k === 'drought') return barkOf('drought', key, salt);
  return hashOf(key, salt, 'hi') < 0.35 ? barkOf('hello', key, salt) : null;
}
const shortNews = (s) => (s.length > 90 ? `${s.slice(0, 87)}…` : s);
function fireNear(m) {
  const q = fireDebug.queue?.();
  if (!q) return false;
  let n = 0;
  for (const k of (q.keys ? q.keys() : q)) {
    const [x, , z] = String(k).split(',').map(Number);
    if (Math.hypot(x - m.x, z - m.z) < 30) return true;
    if (++n > 40) break;
  }
  return false;
}
function nearestVillager(x, z, max) {
  let best = null, bd = max;
  for (const m of mobList()) { if (!isVillager(m)) continue; const d = Math.hypot(m.x - x, m.z - z); if (d < bd) { bd = d; best = m; } }
  return best;
}
// Two neighbours near each other and near you, talking about the news
function overheard() {
  const P = S.player, list = mobList().filter((m) => isVillager(m) && !bubbles.has(m.id) && Math.hypot(m.x - P.x, m.z - P.z) < 12);
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (a.village !== b.village || Math.hypot(a.x - b.x, a.z - b.z) > 5) continue;
    const n = newsFor(a, 1)[0];
    if (!n) continue;
    const [x, y] = chatterPair(n, personOf(a), personOf(b));
    bark(a, x);
    pending = { m: b, text: y, t: 2.6 };
    stats.chats++;
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- drawing (the HUD)
export function drawBarks(ctx) {
  const three = kk?.three, P = S.player;
  if (!bubbles.size || !three?.camera || !three.THREE) return;
  const v = drawBarks.v ||= new three.THREE.Vector3();
  ctx.save();
  ctx.font = 'bold 6.5px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const [id, b] of bubbles) {
    const m = mobList().find((x) => x.id === id) || b.m;
    if (!m || Math.hypot(m.x - P.x, m.z - P.z) > 20) continue;
    v.set(m.x, m.y + (m.h || 1.8) + 0.6, m.z).project(three.camera);
    if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) continue;
    const x = (v.x + 1) / 2 * 320, y = (1 - v.y) / 2 * 225;
    const lines = wrap(ctx, b.text, 96).slice(0, 3);
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 8, h = lines.length * 8 + 4;
    const top = Math.max(42, Math.min(190 - h, y - h - 4));
    ctx.globalAlpha = Math.min(1, b.t * 2);
    ctx.fillStyle = '#fffbefe8'; ctx.fillRect(x - w / 2, top, w, h);
    ctx.fillStyle = '#3a2a14'; ctx.fillRect(x - 2, top + h, 4, 2);
    lines.forEach((l, i) => ctx.fillText(l, x, top + 6 + i * 8));
  }
  ctx.restore();
}
function wrap(ctx, s, width) {
  const out = []; let line = '';
  for (const word of String(s).split(' ')) { const t2 = line ? `${line} ${word}` : word; if (ctx.measureText(t2).width > width && line) { out.push(line); line = word; } else line = t2; }
  if (line) out.push(line);
  return out;
}
export const barksDebug = { barkFor, overheard, reset: () => { bubbles.clear(); lastBy.clear(); gcd = 0; t = 0; chatT = 0; pending = null; scanT = 0; }, get gcd() { return gcd; } };
