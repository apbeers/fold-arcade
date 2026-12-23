// Who you are, sharing and friends (kit/people.js on kit/vault-cloud.js) against the real platform server
// (lib/platform-server.mjs; needs uv): a friend's code adds them at once; a private code or an invite gets one
// confirm card that says what will happen and does nothing until yes (player: "Play as Ann on this computer?"
// with a warning when signed in as someone else; invite: "Join Misty Heath, Ann's world?"); wrong and replaced
// codes say so; the invite's code and New code; anyone in a world shares it, New code is the owner's; friends are added by playing
// together, shown online with the game and world, removed, hidden; asking to join and the owner's answer.
//
//   node kit/tests/people.mjs

import { createVault } from '../vault.js';
import { createCloud } from '../vault-cloud.js';
import { confirmFor, createFriends, failCard, placeOf } from '../people.js';
import { startServer } from '../../tools/tests/lib/platform-server.mjs';
import { check, done } from '../../tools/tests/lib/kit-stub.mjs';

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
const title = (id) => ({ cube: 'Cube', meet: 'Meet' })[id];

try {
  const ann = device('Ann'), bob = device('Bob');
  await ann.c.syncNow(); await bob.c.syncNow();
  check('two players, each made on their first sync', ann.c.player()?.name === 'Ann' && bob.c.player()?.name === 'Bob');

  // a name picked while the phone is only just being made a player, and one picked while another is on its way
  const zoe = device(), named = async (name) => zoe.c.player()?.name === name && (await zoe.c.request('GET', '/api/me')).player.name === name;
  const first = zoe.c.request('GET', '/api/me');
  await wait(1); zoe.c.setName('Zoe'); await first;
  await zoe.c.syncNow();
  const kept = zoe.c.player()?.name;
  check('a name picked in the first moment stays', kept === 'Zoe' && await until(() => named('Zoe'), 9000), `${kept} ${zoe.c.player()?.name}`);
  zoe.c.setName('Zoelyn'); const sync = zoe.c.syncNow();
  await wait(3); zoe.c.setName('Zozo'); await sync;
  check('…and the last of two picked quickly', await until(() => named('Zozo'), 9000), zoe.c.player()?.name);

  // ---------------------------------------------------------------- codes: one confirm card each
  let card = await confirmFor(bob.c, 'hello world');
  check('not a code: "That’s not a Fold Arcade code"', card.bad && /not a Fold Arcade code/.test(card.title));
  card = await confirmFor(bob.c, 'otter-maple-ruby-cedar', { how: 'link' });
  check('a code nobody made: says it isn’t active', card.bad && /isn’t active any more/.test(card.text[0]), card.text?.[0]);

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

  // My code: five words that make friends, and nothing else
  const eve = device('Eve'), fay = device('Fay');
  await eve.c.syncNow(); await fay.c.syncNow();
  const hers = await eve.c.friendCode();
  check('My code: five words and their link, the same each time', hers.code.split('-').length === 5 && hers.link.endsWith(`#f=${hers.code}`) && (await eve.c.friendCode()).code === hers.code);
  card = await confirmFor(fay.c, hers.link, { how: 'link' });
  check('…opened as a link: asks once, nobody added yet', card.kind === 'friend' && card.title === 'Add Eve as a friend?' && !(await eve.c.friends()).length, card.title);
  card = await confirmFor(fay.c, hers.code, { how: 'typed' });
  const met = await card.go();
  check('…scanned or typed: no question, friends on both sides', card.now && met.kind === 'friend' && met.friend.name === 'Eve' && !met.already && (await eve.c.friends())[0]?.name === 'Fay' && (await fay.c.friends())[0]?.name === 'Eve');
  check('…again: friends already', (await (await confirmFor(fay.c, hers.code)).go()).already === true);
  check('…your own: said so', failCard(await (await confirmFor(eve.c, hers.code)).go().catch((e) => e)).title === 'That’s your own code');
  const newer = await eve.c.newFriendCode();
  check('…New code: the old one stops working', newer.code !== hers.code && (await (await confirmFor(fay.c, hers.code)).go().catch((e) => e.code)) === 'code_invalid');
  check('three words (a code older apps made) are not a code any more', (await confirmFor(ann.c, 'otter-maple-ruby')).bad);

  // ---------------------------------------------------------------- sharing a world
  await ann.v.write('cube', 'world.w1', 'meta', { name: 'Misty Heath' });
  await ann.c.worldName('cube', 'w1', 'Misty Heath');
  const meta = await ann.c.worldMeta('cube', 'w1');
  check('a world made here is ours before it was ever online', meta.role === 'owner');
  const w1 = await ann.c.worldInfo('cube', 'w1'), inv = await ann.c.invite(w1.uuid);
  check('Invite: a code of four words and its link (the world registered on the way)', inv.code.split('-').length === 4 && inv.link.endsWith(`#w=${inv.code}`) && w1.role === 'owner');
  check('…the same code each time until New code', (await ann.c.invite(w1.uuid)).code === inv.code);
  card = await confirmFor(bob.c, inv.code, { gameTitle: title, how: 'link' });
  check('an invite opened from a link: one card, "Join Misty Heath, Ann’s world?" with the game', card.kind === 'invite' && card.title === 'Join Misty Heath, Ann’s world?' && card.text[0].startsWith('Cube') && (await ann.c.members(w1.uuid)).length === 1, card.title);
  let news = null, up = false;
  ann.c.onSocket((m) => { up ||= m.t === 'welcome'; if (m.added) news = m.added; });
  ann.c.start(); bob.c.start();
  await until(() => up);
  card = await confirmFor(bob.c, inv.code, { gameTitle: title, how: 'camera' });
  check('…scanned, from a picture or typed: no card', card.now && !card.title);
  const joined = await card.go();
  check('…Bob is a member, and told who his new friend is', joined.world?.role === 'member' && joined.world.name === 'Misty Heath' && joined.world.added === 'Ann', joined.world?.added);
  check('…and so is Ann', await until(() => news === 'Bob'), news);
  const again = await (await confirmFor(bob.c, inv.code)).go();
  check('…scanning it again: in again, nobody new', again.world.id === w1.uuid && !again.world.added);
  await bob.c.syncNow();
  const bw = await bob.c.localWorld(w1.uuid);
  check('…it’s in Bob’s worlds (on all his devices: it comes from his list online)', !!bw && (await bob.c.worldMeta('cube', bw)).role === 'member', bw);
  check('anyone in it can invite: Bob shows the same code', (await bob.c.invite(w1.uuid)).code === inv.code);
  const threw = await bob.c.newInvite(w1.uuid).catch((e) => e.code);
  check('…New code is the owner’s alone', threw === 'owner_only', threw);
  const cat = device('Cat');
  card = await confirmFor(cat.c, inv.code); await card.go();
  const dan = device('Dan');
  const fresh = await ann.c.newInvite(w1.uuid);
  let dead = null;
  try { await (await confirmFor(dan.c, inv.code)).go(); } catch (e) { dead = e.code; }
  check('New code: the old code stops working, the new one is different', dead === 'code_invalid' && fresh.code !== inv.code);
  const people = await ann.c.members(w1.uuid);
  check('the People row: owner and members', people.map((p) => p.name).sort().join() === 'Ann,Bob,Cat', people.map((p) => p.name).join());
  await ann.c.removeMember(w1.uuid, people.find((p) => p.name === 'Cat').id);
  check('…the owner removes one', (await ann.c.members(w1.uuid)).length === 2);
  const back = await (await confirmFor(cat.c, (await bob.c.invite(w1.uuid)).code)).go().catch((e) => failCard(e).text[0]);
  check('…who can’t come back on another member’s invite, and is told', back === 'You were taken out of this game.', back);
  check('"Friends can play without me": on by default, the owner turns it off', (await ann.c.setOpen(w1.uuid, false)).open_without_owner === false);
  await ann.c.setOpen(w1.uuid, true);

  // ---------------------------------------------------------------- friends
  const fa = createFriends(ann.c, { every: 0 }), fb = createFriends(bob.c, { every: 0 });
  await fa.refresh(); await fb.refresh();
  check('an invite used makes friends: Bob is on Ann’s list and Ann on Bob’s', fa.list.some((f) => f.name === 'Bob') && fb.list.some((f) => f.name === 'Ann'));
  check('…Cat too (she joined by a code), even though she was removed from the world', fa.list.some((f) => f.name === 'Cat'));
  check('the defaults: auto-add friends and show presence', ann.c.prefs().auto_friends === true && ann.c.prefs().show_presence === true);
  ann.c.setActivity('cube', 'Misty Heath');
  check('a friend online shows the game and place (the list refreshes by itself)', await until(() => fb.list.find((f) => f.name === 'Ann')?.playing?.game === 'cube'), JSON.stringify(fb.list));
  check('…"Cube · Misty Heath"', placeOf(fb.list.find((f) => f.name === 'Ann'), title) === 'Cube · Misty Heath');
  await ann.c.setPrefs({ show_presence: false });
  check('hide presence: friends see you offline', await until(() => fb.list.find((f) => f.name === 'Ann')?.online === false));
  await ann.c.setPrefs({ show_presence: true });
  check('…and online again when shown', await until(() => fb.list.find((f) => f.name === 'Ann')?.online === true));

  // ask to join: Ann plays a world Bob isn't in
  await ann.v.write('cube', 'world.w2', 'meta', { name: 'Amber Fen' });
  await ann.c.worldName('cube', 'w2', 'Amber Fen');
  const w2 = await ann.c.worldInfo('cube', 'w2');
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
