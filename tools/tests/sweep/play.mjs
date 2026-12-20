// The sweep's play part (run.mjs --play): the game itself, headless, in each world the sweep made. You hover
// over each settlement it found while the villagers and creatures spawn and live a while (by day); then any
// creature inside blocks, fallen out of the world or that never moved is flagged, and any error thrown.
//
// Also on its own: node tools/tests/sweep/play.mjs --recipe roman [--seed 9001] [--secs 20]

import { loadGame } from '../lib/kit-stub.mjs';
import { fakeDb } from '../lib/twocopies.mjs';
import { builtinRecipe, BUILTIN_RECIPES } from '../../../games/cragmoor/recipe.js';
import { SOLID, BLOCKS } from '../../../games/cragmoor/defs.js';
import { recipeOf } from './lib.mjs';

const sleep = (ms = 0) => new Promise((r) => setTimeout(r, ms));
let G = null;
async function game() {
  if (G) return G;
  G = await loadGame('cragmoor');
  G.k.db = fakeDb();
  G.debug.reset(G.k, 4242);
  for (let i = 0; i < 10; i++) G.game.update(1 / 60, G.k);
  return G;
}

// A recipe for an era's world: the era's built-in recipe, else one of every era with only this one
const recipeFor = (r) => (r.recipe ? recipeOf(r.recipe) : (builtinRecipe(r.era) || { ...builtinRecipe('ages'), name: `Sweep ${r.era}`, settlements: { ...builtinRecipe('ages').settlements, eras: { [r.era]: 1 } } }));

export async function playSweep(r, { secs = 20 } = {}) {
  const g = await game(), d = g.debug, out = [];
  const add = (kind, place, at, what) => out.push({ kind, place, type: 'play', at, what, seed: r.seed, recipe: r.recipe, era: r.era, land: r.land, world: r.label });
  const step = async (n) => {
    for (let i = 0; i < n; i++) {
      try { g.game.update(1 / 60, g.k); } catch (e) { add('error', 'playing', [Math.round(d.S.player.x), Math.round(d.S.player.y), Math.round(d.S.player.z)], `while playing: ${e.stack?.split('\n').slice(0, 3).join(' ')}`); return false; }
      if (i % 8 === 0) await sleep(0);
    }
    return true;
  };
  try {
    await d.stashWorld?.();
    d.createFromRecipe(recipeFor(r), { seed: r.seed });
  } catch (e) { add('error', 'starting', [0, 0, 0], `starting the world: ${e.message}`); return out; }
  for (let i = 0; i < 600; i++) { if (!(await step(1))) return out; if (d.S.phase === 'play' && d.world?.ready && !d.S.player.frozen) break; }
  // the settlements, and the deep realms (land 5: hovering in the heart's cavern, not over the rock above it)
  for (const s of [...r.places.settlements, ...(r.places.realms || [])]) {
    if (s.variant === 'ruined') continue;
    const P = d.S.player, deep = s.kind === 'realm';
    d.S.time = 0.3;                                  // morning: villagers out and about
    const hold = () => Object.assign(P, { x: s.x + 0.5, y: deep ? s.floor + 5 : s.y + 30, z: s.z + 0.5, vx: 0, vy: 0, vz: 0, flying: true, hp: 20, food: 20 });
    hold();
    // let the chunks load and the people spawn, then watch them
    for (let t = 0; t < 8 * 60; t += 30) { hold(); if (!(await step(30))) return out; }
    const mine = () => d.S.mobs.filter((m) => m.village === s.key || (!deep && Math.hypot(m.x - s.x, m.z - s.z) < (s.r || 40) + 10));
    const start = new Map(mine().map((m) => [m, { x: m.x, y: m.y, z: m.z, moved: 0 }]));
    (out.watched ||= {})[`${s.name} (${s.kindName})`] = start.size;   // how many people were watched there
    for (let t = 0; t < secs * 60; t += 30) {
      hold(); if (!(await step(30))) return out;
      for (const [m, st] of start) { st.moved = Math.max(st.moved, Math.hypot(m.x - st.x, m.z - st.z)); }
    }
    // stuck in a block: feet and head both in whole solid blocks (brushing a wall's edge or a fence doesn't
    // count; small animals by their feet alone)
    const inside = (m) => { const w = d.world, solid = (dy) => { const id = w.get(Math.floor(m.x), Math.floor(m.y + dy), Math.floor(m.z)); return id > 0 && !!SOLID[id] && (BLOCKS[id].shape || 'cube') === 'cube'; }; return m.villager || m.type === 'villager' ? solid(0.2) && solid(1.2) : solid(0.2); };
    const place = `${s.name} (${s.kindName})`;
    let still = 0;
    for (const [m, st] of start) {
      const at = [Math.round(m.x), Math.round(m.y), Math.round(m.z)], who = `${m.type}${m.prof ? ` (${m.prof})` : ''}${m.name ? ` ${m.name}` : ''}`;
      if (!d.S.mobs.includes(m)) { if (m.y < 2 || m.hp <= 0) add('mob-fell', place, [Math.round(st.x), Math.round(st.y), Math.round(st.z)], `${who} died or fell out of the world`); continue; }
      if (m.y < 2) add('mob-fell', place, at, `${who} fell to y ${m.y.toFixed(1)}`);
      else if (inside(m) && st.moved < 0.4) add('mob-stuck', place, at, `${who} is stuck inside ${d.world.get(Math.floor(m.x), Math.floor(m.y + 0.2), Math.floor(m.z))}`);
      else if (st.moved < 0.4 && m.villager && !m.crew && m.prof !== 'story' && !m.seat) still++;
      if (st.moved < 0.4 && m.villager && !m.crew && m.prof !== 'story' && !m.seat && still <= 3) add('mob-stuck', place, at, `${who} never moved in ${secs} s`);
    }
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2), opt = (k, dflt) => { const i = args.indexOf(`--${k}`); return i < 0 ? dflt : args[i + 1]; };
  const { sweepWorld } = await import('./lib.mjs');
  const r = sweepWorld({ recipe: opt('recipe', null), era: opt('era', null), seed: Number(opt('seed', 9001)) });
  const found = await playSweep(r, { secs: Number(opt('secs', 20)) });
  for (const i of found) console.log(i.kind, i.place, i.at.join(','), i.what);
  console.log(`${found.length} issues (${r.places.settlements.length} settlements visited)`);
  process.exit(0);
}
void BUILTIN_RECIPES;
