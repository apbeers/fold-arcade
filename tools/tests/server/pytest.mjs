// Runs the platform server's tests (server/tests, pytest in parallel on SQLite) so tools/tests/run.sh can
// treat them as one more test file: `tools/tests/run.sh server`. Needs uv (it installs Python and the
// server's packages on first use). CI runs the same tests on Postgres (.github/workflows/server.yml).
import { spawnSync } from 'node:child_process';

const cwd = new URL('../../../server/', import.meta.url).pathname;
const env = { ...process.env };
for (const k of ['DATABASE_URL', 'DJANGO_SECRET_KEY', 'DEBUG']) delete env[k]; // laptop settings: SQLite
const r = spawnSync('uv', ['run', '--quiet', 'pytest', '-q', '-p', 'no:warnings'], { cwd, env, encoding: 'utf8' });
if (r.error) { console.log(`FAIL server tests: ${r.error.message} (install uv: https://docs.astral.sh/uv/)`); process.exit(1); }
const out = (r.stdout + r.stderr).split('\n').filter((l) => !/UV_NATIVE_TLS|bringing up nodes/.test(l));
if (r.status !== 0) console.log(out.join('\n'));
console.log(r.status === 0 ? `PASS server: ${out.filter(Boolean).pop()}` : 'FAIL server tests');
process.exit(r.status ?? 1);
