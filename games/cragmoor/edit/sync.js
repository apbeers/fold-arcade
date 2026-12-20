// Changing a world, playing together (together.js T.extra): the host's change goes to every guest at once
// ('edits': the recipe and the whole record, edit/history.js), and the regions of land each phone makes are
// swapped every couple of seconds ('pins'), so every phone makes each region with the same settings. The
// host's record wins: a guest that made a region otherwise makes it again (only unedited chunks: they're
// made from the seed). A guest can't change the world (whyNotChange): only the host, and an online server's
// world isn't changed from a phone yet. The welcome carries the record too (together.js, worlds.js enterShared).

import { S, world, toast } from '../state.js';
import { recipeField } from '../recipe.js';
import { system } from '../sched.js';
import { cleanEdits, editsOf, pinLog, EDIT_REGION } from './history.js';
import { onApplied } from './change.js';

let Tg = null;
const PIN_EVERY = 2;
let pinT = 0;

// The host's change: to everyone.
onApplied((W) => {
  if (W !== S || !Tg?.host || !Tg.s) return;
  Tg.s.send('edits', { recipe: S.recipe, edits: S.edits, name: S.name });
});

// Unedited loaded chunks of region `key` made again (their land revision turned out to be another).
function remake(key) {
  if (!world) return;
  const [rx, rz] = key.split(',').map(Number);
  for (const c of [...world.chunks.values()]) {
    if (c.edited || !c.blocks || Math.floor(c.cx / EDIT_REGION) !== rx || Math.floor(c.cz / EDIT_REGION) !== rz) continue;
    world.unload(c);
  }
}
// The host's record of regions over ours (a guest).
function takeLand(land) {
  const E = editsOf();
  if (!E || !land || typeof land !== 'object') return;
  for (const [key, i] of Object.entries(land)) {
    if (!Number.isInteger(i) || i < 0 || i >= E.lands.length) continue;
    const had = E.land[key];
    if (had === i) continue;
    E.land[key] = i;
    if (had !== undefined) remake(key);
  }
}

export function editMessages(T) {
  Tg = T;
  // a guest: the host changed the world
  T.extra.edits = (d) => {
    if (T.host || !d) return;
    const mine = S.edits;
    const theirs = cleanEdits(d.edits);
    if (theirs) {
      // our own regions the host hasn't heard of stay ours (and go to the host with the next pins)
      const own = mine ? Object.entries(mine.land).filter(([k]) => theirs.land[k] === undefined) : [];
      const was = mine ? { ...mine.land } : {};
      S.edits = { ...theirs, land: { ...theirs.land, ...Object.fromEntries(own) } };
      for (const [k, i] of Object.entries(theirs.land)) if (was[k] !== undefined && was[k] !== i) remake(k);
      for (const [k] of own) pinLog.push(k);
    }
    const r = recipeField(d.recipe);
    if (r) S.recipe = r;
    if (typeof d.name === 'string' && d.name) S.name = d.name.slice(0, 32);
    toast('The host changed this world’s settings', '#c8f0a0');
  };
  // regions of land made: guest -> host (kept unless the host has its own), host -> guests (theirs give way)
  T.extra.pins = (d, from) => {
    if (!d || typeof d !== 'object') return;
    const E = editsOf();
    if (!E) return;
    if (!T.host) { takeLand(d); return; }
    const back = {};
    for (const [key, i] of Object.entries(d)) {
      if (!/^-?\d+,-?\d+$/.test(key) || !Number.isInteger(i) || i < 0 || i >= E.lands.length) continue;
      if (E.land[key] === undefined) { E.land[key] = i; pinLog.push(key); } else if (E.land[key] !== i) back[key] = E.land[key];
    }
    if (Object.keys(back).length) T.s?.send('pins', back, from);
  };
}

// Every couple of seconds: the regions made here since, to the others.
system('edits', {
  phase: 'frame', eco: 'run', order: 960, budget: 0.05, defer: true,
  tick(dt) {
    pinT -= dt;
    if (pinT > 0 || !pinLog.length) return;
    pinT = PIN_EVERY;
    const keys = pinLog.splice(0);
    if (!Tg?.s || !Tg.active || !S?.edits) return;
    const out = {};
    for (const k of keys) if (S.edits.land[k] !== undefined) out[k] = S.edits.land[k];
    if (Tg.host) Tg.s.send('pins', out); else if (Tg.welcomed) Tg.s.send('pins', out, 0);
  },
});
