// Adjust split: put the line between the game and the controller exactly on the phone's fold, by dragging a red
// line over the whole screen. A platform setting (Settings → Screen), kept per screen size (layout.js
// saveCrease); every game then splits there. Reset goes back to the measured fold.
//
//   openCalibration({ onDone(changed) })

import { saveCrease, clearCrease, findCrease, layoutHeight } from './layout.js';
import { loadKitCss } from './frame.js';

export function openCalibration({ onDone = null } = {}) {
  loadKitCss();
  const h = layoutHeight();
  const was = findCrease(h);
  let y = was?.y ?? h / 2;
  const el = document.createElement('div');
  el.id = 'fa-calib';
  el.style.height = `${h}px`;
  const mk = (tag, cls, text) => { const n = document.createElement(tag); n.className = cls; if (text) n.textContent = text; return n; };
  const help = mk('div', 'fa-calib-help', 'Drag anywhere to put the red line on the fold');
  const line = mk('div', 'fa-calib-line');
  const label = mk('div', 'fa-calib-label');
  const bar = mk('div', 'fa-calib-buttons');
  const done = (changed) => { el.remove(); onDone?.(changed); };
  const b = (text, fn) => { const x = mk('button', 'fa-calib-btn', text); x.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); return x; };
  bar.append(b('Save', () => { saveCrease(y / h); done(true); }), b('Reset', () => { clearCrease(); done(true); }), b('Cancel', () => done(false)));
  el.append(help, line, label, bar);
  const show = () => {
    line.style.top = `${y}px`;
    label.style.top = `${y + 8}px`;
    label.textContent = `${Math.round(y)} pt · ${(y / h * 100).toFixed(1)}%${was ? ` (was: ${was.source})` : ''}`;
  };
  const drag = (e) => { if (e.target.closest('button')) return; y = Math.max(40, Math.min(h - 40, e.clientY)); show(); };
  el.addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) { el.setPointerCapture(e.pointerId); drag(e); } });
  el.addEventListener('pointermove', (e) => { if (el.hasPointerCapture(e.pointerId)) drag(e); });
  el.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  addEventListener('keydown', function esc(e) { if (e.key === 'Escape' && el.isConnected) { removeEventListener('keydown', esc); done(false); } });
  show();
  document.body.append(el);
  return el;
}
