// A theme world: ash and basalt, lava lakes and salt flats; few villages, and those mostly burned.
export default {
  "format": 1,
  "name": "Volcanic Wastes",
  "about": "Ash, basalt and lava lakes under a red sky; salt flats, geysers, and few villages still standing.",
  "world": { "intro": "The air tastes of sulphur. To the north a mountain is smoking, and the ground underfoot is warm. Find shelter before dark: the wastes are not kind at night." },
  "land": {
    "volcanic": 3, "wonders": 1.6, "underground": 2, "trees": 0.35, "plants": 0.4, "rivers": 0.5, "lakes": 0.4, "ores": 1.4, "mountains": 1.3,
    "biomes": { "badlands": 3, "saltflats": 3, "basalt": 3, "desert": 2, "dunes": 1.5, "savanna": 1, "highlands": 1.5,
      "forest": 0.3, "meadow": 0.3, "birch": 0, "blossom": 0, "jungle": 0, "swamp": 0, "mangrove": 0, "flowers": 0, "tundra": 0, "snowy": 0,
      "icespikes": 0, "glacier": 0, "taiga": 0.3, "reef": 0, "gloamwood": 0.3 }
  },
  "places": {
    "villages": 0.6, "places": 1.2,
    "kinds": { "village:burned": 1, "village:plain": 0.5, "temple": 2, "geode": 2, "spring": 2, "hillfort": 2, "grove": 0, "museum": 0, "lighthouse": 0.5 },
    "wonders": { "geyser": 3, "vent": 3, "sinkhole": 2, "arch": 2, "log": 0, "boulder": 0.3 },
    "names": { "first": ["Ash", "Cinder", "Slag", "Ember", "Soot", "Brim", "Char", "Scorch"], "second": ["fell", "crag", "pit", "reach", "gate", "hollow", "scar", "maw"] },
    "palette": { "wall": "basalt", "post": "obsidian", "floor": "granite", "roof": "stonebrick", "shape": "flat" }
  },
  "creatures": { "monsters": 1.5, "animals": 0.6, "spawns": { "skitter": 2, "spitter": 2, "cow": 0.4, "sheep": 0.3, "hen": 0.5, "goat": 2 } },
  "rules": { "startKit": [["bread", 4], ["torch", 10], ["stone_sword", 1]] },
  "story": "none",
  "weather": { "climate": "dry", "wind": 1.5, "frequency": { "sandstorm": 2, "storm": 1.5, "snow": 0, "blizzard": 0 } },
  "seasons": { "fixed": "summer" },
  "theme": { "fog": "#a0583a", "haze": 0.45 }
};
