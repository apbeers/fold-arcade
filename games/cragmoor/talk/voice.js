// Villagers' talk: voices (optional, off by default: Options → Villagers → Bubbles + voices, or the world recipe's
// talk.voices). The browser's own speech (speechSynthesis), with the voices already on the phone, so it works
// offline; each villager keeps one voice and pitch (from their personality), different where the phone has
// several. It never waits for anything: no voices, or speech not allowed yet, and it just stays quiet.

import { S } from '../state.js';
import { personOf } from './people.js';
import { settings } from './store.js';
import { ecoOn } from '../eco.js';

const synth = () => (typeof window !== 'undefined' && window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function' ? window.speechSynthesis : null);
let voices = null;
function voiceList() {
  const s = synth();
  if (!s) return [];
  if (!voices?.length) {
    try { voices = s.getVoices().filter((v) => /^en/i.test(v.lang) && v.localService !== false); } catch { voices = []; }
  }
  return voices;
}
export const voicesOn = () => !ecoOn() && (S?.opts?.villagers ? S.opts.villagers === 'voices' : settings().voices === true);   // (battery saver: quiet)
export const canSpeak = () => !!synth();
export const stats = { said: 0 };
// Say text in villager m's voice (quiet: a bark, softer and only if nothing else is being said)
export function speak(text, m, { quiet = false } = {}) {
  const s = synth();
  if (!s || !voicesOn() || !text) return false;
  try {
    if (quiet && (s.speaking || s.pending)) return false;
    if (!quiet) s.cancel();
    const u = new window.SpeechSynthesisUtterance(String(text).replace(/[“”"]/g, '').slice(0, 300));
    const p = m ? personOf(m) : null, list = voiceList(), n = p?.voice ?? 0;
    if (list.length) u.voice = list[n % list.length];
    u.pitch = 0.75 + ((n >> 3) % 10) / 18;
    u.rate = 0.92 + ((n >> 6) % 6) / 30;
    u.volume = quiet ? 0.5 : 0.9;
    s.speak(u);
    stats.said++;
    return true;
  } catch { return false; }
}
export function hush() { try { synth()?.cancel(); } catch { /* nothing to stop */ } }
