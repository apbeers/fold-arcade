// The text box every typed thing in the arcade uses: naming a world or a player, typing a
// code. Styled like a modern chat app: a rounded box with the send arrow inside it.
// Works with the phone's keyboard (16 px text so iOS doesn't zoom, "Send" on its return key), a computer's
// keyboard (Enter sends, Esc leaves the box) and a controller (the kit focuses it on A). Keys typed here never
// reach the game (input.js ignores text boxes; this box keeps them, Esc included).
//
//   const box = createTextBox({ placeholder: 'Type a code…', send: true, onSend: (text) => …, onInput, max: 300 })
//   parent.append(box.el);  box.value · box.focus() · box.blur()
//   send: false — a plain field (a world's name): no arrow, Enter just finishes (onSend still called)

import { loadKitCss } from './frame.js';

export function createTextBox({ placeholder = '', value = '', max = 300, send = true, label = '', onSend = null, onInput = null, onFocus = null, onBlur = null, enterHint = null } = {}) {
  loadKitCss();
  const el = document.createElement('form');
  el.className = 'fa-textbox' + (send ? ' fa-textbox-send' : '');
  el.setAttribute('autocomplete', 'off');
  const input = document.createElement('input');
  Object.assign(input, { type: 'text', placeholder, value, maxLength: max, autocomplete: 'off', spellcheck: true });
  input.className = 'fa-textbox-input';
  input.setAttribute('enterkeyhint', enterHint || (send ? 'send' : 'done'));
  input.setAttribute('aria-label', label || placeholder || 'Text');
  input.setAttribute('autocorrect', 'on');
  el.append(input);
  let btn = null;
  if (send) {
    btn = document.createElement('button');
    btn.type = 'submit';
    btn.className = 'fa-textbox-btn';
    btn.setAttribute('aria-label', 'Send');
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    el.append(btn);
  }
  const sync = () => { if (btn) btn.disabled = !input.value.trim(); el.dataset.empty = input.value ? '' : '1'; };
  sync();
  input.addEventListener('input', () => { sync(); onInput?.(input.value); });
  input.addEventListener('focus', () => { el.classList.add('focus'); onFocus?.(); });
  input.addEventListener('blur', () => { el.classList.remove('focus'); onBlur?.(); });
  // the box keeps its keys (and touches), so the game and the menu never see them; Esc stops typing and goes
  // on to the kit (which ends a menu's typing)
  for (const ev of ['keydown', 'keyup', 'keypress']) {
    el.addEventListener(ev, (e) => {
      if (e.key === 'Escape') { if (ev === 'keydown') { e.preventDefault(); input.blur(); } return; }
      e.stopPropagation();
    });
  }
  for (const ev of ['touchmove', 'selectstart', 'gesturestart']) el.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = input.value.trim();
    if (!send) { input.blur(); onSend?.(v); return; }
    if (!v) { input.focus(); return; }
    input.value = ''; sync();
    onSend?.(v);
  });
  return {
    el, input,
    get value() { return input.value; },
    set value(v) { input.value = String(v ?? ''); sync(); },
    focus() { input.focus(); try { input.setSelectionRange(input.value.length, input.value.length); } catch { /* not a text type */ } },
    blur() { input.blur(); },
    get focused() { return document.activeElement === input; },
  };
}
