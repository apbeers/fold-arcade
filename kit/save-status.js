// The saved / synced line (vault.status()), one for every screen that shows it: the games' pause menu and the
// arcade home screen's dot. A green or red dot for this device (saved, or it couldn't be) and one for online
// (synced, or offline / not yet); none online when this copy has no server. Play never waits on it.
//
//   saveStatus()   [{ ok, label }]: this device first, then online (left out when this copy has no server)
//   statusWords(s) the plain-words explanation of one entry, for the home screen's dot

import { vault } from './vault.js';

export function saveStatus() {
  const { local: lo, cloud: cl } = vault.status();
  const ago = (t) => { const s2 = Math.max(0, (Date.now() - t) / 1000); return s2 < 60 ? 'just now' : s2 < 3600 ? `${Math.floor(s2 / 60)} min ago` : s2 < 86400 ? `${Math.floor(s2 / 3600)} h ago` : 'a while ago'; };
  const out = [{ ok: lo.ok, label: !lo.ok ? "Couldn't save on this device" : lo.working ? 'Saving…' : lo.savedAt ? `Saved ${ago(lo.savedAt)}` : 'Saved on this device' }];
  const c = cl.state === 'ok' || (cl.state === 'syncing' && cl.syncedAt) ? { ok: true, label: cl.syncedAt ? `Synced ${ago(cl.syncedAt)}` : 'Synced' }
    : cl.state === 'syncing' ? { ok: true, label: 'Syncing…' }
    : cl.state === 'offline' ? { ok: false, label: 'Offline: syncs when back online' }
    : cl.state === 'error' ? { ok: false, label: "Couldn't sync yet" }
    : null;   // 'off': no online saves on this copy of the arcade
  if (c) out.push(c);
  return out;
}

// What a line means, in plain words (the home screen's dot opens these)
export function statusWords(s) {
  const l = s.label;
  if (/^Couldn't save/.test(l)) return 'Your progress couldn’t be saved on this device. Free up some space, or make a backup in Settings.';
  if (/^Saving/.test(l)) return 'Saving your progress on this device.';
  if (/^Saved/.test(l)) return `${l}. Your progress is kept on this device.`;
  if (/^Synced/.test(l)) return `${l}. Your saves are also kept online, so another device can pick them up.`;
  if (/^Syncing/.test(l)) return 'Sending your saves online now.';
  if (/^Offline/.test(l)) return 'This device is offline. Everything still works and is saved here; it will sync when you’re back online.';
  return 'Your saves couldn’t reach the server yet. They’re safe on this device and will be tried again.';
}
