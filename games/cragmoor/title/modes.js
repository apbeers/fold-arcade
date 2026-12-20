// Game modes (Survival, Peaceful, Creative): each player's own (S.pmode, saved with the player), whether a guest
// may play Creative (the world's guestCreative), setting a mode and clearing monsters when everyone is Peaceful.

import { everyonePeaceful, MOBS } from '../mobs.js';
import { saved } from '../saved.js';
import { S, T, kk, toast } from '../state.js';

// Your mode: Survival, Peaceful (no monsters or hunger) or Creative. It's each player's own: S.creative
// and S.peaceful are this phone's player's (in your own world, also the world's, as saved with it).
// Playing together each player keeps theirs (sent with where they are, together.js), and the host's
// creatures treat each by theirs (mobs.js playerMode, player.js harmPlayer). Creative in someone
// else's world only if its owner allows it (S.guestCreative, Edit World → Creative for guests).
export const MODES = ['survival', 'peaceful', 'creative'];
export const MODE_NAMES = { survival: 'Survival', peaceful: 'Peaceful', creative: 'Creative' };
export const MODE_HELP = { survival: 'Health, hunger and monsters at night', peaceful: 'Build and explore: no monsters, no hunger', creative: 'Any item, flying, no harm, set the time' };
export function modeOf() { return S.creative ? 'creative' : S.peaceful ? 'peaceful' : 'survival'; }
export const modeFrom = (d) => (d?.creative ? 'creative' : d?.peaceful ? 'peaceful' : 'survival');
// Saved with the player (saved.js scope 'player'), so it goes with them into shared worlds: always
// written as the mode they play (out); older saves take the world's mode, as they played it.
saved('pmode', { fresh: () => 'survival', clean: (v, save) => (MODES.includes(v) ? v : modeFrom(save)), out: () => modeOf(), scope: 'player' });
// The world's owner lets guests play Creative here (off for new worlds; worlds from before it
// existed allow it if they were Creative, as everyone there was then).
saved('guestCreative', { fresh: () => false, clean: (v, save) => (typeof v === 'boolean' ? v : !!save?.creative) });
// Creative is allowed for you here: your own world, or the host allows it.
export const creativeAllowed = () => !T?.guest || !!T.rules?.guestCreative;
// Set your mode. A guest asking for Creative the host doesn't allow is refused (false).
export function setMode(mode) {
  if (!MODES.includes(mode)) return false;
  if (mode === 'creative' && !creativeAllowed()) { toast('The host hasn’t allowed Creative here', '#ffd08a'); return false; }
  S.creative = mode === 'creative'; S.peaceful = mode === 'peaceful';
  if (!S.creative) { S.player.flying = false; if (!T?.guest) S.timeLock = false; }
  if (S.peaceful && !T?.guest && everyonePeaceful(S, T?.dedicated)) clearMonsters();
  if (S.phase === 'play' && !T?.dedicated) kk?.store?.set('lastMode', mode);   // a world you join next starts in it
  return true;
}
// (a dungeon's boss stays: it leaves Peaceful players alone unless they strike it, dungeons/boss.js)
export function clearMonsters() { S.mobs = S.mobs.filter((m) => !MOBS[m.type].hostile || MOBS[m.type].gentle); S.spits = []; }
