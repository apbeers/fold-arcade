// Rivet Raid on two phones (Play a friend). Two copies of the game, joined by a laggy fake link through
// kit/lockstep.js: two bot players run mission 1 together and beat its boss while both
// phones' simulations stay identical frame by frame. Then the real game module on two
// "phones": the title's Play a friend menu (and backing out of it), host / join, the start,
// play in step, player 2's own buttons, no saving, and a dropped link back to the title.
//
//   node tools/tests/bots/rivet-duo.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';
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
  const { A: la, B: lb, net } = fakeLinks(3);
  for (const [g, link] of [[ga, la], [gb, lb]]) {
    g.k.scores = { best: 0, submit: (s) => ({ best: s > 0, rank: 1 }) };
    g.k.ui.blink = () => true;
    g.k.online = { duo: ({ host }) => Promise.resolve(host ? la : lb) };
    g.k.net = { Lockstep };
    void link;
    g.game.init(g.k);
  }
  const ui = (g) => g.debug.ui;
  const tick = async (n = 1) => { for (let i = 0; i < n; i++) { net.tick(); ga.game.update(STEP, ga.k); gb.game.update(STEP, gb.k); } await new Promise((r) => setTimeout(r, 0)); };
  const tapAt = (g, x, y) => { g.ctl.ptr = { x, y, down: false, pressed: false, released: true }; g.game.update(STEP, g.k); g.ctl.ptr = null; };

  // the title: Play a friend, and back out of it with B or the ✕
  ga.tap('down'); ga.tap('a');
  check('down + A on the title opens Play a friend', ui(ga).screen === 'net');
  ga.tap('b');
  check('B backs out to the title', ui(ga).screen === 'title' && ga.debug.S.phase === 'title');
  tapAt(ga, 160, 168);
  check('tapping PLAY A FRIEND opens it too', ui(ga).screen === 'net');
  tapAt(ga, 14, 52);
  check('the ✕ backs out', ui(ga).screen === 'title');

  // host and join
  ga.tap('down'); ga.tap('a'); ga.tap('a');          // Play a friend → Host
  tapAt(gb, 160, 168); gb.tap('down'); gb.tap('a');   // Play a friend → Join
  await tick(2);
  check('host and guest pair and wait in the lobby', ui(ga).screen === 'lobby' && ui(gb).screen === 'lobby' && ui(ga).net?.me === 0 && ui(gb).net?.me === 1);
  gb.tap('a'); await tick(2);
  check('the guest can\'t start the mission', ui(gb).screen === 'lobby');
  ga.tap('a'); await tick(10);
  const SA = () => ga.debug.S, SB = () => gb.debug.S;
  check('the host starts: both phones play mission 1 with two heroes', ui(ga).screen === 'game' && ui(gb).screen === 'game' && SA().hero2 && SB().hero2 && SA().phase === 'play' && SB().phase === 'play');
  check('two-phone games are not saved', ga.game.save(ga.k) === null && gb.game.save(gb.k) === null);

  // play: both bots mash, phones stay in step
  let seed = 5;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  let same = 0, diff = 0;
  for (let f = 0; f < 60 * 25; f++) {
    for (const g of [ga, gb]) {
      if (f % 10 === 0) {
        g.ctl.x = rnd() < 0.75 ? 1 : rnd() < 0.5 ? -1 : 0; g.ctl.y = rnd() < 0.15 ? -1 : 0;
        g.ctl.held = new Set(['b', ...(rnd() < 0.3 ? ['a'] : [])]);
      }
      g.ctl.pressed = new Set(f % 10 === 0 && rnd() < 0.3 ? ['a'] : []);
      for (const h of g.debug.sim.heroes()) h.inv = 9;   // same on both: neither phone lets anyone get hurt
      g.debug.S.credits = 99;
    }
    await tick();
    const fa = ui(ga).net.ls.frame, fb = ui(gb).net.ls.frame;
    if (fa === fb) { if (ga.debug.sim.hashState() === gb.debug.sim.hashState()) same++; else diff++; }
  }
  for (const g of [ga, gb]) { g.ctl.x = 0; g.ctl.y = 0; g.ctl.held = new Set(); g.ctl.pressed = new Set(); }
  check('25 s of play over the laggy link: both phones agree', same > 300 && diff === 0 && ui(ga).net.ls.desync == null && ui(gb).net.ls.desync == null, `${same} checks equal, ${diff} differ, frame ${ui(ga).net.ls.frame}`);
  check('the heroes got somewhere', SA().cam.x > 200, `camera ${SA().cam.x.toFixed(0)}`);

  // player 2's own button: a grenade from the guest's phone
  const g2 = SB().hero2.grenades, g1 = SB().hero.grenades;
  gb.ctl.pressed = new Set(['x']); await tick(); gb.ctl.pressed = new Set();
  await tick(20);
  check('the guest\'s X throws Wren\'s grenade, on both phones', SB().hero2.grenades === g2 - 1 && SA().hero2.grenades === g2 - 1 && SA().hero.grenades === g1, `${g2} → ${SB().hero2.grenades} / ${SA().hero2.grenades}`);

  // the link drops: both back to the title, with a message
  la.close(); lb.close();
  await tick(2);
  check('a dropped link returns both phones to the title with a message', ui(ga).screen === 'title' && ui(gb).screen === 'title' && !ui(ga).net && !ui(gb).net && ga.k.notices.some((n) => /other phone/i.test(n[0])) && SA().phase === 'title', JSON.stringify(ga.k.notices));
  ga.tap('a');
  check('…and A plays on alone from there', SA().phase === 'play' && !SA().hero2);
}

// ---------------------------------------------------------------- the other phone leaves
{
  const ga = await loadGame('rivet'), gb = await loadGame('rivet');
  const { A: la, B: lb, net } = fakeLinks(11);
  for (const g of [ga, gb]) {
    g.k.scores = { best: 0, submit: () => ({ best: false, rank: 1 }) };
    g.k.online = { duo: ({ host }) => Promise.resolve(host ? la : lb) };
    g.k.net = { Lockstep };
    g.game.init(g.k);
  }
  const tick = async (n = 1) => { for (let i = 0; i < n; i++) { net.tick(); ga.game.update(STEP, ga.k); gb.game.update(STEP, gb.k); } await new Promise((r) => setTimeout(r, 0)); };
  ga.tap('down'); ga.tap('a'); ga.tap('a');
  gb.tap('down'); gb.tap('a'); gb.tap('down'); gb.tap('a');
  await tick(2);
  ga.tap('a'); await tick(30);
  const playing = ga.debug.ui.screen === 'game' && gb.debug.ui.screen === 'game';
  gb.game.init(gb.k);   // the guest picks New game from the pause menu
  await tick(10);
  check('when the other phone leaves mid-mission, you go back to the title and are told', playing && ga.debug.ui.screen === 'title' && ga.k.notices.some((n) => /left/.test(n[0])) && la.closed, JSON.stringify(ga.k.notices));
}

done();
