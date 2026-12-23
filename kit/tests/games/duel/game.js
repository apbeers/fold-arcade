// Duel: two phones in lockstep (`together: { lockstep: true }`): only the buttons cross, and both run the same steps.
// First to touch the other's side wins. Before it, each says it's ready and picks a colour.
const W = 320, H = 225;
let s;

const fresh = () => ({ x: [40, W - 40], frame: 0, won: null });
const bitsOf = (inp) => (inp.held('left') ? 1 : 0) | (inp.held('right') ? 2 : 0) | (inp.held('a') ? 4 : 0);
function step(m, bits) {
  bits.forEach((b, i) => { m.x[i] += ((b & 2 ? 1 : 0) - (b & 1 ? 1 : 0)) * (b & 4 ? 3 : 2); });
  m.frame++;
  if (m.x[0] > W - 20) m.won = 0; else if (m.x[1] < 20) m.won = 1;
}
const titleMenu = (k) => ({
  title: 'Duel', back: null, items: [
    { label: 'Practise', main: true, pick: () => { s.screen = 'play'; s.m = fresh(); k.menu.close(); } },
    { label: 'Play a friend', pick: () => k.together.open() },
  ],
});

export default {
  title: 'Duel',
  pad: 'dpad-ab',
  background: '#101418',
  init(k) { s = { screen: 'title', m: fresh(), color: 0, net: null }; k.menu.show(() => titleMenu(k)); },
  inMenu: () => s.screen !== 'play',

  update(dt, k) {
    if (s.screen !== 'play') return;
    const ls = s.net?.ls;
    if (!ls) step(s.m, [bitsOf(k.input), 0]);
    else {
      ls.poll(); ls.local(bitsOf(k.input));
      while (s.m.won == null && ls.ready()) { step(s.m, ls.inputs()); ls.advance((s.m.x[0] * 1000 + s.m.x[1]) | 0); }
    }
    if (s.m.won == null) return;
    if (s.net) { if (s.m.won === (s.net.link.isHost ? 0 : 1)) k.achieve('hit'); s.screen = 'lobby'; s.net.ready = false; k.together.lobby(); }
    else { s.screen = 'title'; k.menu.show(() => titleMenu(k)); }
  },

  draw(ctx, k) {
    ['#ff7a4a', '#3fa7ff'].forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(s.m.x[i] - 8, 140, 16, 24); });
    if (s.screen === 'play') k.ui.hud(ctx, { left: 'DUEL', right: `${s.m.frame}` });
  },

  together: {
    what: 'duel', max: 2, lockstep: true, startLabel: 'Fight!',
    rows: (k) => {
      const n = s.net;
      return [
        { label: 'Colour', value: s.color, change: (d) => { s.color = (s.color + d + 4) % 4; n?.link.send({ t: 'pick', color: s.color, ready: n.ready }); } },
        ...(k.together.host ? [] : [{ label: n?.ready ? 'Ready' : 'I’m ready', pick: () => { n.ready = true; n.link.send({ t: 'pick', color: s.color, ready: true }); } }]),
      ];
    },
    ready: () => s.net?.otherReady || 'Waiting for your friend to be ready…',
    join(k, link) { s.net = { link, ready: false, otherReady: false, other: 0, ls: null }; s.screen = 'lobby'; link.send({ t: 'pick', color: s.color, ready: false }); },
    message(k, m) { if (m.t === 'pick') Object.assign(s.net, { other: m.color, otherReady: m.ready }); },
    start: () => ({ colors: [s.color, s.net.other] }),
    begin(k, link, d) { Object.assign(s, { screen: 'play', m: fresh(), colors: d.colors }); s.net.otherReady = false; s.net.ls = new k.net.Lockstep(link); },
  },
};

export const _debug = { get s() { return s; } };
