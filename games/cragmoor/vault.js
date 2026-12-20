// Sunken vaults (built by structures.js): the Cragmaw wakes when a player comes down into its hall, the
// vault's chests stay sealed until it falls, and its ground slam hurts everyone close by.
// S.vaults: { 'cx,cz': true } for the vaults whose Cragmaw is beaten (saved with the world).

import { CHUNK, I, B, BLOCKS } from './defs.js';
import { MOBS, spawnMob, isPeaceful } from './mobs.js';
import { vaultAt } from './structures.js';
import { S, world, R, toast } from './state.js';
import { harmPlayer } from './player.js';
import { saved } from './saved.js';

// Saved with the world (saved.js): each vault's state
saved('vaults', { fresh: () => ({}), clean: (v) => (v && typeof v === 'object' ? { ...v } : {}) });

let checkT = 0;

// Is the vault at this block still guarded?
export function vaultLocked(x, z) {
  const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
  const v = vaultAt(S.seed, cx, cz);
  return !!v && !S.vaults?.[v.key] && !S.peaceful;
}

// Host, every frame: wake the Cragmaw when a Survival (or Creative) player is in its hall. A Peaceful
// player doesn't wake it (in a Peaceful world it never wakes); once awake it fights everyone near,
// gently with Peaceful players (harmPlayer).
export function tickVaults(dt) {
  if ((checkT -= dt) > 0) return;
  checkT = 1;
  S.vaults ||= {};
  for (const p of [S.player, ...(S.others || [])]) {
    if (p.dead || isPeaceful(S, p)) continue;
    const cx = Math.floor(p.x / CHUNK), cz = Math.floor(p.z / CHUNK);
    const v = vaultAt(S.seed, cx, cz);
    if (!v || S.vaults[v.key] || p.y > v.y + 6) continue;
    if (S.mobs.some((m) => m.vault === v.key)) continue;
    if (world.get(v.x, v.y, v.z) < 0) continue;
    const m = spawnMob('cragmaw', v.x + 0.5, v.y, v.z + 3.5);
    m.vault = v.key; m.yaw = Math.PI;
    S.mobs.push(m);
    if (p === S.player) toast('The Cragmaw wakes!', '#ff9a5a');
  }
}

// The Cragmaw lands from a leap: everyone within reach is hurt and thrown back.
export function slam(m, k) {
  R?.burst(m.x, m.y + 0.1, m.z, BLOCKS[B.stone].side, 30);
  k.sound.noise({ dur: 0.5, vol: 0.18 });
  k.sound.tone({ freq: 60, to: 25, dur: 0.6, type: 'sawtooth', vol: 0.12 });
  for (const p of [S.player, ...(S.others || [])]) {
    const d = Math.hypot(p.x - m.x, p.z - m.z);
    if (p.dead || d > 4.5 || Math.abs(p.y - m.y) > 2) continue;
    if (harmPlayer(p, 4, m, k) && p === S.player) { p.vx += (p.x - m.x) / (d || 1) * 8; p.vz += (p.z - m.z) / (d || 1) * 8; p.vy = 6; }
  }
}

// The Cragmaw is beaten: its vault opens.
export function bossDied(m) {
  if (!m.vault) return;
  (S.vaults ||= {})[m.vault] = true;
  toast('The Cragmaw falls! The vault is open.', '#ffd23a');
}

// The boss bar: the nearest boss within sight, or null.
export function bossInView() {
  let best = null, bd = 28 * 28;
  for (const m of S.mobs) {
    if (!MOBS[m.type]?.boss || m.hp <= 0) continue;
    const d = (m.x - S.player.x) ** 2 + (m.z - S.player.z) ** 2;
    if (d < bd) { bd = d; best = m; }
  }
  return best && { name: MOBS[best.type].name, hp: best.hp, max: best.maxHp || best.bfx?.mx || MOBS[best.type].hp, phase: best.bfx?.p || 0, phases: MOBS[best.type].moves ? 3 : 0 };
}
export const MAW_HEART = I.mawheart;
