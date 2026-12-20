// The game's own systems, in the order they run each frame (sched.js runs and times them): first the
// 'frame' systems every phone runs (you burning, fishing, arrows, the weather's and seasons' looks, places,
// the story, your collection), then the host's world step (creatures, villagers, fire, weather, crops…),
// once per fast-forward step. Budgets are ms a frame on a mid phone; `defer` systems may wait a frame when
// the frame is spent. A new feature registers its own system from its file with `system()` (an order
// between two of these), not here, and adds its numbers to bots/cragmoor-perf.mjs.

import { system } from './sched.js';
import { S, world, T } from './state.js';
import { harmPlayer, updateSurvival } from './player.js';
import { updateFishing } from './fishing.js';
import { updateArrows } from './combat.js';
import { tickWeather, updateWeatherFx, wetness } from './weather.js';
import { tickSeasons, updateSeasonFx, cropSeason } from './seasons.js';
import { tickFire, updateFireFx, updateBurning } from './fire.js';
import { tickPlaces } from './places.js';
import { tickStory } from './story.js';
import { tickSiege, guestBolts } from './siege.js';
import { tickBook } from './book.js';
import { tickBugs } from './bugs.js';
import { tickTraveller, tickRating } from './daily.js';
import { tickBrews } from './brews.js';
import { tickGeysers } from './geysers.js';
import { MOBS, updateMobs, trySpawn, everyonePeaceful } from './mobs.js';
import { rideTick, mobHooks, updateSpits } from './creatures.js';
import { updateEggs, updateLoose, tickGrowers, tickSoil } from './farm.js';
import { tickWool } from './wool.js';
import { tickVaults } from './vault.js';
import * as pets from './pets.js';
import { tickAftermath } from './aftermath.js';
import { tickSwitches } from './switches.js';
import { tickBees } from './bees.js';
import { tickVillagers } from './villagers.js';
import { tickMuseums } from './museum.js';
import { tickShore } from './beach.js';
import { noteVaults } from './mapview.js';
import { clearMonsters } from './title.js';

const fastBy = () => (T?.guest ? 1 : S.fast || 1);
const player = () => !T.dedicated;

// ---------------------------------------------------------------- every phone, once a frame
system('survival', { phase: 'frame', order: 100, budget: 0.2, when: player, tick: (dt, k) => updateSurvival(dt, k) });
system('burning', { phase: 'frame', order: 110, budget: 0.1, when: player, tick: (dt, k) => updateBurning(dt, k, harmPlayer) });   // alight from fire or lava
system('fishing', { phase: 'frame', order: 120, budget: 0.1, when: player, tick: (dt, k) => { for (let i = fastBy(); i > 0; i--) updateFishing(dt, k); } });
system('arrows', { phase: 'frame', order: 200, budget: 0.3, tick: (dt, k) => updateArrows(dt, k) });
system('weatherFx', { phase: 'frame', order: 210, budget: 0.5, tick: (dt, k) => updateWeatherFx(dt, k, (dmg, src) => harmPlayer(S.player, dmg, src, k)) });   // hail stings through harmPlayer
system('seasonFx', { phase: 'frame', order: 220, budget: 0.2, tick: (dt, k) => updateSeasonFx(dt, k) });   // the season's look, its toast, falling leaves
system('fireFx', { phase: 'frame', order: 230, budget: 0.3, tick: (dt, k) => updateFireFx(dt, k) });     // smoke and the crackle of fires near you
system('places', { phase: 'frame', order: 300, budget: 0.3, tick: (dt) => tickPlaces(dt) });
system('story', { phase: 'frame', order: 310, budget: 0.5, tick: (dt) => tickStory(dt) });
system('guestBolts', { phase: 'frame', order: 320, budget: 0.1, tick: (dt) => guestBolts(dt) });          // a guest's view of the siege's arrows
system('book', { phase: 'frame', order: 400, budget: 0.1, when: player, tick: (dt) => tickBook(dt) });
system('bugs', { phase: 'frame', order: 410, budget: 0.3, when: player, tick: (dt) => tickBugs(dt) });
system('rating', { phase: 'frame', order: 420, budget: 0.1, when: player, tick: (dt) => tickRating(dt) });
system('brews', { phase: 'frame', order: 430, budget: 0.1, when: player, tick: (dt, k) => tickBrews(dt, k) });
let planT = 0;
system('planAhead', { phase: 'frame', order: 450, budget: 0.1, tick: (dt) => { if ((planT -= dt) <= 0) { planT = 0.5; world.planAhead(S.player.x, S.player.z); } } });   // realms planned in a worker before they're needed
system('sim', { phase: 'frame', order: 460, budget: 0.1, tick: (dt, k) => world?.sim?.frame(k?.perf, dt) });   // the simulation worker: this frame's changes to it, its load to k.perf
system('geysers', { phase: 'frame', order: 440, budget: 0.2, when: player, tick: (dt, k) => tickGeysers(dt, k) });

// ---------------------------------------------------------------- the host's world, once per fast-forward step
let spawnT = 0;
system('mobs', { order: 100, budget: 2, tick: (dt, k) => updateMobs(S, world, dt, mobHooks(k)) });
system('spits', { order: 110, budget: 0.1, tick: (dt, k) => updateSpits(dt, k) });
system('eggs', { order: 120, budget: 0.1, tick: (dt) => updateEggs(dt) });
system('loose', { order: 130, budget: 0.3, tick: (dt, k) => updateLoose(dt, k) });
system('wool', { order: 140, budget: 0.1, defer: true, tick: (dt) => tickWool(dt) });
system('weather', { order: 200, budget: 0.3, tick: (dt) => tickWeather(dt) });
system('seasons', { order: 210, budget: 0.5, tick: (dt) => tickSeasons(dt) });               // snow settling and melting, ponds freezing and thawing
system('fire', { order: 220, budget: 1, tick: (dt, k) => tickFire(dt, mobHooks(k)) });       // fire burning and spreading, creatures alight
system('vaults', { order: 300, budget: 0.2, tick: (dt) => tickVaults(dt) });
system('siege', { order: 310, budget: 1, tick: (dt, k) => tickSiege(dt, k, mobHooks(k)) });  // Emberhold's garrison and the siege
system('pets', { order: 320, budget: 0.2, defer: true, tick: (dt) => pets.tickPets(dt) });   // pets digging up treasures
system('aftermath', { order: 330, budget: 0.1, defer: true, tick: (dt) => tickAftermath(dt) });   // what the story's ending changed
system('switches', { order: 340, budget: 0.2, tick: (dt, k) => tickSwitches(dt, k) });
system('bees', { order: 350, budget: 0.3, tick: (dt) => tickBees(dt) });
system('villagers', { order: 400, budget: 2, tick: (dt) => tickVillagers(dt) });
system('museums', { order: 410, budget: 0.1, defer: true, tick: (dt) => tickMuseums(dt) });
system('traveller', { order: 420, budget: 0.1, defer: true, tick: (dt) => tickTraveller(dt) });
system('shore', { order: 430, budget: 0.2, defer: true, tick: (dt) => tickShore(dt) });     // shells, bottles and dig spots each morning
system('mapVaults', { order: 440, budget: 0.1, defer: true, tick: (dt) => noteVaults(dt) });
system('growers', { order: 500, budget: 0.5, defer: true, tick: (dt) => tickGrowers(dt * (1 + wetness() * 0.6) * cropSeason()) });   // rain helps the crops, and summer most
system('soil', { order: 510, budget: 0.3, defer: true, tick: (dt) => tickSoil(dt) });       // grass creeping back over bare dirt
system('spawning', { order: 600, budget: 0.5, tick: (dt) => {
  if (S.mobs.some((m) => MOBS[m.type].hostile && !MOBS[m.type].gentle) && everyonePeaceful(S, T.dedicated)) clearMonsters();   // every player Peaceful: no monsters
  spawnT -= dt;
  if (spawnT <= 0) { spawnT = 1; const at = T.spawnAround(); if (at) trySpawn(S, world, at); }   // monsters only near Survival players
} });
system('riding', { order: 700, budget: 0.1, when: () => S.player.riding, tick: (dt, k) => rideTick(0, k) });   // stay on your mount between the extra steps
