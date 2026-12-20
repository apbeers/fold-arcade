// A theme world (land 5): the deep folk's realms. Towns in huge caverns under the mountains, homes cut into
// the cavern walls, forges and mushroom farms, rails up to the light; few villages on the surface above.
export default {
  "format": 1,
  "name": "The Underhalls",
  "about": "Towns of the deep folk in vast lit caverns under the mountains: forges, mines, crystal halls and mushroom farms.",
  "world": { "intro": "Far below the hills, lantern light glows on carved stone and hammers ring all night. Find the way down: the deep folk trade with anyone who brings news of the sun." },
  "land": {
    "mountains": 1.6, "caves": 1.4, "ores": 2, "underground": 2, "trees": 0.8,
    "biomes": { "highlands": 2.5, "taiga": 1.5, "tundra": 1.2, "basalt": 1.2, "badlands": 1, "jungle": 0, "mangrove": 0, "reef": 0, "swamp": 0.4, "blossom": 0.4 }
  },
  "places": {
    "villages": 0.6, "places": 1,
    "kinds": { "mine": 1, "geode": 2, "caverns": 1, "city": 1, "watchpost": 1, "camp": 2, "stones": 1.5, "lighthouse": 0, "wreck": 0, "dock": 0 },
    "wonders": { "sinkhole": 2, "arch": 2, "falls": 1.5 },
    "names": { "first": ["Deep", "Anvil", "Lode", "Glim", "Under", "Cinder", "Gem", "Slate"], "second": ["hold", "delve", "hall", "vault", "hearth", "barrow", "deep", "stair"] },
    "palette": { "wall": "stonebrick", "post": "basalt", "floor": "granite", "roof": "basalt", "shape": "flat" }
  },
  "realms": { "count": 3, "size": 1.6, "depth": 1.2, "kinds": { "forge": 2, "miners": 2, "crystal": 1.5, "mushroom": 1.5, "ruined": 0.7 }, "folk": "deep", "hidden": 0.2 },
  "creatures": { "monsters": 1, "animals": 0.7, "spawns": { "goat": 2, "skitter": 1.5 } },
  "rules": { "startKit": [["bread", 4], ["torch", 16], ["stone_pick", 1]] },
  "story": "none",
  "theme": { "fog": "#8a8f9e", "haze": 0.2 }
};
