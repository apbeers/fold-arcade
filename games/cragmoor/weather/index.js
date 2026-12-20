// Cragmoor weather's parts (weather/AGENTS.md): importing this registers each part's system with the scheduler;
// game.js imports it once (and gives it to the bots as _debug.wx).
export * as sky from './sky.js';
export * as clouds from './clouds.js';
export * as sounds from './sounds.js';
export * as body from './body.js';
export * as ground from './ground.js';
export { skyNow, frontNow, forecast, weatherNow, exposure, systemsNear, worldSeconds, LEAD, heatwave, windHere } from '../weather.js';
export * as life from './life.js';
export * as events from './events.js';
export * as winter from './winter.js';
export * as forecasting from './forecast.js';
import { drawBody } from './body.js';
import { drawInstruments } from './forecast.js';
// The weather's part of the 2D screen (game.js draw): frost round the edges, the barometer's reading.
export function drawWeather(ctx, text) { drawBody(ctx); drawInstruments(ctx, text); }

// The rules other files ask, handed to them here (so they load without the weather's files).
import { setWeatherRules } from './hooks.js';
import { rainWatered, growRate, shelterGoal, stormKeepsIn, bugWeather } from './life.js';
import { snowballHit, groundFeel, buildSnowman } from './winter.js';
import { useInstrument, readVane } from './forecast.js';
import { strikeAt, skyFx } from './events.js';
setWeatherRules({ rainWatered, growRate, shelterGoal, stormKeepsIn, bugWeather, snowballHit, groundFeel, buildSnowman, useInstrument, readVane, strikeAt, skyFx });
