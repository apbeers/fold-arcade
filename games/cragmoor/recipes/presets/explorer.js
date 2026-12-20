// Preset 'explorer': Classic Plus, and far more to find: towns and cities of every era, giant builds, the deep
// realms under the mountains, dungeons, sunken vaults and their guardian, castles, wizards' towers, sky islands,
// the buried city, the Great Library, Emberhold, living wonders (geysers and hot vents) and the Moor Chronicle.
export const key = 'explorer';
export const rank = 3;
export const adds = 'Adds towns of every era, giant builds, realms, dungeons, bosses and the story.';
export default {
  "format": 1,
  "name": "Explorer",
  "about": "Classic Plus, with cities of every era, giant builds, deep realms, dungeons, bosses and the story.",
  "preset": "classic",
  "places": { "structures": 1, "storyPlaces": true, "kinds": {}, "wonders": {} },
  "settlements": { "eras": { "frontier": 1, "medieval": 1, "norse": 1, "roman": 1, "egyptian": 1, "samurai": 1, "aztec": 1, "dynasty": 1, "pirates": 1 }, "towns": 1, "cities": 1 },
  "realms": { "count": 1 },
  "giants": { "amount": 1 },
  "story": "moor"
};
