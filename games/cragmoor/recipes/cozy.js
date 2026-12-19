// A theme world: lots of villages and people, farms and gardens, no monsters and no story.
export default {
  "format": 1,
  "name": "Cozy Village Life",
  "about": "Busy villages, gardens and farm animals; no monsters, no story, and you keep your things.",
  "world": { "intro": "Market day! The road is full of carts, somebody's goat has got loose again, and the village wants a hand with the harvest. Nothing out here will hurt you: build, farm, trade and make friends." },
  "land": {
    "mountains": 0.7, "ocean": 0.8, "trees": 1.2, "plants": 1.5, "volcanic": 0.3,
    "biomes": { "meadow": 2, "flowers": 2, "blossom": 2, "forest": 1.5, "birch": 1.5, "glacier": 0, "icespikes": 0, "badlands": 0, "basalt": 0, "saltflats": 0, "deepocean": 0.5 }
  },
  "places": {
    "villages": 2.6, "places": 1.2, "structures": 0.4, "storyPlaces": false,
    "kinds": { "village:ruined": 0, "village:burned": 0, "emberhold": 0, "castle": 0.5, "museum": 2, "spring": 2, "dock": 2, "grove": 2, "city": 0.5, "witch": 0.5 },
    "wonders": { "geyser": 0.5, "vent": 0 }
  },
  "creatures": { "hostile": false, "animals": 1.6, "spawns": { "cow": 2, "sheep": 2, "hen": 2, "pig": 1.5, "cat": 1.5, "dog": 1.5, "hopper": 1.5, "tusker": 0.5 } },
  "rules": { "dayLength": 1.5, "keepInventory": true, "goalHints": true, "fireSpread": false, "startKit": [["bread", 4], ["seeds", 8], ["hoe", 1], ["ashplanks", 16], ["torch", 8]] },
  "story": "none",
  "weather": { "climate": "calm", "wind": 0.5, "frequency": { "clear": 1.5, "storm": 0.3, "hail": 0, "blizzard": 0 } },
  "seasons": { "start": "spring", "winterCrops": 0.6 },
  "theme": { "fog": "#f2dcb4", "haze": 0.12 }
};
