// files.json (the offline file list) must match the files on disk, or players' phones miss files offline.
import { execFileSync } from 'node:child_process';
try {
  execFileSync('node', ['tools/precache.mjs', '--check'], { stdio: 'pipe' });
  console.log('PASS files.json lists every file as it is now\n1/1 passed');
} catch (e) {
  console.log('FAIL files.json is stale: run node tools/precache.mjs\n' + (e.stdout || '') + (e.stderr || '') + '0/1 passed');
  process.exit(1);
}
