// Cragmoor: the built-in world recipes (recipe.js explains the format, README.md here how to write one).
// Each is a plain JSON object in its own file, so it reads the same as a saved .cragmoor-recipe.json. The
// first seven are the land presets from before recipes (worldgen.js PRESETS: the same land, exactly); the
// rest are theme worlds. Add one: a file here and a line below (its key never changes once shipped).

import def from './default.js';
import empty from './empty.js';
import wild from './wild.js';
import bustling from './bustling.js';
import islands from './islands.js';
import mountains from './mountains.js';
import compact from './compact.js';
import frozen from './frozen.js';
import volcanic from './volcanic.js';
import cozy from './cozy.js';
import lantern from './lantern.js';
import roman from './roman.js';
import norse from './norse.js';
import pirates from './pirates.js';
import dynasty from './dynasty.js';
import egyptian from './egyptian.js';
import aztec from './aztec.js';
import samurai from './samurai.js';
import medieval from './medieval.js';
import ages from './ages.js';
import deep from './deep.js';

export const BUILTIN = [
  { key: 'default', recipe: def }, { key: 'empty', recipe: empty }, { key: 'wild', recipe: wild }, { key: 'bustling', recipe: bustling },
  { key: 'islands', recipe: islands }, { key: 'mountains', recipe: mountains }, { key: 'compact', recipe: compact },
  { key: 'frozen', recipe: frozen }, { key: 'volcanic', recipe: volcanic }, { key: 'cozy', recipe: cozy }, { key: 'lantern', recipe: lantern },
  // the eras' worlds (land 4: eras/)
  { key: 'roman', recipe: roman }, { key: 'norse', recipe: norse }, { key: 'pirates', recipe: pirates }, { key: 'dynasty', recipe: dynasty },
  { key: 'egyptian', recipe: egyptian }, { key: 'aztec', recipe: aztec }, { key: 'samurai', recipe: samurai }, { key: 'medieval', recipe: medieval }, { key: 'ages', recipe: ages },
  // the deep realms' world (land 5: gen/realms.js)
  { key: 'deep', recipe: deep },
];
