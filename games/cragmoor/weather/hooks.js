// Cragmoor weather: the rules other files ask of the weather (farm.js, player.js, actions.js, fire.js, bugs.js,
// creatures.js), as one object with harmless stand-ins. weather/index.js fills it with the real ones, so those
// files load without the weather's (no import cycles) and the bots and the world worker can load them alone.
const sameFeel = { speed: 1, accel: 1 };
export const WX = {
  rainWatered: () => false,                 // weather/life.js: tilled soil wet from the rain
  growRate: () => 1,                        // weather/life.js: a crop's next stage sooner (rain, a harvest moon)
  shelterGoal: () => null,                  // weather/life.js: an animal heading under the trees
  stormKeepsIn: () => false,                // weather/life.js: villagers home through a storm
  bugWeather: () => 1,                      // weather/life.js: how likely a bug is out in this weather
  snowballHit: () => {},                    // weather/winter.js: a snowball lands
  groundFeel: () => sameFeel,               // weather/winter.js: skating, sledding
  buildSnowman: () => false,                // weather/winter.js
  useInstrument: () => false,               // weather/forecast.js: a barometer, the almanac
  readVane: () => false,                    // weather/forecast.js: a weather vane
  strikeAt: (x, top, z) => ({ x, y: top + 1, z, rod: false }),   // weather/events.js: lightning on the ground
  skyFx: () => null,                        // weather/events.js: the sky's events for the renderer (weatherView sky)
};
export const setWeatherRules = (o) => { Object.assign(WX, o); };
