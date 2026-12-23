// A save file made by Django (server/saves/files.py) opens in Settings, Restore on a phone, and a phone's backup goes back
// in through Django: the same format both ways, against the real platform server and real vaults.
//
//   node tools/tests/bots/kit-save-files.mjs

import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createVault } from '../../../kit/vault.js';
import { createCloud } from '../../../kit/vault-cloud.js';
import { makeWorlds } from '../../../kit/storage.js';
import { describeBackup } from '../../../kit/backup.js';
import { startServer } from '../lib/platform-server.mjs';
import { check, done } from '../lib/kit-stub.mjs';

let srv;
try { srv = await startServer({ env: { RATE_CODES: '1000' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
const dir = mkdtempSync(join(tmpdir(), 'fa-files-')), file = join(dir, 'f.json');
const phone = () => {
  const v = createVault({ local: null, idb: null, report: false }), c = createCloud(v, { url: srv.url, socket: false });
  return { v, c, worlds: makeWorlds('cragmoor', v, c), at: (id) => v.store('cragmoor', `world.${id}`) };
};
const sync = async (...ps) => { for (const p of ps) await p.c.syncNow(); };
const django = (code) => srv.manage('shell', '-c', `from saves import files\nfrom accounts.models import Player\nfrom worlds.models import World\nfrom django.core.files import File\n${code}`);
const take = (id) => { const t = django(`p = Player.objects.get(pk="${id}")\nprint("@@" + files.export(p.stores.all(), [m.world for m in p.memberships.all()], p).read().decode())`); return t.slice(t.indexOf('@@') + 2).trim(); };
try {
  // Ann: a game's saves, a world the phone knows by an old id of its own, one she has archived
  const ann = phone(), wid = 'wlegacy01', key = 'odd key, é';
  await sync(ann);
  await ann.v.write('snake', 'save', 'slot', { v: 1, data: { score: 7, cells: new Uint8Array([1, 2, 250]) } });
  ann.v.set('snake', 'scores', 'list', [{ score: 40, at: 1 }]);
  await ann.at(wid).set('meta', { name: 'Ours', savedAt: Date.now() - 1000 }); await ann.at(wid).set(key, new Uint16Array([9, 60000])); await ann.at(wid).set('0,0', 'house');
  const old = ann.worlds.newId();
  await ann.at(old).set('meta', { name: 'Old one', savedAt: 1 });
  await ann.worlds.name(old, 'Old one'); await sync(ann); await ann.worlds.remove(old, { everyone: true }); await sync(ann);
  const uuid = (await ann.c.worldInfo('cragmoor', wid)).uuid, code = await ann.c.playerCode(), me = ann.c.player().id;
  const text = take(me), whole = JSON.parse(text);
  check('a file from Django is a backup the app knows', describeBackup(text)?.old === false && whole.big.length >= 4 && whole.small.length >= 1, JSON.stringify(describeBackup(text)));
  check('…with the archived world marked, and no code or token in it', whole.archived.length === 1 && whole.archived[0][1].name === 'Old one' && !text.includes(code.code || code) && !text.includes(ann.v.get('platform', 'device', 'cloud').token), JSON.stringify([whole.archived, code]));

  // on a phone with nothing on it, never online
  const plane = phone(); plane.c.configure({ url: 'http://127.0.0.1:9' });
  const n = await plane.v.restore(whole);
  const slot = await plane.v.read('snake', 'save', 'slot'), odd = await plane.at(uuid).get(key);
  check('it opens on a new phone: every save, number arrays too', n >= 5 && slot.data.score === 7 && slot.data.cells instanceof Uint8Array && slot.data.cells[2] === 250 && odd instanceof Uint16Array && odd[1] === 60000 && plane.v.get('snake', 'scores', 'list')[0].score === 40);
  check('…its world is listed, the archived one isn’t', (await plane.worlds.ids()).join() === uuid);

  // on the phone it came from: the world it has under its own id is the same world
  await ann.at(wid).set('0,0', 'rubble'); await sync(ann);
  await ann.v.restore(whole); await sync(ann);
  check('restored where the world has another id, it’s that world, not a second one', (await ann.worlds.ids()).join() === wid && await ann.at(wid).get('0,0') === 'house', await ann.worlds.ids());
  const tab = phone(); await tab.c.signIn(code.code || code); await sync(tab);
  await tab.v.restore(await ann.v.dump()); await sync(tab);
  check('…and the other way round', (await tab.worlds.ids()).join() === uuid, await tab.worlds.ids());

  // and back in: a phone's backup, through Django
  writeFileSync(file, JSON.stringify({ kind: 'fold-arcade-backup', version: 2, at: '', ...(await ann.v.dump()) }));
  await ann.at(wid).set('0,0', 'lava'); await ann.at(wid).set('5,5', 'more lava'); await sync(ann);
  const fresh = phone(); await fresh.c.signIn(code.code || code); await sync(fresh);
  const put = django(`files.import_world(World.objects.get(pk="${uuid}"), files.read(File(open(${JSON.stringify(file)}, "rb"))))\nprint("in")`);
  check('Django finds the world in a phone’s backup by the id the phone gave it', /^in$/m.test(put), put);
  await sync(ann, fresh);
  for (const [p, id] of [[ann, wid], [fresh, uuid]]) check('every device has the world of the file, whole', await p.at(id).get('0,0') === 'house' && await p.at(id).get('5,5') == null && (await p.at(id).get(key))?.[1] === 60000);
  check('how it was before can be gone back to', (await ann.c.worldDays('cragmoor', wid)).some((d) => d.why === 'back'));
  await ann.c.goBack('cragmoor', wid, (await ann.c.worldDays('cragmoor', wid)).find((d) => d.why === 'back').id); await sync(ann);
  check('…and is', await ann.at(wid).get('0,0') === 'lava' && await ann.at(wid).get('5,5') === 'more lava');
} finally { rmSync(dir, { recursive: true, force: true }); await srv.stop(); }
done();
