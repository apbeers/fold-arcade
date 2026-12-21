// Sharing and friends inside a game (kit.js wires it in): the pause menu's share row ("Share world" in a
// world you own, else "My QR code" (the friend card), and "Scan code"; the same spot in every game), a friend's ask to join
// one of your worlds (a notice, and a line at the top of the pause menu), what friends see you playing
// (the game, and the world's name: k.worlds.playing), the world's picture (taken from the game screen when
// the game saves, at most once a minute, kept in the world's store), and a link the game was opened with
// (play.html?g=<id>&world=<id online>: k.launch.world, from Join on a friend or a scanned invite).
//
//   const sg = createShareGame({ k, entry, cloud, gameTitle, place, hold, release, snapSource })
//   sg.items()  the pause menu's items (before Graphics)  · sg.step(input) · sg.escape() · sg.open · sg.scan()
//   sg.cards({ world })  the cards from a game's own screen (k.share)
//   onShare(world)  the owner opened the invite for the world being played (the game's onShare: go online)
//   sg.saved()  the game just saved (a picture is due)    · sg.afterRender() (takes it, once due)

import { createShare } from './share.js';
import { PICTURE_KEY } from './storage.js';

const PICTURE_W = 160, PICTURE_H = 112, PICTURE_EVERY = 60000;

export function createShareGame({ k, entry, cloud, gameTitle, place, hold, release, snapSource, onShare = () => {} }) {
  let fromMenu = true, owned = false, asks = [], due = false, lastSnap = 0;
  const share = createShare({
    cloud, gameTitle, place,
    onOpenChange: (open) => { if (open) hold(share.step); else release(fromMenu); },
    onDone: (r) => {
      if (r.kind === 'player') { location.reload(); return; }
      if (r.kind === 'invite' && r.world) location.href = `play.html?g=${encodeURIComponent(r.world.game)}&world=${encodeURIComponent(r.world.id)}`;
    },
  });
  k.launch = { world: new URLSearchParams(location.search).get('world') || null };
  if (k.launch.world) {
    if (!cloud.log?.joinId()) cloud.log?.join('launch');
    cloud.log?.add('join.launch', { game: entry.id }, { world: k.launch.world });
  }

  // what friends see: this game, and the world's name while one is played
  const tell = () => cloud.setActivity?.(entry.id, k.worlds.current?.name || null);
  k.worlds.onPlaying?.((cur) => {
    tell();
    owned = false;
    if (cur && cloud.url) cloud.worldMeta(entry.id, cur.id).then((m) => { owned = m.role === 'owner'; }, () => {});
  });
  tell();

  // a friend asks to join one of my worlds
  const answerer = { answer: (a, yes) => cloud.answerAsk(a.id, yes).finally(() => { asks = asks.filter((x) => x.id !== a.id); }) };
  cloud.onSocket?.((m) => {
    if (m.t === 'ask' && m.ask && !asks.some((a) => a.id === m.ask.id)) {
      asks.push(m.ask);
      k.notice(`${m.ask.from.name} asks to join ${m.ask.world.name}: open the menu to answer`, { ms: 6000 });
    }
  });

  const sg = {
    get open() { return share.open; },
    step: (input) => share.step(input),
    escape: () => share.escape(),
    scan: () => share.scan(),
    // Share a world from a game's own screen (the worlds list): its invite card beside my friend card
    async cards({ world = null } = {}) {
      fromMenu = false;
      const w = world ? { space: entry.id, id: world.id, name: world.name, picture: world.picture || await k.worlds.picture(world.id) } : null;
      share.cards({ world: w });
      if (world && k.worlds.current?.id === world.id && owned) told(k.worlds.current);
    },
    items() {
      if (!cloud.url) return [];      // a copy of the arcade with no server: nothing to share
      const out = asks.map((a) => ({ label: `${a.from.name} asks to join`, sub: a.world.name, main: true, pick: () => { fromMenu = true; share.ask(a, answerer); } }));
      const cur = k.worlds.current;
      out.push(
        { label: cur && owned ? 'Share world' : 'My QR code', row: 'share', pick: () => { fromMenu = true; openCards(); } },
        { label: 'Scan code', row: 'share', pick: () => { fromMenu = true; share.scan(); } },
      );
      return out;
    },
    saved() { if (k.worlds.current && Date.now() - lastSnap > PICTURE_EVERY) due = true; },
    afterRender() {
      if (!due) return;
      due = false;
      const cur = k.worlds.current;
      if (!cur) return;
      lastSnap = Date.now();
      try {
        const src = snapSource();
        const c = document.createElement('canvas');
        c.width = PICTURE_W; c.height = PICTURE_H;
        const sw = src.width, sh = src.height, r = Math.min(sw / PICTURE_W, sh / PICTURE_H);
        const w = PICTURE_W * r, h = PICTURE_H * r;
        c.getContext('2d').drawImage(src, (sw - w) / 2, (sh - h) / 2, w, h, 0, 0, PICTURE_W, PICTURE_H);
        const url = c.toDataURL('image/jpeg', 0.72);
        if (url.length > 400) k.worlds.store(cur.id).set(PICTURE_KEY, url).catch(() => {});
      } catch (e) { console.warn('world picture', e); }
    },
  };
  async function openCards() {
    const cur = k.worlds.current;
    const world = cur ? { space: entry.id, id: cur.id, name: cur.name, picture: await k.worlds.picture(cur.id) } : null;
    share.cards({ world });
    if (cur && owned) told(cur);
  }
  // The owner shares the world being played: the game puts it online so a friend can come in now
  function told(w) { cloud.log?.add('share.world', { game: entry.id }); try { onShare(w); } catch (e) { console.warn(e); } }
  return sg;
}
