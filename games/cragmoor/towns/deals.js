// Living towns: asking villagers to build things for you, or do things for you. A villager who likes you
// enough (their friendship at least the recipe's towns.trust, or your standing in the town worth twice that)
// will build you something from a short list (plans.js: a house, a farm plot, a fenced pen, a well, a
// watchtower, a wall, a bridge, a road to their town) for coins and wood or stone (whatever wood or stone you
// don't bring costs coins instead; your standing takes coins off), or do something for you: tend your crops
// for a day, feed your animals, guard your house for two nights, take something to another town, walk with
// you a while. It's all in the conversation (talk/): suggestions, the game's own replies and the model's
// "build"/"chore" actions, each checked here before it happens. Then you show them the spot: look at the ground
// and press Use. The town's builders bring materials and put it up over the next day or so (work.js), and
// it's news when it's done. On a guest's phone the deal is made there and sent to the host (sync.js).
//
//   priceOf(kind, key, who)     { coins, wood, stone } after your standing's discount
//   tickDeals(dt)               the host's 'townDeals' system: chores, and the mark's reminder
//   useMark(hit)                a 'use' hook: the spot for a commission or a chore

import { S, T, world, kk, toast, dayLength } from '../state.js';
import { B, I, ITEMS, CHUNK, DIRS } from '../defs.js';
import { countItem, removeItem } from '../inventory.js';
import { sitesNear } from '../sites.js';
import { MOBS } from '../mobs.js';
import { actionHooks } from '../talk/actions.js';
import { replyHooks } from '../talk/reply.js';
import { providers } from '../talk/sheet.js';
import { noteBond, bondOf } from '../talk/bonds.js';
import { meKey, vkey, playerName } from '../talk/store.js';
import { addEvent } from '../talk/events.js';
import { TW, settings, isHost, now, JOBS_MAX } from './store.js';
import { KINDS, BUILDS, planFor } from './plans.js';
import { startJob, relOps, hooks as workHooks } from './work.js';
import { discountOf, reputation } from './trade.js';
import { townOf, livelyTown } from './places.js';
import { tell } from './board.js';
import { threat } from './life.js';
import { plantGrower } from '../farm.js';

export const CHORES = {
  tend: { name: 'tend your crops', label: 'Tend my crops for a day', coins: 3, secs: () => dayLength() * 0.5, mark: true },
  feed: { name: 'feed your animals', label: 'Feed my animals', coins: 2, secs: () => 90, mark: true },
  guard: { name: 'guard your house', label: 'Guard my house at night', coins: 4, secs: () => dayLength() * 2, mark: true },
  deliver: { name: 'take something to another town', label: 'Deliver what I\'m holding', coins: 2, secs: () => 0, mark: false },
  escort: { name: 'walk with you', label: 'Walk with me a while', coins: 3, secs: () => 300, mark: false },
};
const WOODS = [B.ashplanks, B.pineplanks, B.birchplanks, B.darkplanks, B.acaciaplanks, B.cherryplanks, B.mangroveplanks].filter((v) => v > 0);
const STONES = [B.rubble, B.stone, B.stonebrick, B.cobbles, B.granite, B.sandstone].filter((v) => v > 0);
const countAny = (inv, ids) => ids.reduce((n, id) => n + countItem(inv, id), 0);
function takeAny(inv, ids, n) { for (const id of ids) { const k = Math.min(n, countItem(inv, id)); if (k) removeItem(inv, id, k); n -= k; } }
export const stats = { asked: 0, refused: 0, marked: 0, built: 0, chores: 0 };

// ---- who will, and for what
const NO_DEALS = ['story', 'survivor', 'curator', 'traveller', 'child', 'hermit', 'sailor'];
function willing(m, sh) {
  const set = settings();
  if (!set.commissions) return { ok: false, why: 'this world\'s villagers don\'t take commissions' };
  if (!m?.village || NO_DEALS.includes(m.prof) || m.child) return { ok: false, why: 'they can\'t build for you' };
  const f = sh?.bond?.f ?? bondOf(m).f, rep = reputation(m.village);
  if (f < set.trust && rep < set.trust * 2) return { ok: false, why: 'not friends enough yet', low: true };
  return { ok: true };
}
export function priceOf(kind, key, who = meKey()) {
  const K = KINDS[kind] || CHORES[kind];
  const d = discountOf(key, who);
  return { coins: Math.max(1, Math.round((K?.coins || 1) * (1 - d))), wood: K?.wood || 0, stone: K?.stone || 0 };
}
// What you'd pay with what's in your bag: the wood and stone you have, coins for the rest
export function billFor(price, inv) {
  const wood = Math.min(price.wood, countAny(inv, WOODS)), stone = Math.min(price.stone, countAny(inv, STONES));
  const extra = Math.ceil((price.wood - wood) / 4) + Math.ceil((price.stone - stone) / 3);
  return { coins: price.coins + extra, wood, stone };
}
const priceText = (p, inv) => { const b = billFor(p, inv); return `${b.coins} Moorcoin${b.coins === 1 ? '' : 's'}${b.wood ? `, ${b.wood} planks` : ''}${b.stone ? `, ${b.stone} stone` : ''}`; };
const canPay = (b, inv) => countItem(inv, I.coin) >= b.coins;
function pay(b, inv) { removeItem(inv, I.coin, b.coins); takeAny(inv, WOODS, b.wood); takeAny(inv, STONES, b.stone); }
const kindOf = (w) => { const s = String(w || '').toLowerCase(); return BUILDS.find((k) => s.includes(k) || s.includes(KINDS[k].name.replace(/^an? /, ''))) || (/(field|plot|crop)/.test(s) ? 'farm' : /(fence|paddock)/.test(s) ? 'pen' : /(path|track)/.test(s) ? 'road' : /(cottage|home)/.test(s) ? 'house' : null); };
const choreOf = (w) => { const s = String(w || '').toLowerCase(); return Object.keys(CHORES).find((k) => s.includes(k)) || (/(crop|field|harvest|water)/.test(s) ? 'tend' : /(animal|hen|sheep|cow)/.test(s) ? 'feed' : /(watch|protect)/.test(s) ? 'guard' : /(take|carry|bring|post)/.test(s) ? 'deliver' : /(walk|come with|follow)/.test(s) ? 'escort' : null); };

// ---- the fact sheet: what they'd build or do, and what it costs you
providers.push((m, sh) => {
  const w = willing(m, sh);
  sh.deals = w.ok ? { build: BUILDS.map((k) => ({ k, price: priceOf(k, m.village) })), chores: Object.keys(CHORES) } : null;
  const t = S.towns?.t?.[m.village];
  sh.townLines = t ? townLines(t, m.village) : [];
  sh.extra.push(...sh.townLines);
  if (sh.deals) sh.extra.push(`CAN BUILD for the player (they mark the spot): ${sh.deals.build.map((b) => `${b.k} ${b.price.coins}c`).join(', ')} (+wood/stone or more coins). CAN DO: ${sh.deals.chores.join(', ')}.`);
  else if (w.low) sh.extra.push('You would not build or do favours for the player yet: you don\'t know them well enough.');
});
function townLines(t, key) {
  const out = [];
  const recent = t.hist.slice(-3).map(([d, s]) => `${s} (day ${d + 1})`);
  if (recent.length) out.push(`TOWN HISTORY: ${recent.join('; ')}.`);
  const jobs = TW().jobs.filter((j) => j.tn === key && j.n0);
  if (jobs.length) out.push(`BEING BUILT: ${jobs.map((j) => `${KINDS[j.k]?.name || 'a house'}${j.w ? ` for ${playerName(j.w)}` : ''}`).join(', ')}.`);
  if (t.food < 0.5) out.push('The town is short of food.');
  if (t.gone.length) out.push(`${t.gone.length} houses stand empty.`);
  return out;
}

// ---- talk: intents, suggestions, the game's replies
replyHooks.intent.push((t) => {
  if (/\b(build|make me|construct)\b/.test(t)) { const k = kindOf(t); return k ? `build:${k}` : 'commission'; }
  if (/\b(could you|would you|can you)\b.*\b(do|help me|tend|feed|guard|deliver|walk)\b|\bchores?\b|\bfavour\b/.test(t)) { const c = choreOf(t); return c ? `chore:${c}` : 'chores'; }
  return null;
});
const PAGES = [['house', 'farm'], ['pen', 'well'], ['tower', 'wall'], ['bridge', 'road']];
replyHooks.suggest.push((m, sh, last) => {
  if (!sh.deals) return null;
  const L = String(last || '');
  if (L === 'commission' || L.startsWith('cmenu:')) {
    const page = L.startsWith('cmenu:') ? +L.slice(6) : 0, kinds = PAGES[page % PAGES.length];
    return { only: [...kinds.map((k) => ({ label: `${cap(KINDS[k].name)} (${priceOf(k, m.village).coins}+ coins)`.slice(0, 44), intent: `build:${k}` })), { label: page < PAGES.length - 1 ? 'Something else…' : 'Back to the start', intent: `cmenu:${(page + 1) % PAGES.length}` }] };
  }
  if (L === 'chores' || L === 'chmenu:1') {
    const list = L === 'chores' ? ['tend', 'feed', 'guard'] : ['deliver', 'escort'];
    return { only: [...list.map((c) => ({ label: CHORES[c].label, intent: `chore:${c}` })), ...(L === 'chores' ? [{ label: 'Something else…', intent: 'chmenu:1' }] : [{ label: 'Never mind', intent: 'news' }])] };
  }
  if (L.startsWith('build:')) { const k = L.slice(6); return { only: [{ label: 'Deal! I\'ll show you where', intent: `buildok:${k}` }, { label: 'Something else', intent: 'commission' }, { label: 'Never mind', intent: 'news' }] }; }
  if (L.startsWith('chore:')) { const c = L.slice(6); return { only: [{ label: 'Deal!', intent: `choreok:${c}` }, { label: 'Something else', intent: 'chores' }, { label: 'Never mind', intent: 'news' }] }; }
  // (second in the list: a friend's offer shows among the three)
  if (L === '' || L === 'greet' || L === 'chat') return { top: [{ label: 'Could you build me something?', intent: 'commission' }] };
  if (L === 'news' || L === 'about' || L === 'where' || L === 'story' || L === 'likes') return { top: [{ label: 'Could you do me a favour?', intent: 'chores' }] };
  return null;
});
const cap = (s) => s[0].toUpperCase() + s.slice(1);
replyHooks.reply.push((m, sh, said, intent) => {
  const I0 = String(intent || '');
  if (!/^(commission|cmenu:|build:|buildok:|chores|chmenu:|chore:|choreok:)/.test(I0)) return null;
  stats.asked++;
  const w = willing(m, sh);
  if (!w.ok) { stats.refused++; return { say: w.low ? 'Build for you? Hm. I hardly know you yet. Help us out a bit first, and we\'ll see.' : 'That\'s not something I can do, I\'m afraid.', suggestions: [], actions: [], final: true }; }
  const inv = S.player.inv;
  if (I0 === 'commission' || I0.startsWith('cmenu:')) return { say: `I could build you ${BUILDS.map((k) => KINDS[k].name).join(', ').replace(/, ([^,]*)$/, ' or $1')}. You bring wood or stone, or pay me for it.`, suggestions: [], actions: [], final: true };
  if (I0.startsWith('build:')) { const k = I0.slice(6); if (!KINDS[k]) return null; return { say: `${cap(KINDS[k].name)}? For you, ${priceText(priceOf(k, m.village), inv)}. Show me where and we'll get started.`, suggestions: [], actions: [], final: true }; }
  if (I0.startsWith('buildok:')) { const k = I0.slice(8); return { say: 'Right you are. Go and show me the spot: look at the ground there and press Use.', suggestions: [], actions: [{ type: 'build', what: k }], final: true }; }
  if (I0 === 'chores' || I0.startsWith('chmenu:')) return { say: 'What did you have in mind? I could tend your crops, feed your animals, guard your house, carry something to another town, or walk with you a while.', suggestions: [], actions: [], final: true };
  if (I0.startsWith('chore:')) { const c = I0.slice(6); if (!CHORES[c]) return null; return { say: `${cap(CHORES[c].name)}? ${priceOf(c, m.village).coins} coins and it's done.`, suggestions: [], actions: [], final: true }; }
  if (I0.startsWith('choreok:')) { const c = I0.slice(8); return { say: CHORES[c]?.mark ? 'Show me where: look at the spot and press Use.' : 'Consider it done.', suggestions: [], actions: [{ type: 'chore', what: c }], final: true }; }
  return null;
});

// ---- the actions (checked first, the model's too)
actionHooks.build = {
  check(m, a, sh) {
    const w = willing(m, sh); if (!w.ok) return w;
    const k = kindOf(a.what);
    if (!k) return { ok: false, why: `not something they build (${String(a.what).slice(0, 20)})` };
    if (TW().jobs.length >= JOBS_MAX || TW().jobs.some((j) => j.tn === m.village && j.w === meKey() && j.ops)) return { ok: false, why: 'they\'re busy building for you already' };
    const b = billFor(priceOf(k, m.village), S.player.inv);
    if (!canPay(b, S.player.inv)) return { ok: false, why: `you need ${b.coins} coins` };
    return { ok: true, kind: k };
  },
  run(m, a, sh, c) {
    startMark({ kind: c.kind, m, tn: m.village, by: vkey(m), nm: m.name || 'the villager' });
    return `(show ${m.name || 'them'} the spot: look at the ground and press Use)`;
  },
};
actionHooks.chore = {
  check(m, a, sh) {
    const w = willing(m, sh); if (!w.ok) return w;
    const c = choreOf(a.what);
    if (!c) return { ok: false, why: `not something they'd do (${String(a.what).slice(0, 20)})` };
    if (TW().jobs.some((j) => j.by === vkey(m) && j.t != null)) return { ok: false, why: 'they\'re already doing something for you' };
    if (countItem(S.player.inv, I.coin) < priceOf(c, m.village).coins) return { ok: false, why: `you need ${priceOf(c, m.village).coins} coins` };
    if (c === 'deliver' && !S.player.inv[S.player.hand]) return { ok: false, why: 'you\'re not holding anything' };
    if (c === 'deliver' && !otherTown(m)) return { ok: false, why: 'they know no other town' };
    if (T?.guest && c === 'escort') return { ok: false, why: 'only the host\'s villagers walk with you yet' };
    return { ok: true, chore: c };
  },
  run(m, a, sh, c) {
    const C = CHORES[c.chore];
    if (C.mark) { startMark({ chore: c.chore, m, tn: m.village, by: vkey(m), nm: m.name || 'the villager' }); return '(show them where: look at the spot and press Use)'; }
    const P = S.player, price = priceOf(c.chore, m.village);
    removeItem(P.inv, I.coin, price.coins);
    const job = { k: c.chore, tn: m.village, w: meKey(), by: vkey(m), nm: m.name || '', what: C.name, t: C.secs() };
    if (c.chore === 'deliver') {
      const slot = P.inv[P.hand], to = otherTown(m);
      Object.assign(job, { item: slot.id, cnt: slot.n, to: to.key, t: Math.hypot(to.x - m.x, to.z - m.z) / 2 + 30, what: `taking ${ITEMS[slot.id]?.name || 'something'} to ${to.name}` });
      P.inv[P.hand] = null;
    }
    send(job) || startJob(job);
    stats.chores++;
    return c.chore === 'deliver' ? `(they set off for ${otherTown(m)?.name})` : '(they walk with you)';
  },
};
function otherTown(m) {
  return sitesNear(S.seed, Math.floor(m.x / CHUNK), Math.floor(m.z / CHUNK), 0).filter((s) => s.kind === 'village' && s.key !== m.village && s.variant !== 'ruined' && s.variant !== 'burned')
    .sort((a, b) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z))[0] || null;
}
// A guest's deal goes to the host (sync.js sets this); false: we're the host, start it here
export const net = { send: null };
const send = (job) => (T?.guest && net.send ? (net.send(job), true) : false);

// ---- showing them the spot
export function startMark(o) {
  S.reader = null;
  S.townMark = { ...o, t: 60 };
  toast(`Show ${o.nm} the spot: look at the ground and press Use`, '#ffe28a');
}
export function useMark(hit) {
  const mk = S.townMark;
  if (!mk || !hit) return false;
  const P = S.player, t = TW().t[mk.tn] || townOf(mk.tn, sitesNear(S.seed, Math.floor(P.x / CHUNK), Math.floor(P.z / CHUNK), 1).find((s) => s.key === mk.tn));
  if (!t) { S.townMark = null; return false; }
  const reach = mk.kind === 'road' ? 140 : 72;
  if (Math.hypot(hit.x - t.x, hit.z - t.z) > reach) { toast(`Too far from ${t.n}: somewhere within ${reach} blocks of it`, '#ff9a8a'); return true; }
  const dx = P.x - (hit.x + 0.5), dz = P.z - (hit.z + 0.5);
  const door = Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? 1 : 3) : dz > 0 ? 2 : 0;        // facing you
  const inv = P.inv;
  if (mk.chore) {
    const price = priceOf(mk.chore, mk.tn);
    if (countItem(inv, I.coin) < price.coins) { toast(`You need ${price.coins} Moorcoins`, '#ff9a8a'); return true; }
    removeItem(inv, I.coin, price.coins);
    const C = CHORES[mk.chore];
    const job = { k: mk.chore, tn: mk.tn, w: meKey(), by: mk.by, nm: mk.nm, what: C.name, t: C.secs(), x: hit.x, y: hit.y + 1, z: hit.z };
    send(job) || startJob(job);
    S.townMark = null; stats.chores++;
    toast(`${mk.nm} will ${C.name}`, '#bfe8a0');
    return true;
  }
  const K = KINDS[mk.kind], [w, d] = K.size;
  const along = mk.kind === 'wall' ? (door === 0 || door === 2 ? 'x' : 'z') : null;
  const L = along === 'x' ? { x0: hit.x - 6, z0: hit.z, x1: hit.x + 6, z1: hit.z, y: hit.y, door }
    : along === 'z' ? { x0: hit.x, z0: hit.z - 6, x1: hit.x, z1: hit.z + 6, y: hit.y, door }
    : mk.kind === 'bridge' || mk.kind === 'road' ? { x0: hit.x, z0: hit.z, x1: hit.x, z1: hit.z, y: hit.y, door: (door + 2) & 3 }
    : { x0: hit.x - (w >> 1), z0: hit.z - (d >> 1), x1: hit.x - (w >> 1) + w - 1, z1: hit.z - (d >> 1) + d - 1, y: hit.y, door };
  const bill = billFor(priceOf(mk.kind, mk.tn), inv);
  if (!canPay(bill, inv)) { toast(`You need ${bill.coins} Moorcoins`, '#ff9a8a'); return true; }
  pay(bill, inv);
  const job = { k: mk.kind, tn: mk.tn, w: meKey(), by: mk.by, nm: mk.nm, what: K.name, L, to: mk.kind === 'road' ? [t.x, t.z] : undefined };
  if (send(job)) { S.townMark = null; toast(`${mk.nm} will build ${K.name} there`, '#bfe8a0'); return true; }
  if (!beginBuild(job)) { toast('They have too much work on just now', '#ff9a8a'); return true; }
  S.townMark = null; stats.marked++;
  toast(`${mk.nm} will build ${K.name} there: the builders are on their way`, '#bfe8a0');
  kk?.sound?.play('coin');
  return true;
}
// The host: plan it on the ground and start the work
export function beginBuild(job) {
  const e = livelyTown(job.tn), site = e?.site || null;
  const ops = planFor(job.k, job.L, { site, style: site?.style, seed: S.seed, get: (x, y, z) => world.get(x, y, z), to: job.to });
  if (!ops.length) return false;
  const j = { k: job.k, tn: job.tn, w: job.w, by: job.by, nm: job.nm, what: KINDS[job.k].name, ...relOps(ops) };
  if (!startJob(j)) return false;
  const t = TW().t[job.tn];
  if (t) tell({ key: job.tn, t }, 'built', `${job.nm} started building ${KINDS[job.k].name} for ${playerName(job.w) === 'you' ? 'a traveller' : playerName(job.w)}`);
  return true;
}

// A commission finished: news, a friend's thanks, and your achievement
const prevDone = workHooks.done;
workHooks.done = (j, t) => {
  prevDone?.(j, t);
  if (!j.w || !t) return;
  stats.built++;
  const name = KINDS[j.k]?.name || 'something';
  tell({ key: j.tn, t }, 'built', `${j.nm || 'The builders'} built ${name} for ${j.w === 'me' && !T?.active ? 'a traveller' : playerName(j.w)}`);
  const i = j.by.lastIndexOf('#');
  if (i > 0) noteBondFor(j.w, { village: j.by.slice(0, i), house: +j.by.slice(i + 1) });
  if (j.w === meKey()) { toast(`${j.nm || 'The builders'} finished your ${name.replace(/^an? /, '')}!`, '#bfe8a0'); kk?.achieve?.('commission'); S.stats.commissions = (S.stats.commissions || 0) + 1; }
};
function noteBondFor(who, m) { if (who === meKey()) noteBond(m, 'help'); }

// ---- chores, and the mark's reminder
let remindT = 0;
export function tickDeals(dt) {
  if (!S) return;
  if (S.townMark) {
    if ((S.townMark.t -= dt) <= 0) { S.townMark = null; toast('Never mind: ask again when you\'re ready'); }
    else if ((remindT -= dt) <= 0) { remindT = 1.2; S.toast = { text: `Look at the spot and press Use · ${Math.ceil(S.townMark.t)}s`, t: 1.6, color: '#ffe28a' }; }
  }
  if (!isHost()) return;
  const tw = TW();
  for (const j of tw.jobs.slice()) {
    if (j.t == null) continue;
    j.t -= dt;
    const m = S.mobs.find((x) => x.type === 'villager' && vkey(x) === j.by);
    if (m) choreStep(m, j, dt);
    if (j.t <= 0) {
      tw.jobs = tw.jobs.filter((x) => x !== j);
      if (m) { delete m.chore; delete m.guarding; m.life = null; }
      const t = tw.t[j.tn];
      if (j.k === 'deliver' && j.to) {
        const to = tw.t[j.to] || townOf(j.to, sitesNear(S.seed, Math.floor(S.player.x / CHUNK), Math.floor(S.player.z / CHUNK), 1).find((s) => s.key === j.to));
        addEvent('help', { x: to?.x, z: to?.z, tn: j.to, p: to?.n || '', a: `${j.nm} brought a gift from ${playerName(j.w)}`, w: j.w });
        if (j.w === meKey()) { noteBond({ village: j.to, house: 0 }, 'gift', 1); toast(`${j.nm} delivered your ${ITEMS[j.item]?.name || 'parcel'} to ${to?.n || 'the town'}`, '#bfe8a0'); }
      }
      if (t) tell({ key: j.tn, t }, 'built', `${j.nm} ${j.k === 'deliver' ? 'made a delivery' : `went to ${CHORES[j.k]?.name.replace('your', 'a traveller\'s')}`}`);
      if (j.w === meKey() && j.k !== 'deliver') noteBond({ village: j.by.slice(0, j.by.lastIndexOf('#')), house: +j.by.slice(j.by.lastIndexOf('#') + 1) }, 'help');
    }
  }
}
function choreStep(m, j, dt) {
  m.chore = j;
  if (m.work) delete m.work;                             // (off the building work while they do it)
  const P = S.player;
  if (j.k === 'escort') {
    const foe = threat({ x: P.x, z: P.z }, 10);
    if (foe) { m.foe = foe; m.angry = 5; m.life = null; return; }
    m.life = { x: P.x, z: P.z, near: 2.5, fast: Math.hypot(P.x - m.x, P.z - m.z) > 8 };
    return;
  }
  if (j.k === 'deliver') { m.life = { x: m.x + 40, z: m.z, near: 1 }; if (Math.hypot(P.x - m.x, P.z - m.z) > 30) S.mobs.splice(S.mobs.indexOf(m), 1); return; }   // off down the road (back home when the town comes round again)
  const day = (S.daylight ?? 1) >= 0.35;
  if (j.k === 'guard') {
    if (day) { delete m.guarding; m.life = null; return; }
    m.guarding = [j.x, j.y, j.z];
    const foe = threat(m, 14);
    if (foe) { m.foe = foe; m.angry = 5; m.life = null; } else m.life = { x: j.x + 0.5, z: j.z + 0.5, near: 2, stay: true };
    return;
  }
  if (!day) { m.life = null; return; }
  m.life = { x: j.x + 0.5, z: j.z + 0.5, near: 2.5, stay: true };
  if (Math.hypot(m.x - j.x - 0.5, m.z - j.z - 0.5) > 4 || (j.actT = (j.actT || 0) - dt) > 0) return;
  j.actT = 2;
  if (j.k === 'tend') {                                  // the ripe crops round the spot, harvested and sown again
    for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) for (let y = j.y - 2; y <= j.y + 1; y++) {
      const x = j.x + a, z = j.z + b, id = world.get(x, y, z);
      if (id === B.grain3 || id === B.root3) { world.set(x, y, z, id === B.grain3 ? B.grain0 : B.root0); plantGrower(x, y, z); m.swingT = 0.3; return; }
    }
  } else if (j.k === 'feed') {
    for (const o of S.mobs) if (MOBS[o.type]?.eats && !o.baby && !o.love && Math.hypot(o.x - j.x, o.z - j.z) < 8 && (o.breedT || 0) <= 0) { o.love = 20; m.swingT = 0.3; return; }
  }
}
void DIRS; void now;
