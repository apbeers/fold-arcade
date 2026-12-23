// Every game friends play together with what the kit shares (kit/shared.js), as three phones in this process: invite,
// join, start, a minute of random buttons, one phone leaves, the host drops, back to the lobby and again; one that is
// kept (`keep`) is left by all and gone on with. Nothing
// breaks, and once a phone has heard the last of it, it has what the host has. How the kit does it is tested once, in
// kit/tests/shared.mjs; here it is only whether the game says it right. A second or two a game.
//
//   node tools/tests/smoke/together.mjs        (FOLD_GAMES=<id> for one)

import '../lib/clock.mjs';
import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { gameIds, shares } from '../lib/games.mjs';
import { fakeHub } from '../lib/fakecloud.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const BUTTONS = ['a', 'a', 'b', 'x', 'y', 'l', 'r'];
const ctx = new Proxy({}, { get: (o, p) => (p in o ? o[p] : () => ({ addColorStop() {}, width: 10 })), set: (o, p, v) => { o[p] = v; return true; } });
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// The numbers and words in a value, each under its path.
const leaves = (v, path = '', out = new Map()) => {
  if (v && typeof v === 'object') { out.set(path, Object.keys(v).sort().join()); for (const [key, x] of Object.entries(v)) leaves(x, `${path}.${key}`, out); } else out.set(path, v ?? null);
  return out;
};
// Has a phone what the host has, or had in the last moment? The first thing that isn't.
function wrong(mine, was) {
  for (const [path, v] of leaves(mine)) {
    const all = was.filter((w) => w.has(path)).map((w) => w.get(path));
    if (typeof v === 'number' && all.some((x) => typeof x === 'number')) {
      const n = all.filter((x) => typeof x === 'number');
      if (v < Math.min(...n) - 0.02 || v > Math.max(...n) + 0.02) return `${path}: ${v}, the host's ${n.at(-1)}`;
    } else if (!all.includes(v)) return `${path}: ${v}, the host's ${all.at(-1)}`;
  }
  return null;
}

for (const id of gameIds().filter(shares)) {
  const hub = fakeHub();
  let phones = [], playing = false, frame = 0;
  const errors = new Set(), saved = new Set();
  const phone = async (name) => {
    const g = await loadGame(id);
    g.name = name; g.k.online = hub.online(id, name); g.k.worlds = hub.worldsOf(id, g.k.online); g.t = g.k.together;
    g.k.ui = new Proxy(g.k.ui, { get: (o, p) => o[p] ?? (() => 0) });
    g.shared = () => JSON.parse(JSON.stringify(g.cfg.shared(g.k)));
    g.cfg = Object.getPrototypeOf(g.game).together;
    g.game.init(g.k);
    phones.push(g);
    return g;
  };
  const step = (g) => {
    if (playing && g.t.at === 'playing' && !g.k.menu.open) {
      if (frame % 20 === 0) { g.ctl.held = new Set(Math.random() < 0.8 ? [pick(BUTTONS)] : []); g.ctl.x = pick([-1, 0, 1]); g.ctl.y = pick([-1, 0, 1]); g.ctl.pressed = new Set(g.ctl.held); }
    } else { g.ctl.held = new Set(); g.ctl.x = g.ctl.y = 0; }
    try {
      g.k.time = frame / 60;
      g.game.update(1 / 60, g.k); g.game.draw(ctx, g.k);
      if (frame % 60 === 0 && g.t.on && g.game.save?.(g.k)) saved.add(g.name);
    } catch (e) { errors.add(e.stack.split('\n').slice(0, 3).join(' | ')); }
    g.ctl.pressed = new Set();
  };
  const run = async (secs, each) => { for (let i = 0; i < secs * 60; i++) { frame++; phones.forEach(step); each?.(); await wait(1000 / 60); } };
  const until = async (fn, secs = 20) => { for (let i = 0; i < secs * 10 && !fn(); i++) await run(0.1); return !!fn(); };
  const host = () => phones.find((g) => g.t.runs);
  // Everyone has the host's: compared with what it was in the last second, as things go on moving.
  async function same(what) {
    let odd = null;
    for (let tries = 0; tries < 4; tries++) {
      const was = [], h = host();
      await run(1.2, () => { if (host()) was.push(leaves(host().shared())); });
      if (!host() || host() !== h) { odd = 'nobody hosts'; continue; }
      odd = phones.filter((g) => g !== h).map((g) => { const w = wrong(g.shared(), was); return w && `${g.name} ${w}`; }).find(Boolean);
      if (!odd) break;
    }
    check(`${id}: ${what}`, !odd, odd || '');
  }

  const A = await phone('Ann'), B = await phone('Bob'), C = await phone('Cat');
  A.t.invite(); await until(() => A.t.at === 'lobby');
  B.t.join(hub.world()); C.t.join(hub.world());
  check(`${id}: three phones in the lobby`, await until(() => phones.every((g) => g.t.players().length === 3)), phones.map((g) => `${g.t.at} ${g.t.players().length}`).join());
  const start = async () => { host().k.menu.items().find((i) => i.main && !i.off)?.pick(); return until(() => phones.every((g) => g.t.at === 'playing')); };
  check(`${id}: Start begins it on all of them`, await start(), phones.map((g) => g.t.at).join());
  playing = true;
  await run(15);
  check(`${id}: everyone sees everyone`, phones.every((g) => g.t.at !== 'playing' || g.t.others().every((p) => p.state)), JSON.stringify(phones.map((g) => g.t.others().map((p) => !!p.state))));
  playing = false;
  await same('all have what the host has');
  playing = true;
  C.t.leave(); phones = phones.filter((g) => g !== C);
  await run(3);
  A.k.online.drop(); phones = phones.filter((g) => g !== A);
  check(`${id}: the host drops, and another phone goes on with it`, await until(() => B.t.runs && B.t.on, 60));
  C.t.join(hub.world()); phones.push(C);
  await until(() => C.t.on);
  await run(20);
  playing = false;
  await same('…and who comes back has it too');
  B.t.lobby(); C.t.lobby();
  await until(() => C.t.at === 'lobby' && B.t.players().length === 2);
  check(`${id}: from the lobby, once more`, await start(), phones.map((g) => g.t.at).join());
  if (B.cfg.keep) {
    const world = { id: B.t.room.id };
    await run(3);
    C.t.leave(); await until(() => B.t.runs);
    const was = [leaves(B.shared())], mine = leaves(B.cfg.me(B.k));
    B.t.leave(); await run(1);
    // (compared the moment it is given back, before foes and clocks move on)
    let back = null;
    const { take } = B.cfg;
    B.cfg.take = function (...a) { take.apply(this, a); back ||= [B.shared(), JSON.parse(JSON.stringify(B.cfg.me(B.k) ?? null))]; };
    B.t.join(world);
    await until(() => B.t.at === 'playing' && back);
    B.cfg.take = take;
    const odd = !back ? `${B.t.at}, and nothing was given back` : wrong(back[0], was) || wrong(back[1], [mine]);
    check(`${id}: all have left; right after start and take it is as it was, and so is the player`, !odd, odd || '');
  }
  for (const g of phones) g.t.leave();
  phones.forEach(step);
  check(`${id}: no errors on any phone`, !errors.size, [...errors].slice(0, 3).join(' || '));
  check(`${id}: a friend's game is never saved as your own`, !saved.size, [...saved].join());
}
done();
