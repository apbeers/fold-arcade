// A section that folds up: closed, its row shows the title and one line about what is inside ("12 saves, 4 MB");
// tap it and it opens. Which are open is remembered (prefs.js). The look and motion come from the theme (frame.css,
// .fa-fold). For pages; in a menu, an item with `items` folds the same way (menu.js).
//
//   const f = createFold({ key, title, body })   f.el (put it on the page), f.body
//   f.say('12 saves, 4 MB')                      the line on the closed row
//   f.say('A save was put aside', true)          …something the player should look at: marked, and shown when open too
//   f.open = true                                open it (a link that points inside)
//   foldSection(section, key)                    fold up a <section> as it stands: its <h2> is the title

import { PLATFORM } from './vault.js';
import { makePrefs } from './prefs.js';
import { loadKitCss } from './frame.js';

const prefs = makePrefs(PLATFORM), isOpen = () => prefs.get('folds') || {};

export function createFold({ key, title, body = document.createElement('div') }) {
  loadKitCss();
  const el = document.createElement('div'), head = document.createElement('button'), name = document.createElement('span'), line = document.createElement('span'), wrap = document.createElement('div');
  el.className = 'fa-fold'; head.className = 'fa-fold-head'; name.className = 'fa-fold-title'; line.className = 'fa-fold-line'; wrap.className = 'fa-fold-body';
  head.type = 'button'; name.textContent = title;
  wrap.id = `fold-${key}`; head.setAttribute('aria-controls', wrap.id);
  head.append(name, line); wrap.append(body); el.append(head, wrap);
  const show = (on) => { el.dataset.open = on ? '1' : ''; head.setAttribute('aria-expanded', String(on)); };
  show(!!isOpen()[key]);
  head.addEventListener('click', () => { f.open = !f.open; });
  const f = {
    el, body,
    get open() { return el.dataset.open === '1'; },
    set open(on) { show(!!on); prefs.set('folds', { ...isOpen(), [key]: !!on }); },
    say(text, alert = false) { line.textContent = text; el.dataset.alert = alert ? '1' : ''; },
  };
  return f;
}

export function foldSection(section, key) {
  const title = section.querySelector('h2'), body = document.createElement('div');
  title.remove();
  body.append(...section.childNodes);
  const f = createFold({ key, title: title.textContent, body });
  section.classList.add('folds');
  section.append(f.el);
  return f;
}
