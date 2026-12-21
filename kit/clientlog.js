// The phone's half of the debug log: what happened while joining or playing online, so a join that fails can
// be read afterwards (server/AGENTS.md, "The debug log"). Events are queued on this phone (the vault's
// device-only store) and sent to the server when there's a connection. Nothing ever waits for it, a failure
// is silent, and no code, token, chat line, SDP or address goes in (redact below; the server checks again).
//
//   const log = createClientLog(vault, { post, enabled })     (vault-cloud makes one: cloud.log)
//   log.add('room.entered', { here: 2 }, { level, world, join })
//   log.join('friend')   a new join attempt: its id goes with every event (and to the server and the host) for
//                        15 minutes, across the page change into the game.   log.joinId()   log.flush()

import { PLATFORM } from './vault.js';
import { WORDS } from './codes.js';
import { KIT_VERSION, buildInfo } from './version.js';

const KEEP = 150;               // events waiting on the phone at most (the oldest go first)
const BATCH = 40;
const JOIN_MS = 15 * 60000;
const SAME_MS = 20000;          // the same event again within this is left out
const BANNED = new Set(['code', 'invite', 'token', 'secret', 'password', 'authorization', 'cookie', 'sdp', 'candidate', 'text', 'chat', 'link', 'data', 'ip']);
const WORD_SET = new Set(WORDS);
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function redact(value) {
  let s = String(value);
  if (/(^|\n)v=0\r?\n|a=candidate|a=ice-|a=fingerprint|candidate:\S+ \d/.test(s)) return '[sdp]';
  s = s.replace(/#[pwfa]=[^\s"'&]*/gi, '[link]').replace(/\bbearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [token]');
  // three or more words from the code list in a row: a code
  const cuts = [];
  let run = [];
  const close = () => { if (run.length >= 3) cuts.push([run[0].index, run[run.length - 1].index + run[run.length - 1][0].length]); run = []; };
  for (const m of s.matchAll(/[A-Za-z]+/g)) {
    if (!WORD_SET.has(m[0].toLowerCase())) { close(); continue; }
    const last = run[run.length - 1];
    if (last && !/^(?:[^A-Za-z0-9]|%20|%2d){1,8}$/i.test(s.slice(last.index + last[0].length, m.index))) close();
    run.push(m);
  }
  close();
  for (const [a, b] of cuts.reverse()) s = `${s.slice(0, a)}[code]${s.slice(b)}`;
  return s.replace(/(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{32,}(?![A-Za-z0-9_-])/g, (m) => (UUID.test(m) ? m : '[secret]'))
    .replace(/(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g, '[ip]')
    .replace(/(?<![\w:])(?:(?:[0-9a-f]{1,4}:){4,7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:)*[0-9a-f]{0,4}::(?:[0-9a-f]{1,4}:)*[0-9a-f]{0,4})(?![\w:])/gi, '[ip]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]');
}
function clean(v, depth = 0) {
  if (v == null || typeof v === 'number' || typeof v === 'boolean') return v;
  if (typeof v === 'object') {
    if (depth > 2) return '…';
    if (Array.isArray(v)) return v.slice(0, 20).map((x) => clean(x, depth + 1));
    return Object.fromEntries(Object.entries(v).slice(0, 20).filter(([k]) => !BANNED.has(k.toLowerCase())).map(([k, x]) => [k, clean(x, depth + 1)]));
  }
  return redact(redact(v).slice(0, 300));
}

export function platformName(nav = typeof navigator !== 'undefined' ? navigator : null) {
  const ua = nav?.userAgent || '';
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && nav?.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return typeof document === 'undefined' ? 'node' : 'desktop';
}

export function createClientLog(v, { post, enabled = () => true, delay = 1500, gap = 3000 } = {}) {
  let timer = 0, sending = false, lastSent = 0, holdUntil = 0;
  const recent = new Map();
  const read = (key, d) => { try { return v.get(PLATFORM, 'device', key, d); } catch { return d; } };
  const write = (key, x) => { try { v.set(PLATFORM, 'device', key, x); } catch { /* storage full: the log gives way */ } };
  const queue = () => { const q = read('debuglog', []); return Array.isArray(q) ? q : []; };
  let seq = queue().reduce((n, e) => Math.max(n, e.n || 0), 0);

  function joinId() {
    const j = read('debugjoin', null);
    return j && Date.now() - j.at < JOIN_MS ? j.id : '';
  }
  function add(kind, detail = {}, { level = 'info', world = null, join = null } = {}) {
    try {
      if (!enabled()) return;
      const d = clean(detail);
      const { secs, ms, ...same } = d;     // (timings don't make an event a new one)
      const key = `${kind}|${world}|${JSON.stringify(same)}`, now = Date.now();
      if (now - (recent.get(key) || 0) < SAME_MS) return;
      if (recent.size > 200) recent.clear();
      recent.set(key, now);
      const q = queue();
      q.push({ n: ++seq, at: now, kind, level, join: join || joinId(), ...(world ? { world } : {}), detail: d });
      write('debuglog', q.slice(-KEEP));
      later(delay);
    } catch { /* never in the way */ }
  }
  function join(how) {
    const id = `j-${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}`;
    try { if (!enabled()) return ''; write('debugjoin', { id, at: Date.now() }); } catch { return ''; }
    add('join.start', { how });
    return id;
  }
  function later(ms) {
    if (timer) return;
    timer = setTimeout(() => { timer = 0; flush(); }, Math.max(ms, gap - (Date.now() - lastSent), holdUntil - Date.now()));
    timer.unref?.();
  }
  async function flush() {
    if (sending || !post || !enabled() || Date.now() < holdUntil) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;    // (the 'online' event flushes)
    const batch = queue().slice(0, BATCH);
    if (!batch.length) return;
    sending = true;
    lastSent = Date.now();
    let ok = false;
    try {
      const build = await buildInfo().catch(() => null);
      ok = await post({
        kit: KIT_VERSION, sha: build?.sha || 'dev', platform: platformName(),
        standalone: typeof navigator !== 'undefined' && (navigator.standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches)),
        online: typeof navigator === 'undefined' || navigator.onLine !== false,
        visible: typeof document === 'undefined' || !document.hidden,
        events: batch.map(({ n, at, ...e }) => ({ ...e, ago: (Date.now() - at) / 1000 })),
      });
    } catch { ok = false; }
    sending = false;
    if (ok) {
      const sent = new Set(batch.map((e) => e.n));
      write('debuglog', queue().filter((e) => !sent.has(e.n)));
      if (queue().length) later(gap);
    } else holdUntil = Date.now() + 30000;      // no server, or it said no: kept for later
  }
  return { add, join, joinId, flush, later, pending: () => queue().length, stop() { clearTimeout(timer); timer = 0; } };
}
