// Land 2 (worlds made before land 3) again: the Cragmoor bots play land 3, the land of every new world
// (LAND in lib/cragmoor.mjs), so this runs the bots whose places depend most on the land (the story and
// Emberhold, the places, exploring) on land 2 too, for the players whose worlds are older.
// bots/cragmoor-biomes.mjs checks land 2's ground byte for byte. CRAG_LAND=2 tools/tests/run.sh cragmoor
// runs every bot on land 2.
//
//   node tools/tests/bots/cragmoor-land2.mjs

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { check, done } from '../lib/kit-stub.mjs';

const BOTS = ['cragmoor-story.mjs', 'cragmoor-places2.mjs', 'cragmoor-explore.mjs'];
const runBot = (name) => new Promise((resolve) => {
  const file = fileURLToPath(new URL(name, import.meta.url));
  const p = spawn(process.execPath, [file], { env: { ...process.env, CRAG_LAND: '2' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  p.stdout.on('data', (b) => { out += b; }); p.stderr.on('data', (b) => { out += b; });
  p.on('close', (code) => resolve({ code, out }));
});

const results = await Promise.all(BOTS.map(runBot));
BOTS.forEach((name, i) => {
  const { code, out } = results[i];
  const fails = out.split('\n').filter((l) => /FAIL|Error/.test(l)).slice(0, 8).join('\n  ');
  const sum = out.trim().split('\n').pop();
  check(`land 2: ${name} passes`, code === 0, code === 0 ? sum : `exit ${code}\n  ${fails}`);
});
done();
