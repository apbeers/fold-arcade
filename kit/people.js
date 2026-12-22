// Who you are, codes and friends: the arcade's rules for them, with no DOM (kit/share.js draws them; Node
// tests drive them against the real server). Every screen asks the same way, so a code means the same thing
// wherever it's scanned or typed. Friends come from My code (5 words) and from playing together.
//
//   const c = await confirmFor(cloud, text, { gameTitle, how })   what a scanned or typed code would do:
//     { kind, title, text: [lines], warn, yes, no, go: async () => result } or { bad: true, title, text }
//     An invite (4 words) scanned, picked or typed in the arcade: { kind: 'invite', now: true, go }: no card, go()
//     straight away; a friend's code (5 words) the same: friends at once. how: 'link' (a link opened from outside, maybe by accident) gets one card.
//     A private player code (6 words) first gets a strong warning card { kind: 'private', warn, next: <the
//     usual 'Play as ...?' card> }: nothing happens until yes, which shows `next`.
//     go(say): say(words) as a longer one goes on. result: { kind: 'player', player } | { kind: 'invite', world (world.added: the new friend's name) } |
//     { kind: 'friend', friend, already }
//   const f = createFriends(cloud)   the friends list kept fresh from the server's nudges:
//     f.list · f.online() (online friends, playing first) · f.onChange(fn) · await f.refresh()
//     f.incoming (asks to join your worlds) · f.answer(ask, yes) · await f.join(friend) →
//     { world } (joined, or already a member) | { asked: ask } (the owner must say yes: f.onAnswer(fn))
//     f.remove(friend) · f.stop()
//   failCard(e)                                     the card for a code that didn't go through
//   ICONS, iconOf(id), COLORS                       the player's picture: an emoji per icon id
//   placeOf(friend, gameTitle)                      "Cragmoor · Misty Heath" (or "Online")
//   deviceWord()                                    'phone' | 'computer' | 'tablet' (for "on this computer")

import { readCode } from './codes.js';
import { whyOf, isOffline } from './together.js';

export const COLORS = ['#e4572e', '#f3a712', '#a8c256', '#29bf12', '#17bebb', '#2e86ab', '#4062bb', '#8e44ad', '#d81e5b', '#f18f01', '#6c757d', '#795548'];
export const ICONS = {
  wren: '🐦', otter: '🦦', badger: '🦡', heron: '🪶', fox: '🦊', lynx: '🐱', moth: '🦋', newt: '🦎', owl: '🦉', puffin: '🐧',
  quail: '🐤', robin: '🐦', stoat: '🐾', toad: '🐸', vole: '🐭', wombat: '🐻', yak: '🐂', beetle: '🪲', crane: '🦩', dormouse: '🐭',
  ferret: '🦡', gecko: '🦎', hare: '🐇', ibis: '🦩', kestrel: '🦅', lark: '🐦', marten: '🐿️', narwhal: '🐳', pika: '🐹', raven: '🐦‍⬛',
  salamander: '🦎', tortoise: '🐢', walrus: '🦭', finch: '🐤', hedgehog: '🦔', mole: '🐀', panda: '🐼', sparrow: '🐦', tapir: '🐗', shrew: '🐁',
  cat: '🐱', dog: '🐶', dragon: '🐉', unicorn: '🦄', octopus: '🐙', bee: '🐝', star: '⭐', rocket: '🚀', ghost: '👻', robot: '🤖',
};
// the icons offered in Your player (one of each picture)
export const PICK_ICONS = ['fox', 'owl', 'otter', 'hedgehog', 'panda', 'toad', 'hare', 'tortoise', 'walrus', 'narwhal', 'cat', 'dog', 'dragon', 'unicorn', 'octopus', 'bee', 'star', 'rocket', 'ghost', 'robot'];
export const iconOf = (id) => ICONS[id] || '🙂';

export function deviceWord() {
  try {
    if (matchMedia('(pointer: fine)').matches && !navigator.maxTouchPoints) return 'computer';
    return Math.min(screen.width, screen.height) >= 700 ? 'tablet' : 'phone';
  } catch { return 'device'; }
}

export const failCard = (e) => (e?.code === 'self' ? { bad: true, own: true, title: 'That’s your own code', text: ['A friend scans it to add you.'] } : { bad: true, offline: isOffline(e), title: !isOffline(e) ? 'That code didn’t work' : typeof navigator !== 'undefined' && navigator.onLine === false ? 'Connect to the internet to use a code' : 'The server didn’t answer',
  text: [isOffline(e) ? 'Check your connection, then try again.' : whyOf(e)] });

// What a code would do. Nothing happens until its go() is called.
// how: how the code came (typed, camera, picture, link), for the debug log, which never holds the code itself.
export async function confirmFor(cloud, text, { gameTitle = (id) => id, how = 'code' } = {}) {
  const c = readCode(text);
  if (c?.kind === 'invite') cloud.log?.join(how);
  cloud.log?.add('code.read', { kind: c?.kind || 'unreadable', how });
  const card = await cardFor(cloud, c, gameTitle, how);
  if (card.bad) cloud.log?.add('code.refused', { kind: c?.kind, why: card.title }, { level: 'warning' });
  if (card.go) {
    const go = card.go;
    card.go = async (say) => {
      try {
        const r = await go(say);
        cloud.log?.add('code.accepted', { kind: c.kind }, { world: r?.world?.id });
        return r;
      } catch (e) { cloud.log?.add('code.failed', { kind: c.kind, error: e?.code || e?.name }, { level: 'warning' }); throw e; }
    };
  }
  return card;
}
async function cardFor(cloud, c, gameTitle, how) {
  if (!c) return { bad: true, title: 'That’s not a Fold Arcade code', text: ['Fold Arcade codes are words like otter-maple-ruby-cedar.'] };
  const me = cloud.player();
  try {
    if (c.kind === 'friend') {
      const go = async () => { const a = await cloud.addFriend(c.code); return { kind: 'friend', friend: a.friend, already: a.already }; };
      if (how !== 'link') return { kind: 'friend', now: true, go };
      const { player: p } = await cloud.peekFriend(c.code);
      return { kind: 'friend', player: p, title: `Add ${p.name} as a friend?`, text: ['You’ll see each other online and can join each other’s games.'], yes: 'Add', go };
    }
    if (c.kind === 'player') {
      const p = await cloud.peekPlayer(c.code);
      if (me && p.id === me.id) return { kind: 'player', title: 'That’s you already', text: [`This ${deviceWord()} is already signed in as ${p.name}.`], own: true };
      const next = {
        kind: 'player', player: p,
        title: `Play as ${p.name} on this ${deviceWord()}?`,
        text: ['Your saves and settings will come here, and stay in step with your other devices.',
          `If this ${deviceWord()} has its own save of the same game, ${p.name}’s save replaces it here. The replaced one is put aside on this ${deviceWord()}, not deleted.`],
        warn: me ? `This ${deviceWord()} is signed in as ${me.name} now. ${me.name}’s saves stay safe online.` : null,
        yes: `Play as ${p.name}`,
        go: async (say) => ({ kind: 'player', player: await cloud.signIn(c.code, say) }),
      };
      return {
        kind: 'private', danger: true, next,
        title: 'This is a private sign-in code',
        text: ['Continuing makes this device become that player. Only go on if it is YOUR code, from your other device.'],
        yes: 'Continue', no: 'Cancel',
      };
    }
    if (c.kind === 'invite') {
      const go = async () => ({ kind: 'invite', world: await cloud.joinInvite(c.code) });
      if (how !== 'link') return { kind: 'invite', now: true, go };
      const { world: w } = await cloud.peekInvite(c.code);
      const whose = me && w.owner?.id === me.id ? 'your' : `${w.owner?.name || 'a friend'}’s`;
      const game = gameTitle(w.game) || w.game;
      return { kind: 'invite', title: w.persistent ? `Join ${w.name}, ${whose} world?` : `Join ${w.name}?`, text: [game], yes: 'Join', go };
    }
  } catch (e) {
    return failCard(e);
  }
}

// "Cragmoor · Misty Heath"; "Online" on the arcade's home screen
export function placeOf(f, gameTitle = (id) => id) {
  const p = f?.playing;
  if (!p) return f?.online ? 'Online' : 'Offline';
  const place = p.world?.name || p.detail;
  return [p.game ? gameTitle(p.game) || p.game : null, place].filter(Boolean).join(' · ') || 'Online';
}

export function createFriends(cloud, { every = 60000 } = {}) {
  const fns = new Set(), answerFns = new Set();
  let timer = 0, soon = 0, stopped = false;
  const out = {
    list: [], incoming: [], ready: false, error: null,
    onChange: (fn) => { fns.add(fn); return () => fns.delete(fn); },
    onAnswer: (fn) => { answerFns.add(fn); return () => answerFns.delete(fn); },
    online: () => out.list.filter((f) => f.online),
    async refresh() {
      clearTimeout(timer);
      try {
        const [list, asks] = await Promise.all([cloud.friends(), cloud.asks().catch(() => ({ incoming: [] }))]);
        out.list = list; out.incoming = asks.incoming || []; out.ready = true; out.error = null;
      } catch (e) { out.error = isOffline(e) ? 'offline' : String(e?.message || e); }
      tell();
      if (!stopped && every) timer = setTimeout(() => out.refresh(), every);
      return out.list;
    },
    // Join where a friend is playing: straight in (a member, or a friend's room), else ask the owner
    async join(f) {
      const w = f?.playing?.world;
      if (!w) return null;
      cloud.log?.join('friend');
      const note = (step, more, level) => cloud.log?.add(step, more, { world: w.id, level });
      note('friend.join', { button: w.join });
      try {
        if (w.join === 'join') return { world: await cloud.joinFriend(w.id) };
        try { const asked = await cloud.ask(w.id); note('friend.asked', { ask: asked?.id }); return { asked }; } catch (e) {
          if (e.code === 'already_member') return { world: await cloud.joinFriend(w.id) };    // the list was behind
          throw e;
        }
      } catch (e) { note('friend.failed', { error: e?.code || e?.name }, 'warning'); throw e; }
    },
    async answer(ask, yes) {
      const a = await cloud.answerAsk(ask.id, yes);
      out.incoming = out.incoming.filter((x) => x.id !== ask.id);
      tell();
      return a;
    },
    async remove(f) { await cloud.removeFriend(f.id); out.list = out.list.filter((x) => x.id !== f.id); tell(); },
    stop() { stopped = true; clearTimeout(timer); clearTimeout(soon); off(); },
  };
  function tell() { for (const fn of fns) { try { fn(out); } catch (e) { console.warn(e); } } }
  const later = () => { clearTimeout(soon); soon = setTimeout(() => out.refresh(), 400); };
  const off = cloud.onSocket((m) => {
    if (m.t === 'friends' || m.t === 'asks' || m.t === 'welcome') later();
    else if (m.t === 'ask' && m.ask) { if (!out.incoming.some((a) => a.id === m.ask.id)) out.incoming = [...out.incoming, m.ask]; tell(); }
    else if (m.t === 'asked' && m.ask) {
      cloud.log?.add('friend.answered', { ask: m.ask.id, answer: m.ask.answer });
      for (const fn of [later, ...answerFns]) { try { fn(m.ask); } catch (e) { console.warn(e); } }
    }
  });
  return out;
}
