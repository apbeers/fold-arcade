// Contract of kit/menu.js (k.menu, the menu frame's model) and kit/graphics.js (k.graphics), in plain Node:
// the controller moves the highlight through rows and buttons, ◀ ▶ change a setting, A picks, X a button's
// second action, B goes back a page or closes (never on a page without a way back), confirm boxes start on
// Cancel, text items take typing; Graphics is kept per game and per device, adopts an old setting once, and
// shows Resolution only on a computer for a game that asks for it.
//
//   node tools/tests/bots/kit-menu.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { createMenu } from '../../../kit/menu.js';
import { createGraphics } from '../../../kit/graphics.js';
import { createVault, cloudOf } from '../../../kit/vault.js';

// a controller: press one button for one step
const pad = (m, b) => m.step({ pressed: (x) => x === b, keyPressed: () => false });

// ---------------------------------------------------------------- the menu model
{
  let closed = 0, picked = [], vol = 2, name = 'Ash Hollow';
  const m = createMenu({ onClose: () => closed++ });
  m.show({
    title: 'Main',
    items: [
      { label: 'Play', main: true, pick: () => picked.push('play') },
      { label: 'Volume', value: String(vol), change: (d) => { vol += d; } },
      { label: 'A line of help', kind: 'note' },
      { label: 'Name', kind: 'text', value: name, input: (v) => { name = v; }, more: { label: '🎲', pick: () => { name = 'Dice'; } } },
      { label: 'Options', row: 'two', pick: () => m.push({ title: 'Options', items: [{ label: 'Back', pick: () => m.back() }] }) },
      { label: 'Quit', row: 'two', danger: true, pick: () => picked.push('quit') },
      { label: 'Locked', off: true, pick: () => picked.push('locked') },
    ],
  });
  check('a menu opens on its main button', m.open && m.items()[m.focus].label === 'Play');
  pad(m, 'down');
  check('down moves to the next row', m.items()[m.focus].label === 'Volume');
  pad(m, 'right'); pad(m, 'right'); pad(m, 'left');
  check('◀ ▶ change a setting on its own row', vol === 3, `vol ${vol}`);
  m.activate(m.focus);
  check('A on a setting steps it on', vol === 4);
  pad(m, 'down');
  check('notes are skipped', m.items()[m.focus].label === 'Name');
  pad(m, 'x');
  check('X is a button\'s second action (🎲)', name === 'Dice');
  pad(m, 'a');
  check('A on a text item starts typing', m.editing === 3);
  m.input(3, 'Typed name that is far too long for any box at all, really');
  check('typing reaches the item, cut to its length', name.length === 40 && name.startsWith('Typed'), name);
  pad(m, 'down');
  check('while typing the d-pad does nothing (the keys are the box\'s)', m.editing === 3 && m.items()[m.focus].label === 'Name');
  pad(m, 'b');
  check('B ends typing first, without leaving', m.editing === -1 && m.open && m.depth === 1);
  pad(m, 'down');
  check('rows: buttons side by side share a row', m.items()[m.focus].label === 'Options' && m.rows().some((r) => r.length === 2));
  pad(m, 'right');
  check('▶ moves along a row', m.items()[m.focus].label === 'Quit');
  pad(m, 'down');
  check('a button that is off is never highlighted (down wraps to the top)', m.items()[m.focus].label === 'Play');
  check('…nor picked', !m.choose('Locked') && !picked.includes('locked'));
  m.choose('Options');
  check('a page over a page', m.depth === 2 && m.page().title === 'Options');
  pad(m, 'b');
  check('B goes back a page', m.depth === 1 && m.page().title === 'Main' && closed === 0);
  m.confirm({ title: 'Quit?', yes: 'Quit', danger: true, go: () => picked.push('confirmed') });
  check('a confirm box starts on Cancel', m.page().confirm && m.items()[m.focus].label === 'Cancel');
  pad(m, 'a');
  check('Cancel goes back, nothing done', m.page().title === 'Main' && !picked.includes('confirmed'));
  m.confirm({ title: 'Quit?', yes: 'Quit', go: () => picked.push('confirmed') });
  m.choose('Quit');
  check('yes does it, and the box goes', picked.includes('confirmed') && m.page().title === 'Main');
  pad(m, 'b');
  check('B on the first page closes the menu', !m.open && closed === 1);
  // a page with no way back (a game's own main menu): B does nothing
  m.show({ title: 'Title', items: [{ label: 'Start', pick: () => {} }], back: null });
  pad(m, 'b');
  check('a page with back: null stays open on B', m.open && !m.canBack());
  // a page's own shortcuts, and a live page (a function, read again each time)
  let y = 0, n = 0;
  m.show(() => ({ title: `Count ${n}`, items: [{ label: 'Add', pick: () => n++ }], keys: { y: () => y++ } }));
  pad(m, 'y'); m.choose('Add');
  check('page keys (Y) and live pages', y === 1 && m.page().title === 'Count 1');
  const rev = m.rev; m.refresh();
  check('rev bumps on every change (the frame redraws)', m.rev > rev);
  m.close();
}

// ---------------------------------------------------------------- graphics, per game and per device
{
  const vault = createVault({ local: null, session: null, idb: null, report: false });
  const quality = { levels: [{ name: 'Ultra' }, { name: 'High (sharp)' }], current: { name: 'High (sharp)' } };
  let desk = false;
  const crag = createGraphics('cragmoor', { opt: { resolution: true }, quality, desktop: () => desk, vault });
  const karts = createGraphics('karts', { opt: undefined, vault });
  check('a game that opts in gets the selector; one that doesn\'t gets nothing', crag.on && !karts.on);
  check('Auto by default, showing the level Auto picked', crag.mode === 'auto' && crag.label() === 'Auto (High)', crag.label());
  const seen = [];
  crag.onChange((c) => seen.push(c.mode));
  crag.set('low');
  check('a choice is kept, and the game is told', crag.mode === 'low' && crag.label() === 'Low' && seen.join() === 'low');
  const again = createGraphics('cragmoor', { opt: true, vault });
  const other = createGraphics('trucks', { opt: true, vault });
  check('kept on this device for that game (a fresh start reads it back)', again.mode === 'low' && other.mode === 'auto');
  check('kept in this device\'s own storage, by game (never in the synced saves)', vault.get('cragmoor', 'device', 'graphics', {}).mode === 'low' && cloudOf('cragmoor', 'device') === null);
  crag.adopt({ mode: 'ultra' });
  other.adopt({ mode: 'high', resolution: 0.75 });
  check('an older game setting is brought over once, never over a choice', crag.mode === 'low' && other.mode === 'high' && other.resolution === 0.75);
  const fresh = createGraphics('snake', { opt: true, vault });
  fresh.adopt({ mode: 'auto', resolution: 'auto' });
  check('bringing over the defaults stores nothing', !fresh.stored);
  check('a phone shows no Resolution row', !crag.page().items.some((it) => it.label === 'Resolution'));
  desk = true;
  const res = crag.page().items.find((it) => it.label === 'Resolution');
  check('a computer shows Resolution for a game that asks', !!res && crag.hasResolution && !other.hasResolution);
  res.change(1);
  check('Resolution steps and is kept', crag.resolution === 1 && createGraphics('cragmoor', { opt: true, vault }).resolution === 1);
  const m = createMenu();
  crag.open(m);
  check('the selector is a menu page: five choices, the current one ticked', m.open && m.page().title === 'Graphics' && m.items().filter((it) => /Auto|Low|Medium|High|Ultra/.test(it.label)).length === 5 && m.items().some((it) => it.label === '✓ Low'));
  m.choose('Medium');
  check('picking one sets it', crag.mode === 'medium' && m.items().some((it) => it.label === '✓ Medium'));
}

// a page already on top is never pushed again (a game's main menu, whose B pauses, must not sit twice on the stack)
{
  const m = createMenu();
  const main = () => ({ title: 'Main', back: null, items: [{ label: 'Play' }] });
  m.show(main); m.push(main); m.push(main);
  check('pushing the page that is already on top changes nothing', m.depth === 1 && !m.canBack());
  m.push({ title: 'Other', items: [{ label: 'x' }] }); m.push(main);
  check('a different page still pushes', m.depth === 3);
}

// a page with a screen of its own (custom) and its own step: the page takes the buttons while step says so
{
  const m = createMenu();
  const seen = [];
  const custom = { w: 100, h: 50, draw() {}, pointer: (ev) => seen.push(ev.type) };
  let used = 0;
  m.show({ title: 'Bag', custom, items: [{ label: 'Bag', row: 'tabs' }, { label: 'Craft', row: 'tabs' }], step: (input) => { if (input.pressed('right')) { used++; return true; } return false; } });
  const press = (b) => m.step({ pressed: (x) => x === b, keyPressed: () => false });
  press('right');
  check('a page’s own step takes the buttons (the highlight stays)', used === 1 && m.focus === 0);
  press('down'); press('b');
  check('…and only the ones it answers true for: B still goes back (closes)', !m.open);
  m.show({ title: 'Bag', custom, items: [] });
  check('a page keeps its custom screen as given', m.page().custom === custom && m.page().custom.w === 100);
}

done();
