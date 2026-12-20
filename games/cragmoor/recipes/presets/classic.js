// Preset 'classic': Plain, and the gentle extras: cooking dishes that do you good, fruit trees and orchards,
// waystones and roads to travel by, towns' rumour boards and their bounties, the museum to fill from the
// collection book, pets that dig things up, seasons, and richer weather and skies (fronts you see coming,
// storms crossing the map, sky events, weather that matters, rain on crops, snowball fights, frozen lakes).
export const key = 'classic';
export const rank = 2;
export const adds = 'Adds cooking, orchards, waystones, rumour boards, the museum, pets and seasons.';
export default {
  "format": 1,
  "name": "Classic Plus",
  "about": "Plain, with cooking, orchards, waystones, rumour boards, the museum, pets, seasons and richer weather.",
  "preset": "plain",
  "places": { "kinds": { "castle": 0, "emberhold": 0, "city": 0, "greatlib": 0, "wizard": 0, "skyisle": 0 } },
  "rules": { "pets": { "digging": true, "digMinutes": 6 } },
  "weather": { "frequency": {} },
  "skies": { "systems": 1, "fronts": true, "weatherMatters": true, "life": true, "water": true, "sea": true, "events": 1, "redMoon": true, "winter": true, "microclimates": true, "seasonal": true },
  "seasons": { "on": true },
  "pastimes": { "fastTravel": true, "roads": true, "boards": true, "bounties": 1, "fruit": 1, "buffs": true }
};
