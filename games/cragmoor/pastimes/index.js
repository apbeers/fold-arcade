// Pastimes (the feature's front door: game.js imports it). Travel and waystones (travel.js, towns.js), the
// towns' noticeboards and their bounties (boards.js), cooking (kitchen.js) and fruit trees (orchard.js), and
// skills (skills.js); each registers itself (its saved data, systems, screens, hooks, talk facts and
// achievements) when loaded. Here: the pause menu's items, the HUD's line, and the bots' handle.
//
//   pastimesMenu()      the pause menu's items: Skills, Travel
//   drawPastimes(ctx)   on the HUD: the way you're following (travel.js)
//   debug               everything the bots poke (_debug.pastimes)

import { S } from '../state.js';
import * as travel from './travel.js';
import * as towns from './towns.js';
import * as boards from './boards.js';
import * as kitchen from './kitchen.js';
import * as orchard from './orchard.js';
import * as skills from './skills.js';
import * as sync from './sync.js';
import { panelLayout } from './panel.js';
import { pastimesOf, DEFAULT_PASTIMES } from './settings.js';
import { PERK } from './hooks.js';

export function pastimesMenu() {
  if (S?.phase !== 'play') return [];
  return [...skills.skillsMenu(), ...(pastimesOf(S.recipe).fastTravel && S.attuned?.length ? [['Travel', () => travel.openTravel()]] : [])];
}
export function drawPastimes(ctx) { travel.drawWay(ctx); }
export const debug = {
  travel: travel.travelDebug, towns: towns.townsDebug, boards: boards.boardsDebug, kitchen: kitchen.kitchenDebug,
  orchard: orchard.orchardDebug, skills: skills.skillsDebug, sync, panelLayout, pastimesOf, DEFAULT_PASTIMES, PERK,
  openTravel: travel.openTravel, openBoard: boards.openBoard, openKitchen: kitchen.openKitchen, openSkills: skills.openSkills,
};
