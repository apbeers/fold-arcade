// The platform server (server/, the real code) running on this machine for a test: a fresh SQLite database
// in a temporary folder, uvicorn on a free port. Needs uv (it installs Python and the server's packages on
// first use).
//
//   const srv = await startServer();   srv.url ('http://127.0.0.1:<port>')   ...   await srv.stop()
//   startServer({ env: { LEASE_SECS: '3' } })   the server's settings from env (server/fold/settings.py)

import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';

const cwd = new URL('../../../server/', import.meta.url).pathname;

const freePort = () => new Promise((resolve, reject) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  s.on('error', reject);
});

export async function startServer({ env: more = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'fa-server-'));
  const env = { ...process.env, ...more, DATABASE_URL: `sqlite:///${join(dir, 'db.sqlite3')}`, DEBUG: '1', PYTHONUNBUFFERED: '1' };
  delete env.DJANGO_SECRET_KEY;
  const m = spawnSync('uv', ['run', '--quiet', 'python', 'manage.py', 'migrate', '-v0'], { cwd, env, encoding: 'utf8' });
  if (m.error || m.status !== 0) throw new Error(`server migrate failed: ${m.error?.message || m.stderr}`);
  const port = await freePort();
  const proc = spawn('uv', ['run', '--quiet', 'uvicorn', 'fold.asgi:application', '--host', '127.0.0.1', '--port', String(port), '--log-level', 'warning'], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  proc.stdout.on('data', (d) => { log += d; });
  proc.stderr.on('data', (d) => { log += d; });
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 150; i++) {
    try { const r = await fetch(`${url}/api/health`); if (r.ok) break; } catch { /* not yet */ }
    if (proc.exitCode != null) throw new Error(`server stopped: ${log}`);
    await new Promise((r) => setTimeout(r, 200));
    if (i === 149) { proc.kill(); throw new Error(`server didn't start: ${log}`); }
  }
  return {
    url, port,
    get log() { return log; },
    async stop() {
      proc.kill('SIGTERM');
      await new Promise((r) => { if (proc.exitCode != null) r(); else proc.once('exit', r); setTimeout(r, 3000); });
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
