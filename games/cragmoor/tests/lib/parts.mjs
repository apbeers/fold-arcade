// Cragmoor's tests take long: which of them each of its files needs, besides those named after the file (farm.js: farm.mjs)
// or importing it. Names are from games/cragmoor/tests/, with *; those in slow/ run on GitHub after a push, here with
// --slow. A file not listed, or a new one, runs all of them. tools/tests/map.mjs reads this.

const LOOKS = ['looks.mjs', 'slow/looks*', 'slow/fog.cjs'];
const JOINED = ['coop.mjs', 'permode.mjs', 'together.mjs'];
const SHARED = ['online.mjs', 'slow/leave-rejoin*', ...JOINED, 'slow/together.cjs', 'slow/together-seen.cjs', 'scan-join.cjs', 'earlier-days.cjs', 'slow/share-world*'];
const SCREENS = ['play.mjs', 'modes.mjs', 'lists.mjs', 'play.cjs', 'menus.cjs'];
export const PARTS = {
  'actions.js': ['play.mjs', 'farm.mjs', 'switches.mjs', 'moves.mjs', 'animals.mjs', ...JOINED, 'play.cjs'],
  'ambient.js': ['play.mjs', 'weather.mjs'],
  'atmos.js': LOOKS,
  'combat.js': ['play.mjs', ...JOINED],
  'creatures.js': ['animals.mjs', 'sheep.mjs', 'combat.mjs', 'moves.mjs', 'play.mjs', ...JOINED],
  'desktop.js': ['drop.mjs', 'here.cjs', 'play.mjs', 'play.cjs', 'slow/share-world-computer.cjs'],
  'farm.js': ['drop.mjs', 'grass.mjs', 'animals.mjs', 'play.mjs', ...JOINED],
  'fireflies.js': LOOKS,
  'fishing.js': ['play.mjs', ...JOINED],
  'formats.js': ['world-promise.mjs', 'saves.mjs', 'moves.mjs', 'writes.mjs', 'migrate*', 'migrate.cjs', 'worlds.cjs'],
  'goals.js': SCREENS,
  'guide.js': ['goals.mjs', ...SCREENS],
  'lamps.js': ['mesh.mjs', ...LOOKS],
  'looks.js': ['quality.mjs', ...LOOKS, 'slow/perf.cjs'],
  'mapview.js': SCREENS,
  'mesh.js': ['light.mjs', 'play.mjs', ...LOOKS, 'play.cjs'],
  'mobs.js': ['light.mjs', 'fishing.mjs', 'slow/perf.cjs', ...JOINED],
  'post.js': [...LOOKS, 'play.cjs', 'slow/perf.cjs'],
  'quality.js': [...LOOKS, 'play.cjs', 'slow/perf.cjs'],
  'signals.js': ['here*', 'slow/together-seen.cjs'],
  'render.js': ['here.cjs', ...LOOKS, 'quality.mjs', 'play.cjs', 'menus.cjs', 'slow/perf.cjs', 'slow/together-seen.cjs', 'slow/share-world.cjs'],
  'screens.js': [...SCREENS, 'drop.mjs', 'coop.mjs', 'goals.mjs', 'map.mjs', 'permode.mjs', 'worlds.cjs'],
  'sounds.js': ['play.mjs', 'steps.mjs'],
  'structures.js': ['world.mjs', 'mesh.mjs', 'combat.mjs'],
  'switches.js': ['play.mjs', ...JOINED],
  'textures.js': ['play.cjs'],
  'thumb.png': [],
  'title.js': [...SCREENS, 'slow/together.cjs', 'slow/leave-rejoin*', 'look.cjs', 'layout-folds.cjs', 'scan-join.cjs', 'leaving.cjs', 'worlds.cjs', 'slow/share-world*'],
  'together.js': SHARED,
  'visibility.js': ['perf.mjs', 'slow/perf.cjs'],
  'settle.js': ['weather.mjs', 'steps.mjs', 'mesh.mjs', 'slow/perf.cjs', ...LOOKS],
  'weather.js': ['play.mjs', ...LOOKS],
  'wool.js': ['sheep.mjs', 'animals.mjs'],
  'worker.js': ['mesh.mjs', 'play.cjs'],
  'worlds.js': ['world-promise.mjs', 'lists.mjs', 'light.mjs', 'saves.mjs', 'modes.mjs', 'writes.mjs', ...SHARED, 'leaving.cjs', 'worlds.cjs', 'menus.cjs'],
};
