// Cragmoor's dungeon bosses (mobs/bosses.js, dungeons/boss.js), each in turn in a dungeon's boss chamber: it rises
// when you come in, its bar shows its full health, every move is warned before it lands (long enough to step
// out of) and only uses its phase's moves, the phases change at 60% and 30%, its health grows with the party and
// the recipe's difficulty, a Peaceful player is left alone until they strike it, it sinks back when everyone
// leaves, and falls leaving its trophy and a record in the world. Then playing together: the host runs the
// fight and a guest sees the bar, the full health and the warnings.
//
//   node tools/tests/bots/cragmoor-bosses.mjs

import { check, done, loadGame } from '../lib/kit-stub.mjs';
import { MOBS } from '../../../games/cragmoor/mobs.js';
import { DEFAULT_GEN } from '../../../games/cragmoor/worldgen.js';
import { STYLES, STYLE_KEYS } from '../../../games/cragmoor/dungeons/styles.js';
import { CURIOS } from '../../../games/cragmoor/collect.js';
import { startCopy, joinCopies, until } from '../lib/twocopies.mjs';

const SEED = 5150;
const BOSSES = STYLE_KEYS.map((e) => STYLES[e].boss);
check(`a boss for every era, each its own (${BOSSES.join(', ')})`, new Set(BOSSES).size === STYLE_KEYS.length && BOSSES.every((b) => MOBS[b]?.boss && MOBS[b].fights && MOBS[b].gentle && MOBS[b].moves?.length === 3 && MOBS[b].model?.length >= 8));
check('…each with a trophy for the collection', BOSSES.every((b) => CURIOS.some((c) => c.key === MOBS[b].trophy && c.trophy === b)));

const g = await loadGame('cragmoor');
const d = g.debug, Dg = d.dungeons, got = [];
const ach = g.k.achieve; g.k.achieve = (id) => { got.push(id); return ach?.(id); };
d.reset(g.k, SEED, null);
for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
g.tap('a'); g.tap('a');
for (let i = 0; i < 30; i++) g.game.update(1 / 60, g.k);
const run = (n) => { for (let i = 0; i < n; i++) g.game.update(1 / 60, g.k); };
const S = () => d.S, P = () => d.S.player;
const home = Dg.nearest(2000), bi = home.rooms.findIndex((r) => r.kind === 'boss'), room = home.rooms[bi];
// every era's boss in this one chamber, in turn (a copy of the dungeon's plan with that boss)
const as = (type, n) => ({ ...home, key: `dgn:test${n}`, boss: type, variant: STYLE_KEYS[BOSSES.indexOf(type)] });
const clear = () => { S().mobs = S().mobs.filter((m) => !m.dg && !m.summoner); S().spits = []; };
const stand = (dx = 4, dz = 4) => Object.assign(P(), { x: room.x + 0.5 + dx, y: room.y + 1, z: room.z + 0.5 + dz, vx: 0, vy: 0, vz: 0, hp: 20, hurtT: 0, dead: false });
Dg.goTo(home, bi, 4, 4); run(120);

const bad = { warn: [], phase: [], moves: [], scale: [], bar: [] };
const seenAll = {};
BOSSES.forEach((type, n) => {
  clear(); S().mode = 'creative'; S().creative = true; S().peaceful = false; S().others = [];
  stand();
  const m = Dg.rise(as(type, n), room);
  const t = MOBS[type];
  run(30);
  S().boss = null; run(1);
  const bar = S().boss;
  if (!bar || bar.max !== m.maxHp || bar.name !== t.name || bar.phases !== 3) bad.bar.push(`${type} ${JSON.stringify(bar)}`);
  if (m.maxHp !== t.hp) bad.scale.push(`${type} solo ${m.maxHp}`);
  // its moves, phase by phase: each warned for a while before it lands, and only its phase's
  const seen = [new Set(), new Set(), new Set()];
  for (const [ph, frac] of [[0, 1], [1, 0.5], [2, 0.2]]) {
    m.hp = Math.round(m.maxHp * frac);
    let warnStart = null;
    for (let i = 0; i < 60 * 30 && seen[ph].size < t.moves[ph].length; i++) {
      stand(3 * Math.sin(i / 90), 3 * Math.cos(i / 90));
      const mvBefore = m.move;
      run(1);
      if (m.move && !mvBefore) warnStart = { kind: m.move.kind, w: m.move.w, hp: P().hp, at: i };
      if (mvBefore && (!m.move || m.move.t <= 0) && warnStart) {
        seen[ph].add(warnStart.kind);
        if (warnStart.w < 0.6 || i - warnStart.at < 0.55 * 60) bad.warn.push(`${type} ${warnStart.kind} ${warnStart.w}s`);
        warnStart = null;
      }
      m.hp = Math.max(m.hp, Math.round(m.maxHp * frac) - 1);
    }
    if (m.phase !== ph) bad.phase.push(`${type} at ${frac}: phase ${m.phase}`);
    if ([...seen[ph]].some((k) => !t.moves[ph].includes(k)) || seen[ph].size < Math.min(2, t.moves[ph].length)) bad.moves.push(`${type} phase ${ph}: ${[...seen[ph]]}`);
  }
  seenAll[type] = seen.map((s) => [...s].join('/')).join(' | ');
  clear();
});
check('each boss\'s bar names it and shows its full health and its three phases', !bad.bar.length, bad.bar.join('; '));
check('every move is warned (a ring, a line, marks on the floor) at least 0.6 s before it lands', !bad.warn.length, bad.warn.slice(0, 6).join('; '));
check('the phases change at 60% and 30% of its health', !bad.phase.length, bad.phase.join('; '));
check('each phase uses its own moves, and several of them', !bad.moves.length, `${bad.moves.join('; ')} — ${Object.entries(seenAll).map(([k, v]) => `${k}: ${v}`).join('; ')}`);

// a warned move can be stepped out of: a slam's ring hurts only who stays in it
{
  const type = BOSSES.find((b) => MOBS[b].moves[0].includes('slam'));
  clear(); S().mode = 'survival'; S().creative = false; S().peaceful = false;
  stand(1.5, 0);
  const m = Dg.rise(as(type, 20), room);
  run(5);
  m.cd = 0; m.x = room.x + 0.5; m.z = room.z + 0.5;
  let hit = null, dodged = null;
  for (const stay of [true, false]) {
    for (let i = 0; i < 600; i++) {
      if (!m.move) { m.cd = 0; m.attackT = 9; }
      if (m.move && m.move.kind !== 'slam') { m.move = null; m.cd = 0; }
      stand(stay ? 1.5 : 9, 0); P().hurtT = 0;
      const hp = P().hp, was = m.move;
      run(1);
      if (was?.kind === 'slam' && !m.move) { (stay ? (hit = hp - P().hp) : (dodged = hp - P().hp)); break; }
    }
  }
  check(`stepping out of ${MOBS[type].name}'s ring is safe; staying in it hurts (${hit} / ${dodged})`, hit > 0 && dodged === 0);
  clear();
}

// the party: more health for each player near when it rises; the recipe's difficulty
{
  stand();
  S().others = [{ x: P().x + 1, y: P().y, z: P().z, dead: false, mode: 'survival' }, { x: P().x - 1, y: P().y, z: P().z, dead: false, mode: 'survival' }];
  const m = Dg.rise(as(BOSSES[0], 30), room);
  const three = m.maxHp;
  clear(); S().others = [];
  S().recipe = { ...S().recipe, dungeons: { ...(S().recipe?.dungeons || {}), difficulty: 'hard' } };
  const hard = Dg.rise(as(BOSSES[0], 31), room).maxHp;
  S().recipe.dungeons.difficulty = 'easy';
  const easy = Dg.rise(as(BOSSES[0], 32), room).maxHp;
  S().recipe.dungeons.difficulty = 'normal';
  const hp = MOBS[BOSSES[0]].hp;
  check(`stronger for a party of three (${three} for ${hp} alone), and by the recipe's difficulty (easy ${easy}, hard ${hard})`, three === Math.round(hp * 2.2) && hard > hp && easy < hp);
  clear();
}

// Peaceful: left alone until you strike it
{
  S().mode = 'peaceful'; S().peaceful = true; S().creative = false;
  stand(2, 0);
  const m = Dg.rise(as(BOSSES[2], 40), room);
  let moves = 0;
  for (let i = 0; i < 60 * 8; i++) { stand(2, 0); run(1); if (m.move) moves++; }
  const calm = moves === 0 && P().hp === 20;
  d.hitMob(m, 3);
  let after = 0;
  for (let i = 0; i < 60 * 10; i++) { stand(2, 0); run(1); if (m.move) after++; }
  check('a Peaceful player is left alone until they strike it; then it fights them (gently)', calm && after > 0 && P().hp > 0, `${moves} ${after} ${P().hp}`);
  S().mode = 'survival'; S().peaceful = false;
  clear();
}

// everyone leaves: it sinks back, whole, to wait
{
  stand();
  const m = Dg.rise(as(BOSSES[3], 50), room);
  m.hp = 10;
  Object.assign(P(), { x: room.x + 80, z: room.z + 80, y: room.y + 40, flying: true });
  run(60 * 18);
  const gone = !S().mobs.includes(m);
  stand(); run(60);
  const again = S().mobs.find((q) => q.dg === 'dgn:test50');
  check('when everyone leaves it sinks back, and rises again whole', gone && (!again || again.hp === again.maxHp));
  clear(); P().flying = false;
}

// it falls: a trophy for each player near, the record, the achievement
{
  S().mode = 'survival'; S().creative = false;
  stand();
  S().others = [{ x: P().x + 1, y: P().y, z: P().z, dead: false, mode: 'survival' }];
  const s = as(BOSSES[4], 60);
  const m = Dg.rise(s, room);
  S().loose = [];
  d.hitMob(m, 99999);
  run(5);
  const trophies = S().loose.filter((l) => l.item === 251 && CURIOS[l.dmg]?.trophy === BOSSES[4]).length;
  check(`it falls: a trophy each for the two players near (${trophies}), the world remembers, the achievement`, trophies === 2 && !!Dg.S.b['dgn:test60'] && got.includes('dungeonboss'));
  S().others = []; clear();
}

// ---------------------------------------------------------------- playing together: the host runs the fight
{
  const host = await startCopy(SEED, DEFAULT_GEN), guest = await startCopy(777, DEFAULT_GEN);
  const hd = host.debug, gd = guest.debug;
  check('a guest joins a land 7 world', await joinCopies(host, guest) && hd.S.gen.v === 7);
  const s = hd.dungeons.nearest(2000), r = s.rooms.find((q) => q.kind === 'boss');
  const at = (dd, dx) => Object.assign(dd.S.player, { x: r.x + 0.5 + dx, y: r.y + 1, z: r.z + 3.5, vx: 0, vy: 0, vz: 0, hp: 20, fallPeak: null });
  hd.S.mode = 'creative'; hd.S.creative = true;
  at(hd, -12); at(gd, 2);
  const risen = await until(host, guest, () => { at(gd, 2); return hd.S.mobs.some((m) => m.dg === s.key); }, 25);
  check('the guest walks into the chamber: the host raises the boss', risen);
  const m = hd.S.mobs.find((q) => q.dg === s.key);
  const party = m?.maxHp;
  check(`…strong enough for both (${party} for ${MOBS[s.boss].hp} alone)`, party === Math.round(MOBS[s.boss].hp * 1.6));
  if (m) m.hp = Math.round(m.maxHp * 0.5);
  check('the guest sees its bar: its full health and its phase', await until(host, guest, () => { at(gd, 2); return gd.S.boss?.max === party && gd.S.boss.phase === 1; }, 6), JSON.stringify(gd.S.boss));
  const warned = await until(host, guest, () => { at(gd, 2); return gd.S.mobs.some((q) => q.bfx?.mv != null); }, 15);
  check('…and its warnings, as the host decided them', warned);
}

done();
