// Dungeons (games/cragmoor/dungeons/): each era's kind of dungeon, as plain data (pure: the world worker, the online
// server and the tests read it). Its name, what it is built of (block keys, `eras/common.js` mat), which trap and
// which puzzle it likes, whether its rooms flood, and the boss that waits in its deepest room (mobs/bosses.js).
// An era with no style of its own here gets the Frontier's. Never rename a key: worlds keep dungeons by it.

export const STYLES = {
  frontier: { kindName: 'Collapsed mine', title: 'Mine', boss: 'gravelgut', wall: 'rubble', band: 'oldplanks', floor: 'cobbles', ceil: 'oldplanks', trim: 'pinelog', light: 'lantern', fall: 'gravel', trap: 'fall', puzzle: 'weights', flood: 0.15 },
  medieval: { kindName: 'Crypt', title: 'Crypt', boss: 'hollowabbot', wall: 'stonebrick', band: 'mossrubble', floor: 'flagstone', ceil: 'stonebrick', trim: 'stonebrick', light: 'lantern', fall: 'gravel', trap: 'arrows', puzzle: 'levers', flood: 0.1 },
  norse: { kindName: 'Barrow', title: 'Barrow', boss: 'barrowjarl', wall: 'granite', band: 'pinelog', floor: 'path', ceil: 'pinelog', trim: 'pinelog', light: 'lantern', fall: 'gravel', trap: 'arrows', puzzle: 'braziers', flood: 0.1 },
  roman: { kindName: 'Catacombs', title: 'Catacombs', boss: 'bonelegate', wall: 'brick', band: 'marble', floor: 'marblebrick', ceil: 'brick', trim: 'column', light: 'lantern', fall: 'gravel', trap: 'arrows', puzzle: 'levers', flood: 0.1 },
  egyptian: { kindName: 'Tomb', title: 'Tomb', boss: 'gildedsleeper', wall: 'sandstone', band: 'glyphstone', floor: 'mudbrick', ceil: 'sandstone', trim: 'giltstone', light: 'lantern', fall: 'sand', trap: 'fall', puzzle: 'weights', flood: 0 },
  samurai: { kindName: 'Mountain shrine', title: 'Shrine', boss: 'ashblade', wall: 'stonebrick', band: 'lacquer', floor: 'tatami', ceil: 'pinelog', trim: 'lacquer', light: 'lantern', fall: 'gravel', trap: 'arrows', puzzle: 'braziers', flood: 0.1 },
  aztec: { kindName: 'Temple depths', title: 'Depths', boss: 'jadecoatl', wall: 'relief', band: 'jade', floor: 'flagstone', ceil: 'relief', trim: 'giltstone', light: 'lantern', fall: 'gravel', trap: 'arrows', puzzle: 'levers', flood: 0.25 },
  dynasty: { kindName: 'Underground palace', title: 'Palace', boss: 'kilnheart', wall: 'lacquer', band: 'jadetile', floor: 'flagstone', ceil: 'lacquer', trim: 'column', light: 'lantern', fall: 'gravel', trap: 'arrows', puzzle: 'weights', flood: 0.1 },
  pirates: { kindName: 'Sea cave', title: 'Grotto', boss: 'brineharrow', wall: 'stone', band: 'oldplanks', floor: 'sand', ceil: 'stone', trim: 'pinelog', light: 'lantern', fall: 'gravel', trap: 'arrows', puzzle: 'levers', flood: 0.45 },
};
export const STYLE_KEYS = Object.keys(STYLES);
export const styleOf = (era) => STYLES[era] || STYLES.frontier;
// The bosses by era (mobs/bosses.js keys)
export const BOSS_OF = Object.fromEntries(STYLE_KEYS.map((k) => [k, STYLES[k].boss]));
export const PUZZLES = ['levers', 'braziers', 'weights'];
export const TRAPS = ['arrows', 'fall'];
