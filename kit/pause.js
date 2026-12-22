// The pause menu and what opens from it: the Guide, Share and Scan, Controls, Home; the game's own menus (k.menu) are
// drawn here too. START, Escape and Android's Back come here. Part of the shell kit.js starts (sh: what its parts
// share, listed there).
//
// Gives sh: menuArea, frameArea, pause, pauseFrame, gameFrame, placeMenu, shareGame, ownMenu, openMenu, closeMenu,
// toggleMenu, menuStep; sets sh.menuOpen, sh.overlayStep (a page over the menu that has the buttons), sh.help; and
// k.openHelp.

import { GAMES } from '../games/games.js';
import { createMenu } from './menu.js';
import { createFrame } from './frame.js';
import { createHelp } from './help.js';
import { loadManual } from './manual-data.js';
import { PLATFORM_MANUAL } from './platform-manual.js';
import { keySection } from './controls.js';
import { createShareGame } from './share-game.js';
import { placeNotices, setNoticeTheme } from './notice.js';
import { saveStatus } from './save-status.js';
import { settings } from './storage.js';
import { vault } from './vault.js';
import { cloud } from './vault-cloud.js';
import { GAME_H, GAME_INSET_TOP } from './layout.js';
import { KIT_VERSION } from './version.js';
import * as sound from './sound.js';

export function createPause(sh) {
  const { game, entry, k, input, pad, three, canvas, opts } = sh;
  // ---------------------------------------------------------------- menus (menu.js model, frame.js on screen)
  let menuNote = '';

  // In split mode menus cover only the game screen, so the pad can drive them; elsewhere the window.
  const menuArea = () => (sh.L.mode === 'split' ? sh.L.game : { x: 0, y: 0, w: sh.L.width, h: sh.L.height });
  // ... and how far down the status bar reaches over it (text and buttons stay below)
  function frameArea() {
    const r = menuArea();
    const top = sh.L.mode === 'split' ? Math.max((sh.L.safe?.top || 0) - r.y, r.h * GAME_INSET_TOP / GAME_H) : (sh.L.safe?.top || 0);
    return { ...r, insetTop: Math.round(top) };
  }
  const coverRect = () => sh.L?.cover || null;
  // The pause menu: the kit's own frame (#fa-menu, over the game's). The game's own menus: k.menu (#fa-frame).
  const pause = createMenu({ sound, onClose: () => { if (sh.menuOpen && !sh.overlayStep) closeMenu(); } });
  // the game's look for every menu and notice, set once (frame.js lists what a theme can say); none: the default look
  k.menu.setTheme(game.menuTheme); pause.setTheme(game.menuTheme); setNoticeTheme(game.menuTheme);
  const pauseFrame = createFrame({ model: pause, id: 'fa-menu', area: () => frameArea(), cover: coverRect, z: 21 });
  const gameFrame = createFrame({ model: k.menu, id: 'fa-frame', area: () => frameArea(), cover: coverRect });
  function placeMenu() {
    pauseFrame.place(); gameFrame.place();
    // notices: across the top of the game screen, below the status bar, clear of the pill
    const r = frameArea(), c = sh.L.cover;
    let w = Math.min(520, r.w - 20);
    if (c) w = Math.min(w, 2 * (c.x - (r.x + r.w / 2)) - 16);
    placeNotices({ top: r.y + Math.max(r.insetTop, 8) + 4, left: r.x + (r.w - w) / 2, width: Math.max(180, w) });
  }

  // ---------------------------------------------------------------- the Guide (help.js): every game
  // The game's manual, then the arcade's own pages (platform-manual.js). While it's up the game stays paused and
  // overlayStep reads the controller.
  sh.help = createHelp({ manual: null });
  (opts.manual !== undefined ? Promise.resolve(opts.manual) : loadManual(entry.id)).then((manual) => {
    manual = [...(manual || []), ...PLATFORM_MANUAL.map((s) => ({ ...s, platform: true }))];
    // on a computer it also has the keys: a "Keyboard and mouse" page from the bindings
    if (sh.L?.mode === 'desktop') manual.splice(manual.findIndex((s) => s.platform), 0, keySection(input, game.padLabels, !!game.mouseLook));
    sh.help = createHelp({
      title: game.title || entry.title, manual,
      area: menuArea,
      hold: (step) => {
        if (!sh.menuOpen) { sh.autosave(); sound.pauseLoops(true); sh.menuOpen = true; sh.releaseLock(); }
        pauseFrame.suppress = true; pauseFrame.sync();
        sh.overlayStep = step;
        input.reset(); pad.releaseAll();
      },
      toMenu: () => { sh.overlayStep = null; if (!pause.open) pause.show(menuPage()); pauseFrame.suppress = false; placeMenu(); pauseFrame.sync(); input.reset(); },
      play: () => { sh.overlayStep = null; pauseFrame.suppress = false; closeMenu(); },
    });
    if (sh.menuOpen && !sh.overlayStep) pause.refresh();
  });

  // Sharing and friends (share-game.js): the share row in the pause menu, the scanner (k.scan), a friend's ask
  // to join, what friends see, world pictures. While its screen is up the game stays paused, like the Guide's.
  let shareFromGame = false;
  const shareGame = createShareGame({
    k, entry, cloud, gameTitle: (id) => GAMES.find((g) => g.id === id)?.title,
    place: (el) => sh.placeOverGame(el, { grow: true }),
    snapSource: () => (three ? three.canvas : canvas),
    play: () => { if (sh.menuOpen) closeMenu(); },
    onShare: (w) => game.onShare?.(k, w),
    hold: (step) => {
      shareFromGame = !sh.menuOpen;
      if (!sh.menuOpen) { sh.autosave(); sound.pauseLoops(true); sh.menuOpen = true; }
      sh.releaseLock();
      pauseFrame.suppress = true; pauseFrame.sync();
      sh.overlayStep = step;
      input.reset(); pad.releaseAll();
    },
    release: () => {
      sh.overlayStep = null;
      if (shareFromGame) { pauseFrame.suppress = false; closeMenu(); return; }
      if (!pause.open) pause.show(menuPage());
      pauseFrame.suppress = false; placeMenu(); pause.refresh(); pauseFrame.sync(); input.reset();
    },
  });
  // A key or button of the game's opens the Guide (Cragmoor's T: ready to search); closing it goes back to the game
  k.openHelp = (which = 'manual') => {
    if (!sh.help.has || sh.menuOpen || sh.blocked) return false;
    sh.releaseLock();
    sh.help.open({ from: 'game', search: which !== 'manual' });
    return true;
  };

  // The pause menu: Resume, Guide, the game's Graphics, Sound | Music, Controls (computers), Home.
  // New games start from each game's own main screen; Adjust split is in Settings → Screen.
  function pausePage() {
    const on = (v) => (v ? 'On' : 'Off');
    const items = [{ label: 'Resume', main: true, pick: () => closeMenu() }];
    if (sh.help.has) items.push({ label: 'Guide', pick: () => sh.help.open() });
    items.push(...shareGame.items());     // Invite, Scan code (share-game.js)
    if (k.graphics.on) items.push({ label: 'Graphics', value: k.graphics.label(), pick: () => k.graphics.open(pause) });
    items.push({ label: `Sound: ${on(k.soundOn())}`, row: 'sound', pick: () => k.soundOn(!k.soundOn()) });
    if (game.music) items.push({ label: `Music: ${on(settings.get('music'))}`, row: 'sound', pick: () => settings.set('music', !settings.get('music')) });
    if (sh.L.mode === 'desktop') {
      items.push({ label: 'Controls', row: 'desk', pick: () => { pauseFrame.suppress = true; pauseFrame.sync(); sh.controls.show(); } });
      if (document.fullscreenEnabled) items.push({ label: document.fullscreenElement ? 'Window' : 'Full screen', row: 'desk', pick: () => sh.toggleFullscreen() });
    }
    if (k.together.on) items.push({ label: `Leave ${k.together.host ? 'your' : 'this'} ${k.together.what}`, danger: true, pick: () => { closeMenu(); k.together.leave(); } });
    items.push({ label: 'Home', pick: () => { sh.autosave(); location.href = './'; } });
    return {
      title: game.title || entry.title,
      text: menuNote ? [menuNote] : [],
      items,
      status: saveStatus(),
      foot: `${KIT_VERSION} · ${sh.L.mode} · ${sh.L.width}×${sh.L.height}${sh.L.crease ? ` · split ${Math.round(sh.L.crease.y)} (${sh.L.crease.source})` : ''}`,
      hint: '↑↓ choose · A pick · B resume',
    };
  }
  // The saved / synced line (save-status.js) in the pause menu
  vault.onStatus(() => { if (sh.menuOpen) pause.refresh?.(); });

  const menuPage = () => (sh.crashed ? sh.crashPage : pausePage);

  // The game is on its own menu (inMenu): nothing to pause.
  function ownMenu() { if (sh.crashed) return false; try { return !!game.inMenu?.(k); } catch { return false; } }

  function openMenu(note = '') {
    if (sh.menuOpen || sh.blocked) return;
    sh.autosave();
    sh.menuOpen = true;
    menuNote = note;
    sound.pauseLoops(true);
    sh.releaseLock();
    pause.show(menuPage());
    pauseFrame.suppress = false;
    placeMenu();
    pauseFrame.sync();
  }

  function closeMenu() {
    if (sh.crashed && !sh.blocked) return;
    sh.menuOpen = false;
    sh.overlayStep = null;
    if (!sh.blocked) sound.pauseLoops(false);
    if (pause.open) pause.close();
    pauseFrame.sync();
    input.reset();
    pad.releaseAll();
    sh.controls.close(true);
    sh.showKeys();
    sh.newerWaits?.();
    sh.requestLock();          // a computer: back to looking around (or "Click to play" if the browser says not yet)
  }

  function menuStep() {
    // START closes it; Enter (START's key on a computer) picks the highlighted button, as in every menu
    if (input.pressed('start') && !input.keyPressed?.('Enter')) { closeMenu(); return; }
    pause.step(input);
  }


  input.onSystem = (what, how) => {
    if (what !== 'menu') return;
    if (sh.controls.open) { sh.controls.close(); return; }
    // the game's own menu (k.menu) goes back a page first (a game's main menu has no back: the pause menu opens)
    if (!sh.menuOpen && !sh.overlayStep && k.menu.open && k.menu.canBack()) { k.menu.back(); input.reset(); return; }
    // Esc on a computer closes the game's own screen first (its bag, a book), then opens the menu
    if (how === 'escape' && !sh.menuOpen && sh.started && !sh.blocked) {
      try {
        const r = game.escape?.(k);
        // true: done; a button's name: pressed for the game for one step (its own way back)
        if (r) { input.reset(); if (typeof r === 'string') input.latched.add(r); return; }
      } catch (e) { console.warn(e); }
    }
    toggleMenu();
  };
  // Android's Back gesture or button (and a browser's Back) works like Escape: it opens or closes the
  // pause menu instead of leaving the game. Home in the menu leaves (saving first).
  history.pushState({ faGame: 1 }, '');
  addEventListener('popstate', () => { history.pushState({ faGame: 1 }, ''); input.onSystem?.('menu'); });
  function toggleMenu() {
    if (shareGame?.open) { shareGame.escape(); return; }
    if (sh.overlayStep && sh.help.escape()) return;   // START / Escape on the Guide: back to the menu
    if (sh.menuOpen) closeMenu(); else openMenu();
  }
  Object.assign(sh, { menuArea, frameArea, pause, pauseFrame, gameFrame, placeMenu, shareGame, ownMenu, openMenu, closeMenu, toggleMenu, menuStep });
}
