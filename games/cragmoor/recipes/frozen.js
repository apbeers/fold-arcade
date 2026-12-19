// A theme world: cold islands in a grey sea, fishing villages, ice caves and geysers steaming in the snow.
export default {
  "format": 1,
  "name": "Frozen Isles",
  "about": "Cold islands in a grey sea: snowy villages, ice caves, shrines and geysers steaming in the snow.",
  "world": { "intro": "The ferry left you on the jetty and turned for home before the ice could close. Snow on every roof, smoke from every chimney, and somewhere out on the islands, steam rising from the ground." },
  "land": {
    "ocean": 1.7, "size": 0.8, "mountains": 1.3, "volcanic": 0.8,
    "biomes": { "tundra": 3, "snowy": 3, "icespikes": 3, "glacier": 2, "taiga": 2, "stonyshore": 2, "highlands": 1.5,
      "meadow": 0.3, "forest": 0.3, "desert": 0, "dunes": 0, "jungle": 0, "savanna": 0, "badlands": 0, "swamp": 0, "mangrove": 0,
      "reef": 0, "blossom": 0, "flowers": 0, "saltflats": 0 }
  },
  "places": {
    "kinds": { "icecave": 2, "shrine": 2, "lighthouse": 2, "dock": 2, "wreck": 2, "spring": 2, "temple": 0, "witch": 0, "village:fishing": 1 },
    "wonders": { "geyser": 3, "vent": 2, "boulder": 2, "log": 0.3 },
    "names": { "first": ["Frost", "Rime", "Hoar", "Sleet", "Gull", "Seal", "Skerry", "Grey"], "second": ["holm", "ness", "vik", "wick", "sound", "voe", "by", "stack"] },
    "palette": { "wall": "pineplanks", "post": "pinelog", "floor": "pineplanks", "roof": "darkplanks" }
  },
  "creatures": { "spawns": { "fox": 2, "goat": 2, "turtle": 0, "parrot": 0, "frog": 0, "pig": 0.4, "horse": 0.5 } },
  "rules": { "startKit": [["bread", 3], ["torch", 6], ["rod", 1]] },
  "story": "moor",
  "weather": { "climate": "cold", "wind": 2, "frequency": { "snow": 2, "blizzard": 2, "fog": 1.5, "sandstorm": 0 } },
  "seasons": { "start": "winter" },
  "theme": { "fog": "#dde8f2", "haze": 0.3 }
};
