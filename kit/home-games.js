// The games on the arcade's home screen, in sections with a small header each, like Friends above them: Continue (a card
// for every game with something to go back to), Recently played (the last 4), and All games, favorites first. A section
// with nothing in it isn't there. Holding a game (or a right click) opens its details on the arcade's menu frame: what
// it is, best score, trophies, favorite. Friends playing a game sit on its icon. Everything is read from what the kit
// keeps (play stats, continue.js); no game is loaded or known here.
//
//   const h = mountHomeGames({ goOn, recent, all, games, summary })   three <section>s; summary: arcadeSummary()
//   h.playing([{ name, icon, color, playing: { game } }])   friends online
//   h.ring(id, 0..1 | null) · h.failed(id)                  a game being downloaded (updates.js)
//   recentIds(summary)   the games played last, newest first

import { settings, bestScore } from './storage.js';
import { continueList, continueUrl } from './continue.js';
import { avatar } from './share.js';
import { createMenu } from './menu.js';
import { createFrame } from './frame.js';
import { leaving } from './leaving.js';

const RECENT = 4, HOLD_MS = 450, SLOP = 10;
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
export const recentIds = (summary) => summary.games.filter((g) => g.stats.last > 0).sort((a, b) => b.stats.last - a.stats.last).map((g) => g.id);

// A section's small header (words on its right if any), and the box its games go in
function section(box, title, cls, words) {
  const head = el('div', 'sect-head'), body = el('div', cls);
  head.append(el('h2', null, title));
  if (words) head.append(el('span', 'sect-count', words));
  box.replaceChildren(head, body);
  return body;
}

export function mountHomeGames({ goOn, recent, all, games, summary }) {
  const of = (id) => games.find((g) => g.id === id);
  let friends = [];
  const mouse = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const cards = section(goOn, 'Continue', 'strip'), last = section(recent, 'Recently played', 'strip');
  const grid = section(all, 'All games', 'games', mouse ? 'Right-click for details' : 'Hold for details');
  const playUrl = (id) => `play.html?g=${encodeURIComponent(id)}`;

  // ---------------------------------------------------------------- details
  const menu = createMenu();
  const frame = createFrame({ model: menu, id: 'fa-game-info', area: () => ({ x: 0, y: 0, w: document.documentElement.clientWidth, h: document.documentElement.clientHeight }) });
  const favs = () => new Set(settings.get('favorites') || []);
  function details(id) {
    const g = of(id), s = summary.games.find((x) => x.id === id), best = bestScore(id);
    menu.show(() => ({
      title: g.title,
      text: [g.blurb, [best ? `Best ${best.toLocaleString()}` : '', s?.list.length ? `🏆 ${s.got} of ${s.list.length}` : ''].filter(Boolean).join(' · ')],
      items: [
        { label: 'Play', main: true, pick: () => leaving.go(playUrl(id), 'game') },
        { label: favs().has(id) ? '♥ In your favorites' : '♡ Add to favorites', sub: 'Favorites come first', pick: () => {
          const f = favs();
          if (!f.delete(id)) f.add(id);
          settings.set('favorites', [...f]);
          drawGrid(); menu.refresh();
        } },
        ...(s?.list.length ? [{ label: 'Achievements', pick: () => leaving.go(`achievements.html#${encodeURIComponent(id)}`, 'page') }] : []),
      ],
    }));
    const tick = () => { frame.sync(); if (menu.open) requestAnimationFrame(tick); };
    tick();
  }
  addEventListener('resize', () => frame.place?.());
  addEventListener('keydown', (e) => {
    if (!menu.open) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === 'Escape') menu.back();
    else if (step) menu.focus = menu.focus + step;
    else if (e.key === 'Enter') menu.activate(menu.focus);
    else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  // Held still for a moment, or a right click: the details, and the tap that ends it doesn't open the game
  function holds(a, id) {
    let timer = 0, from = null, held = false, since = 0;
    const stop = () => { clearTimeout(timer); timer = 0; };
    const show = () => { stop(); held = true; details(id); };
    a.addEventListener('pointerdown', (e) => { held = false; if (e.button) return; since = e.timeStamp; from = [e.clientX, e.clientY]; stop(); timer = setTimeout(show, HOLD_MS); });
    a.addEventListener('pointermove', (e) => { if (timer && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > SLOP) stop(); });
    // (a busy page hears of the finger lifting before its own timer: how long it was really down decides)
    a.addEventListener('pointerup', (e) => { if (timer && e.timeStamp - since >= HOLD_MS) show(); else stop(); });
    for (const ev of ['pointercancel', 'pointerleave']) a.addEventListener(ev, stop);
    a.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!menu.open) show(); });
    a.addEventListener('click', (e) => { if (held && e.detail) e.preventDefault(); held = false; });      // (the finger lifting; detail 0: Enter, or a controller)
  }

  // ---------------------------------------------------------------- icons
  // games/<id>/icon.svg on the game's colour; without one, its first letter
  function icon(g, src = `games/${g.id}/icon.svg`) {
    const box = el('div', 'icon', g.title[0]);
    box.style.background = g.color || 'var(--fa-off)';
    const img = el('img'); img.src = src; img.alt = ''; img.draggable = false;
    img.onload = () => { box.style.background = 'none'; box.firstChild.textContent = ''; };      // (nothing of it round the picture's edges)
    img.onerror = () => img.remove();
    box.append(img);
    return box;
  }
  function tile(g) {
    const a = el('a', 'game');
    a.dataset.id = g.id; a.href = playUrl(g.id); a.draggable = false;
    a.append(icon(g), el('strong', null, g.title));
    holds(a, g.id);
    return a;
  }
  const rings = new Map(), broken = new Set();
  function drawRing(a) {
    const frac = rings.get(a.dataset.id);
    a.classList.toggle('dl-failed', broken.has(a.dataset.id));
    let r = a.querySelector('.dl');
    if (frac == null) { r?.remove(); return; }
    if (!r) {
      r = el('div', 'dl');
      r.innerHTML = '<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" class="bg"/><circle cx="18" cy="18" r="15" class="fg"/></svg>';
      a.querySelector('.icon').append(r);
    }
    r.querySelector('.fg').style.strokeDashoffset = String(94.25 * (1 - Math.max(0.04, Math.min(1, frac))));
  }
  function drawFriends() {
    for (const a of document.querySelectorAll('.game[data-id]')) {
      a.querySelector('.here')?.remove();
      const who = friends.filter((f) => f.playing?.game === a.dataset.id);
      if (who.length) {
        const badge = el('span', 'here'); badge.append(avatar(who[0]));
        if (who.length > 1) badge.append(el('b', null, `+${who.length - 1}`));
        a.querySelector('.icon').append(badge);
      }
      a.setAttribute('aria-label', [a.dataset.says || of(a.dataset.id).title, who.length ? `${who.map((f) => f.name).join(', ')} playing now` : ''].filter(Boolean).join('. '));
    }
  }
  function drawGrid() {
    const f = favs();
    grid.replaceChildren(...[...games.filter((g) => f.has(g.id)), ...games.filter((g) => !f.has(g.id))].map((g) => {
      const a = tile(g);
      if (f.has(g.id)) { const h = el('span', 'fav', '♥'); h.setAttribute('aria-hidden', 'true'); a.querySelector('.icon').append(h); }
      drawRing(a);
      return a;
    }));
    drawFriends();
  }
  function card(go) {
    const g = of(go.id), a = el('a', 'game go-on'), w = el('div', 'go-on-words');
    a.dataset.id = g.id; a.href = continueUrl(g.id); a.draggable = false;
    a.dataset.says = ['Continue', g.title, go.title, go.line].filter(Boolean).join(', ');
    if (go.title) w.append(el('small', null, g.title));
    w.append(el('strong', null, go.title || g.title));
    if (go.line) w.append(el('span', null, go.line));
    a.append(icon(g, go.picture || undefined), w);
    holds(a, g.id);
    return a;
  }
  async function drawPlayed() {
    const ids = recentIds(summary).filter(of);
    last.replaceChildren(...ids.slice(0, RECENT).map((id) => tile(of(id))));
    recent.hidden = !ids.length;
    drawFriends();
    const list = await continueList(ids).catch(() => []);
    cards.replaceChildren(...list.map(card));
    goOn.hidden = !list.length;
    drawFriends();
  }

  // The arrow keys move between the games as they lie on the screen (Enter opens one)
  addEventListener('keydown', (e) => {
    const d = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (!d || e.target.closest?.('input, select, textarea, summary') || document.querySelector('.fa-share:not([hidden])')) return;      // (a question over the page)
    const every = [...document.querySelectorAll('.game[data-id]')], at = every.indexOf(document.activeElement);
    if (at < 0) { if (d[0] + d[1] > 0) { every[0]?.focus(); e.preventDefault(); } return; }
    const mid = (n) => { const r = n.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, [x, y] = mid(every[at]);
    let best = null, least = Infinity;
    for (const n of every) {
      const [nx, ny] = mid(n), along = (nx - x) * d[0] + (ny - y) * d[1], off = Math.abs((nx - x) * d[1]) + Math.abs((ny - y) * d[0]);
      if (along > 8 && (d[1] || off < 40) && along + off * (d[1] ? 0.5 : 2) < least) { least = along + off * (d[1] ? 0.5 : 2); best = n; }
    }
    if (best) { best.focus(); e.preventDefault(); }
  });

  drawGrid();
  const ready = drawPlayed();
  const ringed = (id) => document.querySelectorAll(`.game[data-id="${id}"]`).forEach((a) => { if (grid.contains(a)) drawRing(a); });
  return {
    ready,
    playing(list) { friends = list || []; drawFriends(); },
    ring(id, frac) { if (frac == null) rings.delete(id); else rings.set(id, frac); ringed(id); },
    failed(id) { rings.delete(id); broken.add(id); ringed(id); },
  };
}
