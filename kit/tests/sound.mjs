// Sound on a silent phone (kit/sound.js): with Sound on it plays whatever the ringer switch says ("playback"); with it
// off nothing starts and the player's own music carries on ("ambient"); it switches at once; and after a call, a lock
// or a trip Home it starts again, whatever iOS called the stop.
//
//   node kit/tests/sound.mjs

import { check, done } from '../../tools/tests/lib/kit-stub.mjs';

const session = { type: 'auto' };
Object.defineProperty(globalThis, 'navigator', { value: { audioSession: session }, configurable: true });
const made = [];
globalThis.window = { AudioContext: class {
  constructor() { this.state = 'suspended'; this.refuse = false; made.push(this); }
  resume() { if (this.refuse) return Promise.reject(new Error('interrupted')); this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
} };
const sound = await import('../sound.js');
let unhandled = 0;
process.on('unhandledRejection', () => { unhandled++; });

sound.setMuted(true); sound.resume(); sound.unlock();
check('Sound off: opening and touching starts nothing, and mixes with the player\'s music', !made.length && session.type === 'ambient');
sound.setMuted(false);
check('turning Sound on starts it at once, heard on silent', made.length === 1 && !!sound.audio() && session.type === 'playback');
sound.setMuted(true);
check('turning it off stops it at once and lets other music be', !sound.audio() && session.type === 'ambient');
sound.resume(); sound.unlock();
check('…also after coming back to the app, and after a touch', !sound.audio() && session.type === 'ambient' && made.length === 1);
sound.setMuted(false);
const ac = made[0];
sound.suspend(); sound.resume();
check('back from the background it plays again', !!sound.audio());
for (const how of ['touch', 'return']) {
  ac.state = 'interrupted';
  if (how === 'touch') sound.unlock(); else sound.resume();
  check(`"interrupted" by a call or a lock: a ${how} starts it again`, !!sound.audio());
}
ac.state = 'interrupted'; ac.refuse = true;
sound.resume(); await new Promise((r) => setTimeout(r, 5));
ac.refuse = false; sound.unlock();
check('refused while the call lasts: no error, and the next touch starts it', !unhandled && !!sound.audio());
ac.state = 'closed'; sound.unlock();
check('a closed one is left alone', ac.state === 'closed');
done();
