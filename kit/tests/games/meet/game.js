// Meet: up to four phones in one room (`together`, chat), each driving its own square; the host keeps the clock,
// and whoever takes over carries it on (?keep: and it goes on another day).
// Its menus have colours, shapes and a font of their own (`menuTheme`).
import { GUIDE } from './guide.js';

const W = 320, H = 225;
const KEEP = typeof location !== 'undefined' && /[?&]keep\b/.test(location.search);
let s, kk;

const go = (state) => { s.state = state; };
const titleMenu = (k) => ({
  title: 'Meet', back: null, items: [
    { label: 'Race', main: true, pick: () => begin(k) },
    ...(k.together?.available ? [{ label: 'Race friends', pick: () => k.together.open() }] : []),
    { label: 'Course', value: s.course, change: (d) => { s.course = Math.max(1, Math.min(9, s.course + d)); } },
    { label: 'Help', pick: () => k.ask.open() },
  ],
});
function begin(k, was) {
  Object.assign(s, { x: was?.x ?? 40, y: was?.y ?? 80, time: 0 });
  go('race');
  if (k.together?.on) k.achieve('met'); else k.menu.close();
  k.sound.play('start');
}
export default {
  title: 'Meet',
  pad: 'dpad-ab',
  padLabels: { a: 'GO' },
  background: '#2f7d3a',
  chat: true,
  corner: 60,
  ask: {
    guide: GUIDE, numbers: new URL('./guide.vec', import.meta.url).href,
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
    kk = k;
    s = { state: 'title', x: 40, y: 80, time: 0, course: 1, honks: 0 };
    k.menu.show(() => titleMenu(k));
    // a button of its own beside the chat's: lit while it honks
    s.horn = k.corner.button({ id: 'horn', icon: '📯', label: 'Honk', tap: () => { s.honk = !s.honk; s.horn.light(s.honk); if (k.together?.on) k.together.tell(null, 'honk', 1); } });
    s.horn.show(true);
  },
  inMenu: () => s.state !== 'race',
  save: (k) => (s.state === 'race' && !k.together?.on ? { x: s.x, y: s.y, time: s.time, course: s.course } : null),
  load(d, k) { Object.assign(s, d, { state: 'race' }); k.menu.close(); },
  saveVersion: 1,

  update(dt, k) {
    if (s.state !== 'race') return;
    if (!k.together || k.together.runs) { s.time += dt; s.ball = 40 + Math.abs(((s.time * 40) % 480) - 240); }
    const { x, y } = k.input.dir();
    s.x = k.util.clamp(s.x + (x || (k.input.held('a') ? 1 : 0)) * 90 * dt, 8, W - 8);
    s.y = k.util.clamp(s.y + y * 90 * dt, k.insetTop, H - 8);
    if (k.input.pressed('b')) k.together?.ask('flag', 1);
  },

  draw(ctx, k) {
    ctx.fillStyle = '#9fc3ff';
    for (const { state: v } of k.together?.others() || []) if (v) ctx.fillRect(v.x - 5, v.y - 5, 10, 10);
    for (const b of Object.values(k.together?.moving('balls') || {})) ctx.fillRect(b.x - 3, b.y - 3, 6, 6);
    ctx.fillStyle = '#e0414f';
    ctx.fillRect(s.x - 6, s.y - 6, 12, 12);
    if (s.state === 'race') {
      k.ui.hud(ctx, { left: `TIME ${s.time.toFixed(1)}`, right: k.online?.room ? `${k.together.players().length} HERE` : '1' });
      ctx.fillStyle = k.time % 1 < 0.5 ? '#ffd23c' : '#c4322c';     // the finish line's light, at the right edge
      ctx.fillRect(Math.min(k.hudRight, k.width) - 6, 60, 4, 4);
    }
  },

  together: {
    what: 'race', max: 4, keep: KEEP, startLabel: 'Start race',
    rows: (k) => [k.together.host ? { label: 'Course', value: s.course, change: (d) => { s.course = Math.max(1, Math.min(9, s.course + d)); } } : { label: `Course ${s.course}`, kind: 'note' }],
    ready: (k) => KEEP || k.together.players().length >= 2 || 'Waiting for a friend…',
    lobby() { go('olobby'); },
    start: begin,
    me: () => ({ x: s.x, y: s.y }),
    shared: () => ({ course: s.course, time: s.time, flags: s.flags || 0, balls: { one: { x: s.ball || 40, y: 100 } } }),
    take(k, d) { Object.assign(s, d); },
    moving: ['balls'],
    asks: { flag(k, n) { s.flags = (s.flags || 0) + n; } },
    news: { honk(k) { s.honks++; k.sound.play('bump'); } },
  },
};

export const _debug = {
  get together() { return kk.together; }, get state() { return s; } };
