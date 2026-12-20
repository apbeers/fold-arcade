// Cragmoor on a computer: its keyboard and mouse (the kit's game.keys, input.js), and what its own
// keys do. Familiar block-game defaults: WASD and the mouse, Space jump, Shift sneak, Ctrl sprint,
// left click mine, right click use, the wheel and 1-9 for the hotbar, E the bag. Players change any
// of them in the pause menu → Controls. On a phone none of this is reached (no keyboard, no mouse).

import { S, R, T, kk, toast, heldSlot } from './state.js';
import { ITEMS, I, stackSize } from './defs.js';
import { openScreen, closeScreen } from './screens.js';
import { openMap } from './mapview.js';
import { dropLoose } from './farm.js';
import { announceHand } from './player.js';
import { endPhoto, snapPhoto } from './photo.js';
import { homeState } from './title.js';

export const KEYS = {
  a: { keys: ['Space'], label: 'Jump · swim · fly up' },
  zr: { keys: ['Mouse0'], label: 'Mine · attack (hold)' },
  x: { keys: ['Mouse2'], label: 'Use · place · eat (hold)' },
  y: { keys: ['KeyE'], label: 'Bag' },
  select: { keys: ['KeyC'], label: 'Craft' },
  b: { keys: ['Backspace'], label: 'Back (in menus)' },
  l: { keys: ['WheelUp'], label: 'Item ◀' },
  r: { keys: ['WheelDown'], label: 'Item ▶' },
  sneak: { keys: ['ShiftLeft'], label: 'Sneak · fly down' },
  sprint: { keys: ['ControlLeft'], label: 'Sprint (or double-tap W)' },
  drop: { keys: ['KeyQ'], label: 'Drop one (with Ctrl: the stack)' },
  pick: { keys: ['Mouse1'], label: 'Pick the block you look at' },
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [`slot${n}`, { keys: [`Digit${n}`], label: `Hotbar ${n}` }])),
  talk: { keys: ['KeyT', 'Enter'], label: 'Ask (the helper)' },
  players: { keys: ['Tab'], label: 'Players (playing together)' },
  map: { keys: ['KeyM'], label: 'Map (one in your hotbar)' },
  book: { keys: ['KeyB'], label: 'Book' },
  hud: { keys: ['F1'], label: 'Hide the HUD' },
  photo: { keys: ['F2'], label: 'Photo (into the album)' },
  debug: { keys: ['F3'], label: 'Debug info' },
};

// Esc with the mouse free (game.escape): close a screen of ours by pressing B for it, so each screen
// goes back its own way (the bag, a book, the map, photo mode, the title's pages). false: the menu.
export function escapeKey() {
  if (!S) return false;
  if (S.phase === 'title') return S.ui || homeState().page !== 'main' ? 'b' : false;
  if (S.photo && !S.ui) { endPhoto(); return true; }
  if (S.ui && S.ui.screen !== 'bag' && S.ui.screen !== 'chest') { closeScreen(S); return true; }
  if (S.ui || S.reader || S.mapView || S.album) return 'b';
  return false;
}

// The keys of our own while playing (nothing else open). Called before the player's own update.
export function desktopKeys(k) {
  const inp = k.input, P = S.player;
  if (inp.pressed('debug')) S.opts.debug = !S.opts.debug;
  if (inp.pressed('hud')) { S.hideHud = !S.hideHud; toast(S.hideHud ? 'HUD hidden (F1 shows it)' : 'HUD back'); }
  if (inp.pressed('photo')) snapPhoto();
  for (let n = 1; n <= 9; n++) if (inp.pressed(`slot${n}`) && P.hand !== n - 1) { P.hand = n - 1; announceHand(); }
  if (inp.pressed('drop')) dropHeld(inp.keyHeld?.('ControlLeft') || inp.keyHeld?.('ControlRight'));
  if (inp.pressed('pick')) pickBlock();
  if (inp.pressed('talk') && k.openHelp?.('chat')) return;
  if (inp.pressed('players')) { if (S.playingTogether?.()) openScreen(S, 'together'); else toast('Playing alone: Players shows who’s here when you play together'); }
  if (inp.pressed('book')) openScreen(S, 'book');
  if (inp.pressed('map')) {
    const i = P.inv.slice(0, 9).findIndex((s) => s && (s.id === I.map || s.id === I.chronmap));
    if (i < 0) toast('No map in your hotbar');
    else { P.hand = i; openMap(); }
  }
}

// Q: throw the held item (one, or the whole stack) a little way ahead.
function dropHeld(all) {
  const P = S.player, slot = heldSlot();
  if (!slot) return;
  const n = all ? slot.n : 1;
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
  const at = { x: P.x + fx * 0.6, y: P.y + 1.2, z: P.z + fz * 0.6 };
  if (T?.guest) T.s.send('drops', { ...at, items: [[slot.id, n, slot.dmg || 0, slot.ench || 0]] }, 0);
  else {
    const l = dropLoose(slot.id, at.x, at.y, at.z, n, { dmg: slot.dmg || 0, ench: slot.ench || null });
    l.vx = fx * 4; l.vz = fz * 4; l.vy = 3; l.wait = 1.5;     // tossed ahead, not straight back into the bag
  }
  slot.n -= n;
  if (slot.n <= 0) P.inv[P.hand] = null;
  R?.doSwing();
}

// Middle click: the block you look at into your hand: from the hotbar if it's there, or (Creative)
// a stack of it.
function pickBlock() {
  const P = S.player, hit = S.target;
  if (!hit || !ITEMS[hit.id]) return;
  const i = P.inv.slice(0, 9).findIndex((s) => s && s.id === hit.id);
  if (i >= 0) { P.hand = i; announceHand(); return; }
  if (!S.creative) return;
  const free = P.inv.slice(0, 9).findIndex((s) => !s);
  if (free >= 0) P.hand = free;
  P.inv[P.hand] = { id: hit.id, n: stackSize(hit.id) };
  announceHand();
}

// Is the mouse needed free (a screen to click on)? Then the kit lets go of it.
export const wantsMouse = () => !S || S.phase === 'title' || !!(S.ui || S.mapView || S.reader || S.album || (S.photo && kk?.desktop));
