// Which of the platform's tests each kit file needs, besides those named after it (kit/online.js: online*.mjs, online*.cjs).
// Names are from kit/tests/, with *. A new kit file with a test of its own name needs no line here.
// tools/tests/map.mjs reads this; tools/tests/checks/testmap.mjs fails when a file has no test at all.

const SAVE = ['opening*', 'storage*', 'saves.mjs', 'save-safety.mjs', 'save-files.mjs', 'arcade.cjs', 'newer-save.cjs'];
const ONLINE = ['duo.mjs', 'session.mjs', 'online*'];
const PEOPLE = ['sign-in.cjs', 'my-code.cjs', 'codes.mjs', 'people*', 'scan-join.cjs'];
const LOOK = ['frame.cjs', 'menu-theme.cjs'];

export const PARTS = {
  // the shell kit.js starts
  'input.js': ['touch.cjs', 'desktop.cjs', 'controller.cjs'],
  'controller.js': ['input.mjs', 'frame.cjs'],
  'controls.js': ['input.mjs', 'desktop.cjs'],
  'pad.js': ['touch.cjs', 'layout.cjs', 'play.cjs'],
  'desktop.js': ['touch.cjs'],
  'screen.js': ['layout*', 'android.cjs', 'touch.cjs', 'desktop.cjs'],
  'pause.js': [...LOOK, 'crash.cjs', 'touch.cjs', 'android.cjs', 'desktop.cjs', 'people.cjs', 'newer-save.cjs'],
  'leaving.js': ['opening.cjs', 'motion.cjs'],
  'opening.js': ['storage.cjs', 'crash.cjs', 'motion.cjs'],
  'loop.js': ['play.cjs', 'opening.cjs', 'crash.cjs', 'frame.cjs', 'touch.cjs', 'newer-save.cjs', 'online.cjs', 'quality.mjs'],
  'layout.js': ['android.cjs', 'desktop.cjs'],
  // what a game gets
  'stats.js': ['play.cjs'], 'sound.js': ['play.cjs'], 'music.js': ['play.cjs'], 'fx.js': ['play.cjs', 'picture.mjs'], 'picture.js': ['play.cjs'], 'ui.js': ['play.cjs'],
  'vendor/three.min.js': ['play.cjs', 'contract.mjs'],
  'webgpu.js': ['webgpu.mjs', 'contract.mjs'], 'vendor/three-gpu.min.js': ['webgpu.mjs'],
  'achievements.js': ['arcade.cjs', 'home-games.cjs'],
  'continue.js': ['home-games.cjs', 'kept.mjs'],
  'prefs.js': ['migrate-choices.mjs', 'menu.mjs', 'desktop.cjs'],
  'graphics.js': ['quality.mjs', 'frame.cjs'],
  'menu.js': [...LOOK, 'contract.mjs'],
  'frame.js': [...LOOK, 'layout-folds.cjs', 'touch.cjs', 'desktop.cjs'],
  'frame.css': [...LOOK, 'touch.cjs', 'theme*'],
  'textbox.js': ['frame.cjs'],
  'notice.js': [...LOOK, 'storage.cjs', 'arcade.cjs'],
  // saves
  'storage.js': SAVE,
  'vault.js': [...SAVE, 'migrate*'],
  'vault-cloud.js': ['vault-sync.mjs', 'archive.mjs', 'points.mjs', 'earlier-days.cjs', 'save-safety.mjs', 'storage.cjs', ...ONLINE, ...PEOPLE],
  'archive.js': ['save-safety.mjs', 'archived-saves.cjs', 'arcade.cjs'],
  'earlier-days.js': ['points.mjs', 'days.mjs'],
  'migrate.js': ['storage.cjs'],
  'migrations/': ['migrate*'],
  'versions.js': ['migrate*', 'vault*', 'storage.mjs'],
  'health.js': ['storage*'],
  'problems.js': ['storage.mjs', 'crash.cjs'],
  'locks.js': ['storage.cjs', 'opening.cjs'],
  'backup.js': ['save-files.mjs', 'arcade.cjs'],
  'save-status.js': ['people.cjs', 'cloud-trouble.cjs'],
  // playing together, and people
  'online.js': ONLINE, 'peer.js': ONLINE,
  'clientlog.js': [...ONLINE, ...PEOPLE],
  'together.js': ['shared.mjs', 'kept.mjs', 'launch-join.cjs', 'duo.mjs', 'online*', ...PEOPLE],
  'going.js': ['together.mjs', 'launch-join.cjs'],
  'duo.js': ['lockstep.mjs'], 'lockstep.js': ['duo.mjs'],
  'shared.js': ['together.mjs', 'kept.mjs', 'online.cjs', 'online-paused-host.cjs'],
  'smooth.js': ['session.mjs', 'shared.mjs'],
  'talk.js': ['online*'], 'corner.js': ['online.cjs'],
  'ask.js': [], 'ask-ahead.js': ['ask.cjs'], 'ask-chat.js': ['ask*'], 'ask-meaning.js': ['ask*'], 'ask.css': ['ask.cjs'], 'vendor/minilm/': ['ask*'], 'dom.js': ['online*'],
  'qr.js': PEOPLE, 'vendor/qr.min.js': PEOPLE, 'codes.js': PEOPLE, 'people.js': PEOPLE,
  'share.js': PEOPLE, 'share.css': PEOPLE, 'share-game.js': PEOPLE,
  'home-people.js': ['home-header.cjs', 'people.cjs'],
  'your-player.js': ['people.cjs', 'cloud-trouble.cjs'],
  // the pages, offline play
  'offline.js': ['updates.cjs', 'android.cjs'],
  'updates.js': [], 'diagnostics.js': ['updates.cjs'], 'version.js': ['layout.cjs'],
  'theme.js': ['menu-theme.cjs', 'arcade.cjs'],
  'themes/': ['theme*', 'menu-theme.cjs'],
  'fold.js': ['themes.cjs', 'people.cjs', 'arcade.cjs'],
  'calibrate.js': ['arcade.cjs', 'layout.cjs'],
};
