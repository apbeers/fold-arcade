// The game loop: 60 steps a second (the controls, the menu or the game), then the picture; a game that breaks is
// stopped with a page that says so; and the app going to the background and coming back. Part of the shell kit.js
// starts (sh: what its parts share, listed there).
//
// Gives sh: guard, crash, crashPage, render, frame; sets sh.crashed.

import { gpuLost } from './webgpu.js';
import { setController } from './layout.js';
import { connected } from './controller.js';
import { cloud } from './vault-cloud.js';
import * as sound from './sound.js';
import { opening } from './opening.js';
import { leaving } from './leaving.js';

const STEP = 1 / 60;
const BROKE = 'kit.broke';      // k.deviceStore: when the game last broke

export function createLoop(sh) {
  const { game, entry, k, input, pad, canvas, ctx, three, stats, tracker } = sh;
  // ---------------------------------------------------------------- a game that breaks
  // An error in one frame is noted and the game goes on; at start, or for about a third of a second of frames,
  // the game is stopped (it isn't updated, drawn or saved any more: its last good save stays) and this page is
  // the menu. The loop runs on, so the page works by touch, controller and keys like any other.
  let threw = null, trouble = 0;      // this frame's error; how bad it has been lately
  const noted = new Set();
  function gameThrew(e) {
    threw = e || new Error('stopped');
    const text = `${e?.name || 'Error'}: ${e?.message || e}`;
    if (noted.has(text) || noted.size >= 5) return;        // (the same one every frame: once)
    noted.add(text);
    console.error(e);
    const where = String(e?.stack || '').replace(text, '').trim().split('\n')[0].trim();
    k.problem(`The game hit an error. ${text}${where ? ` [${where.slice(0, 120)}]` : ''}`);
  }
  // Runs a piece of the game; false if it threw.
  function guard(fn) { try { fn(); return true; } catch (e) { gameThrew(e); return false; } }
  function crash() {
    if (sh.crashed) return;
    sh.crashed = threw;
    // The same again after Try again, with a game in progress: that save may be why, so it can be put aside
    const again = k.deviceStore.get(BROKE, 0) > Date.now() - 10 * 60000;
    canPutAside = again && !!k.save.exists();
    k.deviceStore.set(BROKE, Date.now());
    k.online.room?.background()?.catch(() => {});      // (friends playing carry on without this phone)
    sh.controls.close(true); k.menu.close();
    sh.overlayStep = null; sh.menuOpen = true;
    sound.pauseLoops(true); sh.releaseLock();
    input.enabled = true; input.reset(); pad.releaseAll();
    sh.pause.show(crashPage);
    sh.pauseFrame.suppress = false; sh.placeMenu(); sh.pauseFrame.sync();
  }
  let canPutAside = false;
  // (a script that doesn't load is a TypeError naming the import or module, in every browser)
  const crashPage = () => (sh.crashed.name === 'StorageUnread' ? {
    title: 'Your save couldn’t be read',
    text: ['It’s still there and hasn’t been touched. Close the app all the way and open it again, or restart the phone.'],
    items: [{ label: 'Try again', main: true, pick: () => leaving.go() }, { label: 'Home', pick: () => leaving.go('./', 'home') },
      { label: 'Play without saving', sub: 'A new game, just for now', pick: () => opening.playUnsaved(entry.id) }],
    back: null,
  } : {
    title: sh.started ? `${game.title || entry.title} stopped working` : `${game.title || entry.title} couldn’t start`,
    text: [/import|module/i.test(sh.crashed.message) && !sh.started ? 'Its files didn’t load. Check the internet connection and try again: once downloaded, it works offline.' : 'Something went wrong in the game. Your last save is safe.', 'If it keeps happening, Settings → Copy report says what went wrong.'],
    items: [{ label: 'Try again', main: true, pick: () => leaving.go() },
      ...(canPutAside ? [{ label: 'Start fresh', sub: 'This save waits in Settings → Saved games', pick: () => k.save.putAside().finally(() => leaving.go()) }] : []),
      { label: 'Home', pick: () => leaving.go('./', 'home') }],
    back: null,
  });
  // ---------------------------------------------------------------- loop
  let last = performance.now();
  let acc = 0;
  let running = true;

  let frames = 0;
  let covered = false;          // (a page of k.menu was over the game last frame)
  function frame(now) {
    requestAnimationFrame(frame);
    frames++;
    const w0 = stats.on ? performance.now() : 0;
    const q0 = performance.now();
    threw = null;
    frameInner(now);
    if (!sh.crashed) { trouble = threw ? trouble + 2 : Math.max(0, trouble - 1); if (trouble >= 40) crash(); }
    if (running && !sh.blocked && !sh.menuOpen) k.quality.work(performance.now() - q0);
    if (stats.on && running && !sh.blocked) stats.frame(performance.now() - w0);
  }
  function frameInner(now) {
    const dt = Math.min(0.25, (now - last) / 1000);
    // Auto quality measures the frames of play only (not the pause menu)
    if (running && !sh.blocked && !sh.menuOpen) k.quality.frame(now - last, now);
    last = now;
    if (!running || sh.blocked) return;
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 8) {
      input.beginStep();
      if (!sh.crashed) k.together.step();
      if (sh.menuOpen) {
        if (sh.overlayStep) sh.overlayStep(input); else if (!sh.controls.open) sh.menuStep();
        // Hosting others online: their game is this phone's, so it goes on under the menu (which has the
        // buttons). Without this, showing the Share QR left a joiner waiting until they gave up.
        const room = k.online.room;
        if (sh.menuOpen && !sh.crashed && room?.isHost && !room.lockstep && room.state === 'in' && room.here.length > 1) {
          input.enabled = false;
          guard(() => game.update(STEP, k));
          input.enabled = true;
          k.time += STEP;
        }
      }
      else if (input.pressed('start') && !(k.menu.open && input.keyPressed?.('Enter'))) sh.openMenu();   // (Enter picks in a game's menu)
      else {
        // the game's own menu open (k.menu): the menu has the buttons; the game runs on (a world turning
        // behind its title) but reads no input this step
        const own = k.menu.open;
        if (own) { k.menu.step(input); input.enabled = false; }
        guard(() => game.update(STEP, k));
        input.enabled = true;
        k.fx.update(STEP);
        k.time += STEP;
        tracker.tick(STEP);
        if (k.time - sh.savedAt > k.autosaveSecs) sh.autosave('auto');
      }
      input.endStep();
      acc -= STEP;
      steps++;
    }
    if (steps === 8) acc = 0;
    if (k.menu.open && sh.locked()) sh.releaseLock();
    if (covered && !k.menu.open) sh.requestLock();        // (a computer: the mouse is the game's again)
    covered = k.menu.open;
    sh.pauseFrame.sync(); sh.gameFrame.sync(); sh.noticeSpot();
    if ((frames & 15) === 0) { if (sh.menuOpen && !sh.overlayStep) sh.pauseFrame.refresh(); if (k.menu.open) sh.gameFrame.refresh(); }   // values that change by themselves
    if (game.mouseLook) sh.showClickHint();
    sh.updateKeyBar();
    sh.ask?.frame();
    render();
  }

  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (three) ctx.clearRect(0, 0, canvas.width, canvas.height);
    else {
      ctx.fillStyle = game.background || '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    if (sh.crashed) return;
    const v = k.view, sx = canvas.width / v.w, sy = canvas.height / v.h;
    let ox = 0, oy = 0;
    if (k.shakeAmount > 0.1 && !sh.menuOpen) {
      ox = (Math.random() * 2 - 1) * k.shakeAmount;
      oy = (Math.random() * 2 - 1) * k.shakeAmount;
      k.shakeAmount *= 0.88;
    } else k.shakeAmount = 0;
    ctx.setTransform(sx, 0, 0, sy, (ox - v.x) * sx, (oy - v.y) * sy);
    // (a draw that breaks off leaves the canvas clipped or shifted: setting its size starts it clean)
    if (guard(() => game.draw(ctx, k))) k.fx.draw(ctx); else canvas.width = canvas.width;
    if (three?.files) three.renderer.info.reset();       // (so that what it drew can be read until the next frame: stats.js, tests)
    if (three) guard(() => { if (three.render) three.render(); else three.renderer.render(three.scene, three.camera); });
    sh.shareGame?.afterRender();
  }

  // A controller connected (Safari reports it once a button is pressed): hide the touch
  // controller and let the game fill the screen in any orientation. Unplugged: back to normal.
  const controllerChanged = () => { const on = !!connected(); setController(on); document.body.dataset.controller = on ? '1' : ''; sh.relayout(); };
  addEventListener('gamepadconnected', controllerChanged);
  addEventListener('gamepaddisconnected', () => {
    controllerChanged();
    // its battery ran out in the middle of play, or it went to sleep: the game waits
    if (!connected() && input.by === 'pad') { input.by = null; input.reset(); if (sh.started && !document.hidden && !sh.ownMenu()) sh.openMenu('The controller disconnected'); }
  });
  if (connected()) controllerChanged();

  // ---------------------------------------------------------------- app lifecycle
  let wakeLock = null;
  async function keepAwake() {
    try { if (!wakeLock && navigator.wakeLock && !document.hidden) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch { /* not allowed */ }
  }

  document.addEventListener('visibilitychange', () => {
    const room = k.online.room;
    if (room) cloud.log?.add(document.hidden ? 'app.hidden' : 'app.visible', { hosting: room.isHost, here: room.here.length }, { world: room.id });
    if (document.hidden) {
      cloud.log?.flush();
      k.online.room?.background();      // hosting online: another player takes over (iOS stops us soon)
      sh.autosave();
      running = false;
      sound.suspend();
      input.reset();
      pad.releaseAll();
      if (!game.resumePlaying && !sh.ownMenu()) sh.openMenu();
    } else {
      last = performance.now();
      acc = 0;
      running = true;
      sound.resume();
      keepAwake();
      watchResume();
    }
  });

  // Coming back from the background: iOS sometimes hands back a page that never draws again (a
  // lost 3D context, a stalled frame loop), which shows as a black screen. If no frame has been
  // drawn two seconds after coming back, or the 3D context is gone (it can go while playing too), open the
  // page again in place (once: opening.js): the game saves first, so it picks up where it was.
  let glLost = false;
  three?.renderer?.domElement?.addEventListener('webglcontextlost', (e) => { e.preventDefault(); glLost = true; if (!document.hidden) watchResume(); });
  three?.renderer?.domElement?.addEventListener('webglcontextrestored', () => { glLost = false; });
  if (three && !three.renderer.isWebGLRenderer) three.renderer.onDeviceLost = () => { gpuLost(three); glLost = true; if (!document.hidden) watchResume(); };      // (webgpu.js)
  function watchResume() {
    const f0 = frames;
    setTimeout(() => {
      if (document.hidden) return;
      const lost = glLost || three?.renderer?.getContext?.()?.isContextLost?.();
      if (frames === f0 || lost) { sh.autosave(); opening.reopen(lost ? 'picture' : 'frames'); }
    }, 2000);
  }

  // Going to another page (leaving.js): stop, let friends playing carry on, save. And the last chance to save when iOS
  // closes the app (`capture`: before leaving.js closes the storage).
  leaving.on(async () => {
    running = false;
    const over = k.online.room?.background();
    sh.autosave();
    sh.gone = true;
    await Promise.race([Promise.all([over?.catch?.(() => {}), k.save.flushed()]), new Promise((r) => setTimeout(r, 2500))]);
  });
  addEventListener('pagehide', () => sh.autosave(), { capture: true });

  const firstTouch = () => { sound.unlock(); keepAwake(); };
  addEventListener('pointerdown', firstTouch);
  addEventListener('pointerup', () => sound.unlock());     // (iOS lets sound start when a finger lifts)
  addEventListener('keydown', firstTouch);
  // (a controller's button isn't a touch to Safari: it needs one before there is sound, and nobody would guess)
  let told = false;
  input.onPad = () => {
    firstTouch();
    if (told) return;
    told = true;
    setTimeout(() => { if (sound.waiting()) k.notice('Tap the screen once for sound', { id: 'sound', ms: 6000 }); }, 1500);
  };

  // Stop iOS from zooming, scrolling the page or showing callouts while playing.
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
  document.addEventListener('selectstart', (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  Object.assign(sh, { guard, crash, crashPage, render, frame });
}
