// The world worker: keeps every open online server's world running, with the game's own code
// (docs/online.md). It connects to Django's host socket and hosts whatever rooms Django opens.
//
//   WORLD_URL=ws://127.0.0.1:8000 WORLD_TOKEN=… node world/main.mjs
//
// Env: WORLD_URL (ws:// or http:// base, no path), WORLD_TOKEN, GAME_ROOT (the folder holding games/
// and kit/; default ../game if present, else the repo root), TICK_HZ (30), SAVE_SECS (60).
// Node 22's built-in WebSocket client; no npm packages.

import { createWorldHost } from './host.mjs';

const base = (process.env.WORLD_URL || 'ws://127.0.0.1:8000').replace(/^http/, 'ws').replace(/\/+$/, '');
const token = process.env.WORLD_TOKEN || '';
const log = (...a) => console.log('[world]', ...a);
if (!token) log('WORLD_TOKEN is not set: Django will refuse the connection');
if (typeof WebSocket !== 'function') { console.error('[world] this Node has no WebSocket client: use Node 22 or newer'); process.exit(1); }

let ws = null, backoff = 1000, everConnected = false, stopping = false;
const outbox = [];
const send = (op) => {
  const text = JSON.stringify(op);
  if (ws?.readyState === 1) ws.send(text);
  else if (op.op !== 'db') outbox.push(text);      // storage requests fail instead (they time out)
  else throw new Error('not connected');
};
const host = createWorldHost({ send, log });

function connect() {
  if (stopping) return;
  const url = `${base}/ws/host/?token=${encodeURIComponent(token)}`;
  log(`connecting to ${base}/ws/host/`);
  let sock;
  try { sock = new WebSocket(url); } catch (e) { log('bad WORLD_URL:', e.message); retry(); return; }
  ws = sock;
  sock.onopen = () => {
    log('connected');
    backoff = 1000;
    if (everConnected) host.reconnected().catch(() => {});
    everConnected = true;
    for (const t of outbox.splice(0)) sock.send(t);
  };
  sock.onmessage = (e) => {
    let op;
    try { op = JSON.parse(typeof e.data === 'string' ? e.data : Buffer.from(e.data).toString()); } catch { return; }
    try { host.handle(op); } catch (err) { log('handling', op?.op, 'failed:', err?.stack || err); }
  };
  sock.onerror = () => {};
  sock.onclose = (e) => {
    if (ws === sock) ws = null;
    host.disconnected();
    log(`disconnected (${e.code}${e.reason ? ` ${e.reason}` : ''})`);
    retry();
  };
}
function retry() {
  if (stopping) return;
  setTimeout(connect, backoff);
  backoff = Math.min(backoff * 2, 30000);
}

async function shutdown(sig) {
  if (stopping) return;
  stopping = true;
  log(`${sig}: saving every world`);
  const t = setTimeout(() => process.exit(0), 20000);
  try { await host.stopAll(); } catch { /* best effort */ }
  clearTimeout(t);
  try { ws?.close(); } catch { /* gone */ }
  process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (e) => log('unhandled:', e?.stack || e));

// keep the process alive (room timers are unref'd)
setInterval(() => {}, 1 << 30);
connect();
