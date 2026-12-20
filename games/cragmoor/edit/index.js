// Changing a world already made (the feature's front door: game.js registers it from here). Its parts:
// history.js (the saved record: revisions, and which settings each region of land was made with), change.js
// (classes, the change in words, making it), target.js (which world), screen.js (Change this world),
// chat.js (the chat's Change world tab), sync.js (playing together). The Guide's topic: guide/changeworld.js.

import { S, T } from '../state.js';
import { openWorldScreen } from './screen.js';
import { liveTarget, savedTarget } from './target.js';
import { registerChangeChat } from './chat.js';
import { editMessages } from './sync.js';
import * as history from './history.js';
import * as change from './change.js';
import * as chat from './chat.js';
import * as screen from './screen.js';
import * as target from './target.js';
import * as sync from './sync.js';

export { editMessages, registerChangeChat, openWorldScreen, liveTarget, savedTarget };
// The pause menu's entry, while playing (a guest is told only the host can).
export const editMenu = () => (S?.phase === 'play' && !T?.dedicated ? [['Change this world…', () => openWorldScreen(liveTarget())]] : []);
// The main menu's Edit World → World settings…: a world on the phone. done(target) once the screen closes.
export function editSaved(id, done = null) {
  return savedTarget(id).then((t) => (t ? openWorldScreen(t, { onClose: done }) : false)).catch((e) => { console.warn('Cragmoor: world not read for changing', e); return false; });
}
// Its parts, for the tests (game.js _debug.edits).
export const parts = { history, change, chat, screen, target, sync };
