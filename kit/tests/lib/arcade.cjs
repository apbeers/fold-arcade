// What the platform's browser tests use: tools/tests/lib/browser.cjs, with BASE the arcade of test games
// (kit/tests/games/), which tools/serve.mjs serves under the name "localhost". No real game is there.
const browser = require('../../../tools/tests/lib/browser.cjs');

module.exports = { ...browser, BASE: browser.BASE.replace('//127.0.0.1', '//localhost') };
