// Two phones playing one game in lockstep (kit/lockstep.js) over an online room: one shows a code, the other
// scans or types it, and only their button presses cross the server.
//
//   const link = await k.online.duo({ host: true });        // shows the code, waits for the friend
//   const link = await k.online.duo({ host: false });       // asks for the code (or { world } from a Join)
//   // null: they closed the code screen. Throws an Error with a short message to show.
//   link.send(json)   link.receive()   link.queue   link.closed   link.close()   link.isHost
//   new k.net.Lockstep(link)          // the input delay is picked from the connection's speed (link.delay)

const WAIT_MS = 20000;
const PINGS = 5;
const OFFLINE = 'Playing together needs an internet connection';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const why = (e) => (e?.code === 'code_invalid' ? 'That code isn’t right, or the game is over'
  : e?.code === 'world_full' ? 'That game is full'
    : e?.code === 'offline' || e?.status === 0 ? OFFLINE : e?.message || 'Couldn’t connect');

// Frames of input delay for a round trip of `ms`: the one-way time, plus the batching and a little slack.
export const delayFor = (ms) => Math.max(4, Math.min(40, Math.ceil(ms / 2 / (1000 / 60)) + 5));

export async function duoLink(online, { host, code = null, world = null, title = 'Play with a friend', help = 'They choose Join and scan this, or type the words. Waiting for them…' } = {}) {
  if (!online.available || (typeof navigator !== 'undefined' && navigator.onLine === false)) throw new Error(OFFLINE);
  let room = null;
  try {
    let id = world, inv = null;
    if (host) {
      const w = await online.create({ name: `${(online.player()?.name || 'A friend').slice(0, 30)}’s game`, max: 2 });
      id = w.id; inv = await online.invite(id);
    } else if (!id) {
      code ??= await online.askCode({ title: 'Join a game', help: 'Scan the other phone’s code, or type its four words.' });
      if (!code) return null;
      const w = await online.join(code);
      if (w.game && w.game !== online.game) throw new Error('That code is for another game');
      id = w.id;
    }
    room = online.enter(id, { max: 2 });
    room.lockstep = true;               // (a paused lockstep game waits for both: kit.js)
    await room.ready;
    const link = makeLink(room, !!host);
    if (host) {
      let closed = false;
      const shown = Promise.resolve(online.showInvite(inv.code, { title, link: inv.link, help, waiting: true })).then(() => { closed = true; });
      while (!link.peer && !closed) { await sleep(40); link.pump(); }
      if (link.peer) { online.ui?.close(); await shown; } else { link.close(); return null; }
    } else {
      const end = Date.now() + WAIT_MS;
      while (!link.peer && !link.closed && Date.now() < end) await sleep(40);
      if (!link.peer) throw new Error('The other phone didn’t answer: try joining again');
    }
    await link.agree();
    return link;
  } catch (e) {
    room?.leave();
    throw new Error(why(e), { cause: e });
  }
}

function makeLink(room, isHost) {
  let done = false, delay = null;
  const rtts = [];
  const link = {
    isHost, peer: null, queue: [], every: 3, delay: 4,
    pump() {
      if (done) return;
      for (const m of room.poll()) {
        if (m.type === 'd' && m.from === link.peer) link.queue.push(m.data);
        else if (m.type === 'duo' && m.from === link.peer) control(m.data);
        else if (m.type === 'join' && isHost && !link.peer) link.peer = m.from;
        else if ((m.type === 'leave' && m.from === link.peer) || m.type === 'end' || (m.type === 'host' && m.data.me !== isHost)) done = true;
      }
      if (!isHost && !link.peer && room.welcomed) link.peer = room.hostId;
      if (room.state === 'closed') done = true;
    },
    get closed() { link.pump(); return done; },
    get open() { return !link.closed; },
    send(m) { if (done) return false; room.send('d', m, link.peer); return true; },
    receive() { link.pump(); const q = link.queue; link.queue = []; return q; },
    close() { if (done) return; done = true; room.leave(); },
    // the host times the connection and picks the input delay, the same on both phones
    async agree() {
      const end = Date.now() + WAIT_MS;
      if (isHost) {
        for (let i = 0; i < PINGS && !done; i++) { room.send('duo', { ping: Date.now() }, link.peer); await sleep(120); link.pump(); }
        while (rtts.length < 2 && !done && Date.now() < end) { await sleep(40); link.pump(); }
        if (rtts.length) {
          const sorted = [...rtts].sort((a, b) => a - b);
          delay = delayFor(sorted[Math.floor(sorted.length * 0.75)]);
          room.send('duo', { delay }, link.peer);
        }
      } else while (delay == null && !done && Date.now() < end) { await sleep(40); link.pump(); }
      if (delay == null || done) { link.close(); throw new Error('Lost the other phone: try again'); }
      link.delay = delay;
    },
  };
  function control(d) {
    if (d.ping) room.send('duo', { pong: d.ping }, link.peer);
    else if (d.pong) rtts.push(Date.now() - d.pong);
    else if (d.delay && !isHost) delay = d.delay;
  }
  return link;
}
