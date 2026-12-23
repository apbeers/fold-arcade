// Cube: 3D, with worlds (k.worlds) kept, listed, shared and opened from an invite; a quality ladder, the graphics
// choice, a first-person controller and mouse look. A world is its name, its day and how far the cube has turned.
let s, kk, cube, graphics;

const opening = (name) => `Opening ${name}`;
const store = () => kk.worlds.store(s.worldId);
const stash = () => (s.worldId ? store().set('meta', { name: s.name, day: s.day, turn: s.turn, savedAt: Date.now() }) : null);

const titleMenu = () => ({
  title: 'Cube', back: null, items: [
    ...s.list.map((w) => ({ label: w.name || 'A world', sub: w.role === 'member' ? 'A friend’s' : '', pick: () => open(w.id) })),
    { label: 'New world', main: true, pick: () => create('Misty Heath') },
    ...(kk.share?.available && s.list[0] ? [{ label: `Share ${s.list[0].name}`, pick: () => kk.share({ world: { id: s.list[0].id, name: s.list[0].name } }) }] : []),
    { label: 'Graphics', value: kk.graphics.label(), pick: () => kk.graphics.open() },
  ],
});
async function title() {
  Object.assign(s, { phase: 'title', worldId: null });
  kk.worlds.playing(null);
  kk.menu.show(titleMenu);
  s.list = (await kk.worlds.list({ online: false })).map((w) => ({ ...w }));
  for (const w of s.list) w.name = (await kk.worlds.store(w.id).get('meta').catch(() => null))?.name || w.name;
  s.listed = true;
  kk.menu.refresh();
}
async function create(name) {
  Object.assign(s, { worldId: kk.worlds.newId(), name, day: 1, turn: 0 });
  await stash();
  kk.worlds.name(s.worldId, name);
  play();
}
// a world on this phone, or a friend's brought from the server first
async function open(id) {
  const meta = await kk.going.to({
    title: opening('the world'), words: 'Reading it…', failed: () => 'That world didn’t open. Try again.',
    run: async (g) => { await kk.worlds.fresh(id, 8000); g.say('Nearly there…'); const m = await kk.worlds.store(id).get('meta'); if (!m) throw new Error('no such world'); return m; },
  });
  if (!meta) return;
  Object.assign(s, { worldId: id, ...meta });
  play();
}
function play() {
  s.phase = 'play';
  kk.menu.close();
  kk.worlds.playing(s.worldId, { name: s.name });
  kk.achieve('spin');
  if (kk.achieved('spin')) kk.notice(`Day ${s.day}`);
  kk.deviceStore.set('last', s.worldId);
  kk.prefs.set('look', kk.prefs.get('look', 0) + 1);
  kk.db.set('note', { at: s.day }).catch((e) => kk.problem(`note: ${e.message}`));
}
async function fromInvite(uuid) {
  const w = (await kk.worlds.list()).find((x) => x.uuid === uuid);
  if (w) open(w.id); else kk.notice('That world isn’t there any more.', { tone: 'warn' });
}
function scene(k) {
  const { THREE, scene: sc, camera } = k.three;
  cube = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshLambertMaterial({ color: '#a66cff' }));
  sc.add(cube, new THREE.HemisphereLight('#ffffff', '#334455', 2.5));
  sc.background = new THREE.Color('#1a2330');
  camera.position.set(0, 1.5, 6);
  k.quality.define([{ name: 'High', scale: 1 }, { name: 'Low', scale: 0.5 }], { start: 0, onChange: (l) => { k.renderScale = l.scale; } });
  graphics = () => k.quality.setMode(k.graphics.mode === 'low' ? 'Low' : 'auto');
  k.graphics.onChange(graphics);
  graphics();
}

export default {
  title: 'Cube',
  pad: 'fps',
  background: '#1a2330',
  renderer: 'three',
  graphics: { resolution: true },
  mouseLook: true,
  menuTheme: { font: 'ui-monospace, monospace', panel: '#241d33f5', panelLine: '#a66cff', item: '#33284a', text: '#f0eaff', title: '#c9a6ff' },
  wideView: true,
  resumePlaying: true,
  keys: { spin: { keys: ['KeyE'], label: 'Spin' } },
  dataVersions: { 'world.format': 1 },
  saveVersion: 1,

  init(k) {
    kk = k;
    s = { phase: 'title', worldId: null, name: null, day: 0, turn: 0, list: [], listed: false };
    if (!cube && k.three) scene(k);
    title();
    if (k.launch?.world) fromInvite(k.launch.world); else if (typeof k.launch?.continue === 'string') open(k.launch.continue);
  },
  inMenu: () => s.phase !== 'play',
  save() { if (s.phase === 'play') stash(); return null; },      // (worlds save themselves: there's no slot to resume)
  continue: () => (s.phase === 'play' ? { title: s.name, line: `Day ${s.day}` } : undefined),
  onShare() { s.shared = true; },
  newer: () => false,

  update(dt, k) {
    k.quality.hold(s.phase !== 'play');
    k.mouseLook = s.phase === 'play';
    const look = k.input.look();
    s.turn += dt * 0.5 + (look.x || 0) * dt + (k.input.held('a') || k.input.pressed('spin') ? dt * 3 : 0);
    if (s.phase === 'play' && k.input.pressed('select')) { stash(); title(); }
  },
  draw(ctx, k) {
    if (cube) cube.rotation.set(s.turn * 0.4, s.turn, 0);
    if (s.phase !== 'play') return;
    ctx.fillStyle = '#fff';
    ctx.fillRect((k.view.x + k.view.w / 2) - 1, k.height / 2 - 1, 2, 2);
    k.ui.hud(ctx, { left: s.name, right: k.cover || k.desktop ? '' : `DAY ${s.day}` });
  },
};

export const _debug = {
  get S() { return s; }, get kk() { return kk; }, stash, create, open: (id) => open(id), title,
};
