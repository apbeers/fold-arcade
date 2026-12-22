// A game straight from `npm run new` opens, plays, pauses, saves, resumes and works on a computer: the smoke
// tests every game gets (browser/screens, browser/saves), run on it in a copy of the checkout (lib/scaffold.mjs).
//
//   node tools/tests/browser/new-game.cjs

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { check, done, until } = require('../lib/browser.cjs');

(async () => {
  const { scaffold, failures } = await import('../lib/scaffold.mjs');
  const s = scaffold();
  let server;
  try {
    check('npm run new makes the game', s.ok, s.output.trim().split('\n')[0]);
    const out = path.join(s.dir, 'tools/tests/out');
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'server-root.txt'), s.dir);
    const port = await new Promise((r) => { const n = require('node:net').createServer().listen(0, '127.0.0.1', () => { const { port } = n.address(); n.close(() => r(port)); }); });
    server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: s.dir, stdio: 'ignore' });
    const env = { FOLD_BASE: `http://127.0.0.1:${port}/`, FOLD_GAMES: s.id };
    await until(async () => (await fetch(env.FOLD_BASE)).ok, 10000);
    for (const test of ['screens', 'saves']) {
      const r = await s.run(`tools/tests/browser/${test}.cjs`, env);
      check(`a new game passes browser/${test}`, r.code === 0 && r.out.includes(`${s.id}: `), failures(r));
    }
  } finally { server?.kill(); s.remove(); }
  done();
})();
