// Land 4 (new worlds: land 3's ground with the eras' settlements, gen/ and eras/): the Cragmoor bots play
// land 3 (LAND in lib/cragmoor.mjs: most of their checks are about its ground), so this runs the bots whose
// places depend most on the settlements (the story and its libraries, the places and villages, exploring,
// playing, structures) on land 4 too. bots/cragmoor-eras.mjs checks the eras, towns and cities themselves.
// CRAG_LAND=4 tools/tests/run.sh cragmoor runs every bot on land 4.
//
//   node tools/tests/bots/cragmoor-land4.mjs

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { check, done } from '../lib/kit-stub.mjs';

const BOTS = ['cragmoor-story.mjs', 'cragmoor-places.mjs', 'cragmoor-places2.mjs', 'cragmoor-explore.mjs', 'cragmoor-play.mjs', 'cragmoor-structures.mjs'];
const runBot = (name) => new Promise((resolve) => {
  const file = fileURLToPath(new URL(name, import.meta.url));
  const p = spawn(process.execPath, [file], { env: { ...process.env, CRAG_LAND: '4' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  p.stdout.on('data', (b) => { out += b; }); p.stderr.on('data', (b) => { out += b; });
  p.on('close', (code) => resolve({ code, out }));
});

const results = await Promise.all(BOTS.map(runBot));
BOTS.forEach((name, i) => {
  const { code, out } = results[i];
  const fails = out.split('\n').filter((l) => /FAIL|Error/.test(l)).slice(0, 8).join('\n  ');
  const sum = out.trim().split('\n').pop();
  check(`land 4: ${name} passes`, code === 0, code === 0 ? sum : `exit ${code}\n  ${fails}`);
});
done();
