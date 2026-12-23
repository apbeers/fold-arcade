// Games played together that are kept (kit/kept.js), on the real platform server (lib/platform-server.mjs; needs uv), as
// phones in one process: everyone leaves and it goes on another day, on any phone, with everyone's own things; the
// host drops; someone else goes on with it; a second device; a new version converts it; what can't be read is left alone.
//
//   node kit/tests/kept.mjs

import { createVault } from '../vault.js';
import { createCloud } from '../vault-cloud.js';
import { createOnline } from '../online.js';
import { createTogether } from '../together.js';
import { createGoing } from '../going.js';
import { createMenu } from '../menu.js';
import { makeWorlds } from '../storage.js';
import { createContinue, continueList } from '../continue.js';
import { startServer } from '../../tools/tests/lib/platform-server.mjs';
import { check, done } from '../../tools/tests/lib/kit-stub.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let srv;
try { srv = await startServer({ env: { LEASE_SECS: '3', HOST_GONE_SECS: '1', RATE_CODES: '500' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message)); done(); }

let phones = [];
// A game of coins: what is shared is what lies about and each player's bag, by their id; `me` is where they are.
function phone(name, { same = null, cfg = {}, net = {} } = {}) {
  const v = same?.v || createVault({ local: null, idb: null, report: false });
  const cloud = same?.cloud || createCloud(v, { url: srv.url, sockMaxWait: 1000, firstDelay: 0, ...net });
  if (!same) cloud.setName(name);
  const p = { name, v, cloud, log: [], was: undefined };
  const fresh = () => ({ x: 0, coins: { a: 1, b: 1, c: 1 }, bags: {} });
  p.s = fresh();
  const k = p.k = { online: createOnline({ cloud, game: 'toy' }), worlds: makeWorlds('toy', v, cloud), sound: { play() {} }, scan() {}, notice: (text) => { p.log.push(text); return { close() {} }; } };
  k.menu = createMenu({});
  k.going = createGoing({ menu: k.menu });
  p.t = k.together = createTogether({ k, restart: () => { p.s = fresh(); }, cfg: {
    what: 'game', max: 3, keep: true,
    start: (kk, was) => { p.s = fresh(); p.was = was; if (was) p.s.x = was.x; },
    me: () => ({ x: p.s.x }),
    shared: () => ({ coins: p.s.coins, bags: p.s.bags }),
    take: (kk, d) => Object.assign(p.s, d),
    asks: { take: (kk, c, from) => { if (!p.s.coins[c]) return; delete p.s.coins[c]; p.s.bags[from] = [...(p.s.bags[from] || []), c]; } },
    ...cfg } });
  p.me = () => p.t.players().find((x) => x.you)?.id;
  p.bag = () => (p.s.bags[p.me()] || []).join('');
  p.goOn = createContinue({ id: 'toy', game: {}, k, v });
  phones.push(p);
  return p;
}
const run = async (ms) => { for (const end = Date.now() + ms; Date.now() < end;) { for (const p of phones) p.t.step(); await wait(16); } };
const until = async (fn, ms = 12000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await fn()) return true; await run(32); } return !!(await fn()); };
const playing = (...ps) => until(() => ps.every((p) => p.t.at === 'playing'));
const said = (p) => `${p.t.at} ${JSON.stringify(p.k.menu.page()?.warn || p.log.at(-1) || '')}`;
const row = (p) => p.k.menu.items().find((i) => i.more);
const metaOf = (p, id) => p.k.worlds.store(id).get('meta');

try {
  const A = phone('Ann'), B = phone('Bob');
  A.t.open(); await until(() => A.cloud.player() && B.cloud.player()); await run(300);
  A.k.menu.choose('Invite a friend');
  check('a new one: a lobby, with a code', await until(() => A.t.at === 'lobby' && A.t.room?.code), said(A));
  const uuid = A.t.room.id;
  A.t.leave();
  A.t.invite(); await until(() => A.t.at === 'lobby');
  check('left before it was played, the next new one is the same: no empty games pile up', A.t.room?.id === uuid, said(A));
  const w = await B.cloud.joinInvite(A.t.room.code.code);
  B.t.join(w);
  await until(() => B.t.players().length === 2);
  A.k.menu.choose('Start');
  check('both play, and are new in it', await playing(A, B) && A.was === null && B.was === null, `${said(A)} ${said(B)}`);
  const ann = A.cloud.player().id, bob = B.cloud.player().id;
  check('players go by their own id', A.me() === ann && B.me() === bob && A.t.others()[0].id === bob);
  B.t.ask('take', 'a'); A.t.ask('take', 'b');
  A.s.x = 11; B.s.x = 22;
  await until(() => [A, B].every((p) => p.s.bags[ann]?.join() === 'b' && p.s.bags[bob]?.join() === 'a'));

  // the host leaves: the other goes on, and is alone when it ends
  A.t.leave();
  check('the host leaves: the other keeps it', await until(() => B.t.runs && B.t.players().length === 1));
  B.t.ask('take', 'c'); B.s.x = 33;
  B.goOn.saved(false);
  B.t.save();
  const [card] = await continueList(['toy'], B.v);
  check('the home screen can continue it, by its name', card?.title === 'Ann’s game' && card.world === uuid, JSON.stringify(card));
  B.t.leave();
  const up = await until(async () => (await A.cloud.world(uuid)).seq > 0 && !(await B.v.sync.dirtyOf(`w:toy/world.${uuid}`)).length);
  check('everyone has left: it is on the server at once', up && !B.t.on);

  // another day, the friend who doesn't own it first, on a new phone that never had it
  // (whose first sync is slow: it must ask for this one, or the game would start anew over what was played)
  let letSync;
  const syncs = new Promise((r) => { letSync = r; });
  const B2 = phone('Bob', { net: { fetch: async (u, o) => { if (String(u).endsWith('/api/me/stores')) await syncs; return fetch(u, o); } } });
  await B2.cloud.signIn(await B.cloud.playerCode());
  phones = [A, B2];
  B2.t.open();
  check('it is in the list, saying with whom', await until(() => row(B2)?.label === 'Ann’s game') && await until(() => /Ann/.test(row(B2).sub)), JSON.stringify(row(B2)));
  row(B2).pick();
  check('picked, it goes on at once: the same things, bag and place, on another phone', await playing(B2) && B2.bag() === 'ac' && !Object.keys(B2.s.coins).length && B2.s.x === 33 && B2.t.players()[0].place === 1, `${said(B2)} ${JSON.stringify(B2.s)}`);
  letSync();
  const { request } = A.cloud;
  let failed = 0;
  A.cloud.request = (m, path, ...rest) => (!failed && path.startsWith('/api/worlds?') ? (failed++, Promise.reject(new Error('lost'))) : request(m, path, ...rest));
  A.t.open(); await until(() => row(A)?.sub === 'Bob is playing now');
  check('the others see it is being played, also when the first look at the server fails', failed === 1 && row(A)?.sub === 'Bob is playing now', `${failed} ${row(A)?.sub}`);
  A.cloud.request = request;
  row(A).pick();
  check('…and come in with what was theirs', await playing(A) && await until(() => A.bag() === 'b') && A.s.x === 11 && A.t.players().find((p) => p.you).place === 0, `${said(A)} ${JSON.stringify(A.s)}`);

  // the same player on a second device meanwhile is somebody else
  const A2 = phone('Ann');
  await A2.cloud.signIn(await A.cloud.playerCode());
  A2.t.join({ id: uuid });
  check('a second device of a player who is in it doesn’t take their things', await playing(A2) && await until(() => A2.me() === `${ann}~2`) && A2.bag() === '' && A.bag() === 'b', `${said(A2)} ${A2.me()}`);
  A2.s.x = 99; A2.t.save(); await run(50);
  check('…nor write over where they were', (await A2.k.worlds.mine(uuid).get()).me.x === 11);
  A2.t.leave(); await run(200);

  // the host's phone dies: what the other has goes on, and is what is kept
  B2.s.coins.d = 1; await until(() => A.s.coins.d);
  phones = [A]; B2.k.online.room.end('test', false); B2.cloud.stop();
  await until(() => A.t.runs, 20000);
  A.t.ask('take', 'd');
  check('the host’s phone dies: another keeps it, saves included', A.bag() === 'bd' && await until(async () => { A.t.save(); return (await metaOf(A, uuid)).shared.bags[ann].join('') === 'bd'; }), JSON.stringify(await metaOf(A, uuid)));
  const before = await metaOf(A, uuid);
  A.t.save(); await run(50);
  check('nothing new: not written again', (await metaOf(A, uuid)).savedAt === before.savedAt);
  A.t.leave();
  await until(async () => !(await A.v.sync.dirtyOf(`w:toy/world.${uuid}`)).length);

  // the phone that hosts dies, and the game is opened again before the server knows
  A.t.join({ id: uuid }); await playing(A); await until(() => A.k.online.room.isHost);
  const sure = A.k.online.room; sure.leave = async () => sure.end(null, false);
  A.t.leave();
  phones = [B2];
  B2.cloud.start(); B2.t.join({ id: uuid });
  check('opened while the last host still counts as there: it goes on once this phone may host', await until(() => B2.t.at === 'playing', 20000) && B2.bag() === 'ac', said(B2));
  B2.t.leave();
  await until(async () => !(await B2.v.sync.dirtyOf(`w:toy/world.${uuid}`)).length);
  await A.cloud.fresh([`w:toy/world.${uuid}`], 5000);

  // a new version of the game
  phones = [];
  const v2 = { keepVersion: 2, keepMigrations: { 2: { shared: ({ bags, ...d }) => ({ ...d, bags, day: 1 }), me: (d) => ({ ...d, hat: 'red' }) } } };
  const N = phone('Ann', { same: A, cfg: v2 });
  N.t.join({ id: uuid });
  check('a new version converts what was shared, and what was yours', await playing(N) && N.s.day === 1 && N.was?.hat === 'red' && N.was.x === 11 && N.bag() === 'bd', `${said(N)} ${JSON.stringify([N.s, N.was])}`);
  N.t.save(); await run(50);
  const old = await N.k.worlds.store(uuid).get('before.v1');
  check('…and how it was stays', JSON.stringify(old.shared) === JSON.stringify(before.shared) && (await metaOf(N, uuid)).sv === 2, JSON.stringify(old));
  const O = phone('Bob');
  await O.cloud.signIn(await B.cloud.playerCode());
  O.t.join({ id: uuid });
  check('a phone with the version before can’t come in, and is told what to do', await until(() => O.t.at === 'choose') && /newer arcade/.test(O.k.menu.page()?.warn), said(O));
  N.t.leave();
  await until(async () => !(await N.v.sync.dirtyOf(`w:toy/world.${uuid}`)).length);
  O.t.join({ id: uuid });
  await until(() => O.t.at === 'lobby'); await until(() => O.t.at === 'choose');
  check('…nor open it alone', /newer arcade/.test(O.k.menu.page()?.warn) && !O.t.on, said(O));

  phones = [];
  const bad = phone('Ann', { same: A, cfg: { keepVersion: 3, keepMigrations: { ...v2.keepMigrations, 3: { shared: () => { throw new Error('a mistake in the update'); } } } } });
  const kept = JSON.stringify(await metaOf(A, uuid));
  bad.t.join({ id: uuid });
  await until(() => bad.t.at === 'lobby' || bad.t.at === 'choose'); await until(() => bad.t.at === 'choose');
  check('one that doesn’t convert says so, and is left as it is', /didn’t open/.test(bad.k.menu.page()?.warn) && JSON.stringify(await metaOf(A, uuid)) === kept, said(bad));

  // the newest can't be had: not gone on with from an old copy
  phones = [];
  const L = phone('Ann', { same: A, cfg: v2 }), real = L.k.worlds.fresh;
  L.k.worlds.fresh = async () => false;
  L.t.join({ id: uuid });
  check('the newest copy can’t be had: it doesn’t start from an older one', await until(() => L.t.at === 'choose') && /newest/.test(L.k.menu.page()?.warn), said(L));
  L.k.worlds.fresh = real;

  // cancelled while it was slow to open, and another begun: what is played is saved in the one that is open
  phones = [L];
  let slow; L.k.worlds.fresh = async (...a) => { await new Promise((r) => { slow = r; }); return real(...a); };
  L.t.join({ id: uuid }); await until(() => slow);
  L.k.worlds.fresh = real; L.t.leave(); L.t.invite();
  await until(() => L.t.at === 'lobby'); slow(); await run(300);
  L.k.menu.choose('Start'); await playing(L); L.s.x = 5; L.t.save(); await run(50);
  const other = L.t.room.id;
  check('one cancelled as it opened doesn’t take the saves of the next', other !== uuid && (await metaOf(L, other))?.name === 'Ann’s game 2' && (await metaOf(L, uuid)).name === 'Ann’s game' && (await L.k.worlds.mine(uuid).get()).me.x === 11, JSON.stringify(await metaOf(L, other)));
  L.t.leave(); phones = [L];

  // taken off the list: archived, with the platform's words
  const first = () => L.k.menu.items().find((i) => i.more && i.label === 'Ann’s game');
  L.t.open(); await until(first);
  first().more.pick();
  await until(() => L.k.menu.page()?.title === 'Delete Ann’s game?');
  check('Remove asks first, saying who loses it and how to undo it', L.k.menu.page()?.text.some((x) => /Bob/.test(x)) && L.k.menu.page().text.some((x) => /Archived saves/.test(x)), JSON.stringify(L.k.menu.page()?.text));
  L.k.menu.choose('Delete');
  check('…then it is off the list, and archived', await until(() => L.k.menu.page()?.title === 'Play together' && !first()) && !!(await L.v.sync.meta.get(`w:toy/world.${uuid}`)).archived && !!(await metaOf(L, uuid)));
} catch (e) { check('no errors', false, e.stack); } finally { for (const p of phones) p.t.leave(); await srv.stop(); }
done();
