// The platform server (server/, the real code) running on this machine for a test: a fresh SQLite database
// in a temporary folder, uvicorn on a free port. Needs uv (it installs Python and the server's packages on
// first use).
//
//   const srv = await startServer();   srv.url ('http://127.0.0.1:<port>')   ...   await srv.stop()
//   await srv.restart()   killed and started again (same address and database), as when a dyno crashes
//   srv.manage('shell', '-c', 'print(1)')   a manage.py command on its database: what it printed
//   startServer({ env: { LEASE_SECS: '3' } })   the server's settings from env (server/fold/settings.py)

import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';

const cwd = new URL('../../../server/', import.meta.url).pathname;

const freePort = () => new Promise((resolve, reject) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  s.on('error', reject);
});

export async function startServer({ env: more = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'fa-server-'));
  const env = { ...process.env, RATE_DEBUG_LOG: '5000', ...more, DATABASE_URL: `sqlite:///${join(dir, 'db.sqlite3')}`, DEBUG: '1', PYTHONUNBUFFERED: '1' };
  delete env.DJANGO_SECRET_KEY;
  const m = spawnSync('uv', ['run', '--quiet', 'python', 'manage.py', 'migrate', '-v0'], { cwd, env, encoding: 'utf8' });
  if (m.error || m.status !== 0) throw new Error(`server migrate failed: ${m.error?.message || m.stderr}`);
  const python = join(resolve(cwd, process.env.UV_PROJECT_ENVIRONMENT || '.venv'), 'bin/python');     // (made by uv just now)
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  let log = '', proc = null;
  async function run() {
    proc = spawn(python, ['-m', 'uvicorn', 'fold.asgi:application', '--host', '127.0.0.1', '--port', String(port), '--log-level', 'warning'], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    proc.stdout.on('data', (d) => { log += d; });
    proc.stderr.on('data', (d) => { log += d; });
    for (let i = 0; i < 150; i++) {
      try { const r = await fetch(`${url}/api/health`); if (r.ok) return; } catch { /* not yet */ }
      if (proc.exitCode != null) throw new Error(`server stopped: ${log}`);
      await new Promise((r) => setTimeout(r, 200));
    }
    proc.kill();
    throw new Error(`server didn't start: ${log}`);
  }
  const end = (sig) => new Promise((r) => {
    if (proc.exitCode != null || proc.signalCode) { r(); return; }
    const late = setTimeout(r, 3000);           // (cleared, or it keeps the test itself alive those 3 s)
    proc.once('exit', () => { clearTimeout(late); r(); });
    proc.kill(sig);
  });
  await run();
  const manage = (...args) => {
    const r = spawnSync(python, ['manage.py', ...args], { cwd, env, encoding: 'utf8', maxBuffer: 1 << 28 });
    if (r.status !== 0) throw new Error(`manage ${args[0]} failed: ${r.stderr}`);
    return r.stdout;
  };
  return { manage,
    url, port,
    get log() { return log; },
    async restart() { await end('SIGKILL'); await run(); },
    async stop() {
      await end('SIGKILL');       // (at once: nothing here outlives the test)
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
