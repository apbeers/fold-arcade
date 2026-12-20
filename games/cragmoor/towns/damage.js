// Living towns: what's been broken. Every change to the world passes here (worlds.js onChange, with the block
// that was there): a block of a lively town's buildings (places.js boxes: its original build and what it
// built since) that's broken, burned or blown up is remembered as it was, the first time only, so the
// town's builders can put it back over time (work.js). What's remembered is only ever put back where there's
// air, a plant, fire, ash or charred wood now: a block a player put there instead is theirs and stays, and a
// block a player added (where there was air) is never "repaired" away. The ground under a building (dirt, stone,
// sand: a cellar dug there stays dug), plants and crops aren't buildings; a granite or stone wall above it is. The host's (guests' worlds are the host's copy).
//
//   noteTownChange(x, y, z, id, old, oldMeta)   from worlds.js onChange
//   mendable(id)       a block a repair may replace
//   repairsOf(t)       the town's broken blocks still to mend, lowest first: [[x, y, z, id, meta], ...]
//   (t.dmg: "x,y,z" -> [id, meta] as it was; [0, 0] where someone built something of their own)

import { S, T } from '../state.js';
import { B, BLOCKS, LEAVES, isLeaves } from '../defs.js';
import { isNatural, isSoft } from '../sim/jobs.js';
import { W, DMG_MAX, settings } from './store.js';
import { inTown } from './places.js';

const CROP = new Set(BLOCKS.map((b, id) => (b?.crop || id === B.farmland ? id : -1)).filter((v) => v > 0));
const NOT_BUILT = (id) => id <= 0 || isSoft(id) || CROP.has(id) || isLeaves(id) || id === B.water || id === B.lava || id === B.charred || id === B.fire || id === B.ice;
export const mendable = (id) => id === 0 || isSoft(id) || id === B.charred || id === B.fire;
export const stats = { noted: 0, ignored: 0 };
void LEAVES;

export function noteTownChange(x, y, z, id, old, oldMeta = 0) {
  if (W.self || !S || T?.guest || id === old || !settings().repair) return;
  const built = !NOT_BUILT(old);
  if (!built && !(mendable(old) && !NOT_BUILT(id))) return;     // (cheap: most changes are neither)
  const e = inTown(x, y, z);
  if (!e) { stats.ignored++; return; }
  const key = `${x},${y},${z}`, dmg = e.t.dmg;
  if (dmg[key]) return;                                  // already remembered: as it first was (or someone's own)
  if (Object.keys(dmg).length >= DMG_MAX) return;
  if (!built) { dmg[key] = [0, 0]; return; }             // built where there was nothing: someone's own, never "mended"
  if (isNatural(old) && y <= inTown.box[1] + 2) return;  // the ground a building stands on (stone or granite walls above it count)
  if (!mendable(id)) return;                             // replaced by something (someone's own block): not damage
  dmg[key] = [old, oldMeta & 255];
  stats.noted++;
}

// The blocks still to mend, lowest first (what's been put back already, or built over, is forgotten)
export function repairsOf(t, get) {
  const out = [];
  for (const [key, [id, meta]] of Object.entries(t.dmg)) {
    if (!id) continue;                                   // someone's own block: never mended
    const [x, y, z] = key.split(',').map(Number);
    const cur = get(x, y, z);
    if (cur < 0) continue;                               // not loaded: later
    if (cur === id) { delete t.dmg[key]; continue; }     // mended (or put back by someone)
    if (!mendable(cur)) { t.dmg[key] = [0, 0]; continue; } // someone built there: theirs from now on
    out.push([x, y, z, id, meta]);
  }
  out.sort((a, b) => a[1] - b[1]);
  return out;
}
