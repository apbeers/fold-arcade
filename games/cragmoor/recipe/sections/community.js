// Recipe section 'community': what players build together (games/cragmoor/community/): founding your own town with
// a town charter and how readily villagers move in, towns' shared projects (how often, how big), co-op roles
// and how strong their perks are, and adding things to the world from the chat (off, Creative only, or also
// as builders' commissions in Survival) with how many pieces one plan may have.
// One section of the world recipe (recipe/sections/index.js gathers them; recipe.js builds the whole format
// from them). All of it is read as the game runs ('live'); nothing here touches world generation, so a
// recipe without it makes exactly the same world.

import { num, numberIn, boolOf, isObj } from '../util.js';

export const key = 'community';
export const order = 107;
export const existing = 'live';      // read as the game runs (community/store.js settings())
export const homes = ['charters', 'movers', 'projects', 'projectSize', 'roles', 'perks', 'addWorld', 'addPieces'];
export const ADD_MODES = ['off', 'creative', 'on'];
// (the same as community/store.js DEFAULTS: bots/cragmoor-community.mjs checks)
export const defaults = () => ({ charters: true, movers: 1, projects: 1, projectSize: 1, roles: true, perks: 1, addWorld: 'on', addPieces: 8 });
const NUMS = { movers: [0, 3], projects: [0, 3], projectSize: [0.5, 2], perks: [0, 2], addPieces: [1, 12] };
export const schema = () => ({ type: 'object', additionalProperties: false, description: 'player towns, shared town projects, co-op roles, adding things to the world from the chat', properties: {
  charters: { type: 'boolean', description: 'players may found their own town with a town charter' },
  movers: num(0, 3, 'how readily villagers move into a player\'s town (0 never)'),
  projects: num(0, 3, 'how often towns start shared projects: bridges, lighthouses, halls, statues, harbours (0 never)'),
  projectSize: num(0.5, 2, 'how many materials a project needs (1 as designed)'),
  roles: { type: 'boolean', description: 'co-op roles (Builder, Farmer, Explorer, Guardian, Cook, Merchant)' },
  perks: num(0, 2, 'how strong the roles\' perks are (0 none)'),
  addWorld: { enum: ADD_MODES, description: 'adding things from the chat: off, Creative only, or on (Survival as a builders\' commission)' },
  addPieces: { type: 'integer', minimum: 1, maximum: 12, description: 'most pieces one added plan may have' },
} });
// A small model's prompt: the numbers as plain numbers (the catalog line gives their ranges; repair keeps them in)
export function compact(s) {
  const p = s.properties.community?.properties;
  if (p) for (const k of Object.keys(NUMS)) p[k] = { type: 'number' };
}
export function before(r) {
  if (r.community != null && !isObj(r.community)) r.community = r.community === false || r.community === 'off' ? { charters: false, movers: 0, projects: 0, roles: false, addWorld: 'off' } : {};
}
export function repair(out, ctx) {
  const { sec, notes, D } = ctx;
  const C = sec.community, DC = D.community;
  for (const [k, range] of Object.entries(NUMS)) out.community[k] = numberIn(C[k], DC[k], range, `community.${k}`, notes);
  out.community.addPieces = Math.round(out.community.addPieces);
  out.community.charters = boolOf(C.charters, DC.charters, 'community.charters', notes);
  out.community.roles = boolOf(C.roles, DC.roles, 'community.roles', notes);
  const a = C.addWorld;
  if (a === undefined) out.community.addWorld = DC.addWorld;
  else if (ADD_MODES.includes(String(a).toLowerCase())) out.community.addWorld = String(a).toLowerCase();
  else if (a === true || a === false) { out.community.addWorld = a ? 'on' : 'off'; }
  else { out.community.addWorld = DC.addWorld; notes.push(`community.addWorld "${String(a).slice(0, 20)}" isn't off, creative or on, so it's ${DC.addWorld}`); }
  for (const k of Object.keys(C)) if (!(k in DC)) notes.push(`community.${k} isn't a community setting, so it was left out`);
}
export const catalog = ({ compact }) => [`## community: charters, movers/projects 0-3, projectSize 0.5-2, roles, perks 0-2, addWorld off/creative/on, addPieces 1-12${compact ? '' : ' (true/false: charters, roles)'}${compact ? '' : ' (player towns, town projects, co-op roles, adding builds from the chat)'}`];
export const makerLines = () => ['community: charters, movers 0-3, projects 0-3, roles, addWorld off/creative/on'];
// The world maker's router (maker/route.js): words that mean a request is about this section, besides its own.
export const words = 'charter found founding together project role move neighbour';
