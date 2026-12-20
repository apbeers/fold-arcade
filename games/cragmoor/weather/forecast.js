// Cragmoor weather: reading the weather to come.
//   - The Barometer (item): held, it shows the air's pressure and which way it's going (falling fast: a storm
//     is near); X on it says what it means.
//   - The Weather Vane (block): X on one says where the wind comes from and how hard it blows.
//   - The Sky Almanac (item): X on it lists tonight's and the next nights' sky (meteors, a harvest moon, a red
//     moon), the day's eclipse, and when the season turns.
//   - Sky signs: a red sunset when fair weather is coming, a washed-out one before a storm (weatherView sign).
// Everything reads weather.js forecast() and weather/events.js, which villagers can use too.

import { S, toast } from '../state.js';
import { forecast, frontNow, windNow, seasonNow, wetness } from '../weather.js';
import { eventsOf } from './events.js';
import { seasonsOf } from '../climate.js';
import { I } from '../defs.js';

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
// Where the wind comes from, in words (north is -z, east +x).
export function windFrom() {
  const [wx, wz, ws] = windNow();
  const b = Math.atan2(-wx, wz);                                  // bearing of the way it comes from
  const i = ((Math.round(b / (Math.PI / 4)) % 8) + 8) % 8;
  const how = ws < 0.15 ? 'barely a breath' : ws < 0.4 ? 'a light breeze' : ws < 0.65 ? 'a strong wind' : ws < 0.85 ? 'a gale' : 'a storm wind';
  return { from: POINTS[i], how, speed: ws };
}

const BAD = new Set(['rain', 'storm', 'hail', 'sleet', 'snow', 'blizzard', 'sandstorm']);
// The barometer: pressure (hPa) and its trend, from the weather here and what's on its way.
export function pressure() {
  const f = forecast(), fr = frontNow(), w = wetness();
  const coming = f.next || f.coming;
  const bad = coming && BAD.has(coming.kind), soon = coming ? Math.max(0, 1 - coming.in / 600) : 0;
  const hpa = Math.round(1022 - w * 26 - (bad ? soon * 18 : 0) + (!bad && coming ? soon * 6 : 0) - (fr ? fr.prog * 8 : 0));
  const trend = bad && soon > 0.6 ? 'falling fast' : bad ? 'falling' : coming && !bad ? 'rising' : 'steady';
  const says = bad && soon > 0.6 ? `${coming.name.toLowerCase()} within ${Math.max(1, Math.round(coming.in / 60))} min`
    : bad ? `${coming.name.toLowerCase()} on the way` : coming ? 'fair weather coming' : w > 0.3 ? 'set to stay wet' : 'settled';
  return { hpa, trend, says, coming };
}
// The sky's hint at sunset: 1 fair weather coming (a red sky), -1 bad (washed out), 0 nothing to tell.
export function skySign() {
  const c = forecast(); const n = c.next || c.coming;
  if (!n) return wetness() < 0.2 ? 0.6 : 0;
  return BAD.has(n.kind) ? -1 : 1;
}

export function readVane() {
  const v = windFrom();
  toast(v.speed < 0.15 ? 'The vane hangs still: barely a breath of wind' : `The wind is from the ${v.from}: ${v.how}`, '#e8eef8');
  S.stats.forecasts = (S.stats.forecasts || 0) + 1;
  return true;
}
export function almanacLines() {
  const day = S.day || 0, lines = [];
  const name = { meteors: 'a meteor shower', harvest: 'a harvest moon', red: 'a red moon' };
  for (let d = 0; d < 4; d++) {
    const e = eventsOf(day + d);
    if (e.night) lines.push(`${d === 0 ? 'Tonight' : d === 1 ? 'Tomorrow night' : `In ${d} nights`}: ${name[e.night]}`);
    if (e.day) lines.push(`${d === 0 ? 'Today' : `In ${d} days`}: an eclipse at midday`);
  }
  const s = seasonNow(), cfg = seasonsOf(S.recipe);
  if (s && !s.fixed) lines.push(`${s.name}: ${Math.max(1, Math.ceil((1 - s.t) * (cfg.length || 7)))} days until it turns`);
  return lines.length ? lines : ['Nothing in the sky these next nights'];
}
export function useInstrument(kind) {
  if (kind === 'barometer') {
    const p = pressure();
    toast(`${p.hpa} hPa, ${p.trend}: ${p.says}`, p.trend.startsWith('falling') ? '#ffd08a' : '#e8eef8');
  } else if (kind === 'almanac') {
    const l = almanacLines();
    toast(l.slice(0, 2).join(' · '), '#ffe8a0');
  } else return false;
  S.stats.forecasts = (S.stats.forecasts || 0) + 1;
  return true;
}
// The barometer held: its reading under the hotbar's top line (game pixels).
export function drawInstruments(ctx, text) {
  const P = S?.player, held = P?.inv?.[P.hand]?.id;
  if (held !== I.barometer || !text) return;
  const p = pressure();
  text(ctx, `${p.hpa} hPa · ${p.trend}`, 160, 177, { size: 7, align: 'center', color: p.trend.startsWith('falling') ? '#ffd08a' : '#e8eef8' });
}
