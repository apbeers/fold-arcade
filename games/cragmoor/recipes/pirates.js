// A theme world: islands, port towns, forts, ships at anchor and wrecks; the crews are hostile.
export default {
  "format": 1,
  "name": "Pirate Isles",
  "about": "Warm islands, harbour towns with taverns and forts, galleons at anchor to board, wrecks and buried treasure; the crews are hostile.",
  "world": {
    "intro": "The galleon in the bay flies a dark flag, and the tavern's full of sailors who swear the treasure's buried on the next island over. Mind the cannons on the headland."
  },
  "land": {
    "ocean": 1.9,
    "size": 0.8,
    "mountains": 0.6,
    "biomes": {
      "reef": 2,
      "jungle": 1.5,
      "mangrove": 1.5,
      "shore": 2,
      "glacier": 0,
      "icespikes": 0,
      "tundra": 0
    }
  },
  "places": {
    "kinds": {
      "wreck": 2,
      "treasure": 2,
      "dock": 2,
      "lighthouse": 2
    }
  },
  "settlements": {
    "eras": {
      "pirates": 1
    },
    "towns": 1.5,
    "cities": 0.5,
    "ports": 2,
    "walls": 0.5,
    "crews": "hostile"
  },
  "story": "moor",
  "weather": {
    "climate": "wet",
    "wind": 1.6
  },
  "theme": {
    "fog": "#bfe3ea",
    "haze": 0.12
  }
};
