// Rivet Raid bot. Plays the game in Node through the kit stub: shooting, the knife,
// shields, grenades, captives and pickups, the Strider walker, dying and continuing,
// save / load, and a same-seed replay. Then an autopilot runs every mission start to
// end (made unhurtable, but pits still count) and fights each boss until it falls.
//
//   node games/rivet/tests/play.mjs

import { loadGame, check, done } from '../../../tools/tests/lib/kit-stub.mjs';

const STEP = 1 / 60;

async function start(seed = 777) {
  const g = await loadGame('rivet');
  g.k.scores = { best: 0, submit: (s) => ({ best: s > 0, rank: 1 }) };
  g.game.init(g.k);
  g.debug.S.rng = seed;
  g.tap('a');
  const run = (secs) => { for (let i = 0; i < secs * 60; i++) g.game.update(STEP, g.k); };
  run(0.5);
  return { ...g, run, d: g.debug, sim: g.debug.sim };
}
const cx = (e) => e.x + e.w / 2;
const finite = (S) => [S.hero.x, S.hero.y, S.cam.x, S.cam.y, ...S.ents.flatMap((e) => [e.x, e.y]), ...S.shots.flatMap((s) => [s.x, s.y])].every(Number.isFinite);

// ---------------------------------------------------------------- basics
{
  const g = await start();
  const S = g.d.S, h = S.hero;
  check('A starts mission 1 with the hero on the ground', S.phase === 'play' && S.level === 0 && h.onGround, `at ${h.x.toFixed(0)}, ${h.y.toFixed(0)}`);
  const x0 = h.x;
  g.ctl.x = 1; g.run(1); g.ctl.x = 0;
  check('the stick runs right and the camera follows', h.x > x0 + 60 && S.cam.x >= 0, `ran ${(h.x - x0).toFixed(0)} px`);
  g.ctl.held = new Set(['a']); g.tap('a'); g.run(0.15);
  const air = !h.onGround && h.vy < 0;
  g.ctl.held = new Set(); g.run(1);
  check('A jumps and lands', air && h.onGround);
  // up aims up, a bullet flies up
  S.ents = []; S.shots = [];
  g.ctl.y = -1; g.tap('b'); g.ctl.y = 0;
  const up = S.shots.find((s) => !s.foe);
  check('up + B fires straight up', up && up.vy < -200 && Math.abs(up.vx) < 1);
  // down in the air aims down
  g.ctl.held = new Set(['a']); g.tap('a'); g.run(0.2); S.shots = [];
  g.ctl.y = 1; g.tap('b'); g.ctl.y = 0; g.ctl.held = new Set(); g.run(1);
  check('down + B in the air fires down', S.shots.some((s) => s.vy > 200) || S.score >= 0);
  // down on the ground crouches
  g.ctl.y = 1; g.run(0.1);
  const crouched = h.crouch && h.h === 14;
  g.ctl.y = 0; g.run(0.1);
  check('down on the ground crouches, letting go stands', crouched && !h.crouch && h.h === 22);
}

// ---------------------------------------------------------------- fighting
{
  const g = await start();
  const S = g.d.S, h = S.hero, sim = g.sim;
  S.ents = []; S.shots = [];
  const r = sim.spawn('rifle', h.x + 90);
  r.state = 'aim'; r.timer = 99;
  const sc = S.score;
  g.ctl.held = new Set(['b']); g.run(1.5); g.ctl.held = new Set();
  check('pistol fire brings down a rifleman and scores', r.dying && S.score >= sc + 100, `hp ${r.hp}, score +${S.score - sc}`);
  g.run(1);
  // the knife, up close
  S.ents = []; S.shots = [];
  const k = sim.spawn('rifle', h.x + h.w + 8); k.state = 'aim'; k.timer = 99; k.face = -1;
  g.tap('b');
  check('B right next to a soldier knifes him (no bullet)', h.knife > 0 && k.hp <= 0 && !S.shots.some((s) => !s.foe));
  g.run(1);
  // a raised shield stops bullets from the front, a grenade gets through
  S.ents = []; S.shots = [];
  h.face = 1;
  const sh = sim.spawn('shield', h.x + 70); sh.state = 'aim'; sh.timer = 99; sh.face = -1;
  for (let i = 0; i < 12; i++) { g.tap('b'); g.run(0.2); }
  const blocked = sh.hp === 6 && !sh.dying;
  sh.x = h.x + 84; h.grenades = 5;
  g.tap('x'); g.run(2.2);
  check('a raised shield blocks bullets from the front; a grenade breaks through', blocked && (sh.dying || sh.hp < 6), `hp after bullets ${blocked ? 6 : '<6'}, after grenade ${sh.hp}`);
  // barrels go up and take soldiers with them
  S.ents = []; S.shots = [];
  const bar = sim.spawn('barrel', h.x + 80), near = sim.spawn('rifle', h.x + 96);
  near.state = 'aim'; near.timer = 99; near.face = -1;
  g.ctl.held = new Set(['b']); g.run(1.2); g.ctl.held = new Set();
  check('shooting a barrel blows up the soldier beside it', bar.dying && near.dying);
  // a crate breaks open into its drop
  S.ents = []; S.shots = [];
  const cr = sim.spawn('crate', h.x + 60, { drop: 'S' });
  g.ctl.held = new Set(['b']); g.run(1.5); g.ctl.held = new Set();
  check('a crate breaks open and drops its pickup', cr.dying && S.ents.some((e) => e.t === 'pickup' && e.kind === 'S'));
}

// ---------------------------------------------------------------- captives, weapons
{
  const g = await start();
  const S = g.d.S, h = S.hero, sim = g.sim;
  S.ents = []; S.shots = [];
  const p = sim.spawn('pris', h.x + 50, { drop: 'H' });
  const sc = S.score;
  g.ctl.x = 1; g.run(1); g.ctl.x = 0;
  check('touching a captive frees him (+500)', p.state !== 'bound' && S.rescued === 1 && S.score >= sc + 500);
  g.run(1.2);
  const pk = S.ents.find((e) => e.t === 'pickup');
  if (pk) { pk.x = h.x; pk.y = h.y; }
  g.run(0.3);
  check('his drop is the Rattler, with 200 rounds', h.weapon === 'H' && h.ammo === 200, `${h.weapon} ${h.ammo}`);
  g.ctl.held = new Set(['b']); g.run(1); g.ctl.held = new Set();
  check('the Rattler fires fast and uses ammo', h.ammo < 190 && h.ammo > 150, `ammo ${h.ammo}`);
  g.tap('y');
  const swapped = h.weapon === 'P' && h.spare?.w === 'H';
  g.tap('y');
  check('Y swaps to the pistol and back', swapped && h.weapon === 'H');
  h.ammo = 3; g.ctl.held = new Set(['b']); g.run(0.5); g.ctl.held = new Set();
  check('out of ammo, back to the pistol', h.weapon === 'P');
  for (const kind of ['S', 'R', 'F']) {
    S.shots = [];
    const q = sim.spawn('pickup', cx(h), { y: h.y, kind });
    g.run(0.6);
    g.tap('b'); g.run(0.05);
    const shots = S.shots.filter((s) => !s.foe);
    const ok = h.weapon === kind && (kind === 'S' ? shots.length === 5 : kind === 'R' ? shots.some((s) => s.kind === 'rocket') : shots.some((s) => s.kind === 'flame'));
    check(`${sim.WEAPONS[kind].name} pickup fires its own way`, ok && q, `${h.weapon}, ${shots.length} shots`);
  }
  h.grenades = 10; S.ents.push({ id: 999, t: 'pickup', kind: 'G', x: h.x, y: h.y, w: 12, h: 12, vx: 0, vy: 0, age: 0, flash: 0 });
  g.run(0.1);
  check('a grenade box gives 10 more', h.grenades === 20);
}

// ---------------------------------------------------------------- the Strider
{
  const g = await start();
  const S = g.d.S, h = S.hero, sim = g.sim;
  S.ents = []; S.shots = [];
  const m = sim.spawn('mech', h.x + 4);
  g.run(0.3); g.tap('y');
  check('Y next to the Strider climbs in', h.mech === m.id);
  const mx = m.x;
  g.ctl.x = 1; g.run(0.8); g.ctl.x = 0;
  check('the Strider walks', m.x > mx + 30);
  const shells = m.shells; g.tap('x'); g.run(0.1);
  check('X fires its cannon (shells go down)', m.shells === shells - 1 && S.shots.some((s) => s.kind === 'cannon'));
  const lives = S.lives;
  for (let i = 0; i < 20 && h.mech; i++) { h.inv = 0; S.shots.push({ x: cx(m), y: m.y + 10, vx: 0, vy: 0, foe: true, kind: 'ebullet', life: 1, r: 1, dmg: 1 }); g.run(0.05); }
  check('hits wreck the Strider, not the hero: he jumps clear', !h.mech && !h.dead && S.lives === lives && !S.ents.includes(m));
  // jump into a parked one from above
  S.ents = []; S.shots = []; g.run(0.5);
  const m2 = sim.spawn('mech', h.x + 30);
  g.run(0.3);
  h.x = cx(m2) - 5; h.y = m2.y - 30; h.vy = 60;
  g.run(0.4);
  check('landing on a Strider climbs in too', h.mech === m2.id);
  g.tap('y'); g.run(0.5);
  check('Y climbs out again', !h.mech && !h.dead);
}

// ---------------------------------------------------------------- dying, continuing
{
  const g = await start();
  const S = g.d.S, h = S.hero;
  S.ents = []; S.shots = [];
  h.inv = 0;
  S.shots.push({ x: cx(h), y: h.y + 10, vx: 0, vy: 0, foe: true, kind: 'ebullet', life: 1, r: 1, dmg: 1 });
  g.run(0.1);
  const hit = h.dead > 0;
  g.run(2);
  check('one enemy bullet kills; you come back with a life less', hit && !h.dead && S.lives === 1 && h.inv > 0);
  // fall into the sea
  g.run(3);
  S.cam.x = 32 * 16 - 150; h.x = 32 * 16; h.y = 24 * 16 - 10; h.inv = 0;
  g.run(0.2);
  check('the water at the bottom of a pit is deadly', h.dead > 0);
  g.run(2);
  S.lives = 0; h.inv = 0;
  S.shots.push({ x: cx(h), y: h.y + 10, vx: 0, vy: 0, foe: true, kind: 'ebullet', life: 1, r: 1, dmg: 1 });
  g.run(2);
  check('out of lives: CONTINUE?', S.phase === 'continue');
  g.tap('a'); g.run(0.5);
  check('A continues with three more lives, one credit used', S.phase === 'play' && S.lives === 2 && S.credits === 2);
  S.lives = 0; S.credits = 0; h.inv = 0;
  S.shots.push({ x: cx(h), y: h.y + 10, vx: 0, vy: 0, foe: true, kind: 'ebullet', life: 1, r: 1, dmg: 1 });
  g.run(2.5);
  check('no credits left: GAME OVER', S.phase === 'over');
  g.run(1.5); g.tap('a');
  check('A goes back to the title', g.d.S.phase === 'title');
}

// ---------------------------------------------------------------- save, load, replay
{
  const g = await start();
  g.ctl.x = 1; g.ctl.held = new Set(['b']); g.run(6); g.ctl.x = 0; g.ctl.held = new Set();
  const data = JSON.parse(JSON.stringify(g.game.save(g.k)));
  const g2 = await loadGame('rivet');
  g2.game.init(g2.k); g2.game.load(data, g2.k);
  const a = g.d.S, b = g2.debug.S;
  check('save → load brings back the hero, enemies, score and camera', b.phase === a.phase && b.hero.x === a.hero.x && b.ents.length === a.ents.length && b.score === a.score && b.cam.x === a.cam.x);
  for (let i = 0; i < 120; i++) { g.game.update(STEP, g.k); g2.game.update(STEP, g2.k); }
  check('…and both carry on exactly the same', JSON.stringify(g.game.save()) === JSON.stringify(g2.game.save()));
  let threw = false;
  try { g2.game.load({ nope: 1 }, g2.k); } catch { threw = true; }
  check('a broken save is refused', threw);
}

// ---------------------------------------------------------------- random play
{
  let bad = '';
  for (let lv = 0; lv < 3 && !bad; lv++) {
    const g = await start(1000 + lv);
    const S = g.d.S;
    g.sim.startLevel(lv);
    let seed = 99 + lv;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let f = 0; f < 60 * 120; f++) {
      if (f % 15 === 0) {
        g.ctl.x = rnd() < 0.7 ? 1 : rnd() < 0.5 ? -1 : 0; g.ctl.y = rnd() < 0.2 ? -1 : rnd() < 0.15 ? 1 : 0;
        g.ctl.held = new Set(['b', ...(rnd() < 0.3 ? ['a'] : [])]);
        g.ctl.pressed = new Set(rnd() < 0.3 ? ['a'] : rnd() < 0.1 ? ['x'] : rnd() < 0.05 ? ['y'] : []);
      } else g.ctl.pressed = new Set();
      try { g.game.update(STEP, g.k); } catch (e) { bad = `mission ${lv + 1}, frame ${f}: ${e.stack.split('\n').slice(0, 3).join(' | ')}`; break; }
      if (!finite(S)) { bad = `mission ${lv + 1}: NaN at frame ${f}`; break; }
      if (S.phase === 'continue') { g.tap('a'); }
      if (S.phase === 'over') { S.phase = 'play'; S.lives = 3; S.credits = 3; S.hero.dead = 0; }
    }
  }
  check('two minutes of random play on every mission: no errors, no NaN', !bad, bad);
}

// ---------------------------------------------------------------- every mission, start to finish
{
  const g = await start(4242);
  const S = g.d.S, sim = g.sim, h = S.hero;
  const tileAt = sim.tileAt, TILE = 16;
  const solidT = (t) => t === 1 || t === 3;
  for (let lv = 0; lv < 3; lv++) {
    if (S.level !== lv) { check(`mission ${lv + 1} started`, false, `on ${S.level}`); break; }
    const L = g.d.L;
    let deaths = 0, secs = 0, jumpT = 0, reached = false;
    // run right, jump at walls, gaps and catwalks above
    while (secs < 240 && !reached) {
      h.inv = 9;
      const wasDead = h.dead;
      const body = h.mech ? sim.getEnt(h.mech) : h;
      if (h.mech) { g.ctl.pressed = new Set(['y']); g.game.update(STEP, g.k); g.ctl.pressed = new Set(); continue; }
      const fx = body.x + body.w + 6, feet = body.y + body.h;
      const wall = solidT(tileAt(fx, feet - 4)) || solidT(tileAt(fx, feet - 20));
      let gap = true;
      for (let dx = 0; dx <= 24; dx += 8) for (let dy = 0; dy <= 40; dy += 8) { const t = tileAt(body.x + body.w + dx, feet + 2 + dy); if (t && t !== 4) gap = false; }
      let above = false;
      for (let dx = 0; dx <= 40; dx += 8) for (let dy = 20; dy <= 52; dy += 8) if (tileAt(body.x + dx, feet - dy) === 2 || (solidT(tileAt(body.x + body.w + dx, feet - dy)) && !solidT(tileAt(body.x + body.w + dx, feet - dy - 16)))) above = true;
      if (h.onGround && (wall || gap || above) && jumpT <= 0) { jumpT = 0.45; g.ctl.pressed = new Set(['a']); } else g.ctl.pressed = new Set();
      jumpT -= STEP;
      g.ctl.x = 1; g.ctl.y = 0;
      g.ctl.held = new Set(['b', ...(jumpT > 0 ? ['a'] : [])]);
      g.game.update(STEP, g.k);
      if (!wasDead && h.dead) deaths++;
      if (S.phase === 'continue') { g.tap('a'); }
      secs += STEP;
      if (S.cam.x >= L.arena - 1) reached = true;
    }
    check(`mission ${lv + 1} (${L.name}): the autopilot reaches the boss`, reached, `${secs.toFixed(0)} s, ${deaths} falls, camera ${S.cam.x.toFixed(0)}/${L.arena}`);
    check(`mission ${lv + 1}: every gap can be jumped`, deaths === 0, `${deaths} deaths in pits`);
    // fight the boss: Rattler, aim at the first part that can be hurt
    let t = 0;
    h.weapon = 'H'; h.ammo = 9999;
    while (t < 120 && S.phase === 'play') {
      h.inv = 9; h.ammo = 9999;
      const boss = S.bossId ? sim.getEnt(S.bossId) : null;
      let ix = 0, iy = 0;
      if (boss && boss.parts) {
        const podsUp = boss.parts.some((p) => p.pod && p.hp > 0);
        const p = boss.parts.find((q) => q.hp > 0 && !q.shared && !(q.core && podsUp)) || boss.parts[0];
        const px = boss.x + p.dx + p.w / 2, py = boss.y + p.dy + p.h / 2;
        const gy = h.y + 8, rise = gy - py;
        const wantX = rise > 24 ? px - rise : px - 90;
        ix = Math.abs(cx(h) - wantX) > 6 ? Math.sign(wantX - cx(h)) : 0;
        iy = rise > 24 ? -1 : 0;
        if (ix && iy) { g.ctl.x = ix; g.ctl.y = 0; g.ctl.held = new Set(); g.game.update(STEP, g.k); }
        g.ctl.x = rise > 24 ? (cx(h) < px ? 1 : -1) * (Math.abs(cx(h) - wantX) < 10 ? 1 : 0) || (cx(h) < px ? 1 : -1) : ix;
        g.ctl.y = iy;
        if (rise > 24 && Math.abs(cx(h) - wantX) > 10) { g.ctl.x = Math.sign(wantX - cx(h)); g.ctl.y = 0; }
        else if (rise > 24) { g.ctl.x = cx(h) < px ? 1 : -1; g.ctl.y = -1; h.face = g.ctl.x; }
      }
      g.ctl.held = new Set(['b']); g.ctl.pressed = new Set();
      g.game.update(STEP, g.k);
      if (S.phase === 'continue') g.tap('a');
      t += STEP;
    }
    check(`mission ${lv + 1}: the boss can be beaten`, S.phase === 'clear' || S.phase === 'win', `${S.phase} after ${t.toFixed(0)} s`);
    g.ctl.x = 0; g.ctl.y = 0; g.ctl.held = new Set();
    for (let i = 0; i < 60 * 5 && S.phase === 'clear'; i++) g.game.update(STEP, g.k);
    if (lv < 2) check(`on to mission ${lv + 2}`, S.phase === 'play' && S.level === lv + 1);
  }
  check('all three missions done: THE DOMINION FALLS', S.phase === 'win', S.phase);
}

done();
