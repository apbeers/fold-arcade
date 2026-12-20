// Living towns: who lives there now. The world's own houses are lived in as villagers.js always did, except a
// house whose family left (grow.js: it stands empty) and a ruin's, until settlers have mended it. Houses a town
// built since (and a hamlet's) get their families here, and a thriving town's children come out to play by
// day. Only near a player, like every villager, and never more than the phone's tier allows.
//
//   tickPeople(dt)   the host's 'townPeople' system (every 3 s)

import { S, world } from '../state.js';
import { limits } from '../sched.js';
import { spawnMob } from '../mobs.js';
import { talk, PROF_COLOR, villagerName } from '../villagers.js';
import { settings, isHost, hashOf } from './store.js';
import { lively } from './places.js';

const NEAR = 44;
export const ADDED = 100;               // house numbers of what a town built: 100 + its index in adds
const KID = -60;                         // children: -60 - i
talk.home = (site, i) => {
  const t = S.towns?.t?.[site.key];
  if (site.variant === 'ruined') return !!t && t.settled >= 0 && (i < 0 || i < t.mend);
  return !t || !t.gone.includes(i);
};

const near = (x, z) => [S.player, ...(S.others || [])].some((p) => !p.dead && Math.hypot(p.x - x, p.z - z) < NEAR);
function spot(x, y, z) {
  for (let yy = y + 3; yy >= y - 3; yy--) if (world.get(x, yy, z) === 0 && world.get(x, yy + 1, z) === 0 && world.isSolid(x, yy - 1, z)) return yy;
  return null;
}
let peopleT = 0;
export function tickPeople(dt) {
  if (!S || !isHost() || (peopleT -= dt) > 0) return;
  peopleT = 3;
  const cap = limits().villagers;
  for (const e of lively(0)) {
    const t = e.t, here = S.mobs.filter((m) => m.village === e.key && m.type === 'villager');
    let count = here.length;
    const fake = { key: e.key, era: t.era, people: e.site?.people };
    // the families of the houses it built (one each), and a hamlet's
    let fam = 0;
    t.adds.forEach((a, i) => {
      if (!a.done || a.k !== 'house') return;
      fam++;
      if (fam > Math.max(0, t.pop - (e.site?.houses?.length || 0)) && t.kind !== 'hamlet') return;   // (they haven't come yet)
      if (t.kind === 'hamlet' && fam > Math.ceil(t.pop / 2)) return;
      const n = ADDED + i;
      if (count >= cap || here.some((m) => m.house === n)) return;
      const hx = (a.x0 + a.x1) >> 1, hz = (a.z0 + a.z1) >> 1;
      if (!near(hx, hz) || world.get(hx, a.y + 1, hz) < 0) return;
      const fy = spot(hx, a.y + 1, hz);
      if (fy == null) return;
      const prof = a.prof || 'farmer';
      const m = spawnMob('villager', hx + 0.5, fy, hz + 0.5);
      Object.assign(m, { village: e.key, house: n, prof, color: PROF_COLOR[prof] ?? 6, home: [hx, fy, hz], square: [t.x + 0.5, t.z + 0.5], name: villagerName(fake, n), era: t.era || undefined });
      S.mobs.push(m); count++;
    });
    // children, by day
    if ((S.daylight ?? 1) < 0.35 || settings().life <= 0) { S.mobs = S.mobs.filter((m) => !(m.child && m.village === e.key)); continue; }
    t.kids.forEach((age, i) => {
      const n = KID - i;
      if (count >= cap || here.some((m) => m.house === n) || !near(t.x, t.z)) return;
      const x = t.x + Math.round((hashOf(e.key, i) - 0.5) * 8), z = t.z + Math.round((hashOf(e.key, i, 'z') - 0.5) * 8);
      const fy = spot(x, t.y + 1, z);
      if (fy == null) return;
      const m = spawnMob('villager', x + 0.5, fy, z + 0.5, { baby: true });
      Object.assign(m, { village: e.key, house: n, prof: 'child', child: true, baby: 1e9, color: 11, home: [x, fy, z], square: [t.x + 0.5, t.z + 0.5], roam: 10, name: villagerName(fake, n + 200) });
      S.mobs.push(m); count++;
    });
  }
}
