// Playing together (kit/together.js), the screens every online game shares, on rooms in memory
// (lib/fakecloud.mjs) with a tiny game: invite (the lobby shows the code and who's here), join by a code or the
// launch, starting, someone leaving ("You're alone here"), a connection that drops and comes back, the host
// leaving, Leave from the lobby and mid-game, cancelling while it connects, and every error in plain words.
//
//   node kit/tests/together.mjs

import '../../tools/tests/lib/clock.mjs';
import { createTogether, whyOf, WORDS } from '../together.js';
import { createGoing } from '../going.js';
import { createMenu } from '../menu.js';
import { fakeHub } from '../../tools/tests/lib/fakecloud.mjs';
import { check, done } from '../../tools/tests/lib/kit-stub.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const phones = [];
const run = async (ms) => { for (const end = Date.now() + ms; Date.now() < end;) { for (const p of phones) p.t.step(); await wait(10); } };
const until = async (fn, ms = 4000) => { for (const end = Date.now() + ms; !fn() && Date.now() < end;) await run(20); return !!fn(); };

function phone(hub, name, cfg = {}, opts = {}) {
  const p = { name, log: [], notices: [], up: new Set() };
  p.k = {
    online: hub?.online('toy', name), sound: { play() {} }, scan: () => p.log.push('scan'),
    notice: (text, o = {}) => { p.notices.push(text); p.up.add(text); return { close: () => p.up.delete(text), sticky: o.sticky }; },
  };
  p.k.menu = createMenu({});
  p.k.going = createGoing({ menu: p.k.menu });
  p.t = p.k.together = createTogether({
    k: p.k, restart: () => p.log.push('init'), resume: opts.resume, send: (inv) => p.log.push(['send', inv]),
    cfg: { what: 'race', max: 3, startLabel: 'Go', rows: () => [{ label: 'Track', value: 'One', change() {} }],
      lobby: () => p.log.push('join'), start: () => p.log.push('start'), ...cfg },
  });
  p.page = () => p.k.menu.page();
  p.labels = () => p.k.menu.items().map((i) => i.label).join(' | ');
  phones.push(p);
  return p;
}

{ // ---------------------------------------------------------------- a race of three
  const hub = fakeHub(), A = phone(hub, 'Ann'), B = phone(hub, 'Bob'), C = phone(hub, 'Cat');
  A.t.open();
  check('Play together: Invite a friend, Join a friend', A.page().title === 'Play together' && /^Invite a friend \| Join a friend/.test(A.labels()), A.labels());
  A.k.menu.choose('Join a friend');
  check('Join a friend opens the scanner', A.log.at(-1) === 'scan');
  A.k.menu.choose('Invite a friend');
  check('…connecting says so, with a way back', /Connecting/.test(A.labels()) && A.k.menu.canBack());
  await until(() => A.t.at === 'lobby' && A.log.includes('join'));
  check('the lobby shows the code to scan and who’s here (you, hosting)', A.page().code?.code === hub.code && A.page().people.length === 1 && A.page().people[0].you && A.page().people[0].host, JSON.stringify(A.page().people));
  check('…and it waits for a friend: Start is off', A.k.menu.items().some((i) => i.label === 'Waiting for a friend…' && i.off) && !/Go/.test(A.labels()), A.labels());
  A.k.menu.choose('Send the invite');
  check('…the invite can be sent as a message', A.log.at(-1)[0] === 'send' && A.log.at(-1)[1].code === hub.code && A.log.at(-1)[1].name === 'Ann’s race');
  B.t.join(hub.world());
  await until(() => B.t.at === 'lobby' && B.page().people?.length === 2 && A.page().people.length === 2);
  check('a friend joins: both see both', A.page().people.map((p) => p.name).join() === 'Ann,Bob' && B.page().people.find((p) => p.host)?.name === 'Ann' && B.page().title === 'Ann’s race', B.page().title);
  await run(30);
  check('…Start is highlighted as soon as someone is here', A.k.menu.items()[A.k.menu.focus].label === 'Go');
  check('…the host can start; the guest waits for them', /Go/.test(A.labels()) && /Waiting for Ann to start/.test(B.labels()) && !/Go/.test(B.labels()), B.labels());
  await until(() => B.page().code);
  check('…the guest can pass the code on too', B.page().code?.code === hub.code);
  C.t.join(hub.world());
  await until(() => A.page().people.length === 3);
  check('full: no code any more', !A.page().code && !/Send/.test(A.labels()), A.labels());
  A.k.menu.choose('Go'); await until(() => B.t.at === 'playing' && C.t.at === 'playing');
  check('Start: the game begins, no menu over it', [A, B, C].every((p) => p.log.at(-1) === 'start' && !p.k.menu.open && p.t.at === 'playing'));

  // someone's connection drops for a while, then comes back
  B.k.online.offline(true);
  await until(() => [...A.up].some((n) => /Waiting for Bob/.test(n)) && B.up.has(WORDS.cantReach), 5000);
  check('a friend’s connection drops: "Waiting for Bob…" (and Bob: can’t reach the others)', [...A.up].some((n) => n === 'Waiting for Bob…') && B.up.has(WORDS.cantReach), [...A.up, ...B.up].join(' / '));
  B.k.online.offline(false);
  await until(() => !A.up.has('Waiting for Bob…') && !B.up.has(WORDS.cantReach));
  check('…back: the words go away', !A.up.has('Waiting for Bob…') && !B.up.has(WORDS.cantReach));

  // leaving mid-game
  C.t.leave();
  check('Leave: out of the room, back to the title', !C.t.on && !C.t.busy && C.log.at(-1) === 'init' && !C.k.menu.open);
  await run(100);
  A.t.leave();
  await until(() => B.t.host);
  check('the host leaves: another phone carries on', B.t.on && B.t.host);
  await until(() => B.notices.some((n) => /alone here/.test(n)));
  check('…and it says you’re alone', B.notices.includes('Ann left. You’re alone here'), B.notices.join(' / '));
  B.t.lobby();
  B.k.menu.back();
  check('alone in the lobby, back goes straight out', !B.t.on && B.page()?.title === 'Play together');

  // leaving a lobby with others in it asks first
  A.t.invite(); await until(() => A.log.lastIndexOf('join') > A.log.lastIndexOf('init') && A.t.at === 'lobby');
  B.t.join(hub.world()); await until(() => A.page().people?.length === 2);
  A.k.menu.back();
  check('others are here: Leave asks first', A.page().title === 'Leave this race?' && A.t.on, A.page().title);
  A.k.menu.choose('Stay'); await run(50);
  check('…Stay stays', A.t.on && A.page().title === 'Your race', A.page()?.title);
  A.t.leave(); B.t.leave();

  // cancelling, and coming back to a saved game of your own
  A.t.invite(); A.k.menu.back(); await run(300);
  check('cancelled while connecting: nothing opens later', !A.t.on && A.t.at === 'choose' && A.page().title === 'Play together');
  let back = 0;
  const D = phone(hub, 'Dee', {}, { resume: () => { back++; return true; } });
  D.t.invite(); await until(() => D.t.at === 'lobby'); D.t.leave();
  check('leaving brings your own game back, if you had one', back === 1 && !D.k.menu.open);

  // errors
  A.k.online.phone.offline = true;
  A.t.open(); A.k.menu.choose('Invite a friend'); await until(() => A.page().warn);
  check('no connection: says so on the same screen, ready to try again', A.page().warn === WORDS.offline && /Invite a friend/.test(A.labels()), A.page().warn);
  A.k.online.phone.offline = false;
  A.t.join({ id: 'gone', name: 'x' }); await until(() => A.page().warn);
  check('a race that isn’t there: says so', A.page().warn === 'That race isn’t there any more.' || /Couldn’t connect/.test(A.page().warn), A.page().warn);
  phones.length = 0;
}

{ // ---------------------------------------------------------------- two phones in lockstep
  const hub = fakeHub(), msgs = [];
  const cfg = { what: 'match', max: 2, lockstep: true, start: () => ({ seed: 7 }), ready: () => (msgs.length ? true : 'Waiting for your friend to be ready…'),
    message: (k, m) => msgs.push(m), join: (k, l) => { if (!l.isHost) l.send({ t: 'pick', n: 3 }); } };
  const A = phone(hub, 'Ann', { ...cfg, begin: (k, l, d) => { A.began = d; } }), B = phone(hub, 'Bob', { ...cfg, begin: (k, l, d) => { B.began = d; } });
  A.t.invite(); await until(() => A.t.at === 'lobby');
  B.t.join(hub.world()); await until(() => A.t.link && B.t.link && msgs.length);
  check('two phones: linked, and what the games say in the lobby reaches the other', A.t.link?.isHost && !B.t.link?.isHost && msgs[0]?.n === 3);
  A.k.menu.choose('Go'); await until(() => B.began);
  check('Start begins both with the same', A.began?.seed === 7 && B.began?.seed === 7 && A.t.at === 'playing' && B.t.at === 'playing');
  A.t.lobby(); B.t.lobby(); A.began = B.began = null; await run(50);
  A.k.menu.choose('Go'); await until(() => B.began);
  check('…and again after going back to the lobby', !!B.began);
  B.t.leave(); await until(() => !A.t.on);
  check('the other leaves: back out, told who left', A.page()?.warn === 'Bob left.', A.page()?.warn);
  phones.length = 0;
}

// ---------------------------------------------------------------- words
const said = [{ code: 'code_invalid' }, { code: 'world_full' }, { code: 'not_found' }, { code: 'owner_away' }, { code: 'host_left' }, { code: 'no_answer' }, { code: 'rate_limited' }, { status: 0 }, new Error('TypeError: x is undefined'), null];
check('every error is plain words, never a code or a raw message', said.every((e) => /^[A-Z][^_{}]*\.$/.test(whyOf(e, 'race')) && !/TypeError|undefined/.test(whyOf(e, 'race'))), said.map((e) => whyOf(e, 'race')).join(' / '));
const none = createTogether({ k: { menu: createMenu({}) }, cfg: null });
check('a game without `together`, or no online play: not offered', !none.available && !phone(null, 'Eve').t.available);
// ---- a game that plays online by itself (k.online) says things in the same words
{
  const { createTogether, WORDS } = await import('../together.js');
  const at = (available) => createTogether({ k: { online: { available } } });
  check('k.together.why and words: the kit’s own, for games with menus of their own', at(true).words === WORDS && at(true).why({ code: 'world_full' }, 'world') === 'That world is full.' && at(true).why({ code: 'offline' }) === WORDS.offline);
  check('k.together.reach: whether there’s a connection to play over', at(true).reach === true && at(false).reach === false);
}
done();
