// Cragmoor online in Node: three copies of the game ("phones") with the kit's online play (kit/online.js)
// against the real platform server (lib/platform-server.mjs; needs uv).
// Ann puts her world online, Bob and Cat join with its code and all three build. Ann's phone drops: one of
// the others takes the world over from its own copy (one winner), nothing built more than a moment before
// is lost, the creatures and the day go on; Ann comes back as a guest and gets what was built meanwhile;
// the new host leaves gracefully and hands the world over (creatures and time with it); and with nobody in
// it, a friend entering it from the menu gets their own copy opened and hosts it. Meanwhile a phone whose host claim
// the server keeps refusing says it isn't online, and plays on alone.
//
//   node games/cragmoor/tests/online.mjs

import { loadGame, check, done } from '../../../tools/tests/lib/kit-stub.mjs';
import { fakeWorlds } from './lib/cragmoor.mjs';
import { createVault } from '../../../kit/vault.js';
import { createCloud } from '../../../kit/vault-cloud.js';
import { createOnline } from '../../../kit/online.js';
import { startServer } from '../../../tools/tests/lib/platform-server.mjs';
import { B } from '../defs.js';

let srv;
// (a long lease: on a busy machine the three games' frames and world generation, all in this one process,
// starve the renewals for seconds, and a short lease lapsed under a host that was still there. A host that
// drops still hands over within HOST_GONE_SECS, and the lease running out is checked in kit-online.mjs)
try { srv = await startServer({ env: { LEASE_SECS: '30', HOST_GONE_SECS: '1', RATE_CODES: '500' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
const sleep = (ms = 0) => new Promise((r) => setTimeout(r, ms));

const phones = [];
async function phone(name, seed, same = null) {
  const g = await loadGame('cragmoor');
  g.k.worlds = same ? same.k.worlds : fakeWorlds();
  if (same) Object.assign(g.store, same.store);
  const v = same ? same.vault : createVault({ local: null, idb: null, report: false });
  g.vault = v;
  g.cloud = same ? same.cloud : createCloud(v, { url: srv.url, sockMaxWait: 1000 });
  g.cloud.setName(name);
  g.k.online = createOnline({ cloud: g.cloud, game: 'cragmoor' });
  g.debug.reset(g.k, seed);
  for (let i = 0; i < 10; i++) { g.game.update(1 / 60, g.k); await sleep(); }
  g.tap('a'); g.tap('a');                  // Singleplayer (no worlds: Create New World), then Create
  for (let i = 0; i < 60; i++) { g.game.update(1 / 60, g.k); if (i % 5 === 0) await sleep(); }
  g.name = name; g.alive = true;
  phones.push(g);
  return g;
}
let dee = null;                 // (a world of her own, beside the others')
async function run(secs) {
  for (let i = 0; i < secs * 60; i++) {
    for (const g of phones) if (g.alive) g.game.update(1 / 60, g.k);
    dee?.game.update(1 / 60, dee.k);
    if (i % 3 === 0) await sleep(16);
  }
}
// Waits for cond, up to `secs` of real time times 3 (the checks are "it happens", not "it happens quickly":
// the game's frames, the server and the (fake) links all slow down together on a busy machine). Only the
// handover check below times anything, and says so.
async function until(cond, secs = 10) { const end = Date.now() + secs * 3000; while (!cond() && Date.now() < end) await run(0.25); return cond(); }
const T = (g) => g.debug.T, S = (g) => g.debug.S;
// A row of blocks along x from a phone's player, each a different kind so we know whose it is.
const blocks = [];
function build(g, kind) {
  const P = S(g).player, i = blocks.filter((b) => b.g === g).length;
  const x = Math.floor(P.x) + 2 + (i % 8), z = Math.floor(P.z) + 2 + Math.floor(i / 8) + phones.indexOf(g) * 4;
  const y = g.debug.world.surface(x, z) + 1;
  g.debug.world.set(x, y, z, kind, 0);
  const b = { g, x, y, z, kind, at: Date.now() };
  blocks.push(b);
  return b;
}
const has = (g, b) => g.debug.world.get(b.x, b.y, b.z) === b.kind;

try {
  dee = await phone('Dee', 77); phones.pop();
  let refused = 0;
  const ask = dee.cloud.request;
  dee.cloud.request = async function (m, url, ...a) {
    if (!/\/host\/claim$/.test(url)) return ask.call(this, m, url, ...a);
    refused++; throw Object.assign(new Error('enter the world on your socket first'), { status: 409, code: 'not_present', error: 'not_present' });
  };
  T(dee).goOnline();
  const A = await phone('Ann', 4242);
  // Ann: her world, online
  const went = await T(A).goOnline();
  check('Ann puts her world online', went && !!S(A).online);
  await until(() => T(A).host, 8);
  check('…and hosts it', T(A).host && T(A).s.isHost);
  const inv = await A.k.online.invite(S(A).online);
  check('it has an invite code to share', /^[a-z]+(-[a-z]+){3}$/.test(inv.code), inv.code);
  const annBlock = build(A, B.ashplanks);

  // Bob and Cat join with the code (each from their own world)
  const Bp = await phone('Bob', 777), C = await phone('Cat', 999);
  const jb = T(Bp).joinCode(inv.code), jc = T(C).joinCode(inv.code.replace(/-/g, ' ').toUpperCase());
  const joined = Promise.allSettled([jb, jc]);
  const inside = await until(() => [Bp, C].every((g) => T(g).welcomed && !S(g).player.frozen), 30);
  check('Bob and Cat join with the code and are welcomed into Ann’s world', inside && [Bp, C].every((g) => S(g).seed === S(A).seed && S(g).online === S(A).online),
    [Bp, C].map((g) => `${T(g).role} ${T(g).welcomed} ${S(g).seed}`).join(', ') + ' ' + (inside ? '' : JSON.stringify(await Promise.race([joined, sleep(100)]))));
  await run(0.5);
  check('they see what Ann built before they came', await until(() => has(Bp, annBlock) && has(C, annBlock), 5));
  check('everyone sees the other two', await until(() => phones.every((g) => S(g).others.length === 2), 5), phones.map((g) => S(g).others.length).join());
  check('…by name', await until(() => T(A).rows().some((r) => /Bob/.test(r.label)) && T(Bp).rows().some((r) => /Ann \(hosting\)/.test(r.label)), 5));

  // building together
  for (let i = 0; i < 4; i++) { build(A, B.ashplanks); build(Bp, B.rubble); build(C, B.pinelog); await run(0.2); }
  check('what each builds reaches the others', await until(() => blocks.every((b) => phones.every((g) => has(g, b))), 5),
    `${blocks.filter((b) => !phones.every((g) => has(g, b))).length} missing`);

  // a tame animal and the time of day, on the host
  const pet = A.debug.spawnMob('tusker', S(A).player.x + 3, S(A).player.y, S(A).player.z + 3);
  Object.assign(pet, { kept: true, tame: true });
  S(A).mobs.push(pet);
  A.debug.setTime(0.3);
  await run(1);
  A.game.save(A.k);                                    // (the kit's timed save: her phone has the world as it was)
  const time0 = S(A).time;

  // ---------------------------------------------------------------- Ann's phone drops
  // the others keep building right up to it
  for (let i = 0; i < 6; i++) { build(Bp, B.rubble); build(C, B.pinelog); await run(0.2); }
  // (everything built so far has reached the others before the phone drops: how long that takes depends on
  // the machine, and the check below is about losing nothing that got there, not about racing the clock)
  await until(() => blocks.every((b) => phones.every((g) => has(g, b))) && [Bp, C].every((g) => [...T(g).mobs.values()].some((m) => m.type === 'tusker')), 10);
  const lastAnn = build(A, B.ashplanks);              // (a moment before the drop: may be lost with her phone)
  await run(0.1);
  A.alive = false; A.cloud.live.close(); A.cloud.live._drop(); T(A).s.end('gone', false);
  const t0 = Date.now();
  const late = [build(Bp, B.rubble), build(C, B.pinelog)];   // built while the host is already gone
  const swapped = await until(() => [Bp, C].filter((g) => T(g).host).length === 1 && [Bp, C].every((g) => T(g).s?.connected), 30);
  const NH = [Bp, C].find((g) => T(g).host), other = NH === Bp ? C : Bp;
  check(`Ann’s phone dropped: one of the others hosts the world now (${((Date.now() - t0) / 1000).toFixed(1)} s)`, swapped && T(other).guest);
  const keep = blocks.filter((b) => b.g !== A || b.at < t0 - 1000);
  const allThere = await until(() => keep.every((b) => has(NH, b) && has(other, b)), 6);
  check('nothing built more than a moment before the drop is lost, on either phone', allThere,
    keep.filter((b) => !has(NH, b) || !has(other, b)).map((b) => `${b.g.name} ${b.x},${b.z}: ${NH.debug.world.get(b.x, b.y, b.z)}/${other.debug.world.get(b.x, b.y, b.z)}`).join('; '));
  check('…including what was built while the host was gone', late.every((b) => has(NH, b) && has(other, b)));
  check('…Ann’s last block, a moment before, too', has(NH, lastAnn) && has(other, lastAnn));
  await until(() => S(NH).mobs.some((m) => m.type === 'tusker' && m.tame), 5);
  const pet2 = S(NH).mobs.find((m) => m.type === 'tusker' && m.tame);
  check('the tame animal goes on, on the new host', !!pet2 && Math.hypot(pet2.x - pet.x, pet2.z - pet.z) < 6);
  await run(1);
  check('…and the guest still sees it', await until(() => S(other).mobs.some((m) => m.type === 'tusker' && m.tame), 5));
  check('the day goes on (the time never went back)', S(NH).time >= time0 && Math.abs(S(other).time - S(NH).time) < 0.01, `${time0.toFixed(4)} → ${S(NH).time.toFixed(4)} / ${S(other).time.toFixed(4)}`);
  const after = [build(NH, B.rubble), build(other, B.pinelog)];
  check('they keep building together', await until(() => after.every((b) => has(NH, b) && has(other, b)), 5));

  // ---------------------------------------------------------------- Ann comes back
  const A2 = await phone('Ann', 4242, A);
  const annWorld = S(A).worldId;
  check('Ann opens her copy of the world again', await A2.debug.switchWorld(annWorld) && S(A2).online === S(Bp).online);
  await run(0.5);
  const back = await T(A2).goOnline();
  const rejoined = back && await until(() => T(A2).welcomed && !S(A2).player.frozen, 30);
  check('Ann comes back: her phone joins as a guest of whoever hosts now', rejoined && T(A2).guest, `${T(A2).role} ${T(A2).welcomed}`);
  check('…and gets everything built while she was away', await until(() => [...late, ...after].every((b) => has(A2, b)), 10));

  // ---------------------------------------------------------------- the host leaves gracefully
  S(NH).mobs.find((m) => m.type === 'tusker' && m.tame).x += 1;   // (moved: the snapshot has where it is now)
  const at = S(NH).mobs.find((m) => m.type === 'tusker' && m.tame).x, tLeave = S(NH).time;
  const t1 = Date.now();
  T(NH).end('bye');
  NH.alive = false;
  const handed = await until(() => [other, A2].filter((g) => T(g).host).length === 1, 10);
  check(`the host leaves: the world is handed over at once (${((Date.now() - t1) / 1000).toFixed(1)} s)`, handed && Date.now() - t1 < 10000);   // (handed over, not waited out: the lease is 30 s)
  const H3 = [other, A2].find((g) => T(g).host);
  const pet3 = S(H3).mobs.find((m) => m.type === 'tusker' && m.tame);
  check('…with the creatures where they were, and the time', !!pet3 && Math.abs(pet3.x - at) < 2 && S(H3).time >= tLeave - 0.001);
  const last = [build(other, B.rubble), build(A2, B.ashplanks)];
  check('…and the two left play on together', await until(() => last.every((b) => has(other, b) && has(A2, b)), 6));

  // ---------------------------------------------------------------- nobody there: a friend opens it from the menu
  // (Join on a friend, a world in the list): with nobody in it, the friend's own copy opens and they host it
  const wid = S(other).online;
  T(A2).end('bye'); A2.alive = false;
  await until(() => T(other).host, 10);   // (Ann's hand-over has landed: the last one out frees the lease, not hands it to a phone that's leaving)
  const left = T(other).s;
  T(other).end('bye');
  await until(() => left.state === 'closed', 5);
  S(other).toTitle();
  await run(0.5);
  const entering = T(other).enterOnline(wid);
  const hosting = await until(() => S(other).phase === 'play' && T(other).host && S(other).online === wid && !S(other).player.frozen, 45);
  check('nobody in it: a friend entering from the menu gets their own copy opened, and hosts it', hosting && await entering !== undefined, `${S(other).phase} ${T(other).role} ${S(other).online}`);
  check('…with everything built in it', last.every((b) => has(other, b)));

  // ---------------------------------------------------------------- Dee, whose claims were all refused
  const told = () => dee.k.notices.map((n) => n.text || String(n)).find((t) => /Couldn’t connect.*playing alone/.test(t));
  check('a phone that can’t claim the world says it isn’t online', await until(told, 10) && refused > 0, `${refused} refused: ${JSON.stringify(dee.k.notices)}`);
  check('…it plays on alone, and the Players tab says so', !T(dee).s && S(dee).phase === 'play' && S(dee).togetherRows().some((r) => /Not online/.test(r.label)), S(dee).togetherRows().map((r) => r.label).join(' | '));
} catch (e) {
  check('no errors', false, e.stack);
} finally {
  for (const g of phones) { try { g.k.online.room?.end('test over', false); g.cloud.stop(); } catch { /* gone */ } }
  dee?.cloud.stop();
  await srv.stop();
}
done();
process.exit();
