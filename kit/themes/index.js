// The arcade's themes, one line each. A new theme: a file beside these (copy one, and never `inherit` as a value: it would
// take the page's theme inside a game's menu; the test in
// tools/tests/bots/theme.mjs names any value it misses) and its line here. Settings lists them by itself.
export { default as classic } from './classic.js';
export { default as paper } from './paper.js';
