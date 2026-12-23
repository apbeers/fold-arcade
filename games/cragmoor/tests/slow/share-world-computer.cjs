// Sharing a world and the kit's worlds screen on a computer: share-world.cjs's checks in a 1280 x 800 window
// (keyboard and mouse), run as a file of its own so each stays short. Screenshots: out/share-computer-*.png.
//
//   node games/cragmoor/tests/slow/share-world-computer.cjs       (server: tools/test-server.sh start)

process.env.SHARE_LAYOUT = 'computer';
require('./share-world.cjs');
