// Recipe section 'theme': the colour of the air and how thick it is.
// One section of the world recipe (recipe/sections/index.js gathers them; recipe.js builds the whole format
// from them): its defaults, schema, repair, catalog lines, the world maker's line, the land settings it
// makes, and `existing`: what changing it means for a world already made (recipe/sections/_example.js).

import { num, numberIn, colour } from '../util.js';
import { NUM_RANGE } from '../parts.js';

export const key = 'theme';
export const order = 110;
export const orders = { maker: 85, makerSchema: 85 };
export const existing = 'live';
export const homes = ['fog', 'haze'];
export const defaults = () => ({ fog: '', haze: 0 });
export const schema = () => ({ type: 'object', additionalProperties: false, properties: { fog: { type: 'string', pattern: '^(#[0-9a-fA-F]{6})?$', description: 'the colour of the air, #rrggbb (empty: as the land has it)' }, haze: num(0, 1, 'how thick that air is') } });
export function repair(out, ctx) {
  const { sec, notes } = ctx;
  const Th = sec.theme;
  if (Th.fog) { out.theme.fog = colour(Th.fog); if (!out.theme.fog) notes.push('theme.fog is a colour like #a0b0c0: left as the land has it'); }
  out.theme.haze = numberIn(Th.haze, 0, NUM_RANGE.haze, 'theme.haze', notes);
  if (out.theme.fog && !out.theme.haze) out.theme.haze = 0.35;
  for (const k of Object.keys(Th)) if (!['fog', 'haze'].includes(k)) notes.push(`theme.${k} isn't a theme setting, so it was left out`);
}
export const catalog = () => ['## theme: fog #rrggbb, haze 0-1'];
export const makerLines = () => ['theme: fog #rrggbb (the colour of the air), haze 0-1'];
export const makerRequired = true;
export function makerSchema(p) { p.theme.required = ['fog', 'haze']; }
