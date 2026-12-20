// Cragmoor checks: community playing together, two copies of the game in one Node process joined by a fake
// link (lib/twocopies.mjs). The guest's role reaching the host and both party panels; the host's own town and
// a project reaching the guest; the guest's gift to the project, made on the host under the guest's name; a
// guest's charter too near a town refused and given back; a Creative guest's addition built by the host and
// taken back; the host's summary kept small.
//
//   node tools/tests/bots/cragmoor-community-twophones.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { I, B, BED0 } from '../../../games/cragmoor/defs.js';
import { addItem, countItem } from '../../../games/cragmoor/inventory.js';
import { startCopy, both, until, joinCopies } from '../lib/twocopies.mjs';

const host = await startCopy(4242), guest = await startCopy(777);
const hd = host.debug, gd = guest.debug;
const ach = new Set();
guest.k.achieve = (id) => ach.add(id); host.k.achieve = () => {};
check('a guest joins the host\'s world', await joinCopies(host, guest));
const hc = hd.community, gc = gd.community, hS = () => hd.S, gS = () => gd.S;
const gName = hd.T.nameOf(1);
check('…and is known by the same name on both phones', gName && gd.T.nameOf(gd.T.s.me) === gName, `${gName} / ${gd.T.nameOf(gd.T.s.me)}`);

// roles and the party
gc.party.setRole('cook');
check('a guest\'s role reaches the host', await until(host, guest, () => hc.PARTY().roles[gName] === 'cook', 6), JSON.stringify(hc.PARTY().roles));
hc.party.setRole('guardian');
check('…and the host\'s the guest', await until(host, guest, () => gc.PARTY().roles.me === 'guardian', 8), JSON.stringify(gc.PARTY().roles));
const hm = hc.party.members(), gm = gc.party.members();
check('both party panels list both players with their roles', hm.length === 2 && hm.some((m) => m.who === gName && m.role === 'cook') && gm.length === 2 && gm.some((m) => m.who === 'me' && m.role === 'guardian'), JSON.stringify([hm.map((m) => [m.who, m.role]), gm.map((m) => [m.who, m.role])]));
check('…with the guest\'s hearts on the host', await until(host, guest, () => Number.isFinite(hc.PARTY().hp[gName]?.[0]), 6));
check('…and party goals the guest sees', await until(host, guest, () => gc.PARTY().goals.length === 3, 6));

// the host founds a town; it reaches the guest
const HP = hS().player, x = Math.floor(HP.x) + 200, z = Math.floor(HP.z) + 200;
let spot = null;
for (let r = 0; r < 30 && !spot; r++) {
  const sx = x + r * 60, sz = z - r * 40;
  if (hc.own.whyNotHere(sx, sz)) continue;
  Object.assign(HP, { x: sx + 0.5, z: sz + 0.5, y: 120, flying: true }); hS().creative = true;
  await both(host, guest, 3);
  const y = hd.world.surface(sx, sz);
  if (y > 40) spot = [sx, y, sz];
}
if (spot) { Object.assign(gS().player, { x: spot[0] + 3.5, z: spot[2] + 3.5, y: spot[1] + 2, vy: 0, frozen: true }); gS().creative = true; Object.assign(HP, { y: spot[1] + 2, vy: 0 }); }
check('a spot for the host\'s town', !!spot);
check('…the guest there too, its ground loaded', await until(host, guest, () => !gS().player.frozen && !!gd.world.chunkAt(gS().player.x, gS().player.z)?.blocks, 20) && gS().phase === 'play');
const [sx, sy, sz] = spot;
addItem(HP.inv, I.charter, 1); HP.hand = HP.inv.findIndex((s) => s?.id === I.charter);
hc.own.useCharter.noAsk = true;
hc.own.useCharter({ x: sx, y: sy, z: sz });
const key = Object.keys(hc.OWN().t)[0];
check('the host founds a town', !!key && hd.towns.TW.t[key]?.kind === 'own');
check('…the guest sees it (its screen)', await until(host, guest, () => !!gc.OWN().t[key] && !!gd.towns.TW.t[key], 8));
gc.openTown();
const it = gc.screenItems(gS().ui);
check('…on the guest\'s town screen, founded by the host', gS().ui?.screen === 'owntown' && it.rows[0]?.label === hd.towns.TW.t[key].n && /founded by/.test(it.rows[0].value), JSON.stringify(it.rows[0]));
gS().ui = null;

// a guest's charter too near it: refused, given back
const gP = gS().player;
addItem(gP.inv, I.charter, 1); gP.hand = gP.inv.findIndex((s) => s?.id === I.charter);
gc.own.useCharter.noAsk = true;
const tooNear = gc.own.whyNotHere(sx + 10, sz);
check('a guest\'s phone knows it\'s too near the host\'s town', /Too close/.test(tooNear || ''), tooNear);
gc.sync.hostDo; // (the host checks too: below, sent straight past the guest's own check)
gd.T.s.send('comm', { a: 'claim', x: sx + 10, y: sy, z: sz, name: 'Nope' });
removeCharter(gP);
check('…the host refuses and the charter comes back', await until(host, guest, () => countItem(gP.inv, I.charter) === 1, 6) && Object.keys(hc.OWN().t).length === 1);

// a project on the host's town: the guest gives to it
hc.OWN().t[key].lvl = 1;
hc.PJ().list.push({ i: hc.PJ().n++, tn: key, k: 'statue', need: { stone: 20 }, got: {}, by: {}, st: 'gather', d: hS().day || 0, done: -1, L: { x0: sx + 4, z0: sz + 4, x1: sx + 8, z1: sz + 8, y: sy, door: 0 } });
const pi = hc.PJ().list.at(-1).i;
check('the guest sees the project', await until(host, guest, () => gc.PJ().list.some((p) => p.i === pi), 8));
addItem(gP.inv, B.rubble, 12);
gc.openProjects(pi);
const rows = gc.screenItems(gS().ui).rows, ri = rows.findIndex((r) => /Give stone/.test(r.label));
gS().ui.cursor = ri; guest.tap('a');
check('the guest gives from their projects screen: taken from their bag at once', ri > 0 && countItem(gP.inv, B.rubble) === 0, JSON.stringify(rows.map((r) => r.label)));
const hp = hc.PJ().list.find((p) => p.i === pi);
check('…and the host counts it under the guest\'s name', await until(host, guest, () => hp.got.stone === 12 && hp.by[gName] === 12, 6), JSON.stringify(hp));
check('…which the guest\'s screen then shows', await until(host, guest, () => gc.PJ().list.find((p) => p.i === pi)?.got.stone === 12, 8));
gS().ui = null;

// a Creative guest adds something; then takes it back
const plan = gc.plan.repairPlan({ name: 'Pip lamp', pieces: [{ piece: 'lamp', dx: 0, dz: 0 }] });
const ax = sx + 14, az = sz - 14;
await both(host, guest, 1);
gc.place.openPreview(plan, { x: ax, y: hd.world.surface(ax, az), z: az }, 0, 'creative');
guest.tap('a');
check('a Creative guest\'s addition goes to the host, who builds it under their name', await until(host, guest, () => !!hc.ADDED()[gName], 6) && await until(host, guest, () => !hd.community.place.placing(), 4));
check('…the guest gets the Architect achievement', await until(host, guest, () => ach.has('architect'), 4));
const lampAt = () => hd.world.get(ax, hd.world.surface(ax, az) + 1 - 4, az);
void lampAt;
gc.chat.undoFromMenu();
check('…and can take it back', await until(host, guest, () => !hc.ADDED()[gName], 6));

// the summary
let size = 0;
const was = hd.T.s.send.bind(hd.T.s);
hd.T.s.send = (type, data, to) => { if (type === 'commst') size = JSON.stringify(data).length; return was(type, data, to); };
hc.PARTY().goals[0].n++;
await until(host, guest, () => size > 0, 6);
hd.T.s.send = was;
check('the host\'s summary is small (under 8 KB)', size > 0 && size < 8000, `${size} bytes`);

function removeCharter(P) { const i = P.inv.findIndex((s) => s?.id === I.charter); if (i >= 0) P.inv[i] = null; }
void BED0;
done();
