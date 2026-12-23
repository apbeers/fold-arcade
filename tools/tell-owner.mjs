// The last step of .github/workflows/after-push.yml: a failure reaches the repository's owner by itself. One issue: opened
// at the first failure (assigned to them, so GitHub mails it), a comment at each further one, closed at the first green
// run. The repository is public, and so is all of this: commits, test names, a link to the run.
//
//   node tools/tell-owner.mjs <success|failure> <the commit that last passed, or all>     (DRY=1: only says what)

import { execFileSync } from 'node:child_process';

const [result, base] = process.argv.slice(2);
const TITLE = 'Tests failed after a push';
const { GITHUB_REPOSITORY: repo, GITHUB_REPOSITORY_OWNER: owner, GITHUB_SHA: sha = '', GITHUB_RUN_ID: id, GITHUB_SERVER_URL: site = 'https://github.com', DRY } = process.env;
const run = `${site}/${repo}/actions/runs/${id}`;
const gh = (path, ...a) => execFileSync('gh', ['api', `repos/${repo}/${path}`, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
const send = (path, method, body) => {
  if (DRY) { console.log(`${method} ${path}\n${JSON.stringify(body, null, 1).replaceAll('\\n', '\n')}`); return {}; }
  return JSON.parse(execFileSync('gh', ['api', `repos/${repo}/${path}`, '--method', method, '--input', '-'], { encoding: 'utf8', input: JSON.stringify(body) }));
};

const issue = JSON.parse(gh('issues?state=open&per_page=100')).find((i) => i.title === TITLE && !i.pull_request && i.user.login === 'github-actions[bot]')?.number;

if (result === 'success') {
  if (!issue) console.log('all passed, and no issue is open');
  else {
    send(`issues/${issue}/comments`, 'POST', { body: `All pass again, with ${sha.slice(0, 7)}: ${run}` });
    send(`issues/${issue}`, 'PATCH', { state: 'closed', state_reason: 'completed' });
    console.log(`closed #${issue}`);
  }
  process.exit(0);
}

// the pushes since it last passed, and what failed in this run
let commits = '';
try { commits = execFileSync('git', ['log', '--format=%h %s', '-n', '30', base === 'all' || !base ? '-1' : `${base}..HEAD`], { encoding: 'utf8' }).trim(); } catch { commits = sha.slice(0, 7); }
const failed = [];
for (const j of JSON.parse(gh(`actions/runs/${id}/jobs`)).jobs.filter((j) => j.conclusion === 'failure')) {
  let lines = [];
  try { lines = gh(`actions/jobs/${j.id}/logs`).split('\n').map((l) => l.replace(/^[\dTZ:.-]+ /, '')); } catch { /* the link below says it */ }
  const said = lines.filter((l) => /^(== FAIL|FAIL |TIMED OUT|FAILED)/.test(l)).map((l) => l.slice(0, 200));
  failed.push(`${j.name}${said.length ? '' : ': see the run'}`, ...[...new Set(said)].slice(0, 25).map((l) => `  ${l}`));
}
const block = (t) => '```\n' + t.replaceAll('```', "'''") + '\n```';      // (in a block nobody is notified by an @)
const body = `The tests that run after a push failed at ${sha.slice(0, 7)}. What is live passed its own tests before it went out.\n\n`
  + `**Pushed since they last passed** (one of these did it):\n${block(commits)}\n**What failed:**\n${block(failed.join('\n') || 'see the run')}\n${run}\n\n`
  + 'To see it: `tools/tests/run.sh <part of the test\'s path>`. This issue closes by itself when a push passes.';
if (issue) { send(`issues/${issue}/comments`, 'POST', { body }); console.log(`added to #${issue}`); }
else console.log(`opened #${send('issues', 'POST', { title: TITLE, body, assignees: [owner] }).number}`);
