// The phone's debug log (kit/clientlog.js): queued on the phone while offline, sent when it can, never a code,
// token, chat line, SDP or address in it, and never in the way.
//
//   node tools/tests/bots/kit-clientlog.mjs

import { createClientLog, redact } from '../../../kit/clientlog.js';
import { createVault } from '../../../kit/vault.js';
import { createCloud } from '../../../kit/vault-cloud.js';
import { WORDS } from '../../../kit/codes.js';
import { startServer } from '../lib/platform-server.mjs';
import { check, done } from '../lib/kit-stub.mjs';

const word = (i) => WORDS[i * 7];
const code = [0, 1, 2, 3].map(word).join(' ');
const token = 'Ab3dEf6hIj9kLm2nOp5qRs8tUv1wXy4zAb3dEf6h';
const secrets = [code, code.replaceAll(' ', '-'), token, '203.0.113.9', '2001:db8::7', 'a=candidate', 'meet me at the cave'];
const nasty = { message: `bad ${code} #w=${code.replaceAll(' ', '-')} Bearer ${token} 203.0.113.9 2001:db8::7`,
  code, token, text: 'meet me at the cave', chat: 'meet me at the cave', sdp: 'v=0\r\na=candidate:1', deep: { error: `v=0\r\na=candidate:1 ${token}` } };

const v = createVault({ local: null, idb: null, report: false });
let sent = [], up = false;
const log = createClientLog(v, { post: async (body) => { if (!up) return false; sent.push(body); return true; }, delay: 5, gap: 5 });
const id = log.join('typed');
log.add('join.step', nasty, { world: '3f2b8c1a-9d4e-4a2b-8c1d-0123456789ab' });
log.add('join.step', nasty, { world: '3f2b8c1a-9d4e-4a2b-8c1d-0123456789ab' });
const queued = () => JSON.stringify(v.get('platform', 'device', 'debuglog', []));
check('events wait on the phone (the same one twice over counts once)', log.pending() === 2, queued());
check('nothing secret is kept on the phone', secrets.every((s) => !queued().includes(s)) && queued().includes('[code]'), queued());
await log.flush();
check('a send that fails keeps them', log.pending() === 2 && !sent.length);
check('a join id is short and carried by every event', /^j-[a-z0-9]{8}$/.test(id) && v.get('platform', 'device', 'debuglog', []).every((e) => e.join === id));
up = true;
const log2 = createClientLog(v, { post: async (b) => { sent.push(b); return true; }, delay: 5, gap: 5 });    // the next page
check('the next page still knows the join attempt', log2.joinId() === id);
await log2.flush();
check('then they are sent with the kit version and platform, and leave the queue', sent.length === 1 && sent[0].events.length === 2 && /^kit /.test(sent[0].kit) && !!sent[0].platform && log2.pending() === 0, JSON.stringify(sent[0]).slice(0, 200));
check('nothing secret is sent', secrets.every((s) => !JSON.stringify(sent).includes(s)));
check('ordinary text and ids are left alone', redact('world 3f2b8c1a-9d4e-4a2b-8c1d-0123456789ab at 12:34:56, epoch 3') === 'world 3f2b8c1a-9d4e-4a2b-8c1d-0123456789ab at 12:34:56, epoch 3');
for (let i = 0; i < 400; i++) log.add('flood', { i });
check('the queue on the phone is bounded', log.pending() <= 150, log.pending());
check('a broken store breaks nothing', (() => { const l = createClientLog({ get() { throw new Error('x'); }, set() { throw new Error('y'); } }, { post: async () => true }); l.add('a'); l.join('b'); return true; })());
log.stop(); log2.stop();

// against the real server: a phone's events arrive, and a failed join call is one of them
let srv;
try { srv = await startServer({}); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
try {
  const cv = createVault({ local: null, idb: null, report: false });
  const cloud = createCloud(cv, { url: srv.url });
  cloud.setName('Ann');
  await cloud.player();
  cloud.log.join('typed');
  let why = null;
  await cloud.joinInvite(code).catch((e) => { why = e.code; });
  check('a refused code is logged on the phone', why === 'code_invalid' && JSON.stringify(cv.get('platform', 'device', 'debuglog', [])).includes('api.fail'), why);
  await cloud.log.flush();
  check('and the server takes the phone’s log', cloud.log.pending() === 0, cloud.log.pending());
  cloud.stop();
} catch (e) { check('no errors', false, e.stack); } finally { await srv.stop(); }
done();
process.exit();
