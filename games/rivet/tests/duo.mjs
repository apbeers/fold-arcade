// Rivet Raid on two phones (Play a friend). Two copies of the game, joined by a laggy fake link through
// kit/lockstep.js: two bot players run mission 1 together and beat its boss while both
// phones' simulations stay identical frame by frame. Then the real game module on two "phones" over the kit's own
// rooms (lib/fakecloud.mjs): the title's Play a friend, invite / join, the start, play in step, player 2's own
// buttons, no saving, back to the lobby after a game, and the other phone leaving. (The screens: kit-together.mjs.)
//
//   node games/rivet/tests/duo.mjs

import '../../../tools/tests/lib/clock.mjs';
import { loadGame, check, done } from '../../../tools/tests/lib/kit-stub.mjs';
import { fakeHub } from '../../../tools/tests/lib/fakecloud.mjs';
import { Lockstep } from '../../../kit/lockstep.js';

const STEP = 1 / 60;
const cx = (e) => e.x + e.w / 2;

// Two fake links with random delivery delays (in steps), as in knockabout.mjs.
function fakeLinks(seed0 = 99) {
  let seed = seed0;
  const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const net = { T: 0 };
  const mk = (isHost) => ({
    isHost, queue: [], open: true, closed: false, out: null,
    send(m) { if (this.closed) return false; this.out.push({ at: net.T + 1 + Math.floor(rand() * 5), m: JSON.parse(JSON.stringify(m)) }); return true; },
    receive() { const q = this.queue; this.queue = []; return q; },
    close() { this.closed = true; this.open = false; },
  });
  const A = mk(true), B = mk(false), ab = [], ba = [];
  A.out = ab; B.out = ba;
  const deliver = (wire, to) => { for (let i = 0; i < wire.length; i++) if (wire[i].at <= net.T) { to.queue.push(wire[i].m); wire.splice(i--, 1); } };
  net.tick = () => { net.T++; deliver(ab, B); deliver(ba, A); };
  return { A, B, net };
}

// A bot player: run right, jump at walls, gaps and ledges above, keep firing; at the boss,
// stand off and shoot. Returns input bits for sim.padFromBits.
function botBits(sim, h, t, jump) {
  const IN = sim.IN, S = sim.S, L = sim.L;
  if (h.dead || h.out) return 0;
  const solidT = (v) => v === 1 || v === 3;
  const body = h.mech ? sim.getEnt(h.mech) || h : h;
  if (h.mech) return IN.PY;   // the bots go on foot
  let b = IN.B | (t % 20 === 0 ? IN.PB : 0);
  const boss = S.bossId ? sim.getEnt(S.bossId) : null;
  if (boss && S.cam.x >= L.arena - 1) {
    const p = boss.parts[0];
    const wantX = boss.x + p.dx + p.w / 2 - 90 - (h === S.hero2 ? 14 : 0);
    if (Math.abs(cx(h) - wantX) > 6) b |= cx(h) < wantX ? IN.RIGHT : IN.LEFT;
    else if (h.face < 0) b |= IN.RIGHT;
    return b;
  }
  b |= IN.RIGHT;
  const fx = body.x + body.w + 6, feet = body.y + body.h;
  const tileAt = sim.tileAt;
  const wall = solidT(tileAt(fx, feet - 4)) || solidT(tileAt(fx, feet - 20));
  let gap = true;
  for (let dx = 0; dx <= 24; dx += 8) for (let dy = 0; dy <= 40; dy += 8) { const v = tileAt(body.x + body.w + dx, feet + 2 + dy); if (v && v !== 4) gap = false; }
  let above = false;
  for (let dx = 0; dx <= 40; dx += 8) for (let dy = 20; dy <= 52; dy += 8) if (tileAt(body.x + dx, feet - dy) === 2 || (solidT(tileAt(body.x + body.w + dx, feet - dy)) && !solidT(tileAt(body.x + body.w + dx, feet - dy - 16)))) above = true;
  if (h.onGround && (wall || gap || above) && jump.t <= 0) { jump.t = 27; b |= IN.PA; }
  if (jump.t > 0) { jump.t--; b |= IN.A; }
  return b;
}

// ---------------------------------------------------------------- mission 1, two bots, two phones
{
  const ga = await loadGame('rivet'), gb = await loadGame('rivet');
  const A = ga.debug.sim, B = gb.debug.sim;
  const seed = 31337;
  A.setState(A.newState(seed, 2)); B.setState(B.newState(seed, 2));
  A.S.phase = B.S.phase = 'play'; A.startLevel(0); B.startLevel(0);
  const { A: la, B: lb, net } = fakeLinks(7);
  const lsA = new Lockstep(la, { delay: 3 }), lsB = new Lockstep(lb, { delay: 3 });
  const hashA = new Map(), hashB = new Map();
  const jumps = [{ t: 0 }, { t: 0 }];
  let t = 0;
  // the same cheats on both phones, at the same frame: nobody gets hurt by enemies (pits
  // still count), plenty of credits, and a Rattler for the boss
  const cheat = (sim) => {
    for (const h of sim.heroes()) h.inv = Math.max(h.inv, 9);
    sim.S.credits = 99;
    if (sim.S.bossId) for (const h of sim.heroes()) if (h.weapon !== 'H' || h.ammo < 500) { h.weapon = 'H'; h.ammo = 9999; }
  };
  const phones = [[lsA, A, 0, hashA], [lsB, B, 1, hashB]];
  while (t < 60 * 200 && A.S.phase === 'play') {
    net.tick();
    for (const [ls, sim, me, hs] of phones) {
      ls.poll();
      ls.local(botBits(sim, sim.heroes()[me], t, jumps[me]));
      while (ls.ready()) {
        cheat(sim);
        sim.step(STEP, ls.inputs().map(sim.padFromBits));
        if (sim.S.phase === 'continue') sim.continueGame();
        const h = sim.hashState();
        hs.set(ls.frame, h);
        ls.advance(h);
      }
    }
    t++;
  }
  // let phone B catch up to the same frame
  for (let i = 0; i < 60 && lsB.frame < lsA.frame; i++) { net.tick(); for (const [ls, sim] of phones) { ls.poll(); ls.local(0); while (ls.ready() && ls.frame < lsA.frame) { cheat(sim); sim.step(STEP, ls.inputs().map(sim.padFromBits)); if (sim.S.phase === 'continue') sim.continueGame(); const h = sim.hashState(); phones.find((p) => p[0] === ls)[3].set(ls.frame, h); ls.advance(h); } } }
  check('two bots clear mission 1 together over a laggy link', A.S.phase === 'clear', `${A.S.phase} after ${(t / 60).toFixed(0)} s, camera ${A.S.cam.x.toFixed(0)}/${A.L.arena}, score ${A.S.score}`);
  let same = 0, diff = 0;
  for (const [f, h] of hashA) if (hashB.has(f)) { if (hashB.get(f) === h) same++; else diff++; }
  check('both phones play the identical mission, frame by frame', same > 1500 && diff === 0 && lsA.desync == null && lsB.desync == null, `${same} frames equal, ${diff} differ`);
  check('…down to the last detail of the saved state', JSON.stringify(A.S) === JSON.stringify(B.S));
  const [p1, p2] = A.heroes();
  check('both heroes made it to the end, with the camera keeping both on screen', p1.x > A.L.arena - 40 && p2.x > A.L.arena - 40 && Math.abs(p1.x - p2.x) < 320, `P1 ${p1.x.toFixed(0)}, P2 ${p2.x.toFixed(0)}`);
}

// ---------------------------------------------------------------- two-player rules, in one sim
{
  const g = await loadGame('rivet');
  const sim = g.debug.sim;
  sim.setState(sim.newState(5, 2)); sim.S.phase = 'play'; sim.startLevel(0);
  const S = sim.S, [p1, p2] = sim.heroes();
  const idle = sim.padFromBits(0);
  const run = (n, pads = [idle, idle]) => { for (let i = 0; i < n; i++) sim.step(STEP, pads); };
  run(60);
  check('two heroes start side by side on the ground', p1.onGround && p2.onGround && p2.x > p1.x, `P1 ${p1.x.toFixed(0)}, P2 ${p2.x.toFixed(0)}`);
  // P2 runs ahead; the camera waits for P1
  const right = sim.padFromBits(sim.IN.RIGHT);
  run(240, [idle, right]);
  check('the one in front can\'t scroll the one behind off screen', p1.x >= S.cam.x && p2.x + p2.w <= S.cam.x + 320, `cam ${S.cam.x.toFixed(0)}, P1 ${p1.x.toFixed(0)}, P2 ${p2.x.toFixed(0)}`);
  // enemies go for the nearer hero
  S.ents = []; S.shots = [];
  const r = sim.spawn('rifle', p2.x + 60); r.state = 'aim'; r.timer = 0.01; r.face = -1;
  p1.inv = 9; p2.inv = 9;
  run(3);
  const shot = S.shots.find((s) => s.foe);
  check('an enemy shoots at the nearest hero', shot && shot.vx < 0 && r.face < 0);
  // shared lives: one hero down, the other plays on; out of lives, waits for a continue
  S.ents = []; S.shots = []; p1.inv = 0; p2.inv = 9;
  S.shots.push({ x: cx(p1), y: p1.y + 10, vx: 0, vy: 0, foe: true, kind: 'ebullet', life: 1, r: 1, dmg: 1 });
  const lives = S.lives;
  run(120);
  check('a fallen hero comes back from the shared lives', !p1.dead && S.lives === lives - 1, `lives ${lives} → ${S.lives}`);
  S.lives = 0; p1.inv = 0; p2.inv = 0;
  S.shots.push({ x: cx(p1), y: p1.y + 10, vx: 0, vy: 0, foe: true, kind: 'ebullet', life: 1, r: 1, dmg: 1 });
  run(120);
  check('out of lives, one hero sits out while the other plays on', p1.out && !p2.dead && S.phase === 'play');
  S.shots.push({ x: cx(p2), y: p2.y + 10, vx: 0, vy: 0, foe: true, kind: 'ebullet', life: 1, r: 1, dmg: 1 });
  run(120);
  check('both out: CONTINUE?', S.phase === 'continue');
  sim.continueGame();
  check('a continue brings both back', S.phase === 'play' && !p1.out && !p2.out && S.lives === 1, `lives ${S.lives}`);
  // the Strider takes one rider
  run(150);
  S.ents = []; S.shots = [];
  p1.x = p2.x = S.cam.x + 100;
  const m = sim.spawn('mech', p1.x + 4);
  run(20);
  const Y = sim.padFromBits(sim.IN.PY);
  run(1, [Y, idle]);
  run(1, [idle, Y]);
  check('one Strider, one rider', p1.mech === m.id && !p2.mech);
  // P2 frees a captive and picks up the drop herself
  S.ents = []; S.shots = [];
  p1.mech = 0;
  const pr = sim.spawn('pris', p2.x + 30, { drop: 'S' });
  run(40, [idle, right]); run(120);
  const pk = S.ents.find((e) => e.t === 'pickup');
  if (pk) { pk.x = p2.x; pk.y = p2.y; }
  run(10);
  check('player 2 frees captives and takes the weapon they drop', pr.state !== 'bound' && p2.weapon === 'S' && p1.weapon !== 'S', `P2 ${p2.weapon}, P1 ${p1.weapon}`);
}

// ---------------------------------------------------------------- the game module on two phones
{
  const ga = await loadGame('rivet'), gb = await loadGame('rivet');
  const hub = fakeHub();
  for (const [g, name] of [[ga, 'Ann'], [gb, 'Bob']]) {
    g.k.scores = { best: 0, submit: (s) => ({ best: s > 0, rank: 1 }) };
    g.k.ui.blink = () => true;
    g.k.online = hub.online('rivet', name);
    g.k.net = { Lockstep };
    g.game.init(g.k);
  }
  const ui = (g) => g.debug.ui, label = (g) => g.k.menu.items().map((i) => i.label).join(' | ');
  const tick = async (n = 1) => { for (let i = 0; i < n; i++) { ga.game.update(STEP, ga.k); gb.game.update(STEP, gb.k); await new Promise((r) => setTimeout(r, 0)); } };
  const until = async (fn, ms = 5000) => { const end = Date.now() + ms; while (!fn() && Date.now() < end) { await tick(); await new Promise((r) => setTimeout(r, 5)); } return !!fn(); };

  // the title: Play a friend, and back out of it
  ga.tap('down'); ga.tap('a');
  check('down + A on the title opens Play a friend: Invite or Join', /^Invite a friend \| Join a friend/.test(label(ga)), label(ga));
  ga.k.menu.back(); await tick();
  check('…and backs out to the title', ui(ga).screen === 'title' && !ga.k.menu.open && !ga.k.together.at);

  // invite and join
  ga.k.together.invite();
  await until(() => hub.code);
  gb.k.together.join(hub.world());
  const paired = await until(() => /Rook/.test(label(ga)) && /Wren/.test(label(gb)));
  check('host and guest meet in the lobby, each told who they are', paired && ui(ga).net?.me === 0 && ui(gb).net?.me === 1, `${label(ga)} // ${label(gb)}`);
  check('the guest can\'t start the mission', !/Start/.test(label(gb)));
  ga.k.menu.choose('Start mission 1'); await until(() => ui(gb).net.ls);
  const SA = () => ga.debug.S, SB = () => gb.debug.S;
  check('the host starts: both phones play mission 1 with two heroes', ui(ga).screen === 'game' && ui(gb).screen === 'game' && SA().hero2 && SB().hero2 && SA().phase === 'play' && SB().phase === 'play' && !ga.k.menu.open && !gb.k.menu.open);
  check('two-phone games are not saved', ga.game.save(ga.k) === null && gb.game.save(gb.k) === null);

  // play: both bots mash, phones stay in step
  let seed = 5;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  let same = 0, diff = 0;
  // each phone's state by frame; and after every frame from the 30th (neither is there yet), nobody can be hurt and there are lives to spare
  const seen = [ga, gb].map((g) => {
    const hs = new Map(), { ls } = ui(g).net, advance = ls.advance.bind(ls);
    ls.advance = (h) => { hs.set(ls.frame, h); advance(h); if (ls.frame < 30) return; Object.assign(g.debug.S, { credits: 99, lives: 9 }); for (const o of g.debug.sim.heroes()) o.inv = 9; };
    return hs;
  });
  for (let f = 0; f < 60 * 25; f++) {
    for (const g of [ga, gb]) {
      if (f % 10 === 0) {
        g.ctl.x = rnd() < 0.75 ? 1 : rnd() < 0.5 ? -1 : 0; g.ctl.y = rnd() < 0.15 ? -1 : 0;
        g.ctl.held = new Set(['b', ...(rnd() < 0.3 ? ['a'] : [])]);
      }
      g.ctl.pressed = new Set(f % 10 === 0 && rnd() < 0.3 ? ['a'] : []);
    }
    await tick();
  }
  for (const g of [ga, gb]) { g.ctl.x = 0; g.ctl.y = 0; g.ctl.held = new Set(); g.ctl.pressed = new Set(); }
  for (const [f, h] of seen[0]) if (seen[1].has(f)) { if (seen[1].get(f) === h) same++; else diff++; }
  check('25 s of play over the kit\'s rooms: both phones agree', same > 300 && diff === 0 && ui(ga).net.ls.desync == null && ui(gb).net.ls.desync == null, `${same} checks equal, ${diff} differ, frame ${ui(ga).net.ls.frame}`);
  check('the heroes got somewhere', SA().cam.x > 200, `camera ${SA().cam.x.toFixed(0)}`);

  // player 2's own button: a grenade from the guest's phone
  // (once the last of the mashing has been played, and she's back on her feet if it took her into a pit)
  const calm = Math.max(ui(ga).net.ls.nextLocal, ui(gb).net.ls.nextLocal) + 1;
  await until(() => [ga, gb].every((g) => ui(g).net.ls.frame > calm) && [SA(), SB()].every((S) => S.phase === 'play' && S.hero2.onGround && !S.hero2.dead && !S.hero2.mech));
  const g2 = SB().hero2.grenades, g1 = SB().hero.grenades;
  gb.ctl.pressed = new Set(['x']); await tick(); gb.ctl.pressed = new Set();
  await until(() => SB().hero2.grenades < g2 && SA().hero2.grenades < g2);
  check('the guest\'s X throws Wren\'s grenade, on both phones', SB().hero2.grenades === g2 - 1 && SA().hero2.grenades === g2 - 1 && SA().hero.grenades === g1, `${g2} → ${SB().hero2.grenades} / ${SA().hero2.grenades}`);

  // the game ends: back to the lobby together, and again
  // (it ends on the same frame of the mission on both phones, as a real one does)
  const endAt = Math.max(ui(ga).net.ls.frame, ui(gb).net.ls.frame) + 60;
  for (const g of [ga, gb]) {
    const { ls } = ui(g).net, advance = ls.advance.bind(ls);
    ls.advance = (h) => { advance(h); if (ls.frame === endAt) { g.debug.S.phase = 'over'; g.debug.S.phaseT = 9; } };
  }
  await until(() => [SA(), SB()].every((S) => S.phase === 'over'));
  gb.ctl.pressed = new Set(['a']); await tick(); gb.ctl.pressed = new Set();
  const again = await until(() => /Start mission/.test(label(ga)) && /Waiting for Ann/.test(label(gb)));
  check('game over: both back in the lobby', again, `${label(ga)} // ${label(gb)}`);
  ga.k.menu.choose('Start mission 1'); await until(() => ui(ga).net.ls?.frame > 0 && ui(gb).net.ls?.frame > 0);
  check('…and another go together', SA().phase === 'play' && SB().phase === 'play' && ui(ga).net.ls.frame > 0 && ga.debug.sim.S.hero2, `${SA().phase} ${SB().phase}`);

  // the host is back in the lobby and off again while the guest's phone is behind: it follows
  const endAt2 = Math.max(ui(ga).net.ls.frame, ui(gb).net.ls.frame) + 60;
  for (const g of [ga, gb]) {
    const { ls } = ui(g).net, advance = ls.advance.bind(ls);
    ls.advance = (h) => { advance(h); if (ls.frame === endAt2) { g.debug.S.phase = 'over'; g.debug.S.phaseT = 9; } };
  }
  await until(() => [SA(), SB()].every((S) => S.phase === 'over'));
  ga.ctl.pressed = new Set(['a']); await tick(); ga.ctl.pressed = new Set();
  while (ui(ga).net.pending) await tick();
  const old = ui(gb).net.ls, last = ui(ga).net.ls.nextLocal - 1, ready = old.ready.bind(old);
  old.ready = () => old.frame < last && ready();      // (the guest's phone stops just short of the last frame)
  await until(() => /Start mission/.test(label(ga)));
  const behind = ui(gb).net.ls === old;
  ga.k.menu.choose('Start mission 1'); await tick(30);
  old.ready = ready;
  const caught = await until(() => ui(gb).net.ls && ui(gb).net.ls !== old && ui(gb).net.ls.frame > 60 && ui(ga).net.ls?.frame > 60);
  check('the host starts again before the guest is back in the lobby: the guest follows', behind && caught, `${label(ga)} // ${label(gb)} ${ui(gb).net.ls?.frame}`);

  // the guest leaves (New game or Home from the pause menu)
  gb.k.together.leave();
  await until(() => !ga.k.together.on);
  check('when the other phone leaves, you go back and are told', ui(ga).screen === 'title' && !ui(ga).net && /Bob left/.test(ga.k.menu.page()?.warn || ''), ga.k.menu.page()?.warn);
  check('…and the one who left is on the title', ui(gb).screen === 'title' && !ui(gb).net && !gb.k.menu.open);
  ga.k.menu.back(); await tick();
  ga.tap('a');
  check('…and A plays on alone from there', SA().phase === 'play' && !SA().hero2);
}

done();
