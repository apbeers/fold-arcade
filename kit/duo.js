// Two phones playing one game in lockstep (kit/lockstep.js) over an online room: only their button presses cross
// the server. kit/together.js makes the room (role: 'host' | 'guest') and the lobby; this is the link in it.
//
//   const link = await duoLink(room)   once the friend is in and the connection is timed. Throws with a .code
//                                      ('no_answer', 'host_left', 'offline'...: whyOf in together.js says it in words)
//   link.send(json)   link.receive()   link.queue   link.closed   link.close()   link.isHost
//   new k.net.Lockstep(link)           the input delay is picked from the connection's speed (link.delay)

const WAIT_MS = 20000;
const PINGS = 5;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (code) => Object.assign(new Error(code), { code });

// Frames of input delay for a round trip of `ms`: the one-way time, plus the batching and a little slack.
export const delayFor = (ms) => Math.max(4, Math.min(40, Math.ceil(ms / 2 / (1000 / 60)) + 5));

export async function duoLink(room) {
  await room.ready;
  const host = room.role === 'host', link = makeLink(room, host), end = Date.now() + WAIT_MS;
  // (a host waits as long as it takes: the lobby is up, showing its code)
  while (!link.peer && !link.closed && (host || Date.now() < end)) await sleep(40);
  if (!link.peer) { const why = room.reason; link.close(); throw fail(why || 'no_answer'); }
  await link.agree();
  return link;
}

function makeLink(room, isHost) {
  let done = false, left = false, delay = null;
  const rtts = [];
  const link = {
    isHost, peer: null, queue: [], every: 3, delay: 4,
    pump() {
      if (done) return;
      for (const m of room.poll()) {
        if (m.type === 'd' && m.from === link.peer) link.queue.push(m.data);
        else if (m.type === 'duo' && m.from === link.peer) control(m.data);
        else if (m.type === 'join' && isHost && !link.peer) link.peer = m.from;
        else if ((m.type === 'leave' && m.from === link.peer) || m.type === 'end') done = true;
      }
      if (!isHost && !link.peer && room.welcomed) link.peer = room.hostId;
      if (room.state === 'closed') done = true;
    },
    get closed() { link.pump(); return done; },
    get open() { return !link.closed; },
    send(m) { if (done) return false; room.send('d', m, link.peer); return true; },
    receive() { link.pump(); const q = link.queue; link.queue = []; return q; },
    close() { done = true; if (!left) { left = true; room.leave(); } },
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
      if (delay == null || done) { link.close(); throw fail('no_answer'); }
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
