// Pastimes: the hooks other files call (player.js, actions.js, fishing.js, mobs.js, mapview.js, brews.js), as
// one object with harmless stand-ins that pastimes/index.js fills, so those files load without the pastimes'
// own (pure: no imports). Skills' perks, roads' speed, and the blocks the pastimes handle when used or placed.
//
//   PERK.mine()          how long breaking a block takes, as a factor (mining skill: a little quicker)
//   PERK.hit()           extra damage a blow does (combat skill)
//   PERK.tame()          a better chance an animal takes to you when fed (taming skill)
//   PERK.bite()          how long a fish takes to bite, as a factor (fishing skill)
//   PERK.harvest()       extra crops picked from a ripe one (farming skill)
//   PERK.keep()          true: a block placed isn't used up (building skill, now and then)
//   PERK.walk(P)         walking speed factor (roads, exploring skill)
//   PERK.ride(m)         a ridden horse's speed factor (roads)
//   USE                  [(t, k) -> true when handled]: tapping a block (actions.js interact, first)
//   PLACED               [(x, y, z, id, meta, item)]: after a block was placed by the player (actions.js place)
//   EAT                  [(id)]: after the player ate something (actions.js eat: a dish's buff, pastimes/kitchen.js)

export const PERK = {
  mine: () => 1,
  hit: () => 0,
  tame: () => 0,
  bite: () => 1,
  harvest: () => 0,
  keep: () => false,
  walk: () => 1,
  ride: () => 1,
};
export const USE = [];
export const PLACED = [];
export const EAT = [];
