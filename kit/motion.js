// Going from page to page, as a movement: the one place for it. Deeper (home to a game, Settings) zooms in, back home
// zooms out, a moment each way. No page or game asks for it: every way out goes through leaving.js, which calls leave(),
// and every page says when it is open through opening.js, which calls enter(). How long: the theme's `page-time`.
//
//   enter()        the page is here: it appears
//   leave(url)     the page is going there: it disappears. Resolves when it has; the page's saving goes on meanwhile
//   stay()         it isn't going yet after all (still saving, a slow network): it shows again
//
// It never hides a page for long: an animation's end, stay() or site.css (which waits for enter() a moment) shows it.
// A player who asked their device for less motion gets none. Only opacity moves in a game's page as it opens: its
// layout is measured then.

const doc = typeof document === 'undefined' ? null : document;
const root = doc?.documentElement;
const STAY = 1200;               // ms after leaving, still here: shown again
const home = (path) => /(\/|\/index\.html)$/.test(path);
const still = () => !doc?.body?.animate || doc.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;
const time = () => { const s = getComputedStyle(root).getPropertyValue('--fa-page-time').trim(); return parseFloat(s) * (/ms$/.test(s) ? 1 : 1000) || 0; };
let out = [], timer = 0;

// The part that grows or shrinks, about the middle of what's on screen: never the body of a page that scrolls, whose
// pinned parts would jump.
function zoom(frames, o) {
  const main = doc.querySelector('main') || (o.fill && doc.getElementById('fa-game'));
  if (!main) return [];
  const r = main.getBoundingClientRect(), origin = `50% ${innerHeight / 2 - r.top}px`;
  return [main.animate(frames.map((scale) => ({ scale, transformOrigin: origin })), o)];
}
export function enter() {
  if (!doc) return;
  // (a page that was slow has shown itself already: it doesn't appear twice)
  const seen = root.dataset.shown || (doc.querySelector('main') && getComputedStyle(doc.body).visibility === 'visible');
  root.dataset.shown = 1;
  if (seen || still()) return;
  const o = { duration: time(), easing: 'ease-out' };
  doc.body.animate({ opacity: [0, 1] }, o);
  zoom([home(location.pathname) ? 1.05 : 0.95, 1], o);
}
export function leave(url) {
  if (still() || out.length) return Promise.resolve();
  const to = new URL(url || location.href, location.href), o = { duration: time() * 0.7, easing: 'ease-in', fill: 'forwards' };
  out = [doc.body.animate({ opacity: [1, 0] }, o)];
  if (url) out.push(...zoom([1, home(to.pathname) ? 0.95 : 1.05], o));
  timer = setTimeout(stay, STAY);
  return new Promise((r) => { setTimeout(r, o.duration); });
}
export function stay() {
  clearTimeout(timer);
  for (const a of out) a.cancel();
  out = [];
}
