// Meet: up to four phones in one room (`together`, chat), each driving its own square; the host keeps the clock,
// and whoever takes over carries it on. Its menus have colours, shapes and a font of their own (`menuTheme`).
const W = 320, H = 225;
let s;

const go = (state) => { s.state = state; };
const people = () => Object.keys(s.on?.slots || {}).length;
const titleMenu = (k) => ({
  title: 'Meet', back: null, items: [
    { label: 'Race', main: true, pick: () => begin(k) },
    ...(k.together?.available ? [{ label: 'Race friends', pick: () => k.together.open() }] : []),
    { label: 'Course', value: s.course, change: (d) => { s.course = Math.max(1, Math.min(9, s.course + d)); } },
    { label: 'Help', pick: () => k.ask.open() },
  ],
});
function begin(k) {
  Object.assign(s, { x: 40, y: 80, time: 0 });
  go('race');
  if (s.on) { k.together.play(); k.achieve('met'); } else k.menu.close();
  k.sound.play('start');
}
// The lobby, on the host: everyone in the room has a place, in the order they came
function places() {
  const r = s.on.room;
  s.on.slots = Object.fromEntries([r.me, ...[...r.peers.keys()].filter((d) => d !== r.me)].slice(0, 4).map((d, i) => [d, i]));
  r.send('lobby', { slots: s.on.slots, course: s.course });
}

export default {
  title: 'Meet',
  pad: 'dpad-ab',
  padLabels: { a: 'GO' },
  background: '#2f7d3a',
  chat: true,
  corner: 60,
  ask: {
    guide: [
      ['Racing', 'Steer with the stick. Hold A to go, B to brake.\nA Red Berry gives a push: press X to use it. Berries grow back.'],
      ['Friends', 'Pick Race friends and show your code. Up to four can meet.'],
      ['Keys', 'Space: go. H: honk.'],
    ],
    things: [{ id: 7, name: 'Red Berry', also: ['berry'] }], plain: ['the stick'],
    picture(ctx, id, x, y, size) { ctx.fillStyle = id === 7 ? '#e03040' : '#888'; ctx.fillRect(x + size / 4, y + size / 4, size / 2, size / 2); },
    tips: ['How do I use a berry?'],
    shown: () => s.state !== 'away',
  },
  menuTheme: {
    font: '"Arial Black", Impact, system-ui, sans-serif', text: '#f4f4f0', title: '#ffd23c', panel: '#15171df5', panelLine: '#e0414f', panelRadius: '.55em',
    item: '#23262f', itemLine: '#3d424f', itemRadius: '.35em', selected: '#2f3340', selectedLine: '#ffd23c', main: '#c4322c', notice: '#15171df5', noticeRadius: '.5em',
    sounds: { select: 'bump' },
  },

  init(k) {
    s = { state: 'title', x: 40, y: 80, time: 0, course: 1, on: null };
    k.menu.show(() => titleMenu(k));
    // a button of its own beside the chat's: lit while it honks
    s.horn = k.corner.button({ id: 'horn', icon: '📯', label: 'Honk', tap: () => { s.honk = !s.honk; s.horn.light(s.honk); } });
    s.horn.show(true);
  },
  inMenu: () => s.state !== 'race',
  save: () => (s.state === 'race' && !s.on ? { x: s.x, y: s.y, time: s.time, course: s.course } : null),
  load(d, k) { Object.assign(s, d, { state: 'race' }); k.menu.close(); },
  saveVersion: 1,

  update(dt, k) {
    if (s.on) room(k, dt);
    if (s.state !== 'race') return;
    s.time += dt;
    const { x, y } = k.input.dir();
    s.x = k.util.clamp(s.x + (x || (k.input.held('a') ? 1 : 0)) * 90 * dt, 8, W - 8);
    s.y = k.util.clamp(s.y + y * 90 * dt, k.insetTop, H - 8);
  },

  draw(ctx, k) {
    ctx.fillStyle = '#9fc3ff';
    for (const d of Object.keys(s.on?.seen || {})) { const v = s.on.smooth.sample(d, performance.now()); if (v) ctx.fillRect(v.x - 5, v.y - 5, 10, 10); }
    ctx.fillStyle = '#e0414f';
    ctx.fillRect(s.x - 6, s.y - 6, 12, 12);
    if (s.state === 'race') {
      k.ui.hud(ctx, { left: `TIME ${s.time.toFixed(1)}`, right: k.online?.room ? `${people()} HERE` : '1' });
      ctx.fillStyle = k.time % 1 < 0.5 ? '#ffd23c' : '#c4322c';     // the finish line's light, at the right edge
      ctx.fillRect(Math.min(k.hudRight, k.width) - 6, 60, 4, 4);
    }
  },

  together: {
    what: 'race', max: 4, startLabel: 'Start race',
    rows: (k) => [k.together.host ? { label: 'Course', value: s.course, change: (d) => { s.course = Math.max(1, Math.min(9, s.course + d)); places(); } } : { label: `Course ${s.course}`, kind: 'note' }],
    ready: () => people() >= 2 || 'Waiting for a friend…',
    join(k, r) { s.on = { room: r, slots: {}, seen: {}, smooth: new k.net.Smooth({ delay: 110 }), host: false, sendT: 0, lobbyT: 0 }; go('olobby'); },
    start(k, r) { places(); r.send('start', { slots: s.on.slots }); begin(k); },
    handOver: () => ({ time: s.time }),
  },
};

function room(k, dt) {
  const o = s.on, r = o.room;
  for (const { type, data, from } of r.poll()) {
    if (type === 'host') { o.host = data.me; if (data.me && data.snapshot && s.state === 'race') s.time = data.snapshot.time; if (data.me && s.state === 'olobby') places(); }
    else if (type === 'leave') { delete o.slots[from]; delete o.seen[from]; if (o.host && s.state === 'olobby') places(); }
    else if (type === 'join' && o.host && s.state === 'olobby') places();
    else if (type === 'lobby' && !o.host) { o.slots = data.slots; s.course = data.course; }
    else if (type === 'start' && !o.host) { o.slots = data.slots; begin(k); }
    else if (type === 'clock' && !o.host && Math.abs(s.time - data) > 0.3) s.time = data;
    else if (type === 'p') { o.seen[from] = 1; o.smooth.push(from, data); }
  }
  if (o.host && s.state === 'olobby' && (o.lobbyT -= dt) <= 0) { o.lobbyT = 1; places(); }
  if (s.state !== 'race' || (o.sendT -= dt) > 0) return;
  o.sendT = 0.1;
  r.send('p', { x: Math.round(s.x), y: Math.round(s.y) }, undefined, { live: true });
  if (o.host) r.send('clock', s.time, undefined, { live: true });
}

export const _debug = { get state() { return s; } };
