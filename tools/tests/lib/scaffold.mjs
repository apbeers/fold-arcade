// A copy of this checkout in a temporary folder with a game just made by `npm run new`, so tests can run the
// real thing without touching this checkout: const s = scaffold(); s.dir, s.id, s.run('tools/tests/...', env), s.remove().
import { cpSync, existsSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '../../..');

export function scaffold(id = 'new-game', title = 'It\'s a "New" Game') {
  const dir = mkdtempSync(join(tmpdir(), 'fa-new-game-'));
  const git = (...a) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' }).stdout;
  for (const f of spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).stdout.split('\n')) {
    if (f && existsSync(join(ROOT, f))) cpSync(join(ROOT, f), join(dir, f), { recursive: true });
  }
  if (existsSync(join(ROOT, 'node_modules'))) symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  git('init', '-q');
  git('add', '-A');
  const made = spawnSync('npm', ['run', '--silent', 'new', '--', id, title], { cwd: dir, encoding: 'utf8' });
  return {
    dir, id, title, ok: made.status === 0, output: made.stdout + made.stderr,
    changed: () => git('status', '--porcelain', '--untracked-files=all').split('\n').filter((l) => /^(\?\?|.[MD])/.test(l)).map((l) => l.slice(3)),
    // run one of the copy's scripts with node: { code, out }
    run: (file, env = {}) => new Promise((resolve) => {
      const p = spawn('node', [join(dir, file)], { cwd: dir, env: { ...process.env, ...env } });
      let out = '';
      p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
      p.on('close', (code) => resolve({ code, out }));
    }),
    remove: () => rmSync(dir, { recursive: true, force: true }),
  };
}
export const failures = (r) => (r.code === 0 ? r.out.trim().split('\n').pop() : r.out.split('\n').filter((l) => l && !l.startsWith('PASS')).slice(0, 6).join(' | '));
