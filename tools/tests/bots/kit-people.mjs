// Who you are, sharing and friends (kit/people.js on kit/vault-cloud.js) against the real platform server
// (lib/platform-server.mjs; needs uv): each kind of code gets one confirm card that says what will happen and
// does nothing until yes (player: "Play as Ann on this computer?" with a warning when signed in as someone
// else; invite: "Join Misty Heath, Ann's world?"; add-me: "Let a new device in as you?"); wrong and used-up
// codes say so; invites Always and Once; only the owner shares a world; friends are added by playing
// together, shown online with the game and world, removed, hidden; asking to join and the owner's answer.
//
//   node tools/tests/bots/kit-people.mjs

import { createVault } from '../../../kit/vault.js';
import { createCloud } from '../../../kit/vault-cloud.js';
import { confirmFor, createFriends, placeOf } from '../../../kit/people.js';
import { startServer } from '../lib/platform-server.mjs';
import { check, done } from '../lib/kit-stub.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(100); } return false; };
let srv;
// every device here has one IP: a higher limit on code attempts
try { srv = await startServer({ env: { RATE_CODES: '200' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
const devices = [];
const device = (name) => {
  const v = createVault({ local: null, idb: null, report: false });
  const c = createCloud(v, { url: srv.url, firstDelay: 0, pollMs: 200 });
  devices.push(c);
  if (name) c.setName(name);
  return { v, c };
};
const title = (id) => ({ cragmoor: 'Cragmoor', karts: 'Kart Rally' })[id];

try {
  const ann = device('Ann'), bob = device('Bob');
  await ann.c.syncNow(); await bob.c.syncNow();
  check('two players, each made on their first sync', ann.c.player()?.name === 'Ann' && bob.c.player()?.name === 'Bob');

  // ---------------------------------------------------------------- codes: one confirm card each
  let card = await confirmFor(bob.c, 'hello world');
  check('not a code: "That’s not a Fold Arcade code"', card.bad && /not a Fold Arcade code/.test(card.title));
  card = await confirmFor(bob.c, 'otter-maple-ruby-cedar');
  check('a code nobody made: says it isn’t working', card.bad && /isn’t working/.test(card.title), card.title);

  // the player card: another device signs in as Ann
  const annCode = await ann.c.playerCode();
  const pc = device();
  card = await confirmFor(pc.c, `https://andrewbeers.me/fold-arcade/#p=${annCode}`);
  check('a private player code gets a strong warning card first, and nothing is done', card.kind === 'private' && card.danger && /private sign-in code/.test(card.title) && /Only go on if it is YOUR code/.test(card.text.join(' ')) && !pc.c.player(), card.title);
  card = card.next;
  check('…yes shows the usual card: a player code: "Play as Ann on this …?", no warning on a fresh device, nothing done yet', card.kind === 'player' && /^Play as Ann on this/.test(card.title) && !card.warn && !pc.c.player(), card.title);
  await pc.c.syncNow();      // now this device is someone (a new player of its own)
  card = (await confirmFor(pc.c, annCode)).next;
  check('…signed in as someone else: a warning names them', /signed in as/.test(card.warn || '') && card.warn.includes(pc.c.player().name), card.warn);
  const r = await card.go();
  check('…yes: this device is Ann now', r.player?.id === ann.c.player().id && pc.c.player()?.id === ann.c.player().id);
  card = await confirmFor(ann.c, annCode);
  check('your own code on your own device: "That’s you already"', card.own && /you already/.test(card.title));

  // the friend code: safe to share, only adds a friend
  const annFriend = await ann.c.friendCode();
  check('a friend code has five words and is not the private code', annFriend.split('-').length === 5 && annFriend !== annCode && (await ann.c.friendCode()) === annFriend);
  const fay = device('Fay'); await fay.c.syncNow();
  card = await confirmFor(fay.c, `https://andrewbeers.me/fold-arcade/#f=${annFriend}`);
  check('a friend code: "Add Ann as a friend?", nothing done yet', card.kind === 'friend' && card.title === 'Add Ann as a friend?' && (await fay.c.friends()).length === 0, card.title);
  card = await confirmFor(fay.c, annFriend.toUpperCase().replace(/-/g, ' '));
  check('…typed loosely reads the same', card.title === 'Add Ann as a friend?');
  const fr = await card.go();
  check('…yes: they are friends both ways', fr.player?.name === 'Ann' && (await fay.c.friends()).some((f) => f.name === 'Ann') && (await ann.c.friends()).some((f) => f.name === 'Fay'));
  card = await confirmFor(fay.c, annFriend);
  check('…again: already friends', card.own && /already friends/.test(card.title), card.title);
  card = await confirmFor(ann.c, annFriend);
  check('your own friend code: says so', card.own && /your own friend code/.test(card.title), card.title);
  await ann.c.newFriendCode();
  card = await confirmFor(bob.c, annFriend);
  check('a replaced friend code is not working', card.bad, card.title);

  // add me: an unsigned device shows a code, Ann's phone approves it
  const tablet = device();
  const req = tablet.c.addMe();
  await req.ready;
  card = await confirmFor(ann.c, `#a=${req.code}`);
  check('an add-me code: "Let a new device in as you?"', card.kind === 'addme' && /new device/.test(card.title));
  await card.go();
  await req.done;
  check('…yes: the new device is Ann', tablet.c.player()?.id === ann.c.player().id);
  card = await confirmFor(bob.c, req.code);
  let used = null;
  try { await card.go(); } catch (e) { used = e.code; }
  check('…and the code is used up', used === 'code_invalid', used);

  // ---------------------------------------------------------------- sharing a world
  await ann.v.write('cragmoor', 'world.w1', 'meta', { name: 'Misty Heath' });
  await ann.c.worldName('cragmoor', 'w1', 'Misty Heath');
  const meta = await ann.c.worldMeta('cragmoor', 'w1');
  check('a world made here is ours before it was ever online', meta.role === 'owner');
  const inv = await ann.c.invite('cragmoor', 'w1');
  check('Share world: an Always code of four words (the world registered on the way)', inv.mode === 'always' && inv.code.split('-').length === 4 && inv.world.role === 'owner');
  check('…the same code each time until New code', (await ann.c.invite('cragmoor', 'w1')).code === inv.code);
  card = await confirmFor(bob.c, inv.code, { gameTitle: title });
  check('an invite: "Join Misty Heath, Ann’s world?" with the game', card.kind === 'invite' && card.title === 'Join Misty Heath, Ann’s world?' && card.text[0].startsWith('Cragmoor'), card.title);
  const joined = await card.go();
  check('…yes: Bob is a member', joined.world?.role === 'member' && joined.world.name === 'Misty Heath');
  card = await confirmFor(bob.c, inv.code, { gameTitle: title });
  check('…scanning it again: "You’re already in Misty Heath"', /already in Misty Heath/.test(card.title));
  await bob.c.syncNow();
  const bw = await bob.c.localWorld(inv.world.uuid);
  check('…it’s in Bob’s worlds (on all his devices: it comes from his list online)', !!bw && (await bob.c.worldMeta('cragmoor', bw)).role === 'member', bw);
  let threw = null;
  try { await bob.c.invite('cragmoor', bw); } catch (e) { threw = e.code; }
  check('only the owner shares: a member’s invite is refused', threw === 'owner_only', threw);
  const once = await ann.c.invite('cragmoor', 'w1', { once: true });
  check('a Once code is a different code', once.mode === 'once' && once.code !== inv.code);
  const cat = device('Cat');
  card = await confirmFor(cat.c, once.code); await card.go();
  const dan = device('Dan');
  card = await confirmFor(dan.c, once.code);
  check('…it works once only', card.bad, card.title);
  const fresh = await ann.c.newInvite('cragmoor', 'w1');
  card = await confirmFor(dan.c, inv.code);
  check('New code: the old Always code stops working, the new one is different', card.bad && fresh.code !== inv.code);
  const people = await ann.c.members('cragmoor', 'w1');
  check('the People row: owner and members', people.map((p) => p.name).sort().join() === 'Ann,Bob,Cat', people.map((p) => p.name).join());
  await ann.c.removeMember('cragmoor', 'w1', people.find((p) => p.name === 'Cat').id);
  check('…the owner removes one', (await ann.c.members('cragmoor', 'w1')).length === 2);
  check('"Friends can play without me": on by default, the owner turns it off', (await ann.c.setOpen('cragmoor', 'w1', false)).open_without_owner === false);
  await ann.c.setOpen('cragmoor', 'w1', true);

  // ---------------------------------------------------------------- friends
  ann.c.start(); bob.c.start();
  const fa = createFriends(ann.c, { every: 0 }), fb = createFriends(bob.c, { every: 0 });
  await fa.refresh(); await fb.refresh();
  check('an invite used makes friends: Bob is on Ann’s list and Ann on Bob’s', fa.list.some((f) => f.name === 'Bob') && fb.list.some((f) => f.name === 'Ann'));
  check('…Cat too (she joined by a code), even though she was removed from the world', fa.list.some((f) => f.name === 'Cat'));
  check('the defaults: auto-add friends and show presence', ann.c.prefs().auto_friends === true && ann.c.prefs().show_presence === true);
  ann.c.setActivity('cragmoor', 'Misty Heath');
  check('a friend online shows the game and place (the list refreshes by itself)', await until(() => fb.list.find((f) => f.name === 'Ann')?.playing?.game === 'cragmoor'), JSON.stringify(fb.list));
  check('…"Cragmoor · Misty Heath"', placeOf(fb.list.find((f) => f.name === 'Ann'), title) === 'Cragmoor · Misty Heath');
  await ann.c.setPrefs({ show_presence: false });
  check('hide presence: friends see you offline', await until(() => fb.list.find((f) => f.name === 'Ann')?.online === false));
  await ann.c.setPrefs({ show_presence: true });
  check('…and online again when shown', await until(() => fb.list.find((f) => f.name === 'Ann')?.online === true));

  // ask to join: Ann plays a world Bob isn't in
  await ann.v.write('cragmoor', 'world.w2', 'meta', { name: 'Amber Fen' });
  await ann.c.worldName('cragmoor', 'w2', 'Amber Fen');
  const w2 = await ann.c.worldInfo('cragmoor', 'w2');
  await ann.c.syncNow();
  // present in it over the socket (what online play does)
  const sockA = new WebSocket(srv.url.replace('http', 'ws') + '/ws');
  await new Promise((res) => { sockA.onopen = res; });
  sockA.send(JSON.stringify({ t: 'hello', token: ann.v.get('platform', 'device', 'cloud').token }));
  await wait(300);
  sockA.send(JSON.stringify({ t: 'enter', world: w2.uuid }));
  check('a friend in a world you’re not in: Ask to join', await until(() => fb.list.find((f) => f.name === 'Ann')?.playing?.world?.join === 'ask'), JSON.stringify(fb.list.find((f) => f.name === 'Ann')?.playing));
  const answered = new Promise((res) => fb.onAnswer(res));
  const asked = await fb.join(fb.list.find((f) => f.name === 'Ann'));
  check('…asking sends Ann a yes/no', !!asked?.asked && await until(() => fa.incoming.some((a) => a.from.name === 'Bob' && a.world.name === 'Amber Fen')));
  await fa.answer(fa.incoming[0], true);
  const ans = await Promise.race([answered, wait(5000).then(() => null)]);
  check('…Ann says yes: Bob hears it and is a member', ans?.answer === 'yes' && (await bob.c.request('GET', `/api/worlds/${w2.uuid}`)).world.role === 'member');
  check('…and now it’s Join', await until(() => fb.list.find((f) => f.name === 'Ann')?.playing?.world?.join === 'join'));
  const j = await fb.join(fb.list.find((f) => f.name === 'Ann'));
  check('Join: straight in as a member', j?.world?.id === w2.uuid);
  sockA.close();

  // removing a friend
  await fb.remove(fb.list.find((f) => f.name === 'Ann'));
  await fa.refresh();
  check('remove a friend: gone from both lists', !fb.list.some((f) => f.name === 'Ann') && !fa.list.some((f) => f.name === 'Bob'));
  await bob.c.setPrefs({ auto_friends: false });
  check('auto-add can be turned off', bob.c.prefs().auto_friends === false);
  fa.stop(); fb.stop();
} catch (e) {
  check('no surprises', false, e.stack);
} finally {
  for (const c of devices) c.stop();
  await srv.stop();
}
done();
