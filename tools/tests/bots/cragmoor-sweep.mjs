// Cragmoor's bug sweep, quick: the checks of tools/tests/sweep/ (floating blocks, things with nothing to hang on,
// doors you can't reach or are blocked, rooms sealed off, ladders that lead nowhere, towns cut at chunk borders,
// villagers who can't walk out, spawn points in trees or water, errors) on a few eras' towns and the default
// world, so the bugs it found can't come back. The fixed builders (eras/common.js FIXED_LAND) must be clean;
// the shipped ones must still show what the sweep found (the detectors work, and old towns didn't move).
// The full sweep, with screenshots: node tools/tests/sweep/run.mjs (tools/tests/sweep/README.md).
//
//   node tools/tests/bots/cragmoor-sweep.mjs

import { check, done, cpuMs } from '../lib/kit-stub.mjs';
import { sweepWorld } from '../sweep/lib.mjs';
import { playSweep } from '../sweep/play.mjs';

const by = (r) => r.issues.reduce((o, it) => ((o[it.kind] = (o[it.kind] || 0) + 1), o), {});
const list = (r, kinds) => r.issues.filter((it) => kinds.includes(it.kind)).slice(0, 4).map((it) => `${it.kind} ${it.place} ${it.at}: ${it.what}`).join('; ');

// Kinds the fixed builders never show in these towns
const NEVER = ['error', 'ladder', 'door-blocked', 'no-entrance', 'villager-stuck', 'border-cut', 'water-inside', 'lava-inside', 'in-water', 'spawn'];

const t0 = cpuMs();
for (const era of ['roman', 'aztec', 'pirates', 'dynasty']) {
  const r = sweepWorld({ era, seed: 9001, fix: true });
  const n = by(r);
  check(`${era} towns (fixed builders): ${r.counts.settlements} settlements swept, none with ${NEVER.join(', ')}`,
    r.counts.settlements >= 2 && NEVER.every((k) => !n[k]), JSON.stringify(n) + ' ' + list(r, NEVER));
  const air = r.issues.filter((it) => it.type === 'settlement' && /^floating/.test(it.kind) && !/Delvings|mine/.test(it.place));
  check(`…and nothing in the air in them, burned villages included`, air.length === 0, air.slice(0, 3).map((it) => `${it.place} ${it.at} ${it.what}`).join('; '));
}

// The shipped builders keep what the sweep found (pinned towns don't move): ladders into ceilings and rooms
// you can't get to in a Roman town; and the detectors see them
const old = sweepWorld({ era: 'roman', seed: 9001 });
const o = by(old);
check('the shipped Roman builders still show the ladders and sealed rooms the sweep found (old towns unmoved)', (o.ladder || 0) > 0 && (o['sealed-room'] || 0) > 0, JSON.stringify(o));

// The default world: spawn on open ground, no errors, no slow chunk far above the rest
const def = sweepWorld({ recipe: 'default', seed: 9001 });
const d = by(def);
check('the default world: spawn on open ground, and no errors making or meshing it', !d.spawn && !d.error, JSON.stringify(d) + ' ' + list(def, ['spawn', 'error']));

// Villagers in a Roman world, played for a while: none fall out of the world or stand stuck in a block
const play = await playSweep(old, { secs: 12 });
check(`villagers in a played Roman world move about, none stuck or fallen  (${old.places.settlements.length} settlements)`, old.places.settlements.length >= 1 && play.length === 0,
  play.slice(0, 3).map((it) => `${it.kind} ${it.at}: ${it.what}`).join('; '));

// The deep realms (land 5, gen/realms.js) of a deep world: nothing they build floats or hangs on nothing, every
// side cavern and the way down reach the heart, doors open, ladders don't end under a ceiling, and everyone can
// walk out of their home (what the land 4 ground had already is left out: sweepRealm compares with it)
const deep = sweepWorld({ recipe: 'deep', land: 5, seed: 9001, realms: 3 });
const REALM_NEVER = [...NEVER, 'floating', 'floating-large', 'unsupported'];
const made = deep.issues.filter((it) => it.type === 'realm' && REALM_NEVER.includes(it.kind));
check(`deep realms: ${deep.counts.realms} swept (${deep.places.realms.map((r) => r.variant).join(', ')}), none with floating blocks, blocked doors, ladders into ceilings, unreachable caverns or stuck villagers`,
  deep.counts.realms >= 3 && made.length === 0, made.slice(0, 4).map((it) => `${it.kind} ${it.place} ${it.at}: ${it.what}`).join('; '));
const deepPlay = await playSweep(deep, { secs: 10 });
const down = new Set(deep.places.realms.map((r) => `${r.name} (${r.kindName})`)), below = deepPlay.filter((it) => down.has(it.place));
const watched = [...down].map((n) => deepPlay.watched?.[n] || 0);
check(`…and their people, played for a while, move about, none stuck or fallen  (${watched.join(', ')} watched)`, below.length === 0 && watched.filter((n) => n > 0).length >= 2, below.slice(0, 3).map((it) => `${it.kind} ${it.place} ${it.at}: ${it.what}`).join('; '));

check(`the quick sweep stays quick  (${((cpuMs() - t0) / 1000).toFixed(0)} s of CPU)`, cpuMs() - t0 < 150000);
done();
