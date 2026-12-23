// Nothing a player saved is lost or changed behind their back (kit/vault-cloud.js, vault.js, storage.js)
// against the real platform server: clearing a game leaves shared worlds alone; signing in on a device with
// its own saves keeps the account's (the other is put aside); Erase all keeps the sign-in and archives everything; a device the
// server signed out never becomes a new player by itself; a store the server refuses doesn't hold up the
// others, and "Synced" isn't said while something waits; a world deleted on one device goes from the others;
// a phone with a wrong clock doesn't win; only the host's phone uploads a world being hosted.
//
//   node kit/tests/save-safety.mjs

import { createVault } from '../vault.js';
import { createCloud } from '../vault-cloud.js';
import { makeWorlds, makeSave, openSaves, savesAside, putBack } from '../storage.js';
import { clearGame, eraseAll, archivedSaves, restoreArchived } from '../archive.js';
import { startServer } from '../../tools/tests/lib/platform-server.mjs';
import { check, done } from '../../tools/tests/lib/kit-stub.mjs';

let srv;
try { srv = await startServer({ env: { WORLD_QUOTA_BYTES: '20000', RATE_CODES: '1000' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
const phone = ({ net = {}, ...o } = {}) => {
  const v = createVault({ local: null, idb: null, report: false, ...o });
  const c = createCloud(v, { url: srv.url, socket: false, now: o.now, ...net });
  return { v, c, worlds: makeWorlds('cube', v, c), store: (id) => v.store('cube', `world.${id}`) };
};
const kept = async (p, space, pre) => (await p.v.entries(space, 'keep', pre)).map(([, x]) => x);
const onServer = async (p, path) => Object.fromEntries((await p.c._call('GET', path)).pieces.filter((x) => !x.deleted).map((x) => [x.key, x.data?.v]));

try {
  // ---------------------------------------------------------------- clearing a game with a friend's world in it
  const ann = phone(), bob = phone();
  const wid = ann.worlds.newId(), own = bob.worlds.newId();
  await ann.store(wid).set('meta', { name: 'Ours', day: 3 });
  await ann.store(wid).set('0,0', { b: [1, 2] });
  await ann.c.syncNow();
  await bob.c.syncNow();
  await bob.c.joinInvite((await ann.c.invite((await ann.c.worldInfo('cube', wid)).uuid)).code);
  await bob.store(own).set('meta', { name: 'Bob’s own' });
  await bob.c.syncNow();
  check('a friend’s world comes down to the one who joined', (await bob.store(wid).get('meta'))?.day === 3);
  await clearGame('cube', bob.v, bob.c);
  await bob.c.syncNow(); await ann.c.syncNow();
  check('Clear: a friend’s world stays, the player’s own is archived', (await bob.worlds.ids()).join() === wid && (await bob.worlds.gone()).join() === own);
  check('…the friend’s world is whole, for its owner and online', (await ann.store(wid).get('meta'))?.day === 3 && !!(await ann.store(wid).get('0,0')) && !!(await onServer(ann, `/api/worlds/${wid}/saves`)).meta);
  check('…he is still in it, and his own is archived online too', (await bob.c._call('GET', '/api/worlds')).worlds.map((w) => w.id).join() === wid && (await bob.c.archivedWorlds()).map((w) => w.id).join() === own);
  await bob.worlds.remove(wid); await bob.c.syncNow();
  check('Leaving it: it’s off his lists, whole for its owner', !(await bob.worlds.ids()).length && (await ann.c.members((await ann.c.worldInfo('cube', wid)).uuid)).length === 1 && !!(await onServer(ann, `/api/worlds/${wid}/saves`)).meta);
  await bob.c.syncNow();
  check('…and it doesn’t come back by itself', !(await bob.worlds.ids()).length && !(await bob.worlds.list({ online: false })).length);

  // an app from before this still sends deletes for a friend's world: the server doesn't do it
  await bob.c.joinInvite((await ann.c.invite((await ann.c.worldInfo('cube', wid)).uuid)).code);
  await bob.c.syncNow();
  await bob.store(wid).del('0,0'); await bob.store(wid).del('meta');
  await bob.c.syncNow(); await ann.c.syncNow();
  check('a member’s deletes never empty the owner’s world', !!(await ann.store(wid).get('0,0')) && !!(await ann.store(wid).get('meta')));
  check('…and the member’s phone has its pieces again', !!(await bob.store(wid).get('0,0')) && !(await bob.v.sync.dirtyStores()).length);

  // ---------------------------------------------------------------- a world deleted on one device
  const ann2 = phone();
  await ann2.c.signIn(await ann.c.playerCode()); await ann2.c.syncNow();
  check('(a second device of Ann’s has the world)', !!(await ann2.store(wid).get('meta')));
  check('a world others are in isn’t deleted unless the player was asked', (await ann.worlds.remove(wid)) === false && (await ann.worlds.ids()).includes(wid));
  await ann.worlds.remove(wid, { everyone: true }); await ann.c.syncNow();
  ann2.worlds.playing(wid);
  await ann2.c.syncNow();
  check('a world deleted elsewhere isn’t taken from under the game that has it open', !!(await ann2.store(wid).get('meta')));
  ann2.worlds.playing(null);
  await ann2.c.syncNow(); await bob.c.syncNow();
  check('…and then goes from the owner’s other device and from friends’ too', !(await ann2.worlds.ids()).length && !(await bob.worlds.ids()).length);
  check('…and the game is told, to take it off its list', (await ann2.worlds.gone()).join() === wid && (await bob.worlds.gone()).includes(wid));

  // ---------------------------------------------------------------- signing in on a device with its own saves
  await ann.v.write('dots', 'save', 'slot', { v: 1, at: 1, data: { len: 90 } });
  await ann.c.syncNow();
  const tab = phone();
  await tab.v.write('dots', 'save', 'slot', { v: 1, at: 2, data: { len: 2 } });        // newer, and nearly nothing
  await tab.v.write('meet', 'save', 'slot', { v: 1, at: 2, data: { lap: 4 } });
  await tab.c.syncNow();
  await tab.c.signIn(await ann.c.playerCode());
  await tab.c.syncNow(); await ann.c.syncNow();
  check('signing in: the account’s save wins, here and online', (await tab.v.read('dots', 'save', 'slot'))?.data.len === 90 && (await ann.v.read('dots', 'save', 'slot'))?.data.len === 90);
  check('…this device’s own is put aside, not lost', (await kept(tab, 'dots', 'sync.save/slot.'))[0]?.data.len === 2);
  check('…and a game the account has nothing for keeps this device’s', (await ann.v.read('meet', 'save', 'slot'))?.data.lap === 4);
  await tab.v.write('dots', 'save', 'slot', { v: 1, at: 3, data: { len: 95 } });
  await tab.c.syncNow(); await ann.c.syncNow();
  check('…what’s played after signing in syncs as usual', (await ann.v.read('dots', 'save', 'slot'))?.data.len === 95);

  // ---------------------------------------------------------------- signing in while a new player is still being made
  let answer;
  const held = new Promise((r) => { answer = r; });
  const quick = phone({ net: { fetch: async (u, o) => { const r = await fetch(u, o); if (u.endsWith('/api/players')) await held; return r; } } });
  await quick.v.write('early', 'save', 'slot', { v: 1, at: 2, data: { n: 5 } });
  const first = quick.c.syncNow();                                             // (its first look at the server: slow)
  await quick.c.signIn(await ann.c.playerCode());
  answer(); await first; await quick.c.syncNow(); await ann.c.syncNow();
  check('signing in while the server is still making a new player: they stay who they signed in as', quick.c.player().id === ann.c.player().id, quick.c.player().name);
  check('…with the account’s saves and this device’s own', (await quick.v.read('dots', 'save', 'slot'))?.data.len === 95 && (await ann.v.read('early', 'save', 'slot'))?.data.n === 5);

  // ---------------------------------------------------------------- the live connection is the player's too
  const moved = phone({ net: { socket: WebSocket } });
  const before = await moved.c.live.open();
  await moved.c.signIn(await ann.c.playerCode());
  const now = await Promise.race([moved.c.live.open(), new Promise((r) => setTimeout(r, 8000))]);
  check('signed in as someone else: the live connection is theirs, not the last player’s', now?.player.id === ann.c.player().id && now.player.id !== before.player.id, JSON.stringify(now?.player));
  moved.c.live.close(); moved.c.stop();

  // ---------------------------------------------------------------- the app closed half way through signing in
  const half = phone(), hers = (await ann.v.read('dots', 'save', 'slot')).data.len;
  await half.v.write('dots', 'save', 'slot', { v: 1, at: 2, data: { len: 3 } });
  await half.c.syncNow();
  const reset = half.v.sync.resetRevisions, wasHalf = half.c.player().id;
  half.v.sync.resetRevisions = () => new Promise(() => {});                    // (its storage never answers)
  const steps = [], t1 = Date.now();
  await half.c.signIn(await ann.c.playerCode(), (w) => steps.push(w));
  check('signing in with storage that never answers still ends', Date.now() - t1 < 15000 && half.c.player().id === ann.c.player().id && half.c.player().id !== wasHalf, `${Date.now() - t1} ms: ${steps.join(' ')}`);
  half.v.sync.resetRevisions = reset;
  const again = createCloud(half.v, { url: srv.url, socket: false });          // the app opened again
  await again.syncNow();
  check('…and the next start finishes it: Ann’s save is here, this device’s own put aside', (await half.v.read('dots', 'save', 'slot'))?.data.len === hers && (await kept(half, 'dots', '')).some((x) => x.value?.data?.len === 3 || x.v?.data?.len === 3 || JSON.stringify(x).includes('"len":3')), JSON.stringify([await half.v.read('dots', 'save', 'slot'), await kept(half, 'dots', '')]).slice(0, 300));
  await ann.c.syncNow();
  check('…and hers online is as it was', (await ann.v.read('dots', 'save', 'slot'))?.data.len === hers);

  // ---------------------------------------------------------------- a game open on two devices
  const open = async (p) => { await p.c.fresh(['g:dots']); return makeSave('dots', 1, {}, await openSaves('dots', p.v), p.v); };
  const onAnn = await open(ann);
  await tab.v.write('dots', 'save', 'slot', { v: 1, at: 4, data: { len: 120 } }); await tab.c.syncNow();
  check('starting a game first gets what another device saved (a short pull)', (await open(ann)).read()?.data.len === 120);
  await ann.c.syncNow();
  const game = await open(ann);
  let offered = null; game.onNewer((x) => { offered = x; });
  game.write({ len: 120 }); await ann.c.syncNow(); await tab.c.syncNow();
  await tab.v.write('dots', 'save', 'slot', { v: 1, at: 5, data: { len: 200 } }); await tab.c.syncNow();
  await ann.c.syncNow(); await ann.v.idle();
  check('a newer save arriving while it’s open is offered, not taken silently', offered?.data.len === 200 && game.read().data.len === 120);
  game.clear(); await ann.v.idle();
  check('…a game over here doesn’t delete it', (await ann.v.read('dots', 'save', 'slot'))?.data.len === 200);
  game.write({ len: 5 }); await ann.v.idle();
  check('…and saving over it puts it aside first', (await kept(ann, 'dots', 'sync.save/slot.')).some((x) => x.data.len === 200) && (await ann.v.read('dots', 'save', 'slot')).data.len === 5);
  await putBack('dots', (await savesAside('dots', ann.v))[0].key, ann.v);
  check('…from where Settings can put it back, and the other goes aside', (await ann.v.read('dots', 'save', 'slot')).data.len === 200 && (await kept(ann, 'dots', 'sync.save/slot.')).some((x) => x.data.len === 5));
  onAnn.write({ len: 95 });
  await ann.v.write('dots', 'save', 'slot', { v: 1, at: 6, data: { len: 95 } }); await ann.c.syncNow(); await tab.c.syncNow();
  const t0 = Date.now(), nowhere = createCloud(ann.v, { url: 'http://10.255.255.1', socket: false });
  await nowhere.fresh(['g:dots'], 400);
  check('…and a connection that doesn’t answer holds the start up only briefly', Date.now() - t0 < 900, `${Date.now() - t0} ms`);

  await tab.v.write('zebra', 'save', 'slot', { v: 1, data: 1 }); await tab.c.syncNow();
  await tab.v.write('zebra', 'save', 'slot', { v: 1, data: 2 }); await tab.c.syncNow();
  check('(a device’s own upload coming back isn’t another version)', !(await kept(tab, 'zebra', 'sync.')).length);

  // ---------------------------------------------------------------- erase all
  const me = tab.c.player().id;
  await eraseAll(['dots', 'meet', 'cube'], tab.v, tab.c);
  check('Erase all: the saves go, the sign-in stays', !(await tab.v.read('dots', 'save', 'slot')) && !(await tab.v.read('meet', 'save', 'slot')) && tab.c.player()?.id === me);
  await tab.c.syncNow(); await ann.c.syncNow();
  check('…on the other devices too', !(await ann.v.read('dots', 'save', 'slot')));
  const list = await archivedSaves(['dots', 'meet', 'cube'], ann.v, ann.c);
  for (const e of list.filter((x) => x.game === 'dots' || x.game === 'meet')) await restoreArchived(e, ann.v, ann.c);
  await ann.c.syncNow(); await tab.c.syncNow();
  check('…and all of it is archived: restored on another device, it’s back on both', (await ann.v.read('dots', 'save', 'slot'))?.data.len === 95 && (await tab.v.read('dots', 'save', 'slot'))?.data.len === 95 && (await tab.v.read('meet', 'save', 'slot'))?.data.lap === 4);

  // ---------------------------------------------------------------- signed out by the server
  const others = (await ann.c.devices()).filter((d) => !d.current);
  for (const d of others) await ann.c.signOutDevice(d.id);
  tab.v.set('dots', 'store', 'speed', 7);
  await tab.c.syncNow(); await tab.c.syncNow();
  check('signed out: no new player is made, the status says so, nothing is lost', tab.c.player() === null && tab.c.signedOut()?.id === me && tab.v.status().cloud.state === 'signed_out' && tab.v.get('dots', 'store', 'speed') === 7);
  let why = null;
  await tab.c.request('GET', '/api/me').catch((e) => { why = e.code; });
  check('…nor by going online to play', why === 'signed_out' && tab.c.player() === null, why);
  await tab.c.signIn(await ann.c.playerCode()); await tab.c.syncNow(); await ann.c.syncNow();
  check('signed in again as the same player: what was changed meanwhile goes up', ann.v.get('dots', 'store', 'speed') === 7 && !tab.c.signedOut());

  // ---------------------------------------------------------------- one store refused
  const full = tab.worlds.newId();
  await tab.store(full).set('meta', { junk: 'x'.repeat(30000) });
  await tab.v.write('zebra', 'db', 'after', 1);
  await tab.c.syncNow(); await ann.c.syncNow();
  const st = tab.v.status().cloud;
  check('a world the server refuses doesn’t hold up the other games', (await ann.v.read('zebra', 'db', 'after')) === 1);
  check('…and it isn’t called synced: something waits, and why', st.pending === 1 && st.state === 'error' && /full/.test(st.error), JSON.stringify(st));
  await tab.worlds.remove(full, { everyone: true }); await tab.c.syncNow();
  check('…until it’s sorted out', tab.v.status().cloud.pending === 0 && tab.v.status().cloud.state === 'ok', JSON.stringify(tab.v.status().cloud));

  // ---------------------------------------------------------------- a phone whose clock is wrong
  const wrong = phone({ now: () => Date.now() + 86400e3 });       // a day ahead
  await wrong.c.signIn(await ann.c.playerCode()); await wrong.c.syncNow();
  await wrong.v.write('duel', 'save', 'slot', { v: 1, data: 'old' });
  await wrong.c.syncNow(); await ann.c.syncNow();
  await new Promise((r) => setTimeout(r, 5200));
  await ann.v.write('duel', 'save', 'slot', { v: 1, data: 'mine' });
  wrong.v.set('duel', 'store', 'x', 1);
  await wrong.v.write('duel', 'save', 'slot', { v: 1, data: 'old 2' });
  await wrong.c.syncNow();
  await new Promise((r) => setTimeout(r, 50));
  await ann.v.write('duel', 'save', 'slot', { v: 1, data: 'newest' });
  await ann.c.syncNow(); await wrong.c.syncNow();
  check('the newest save wins even over a phone whose clock is a day ahead', (await ann.v.read('duel', 'save', 'slot'))?.data === 'newest' && (await wrong.v.read('duel', 'save', 'slot'))?.data === 'newest');
  check('…and the one that lost is kept on the device that saw it', (await kept(ann, 'duel', 'sync.save/slot.')).some((x) => x.data === 'old 2'));

  const slow = phone({ now: () => Date.now() - 86400e3 });       // a day behind
  await slow.c.signIn(await ann.c.playerCode()); await slow.c.syncNow();
  await ann.v.write('duel', 'save', 'slot', { v: 1, data: 'before' });
  await new Promise((r) => setTimeout(r, 300));
  await slow.v.write('duel', 'save', 'slot', { v: 1, data: 'after' });
  await ann.c.syncNow(); await slow.c.syncNow(); await ann.c.syncNow();
  check('…and a phone whose clock is a day behind doesn’t lose what it saved last', (await ann.v.read('duel', 'save', 'slot'))?.data === 'after');

  // ---------------------------------------------------------------- a world being hosted
  const shared = ann.worlds.newId();
  await ann.store(shared).set('meta', { day: 1 }); await ann.c.syncNow();
  await bob.c.joinInvite((await ann.c.invite((await ann.c.worldInfo('cube', shared)).uuid)).code); await bob.c.syncNow();
  const hosted = { fetch: async (u, o) => {      // the server says Bob's phone hosts it
    const r = await fetch(u, o);
    if (!/\/api\/worlds$/.test(u) || o.method !== 'GET') return r;
    const d = await r.json(); for (const w of d.worlds) if (w.id === shared) w.host = { device: 'bobs' };
    return new Response(JSON.stringify(d), { status: 200 });
  } };
  const annHosted = createCloud(ann.v, { url: srv.url, socket: false, ...hosted });
  await ann.store(shared).set('meta', { day: 2, from: 'late' });
  await ann.store(shared).set(`player.${ann.c.player().id}`, { bag: 1 });
  await annHosted.syncNow();
  let up = await onServer(bob, `/api/worlds/${shared}/saves`);
  check('while another phone hosts a world, an old host’s save of it waits', up.meta.day === 1 && ann.v.status().cloud.pending === 1);
  check('…but every player’s own record in it goes up', up[`player.${ann.c.player().id}`]?.bag === 1);
  await ann.c.syncNow();
  up = await onServer(bob, `/api/worlds/${shared}/saves`);
  check('…and what was played alone goes up once nobody hosts', up.meta.day === 2 && ann.v.status().cloud.pending === 0);
} finally {
  await srv.stop();
}
done();
