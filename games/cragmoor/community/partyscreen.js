// The party panel (ui.js listScreen 'party'): everyone playing with you, each with their role, hearts and where
// they are from you (and a little map of you all, you in the middle, ahead up); your own role, which ◀ ▶ (or a
// tap) changes (or none); and the party's goals for the day with everyone's progress (party.js). ✕, B or a tap
// outside closes. Opened from the pause menu (Party…). Playing alone it shows you, your role and the goals.

import { S, T } from '../state.js';
import { openScreen, text } from '../screens.js';
import { listScreen } from './ui.js';
import { ROLES, PARTY, settings } from './store.js';
import { members, myRole, setRole, ROLE_INFO, GOALS } from './party.js';

const MAP = { x: 252, y: 60, w: 54, h: 54, r: 80 };       // the little map: 80 blocks to its edge
export function openParty() { openScreen(S, 'party', {}); }
export const partyOpen = () => S?.ui?.screen === 'party';
function where(m) {
  const P = S.player, dx = m.x - P.x, dz = m.z - P.z, d = Math.hypot(dx, dz);
  if (d < 4) return 'beside you';
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), ahead = dx * fx + dz * fz, right = dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw);
  const dir = Math.abs(ahead) > Math.abs(right) ? (ahead > 0 ? 'ahead' : 'behind') : right > 0 ? 'right' : 'left';
  return `${Math.round(d)} m ${dir}`;
}
const hearts = (hp) => (hp == null ? '' : `♥${Math.max(0, Math.round(hp))}`);

listScreen('party', (ui) => {
  const ms = members(), rolesOn = settings().roles !== false, r = myRole();
  const rows = [{ label: T?.active ? `The party: ${ms.length}` : 'Just you (invite friends to play together)', head: true }];
  for (const m of ms) rows.push({ label: `${m.name} · ${m.role ? ROLE_INFO[m.role].name : 'no role'} ${hearts(m.hp)}${m.me ? '' : ` · ${where(m)}`}`, color: m.me ? '#ffe28a' : null });
  while (rows.length < 5) rows.push({ label: '' });
  if (rolesOn) {
    const cycle = (d) => { const i = ROLES.indexOf(r), n = ROLES.length + 1; const j = ((i + 1 + d) % n + n) % n; setRole(j === 0 ? null : ROLES[j - 1]); };
    rows.push({ label: 'Your role', value: r ? ROLE_INFO[r].name : 'none', lr: cycle });
    rows.push({ label: r ? ROLE_INFO[r].perk : 'Pick a role for a small perk and villagers\' tasks for it', color: '#b8c8a0' });
  } else rows.push({ label: 'Roles are off in this world', color: '#9aa3b5' });
  const goals = PARTY().goals;
  rows.push({ label: goals.length ? 'Party goals today' : 'Party goals come with the morning', head: true });
  for (const g of goals) rows.push({ label: `${g.done ? '✓ ' : ''}${GOALS[g.k]?.name || g.k}`, value: `${Math.min(g.n, g.need)}/${g.need}`, bar: Math.min(1, g.n / g.need), barColor: g.done ? '#7ad070' : '#7ab0e0' });
  return {
    title: 'Party', sub: r ? ROLE_INFO[r].name : '', rows, buttons: [],
    hint: rolesOn ? '◀▶ change your role · B close' : null,
    extra(ctx) {
      if (ui.scroll) return;
      ctx.fillStyle = '#0a0d14'; ctx.fillRect(MAP.x, MAP.y, MAP.w, MAP.h);
      ctx.strokeStyle = '#ffffff30'; ctx.strokeRect(MAP.x + 0.5, MAP.y + 0.5, MAP.w - 1, MAP.h - 1);
      const P = S.player, cx = MAP.x + MAP.w / 2, cy = MAP.y + MAP.h / 2, s = MAP.w / 2 / MAP.r;
      for (const m of ms) {
        const dx = m.x - P.x, dz = m.z - P.z, ahead = dx * -Math.sin(P.yaw) + dz * -Math.cos(P.yaw), right = dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw);
        const k = Math.min(1, MAP.r / Math.max(1, Math.hypot(ahead, right))), x = cx + right * s * k, y = cy - ahead * s * k;
        ctx.fillStyle = m.me ? '#ffe28a' : '#8fd0ff'; ctx.fillRect(Math.round(x) - 1.5, Math.round(y) - 1.5, 3, 3);
        if (!m.me) text(ctx, m.name.slice(0, 1), x + 3, y - 3, { size: 5, color: '#cfe8ff' });
      }
      text(ctx, '▲', cx, MAP.y + 4, { size: 4.5, align: 'center', color: '#6a7388' });
    },
  };
});
