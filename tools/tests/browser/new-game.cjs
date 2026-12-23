// A game straight from `npm run new` opens, plays, pauses, saves, resumes and works on a computer: the smoke
// tests every game gets (browser/screens, browser/saves), run on it in a copy of the checkout (lib/scaffold.mjs).
//
//   node tools/tests/browser/new-game.cjs

const fs = require('node:fs');
const path = require('node:path');
const { check, done } = require('../lib/browser.cjs');

(async () => {
  const { scaffold, failures } = await import('../lib/scaffold.mjs');
  const s = scaffold();
  let server;
  try {
    check('npm run new makes the game', s.ok, s.output.trim().split('\n')[0]);
    const out = path.join(s.dir, 'tools/tests/out');
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'server-root.txt'), s.dir);
    server = await (await import('../../serve.mjs')).serve({ root: s.dir });
    const env = { FOLD_BASE: `http://127.0.0.1:${server.port}/`, FOLD_GAMES: s.id };
    for (const test of ['screens', 'saves']) {
      const r = await s.run(`tools/tests/browser/${test}.cjs`, env);
      check(`a new game passes browser/${test}`, r.code === 0 && r.out.includes(`${s.id}: `), failures(r));
    }
  } finally { server?.close(); s.remove(); }
  done();
})();
