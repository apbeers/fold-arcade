// Cragmoor Options rows: Creative's world controls (the host's): the time of day, stopping the day cycle, the weather.
// One file of the Options registry (options/README.md): screens.js lists every file's rows by `order`.
import { clock } from '../screens.js';
import { cycleWeather } from '../weather.js';
import { WEATHER_NAMES } from '../climate.js';

export const order = 600;

export function rows(S) {
  return [
    ...(S.creative && !S.isGuest?.() ? [
      { label: 'Time', value: clock(S.time), change: (d) => { S.time = ((S.time + d / 24) % 1 + 1) % 1; } },
      { label: 'Day cycle', value: S.timeLock ? 'Stopped' : 'Runs', change: () => { S.timeLock = !S.timeLock; } },
      { label: 'Weather', value: WEATHER_NAMES[S.weather?.kind || 'clear'] || 'Clear skies', change: (d) => cycleWeather(d) },
    ] : []),
  ];
}
