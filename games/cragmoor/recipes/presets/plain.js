// Preset 'plain': what a new world starts as. Close to a regular game of block survival, and restful: land,
// caves and ores, day and night, monsters at night, farming, animals, simple villages to trade with, plain
// weather (rain, snow and storms), fishing and the core crafting. Every extra system is switched off here (no
// story, no eras or cities, no giant builds, no deep realms, no dungeons or bosses, villagers who don't plan
// their days or build, no villager talk and no on-phone model, no community, no roads or waystones, no
// cooking buffs or skills, no sky events, weather that doesn't hurt you), so those systems don't run at all.
// The presets after it (rank) turn them back on.
export const key = 'plain';
export const rank = 1;
export const adds = 'A regular game: build, farm, trade and survive the night. Calm, with nothing extra.';
export default {
  "format": 1,
  "name": "Plain",
  "about": "A regular game of building, farming and surviving the night. Calm, with nothing extra.",
  "places": {
    "structures": 0, "storyPlaces": false,
    "kinds": { "castle": 0, "emberhold": 0, "city": 0, "greatlib": 0, "museum": 0, "wizard": 0, "skyisle": 0 },
    "wonders": { "geyser": 0, "vent": 0 }
  },
  "realms": { "count": 0 },
  "rules": { "goalHints": false, "pets": { "digging": false, "digMinutes": 6 } },
  "story": "none",
  "weather": { "frequency": { "hail": 0, "sandstorm": 0 } },
  "skies": { "systems": 0, "fronts": false, "weatherMatters": false, "life": false, "water": false, "sea": false, "events": 0, "redMoon": false, "winter": false, "microclimates": false, "seasonal": false },
  "seasons": { "on": false },
  "talk": { "chattiness": 0, "gossip": 0, "hints": 0, "voices": false, "model": false },
  "pastimes": { "fastTravel": false, "roads": false, "boards": false, "bounties": 0, "fruit": 0, "buffs": false, "skills": false },
  "towns": { "life": 0, "repair": 0, "growth": 0, "decline": 0, "settlers": 0, "commissions": false, "traders": 0, "bandits": 0, "economy": 0, "festivals": false },
  "community": { "charters": false, "movers": 0, "projects": 0, "roles": false, "addWorld": "off" }
};
