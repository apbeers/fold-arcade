// Cragmoor's "Describe a world…" (title.js, maker.js, kit/helper.js generate, kit/online.js askText) in a real
// browser, by keys (the controller) and taps. No real model runs here (no WebGPU): first the no-model path
// (the box says why and finds the closest ready-made world, with plain wishes applied), then a fake engine
// (window.__FA_HELPER_ENGINE__) answering with canned JSON: the progress page, the summary of what it wrote
// (with what was fixed to fit), Try again, Tweak, Save…, Create online server, Create; Cancel while it writes;
// and a garbled answer falling back to the closest ready-made world.
//
//   node tools/tests/browser/cragmoor-maker.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, press, until: poll } = require('../lib/browser.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };

// The fake engine: answers pass 1 (the world) and pass 2 (the story) from maker.js's worked examples (the
// world with a field in the wrong place, to be fixed), a few words at a time; mode 'slow' waits for Cancel,
// 'garbled' writes nonsense. Counts its calls.
function installFake(mode) {
  window.__fakeMode = mode;
  window.__fakeCalls = 0;
  window.__FA_HELPER_ENGINE__ = {
    async chat() { return ''; },
    async generate(messages, { schema, signal, onToken }) {
      window.__fakeCalls++;
      const m = await import('/games/cragmoor/maker.js');
      const story = !!schema?.properties?.steps;
      let text;
      if (window.__fakeMode === 'garbled') text = 'Sure! Here is a world: {{ name = Nowhere';
      else if (story) text = JSON.stringify(m.STORY_EXAMPLE.story);
      else text = JSON.stringify({ ...m.WORLD_EXAMPLE.recipe, trees: 'lots' });
      let out = '';
      for (let i = 0; i < text.length; i += 40) {
        if (signal?.aborted) break;
        out += text.slice(i, i + 40);
        onToken?.(text.slice(i, i + 40), out);
        await new Promise((r) => setTimeout(r, window.__fakeMode === 'slow' ? 400 : 8));
      }
      return out;
    },
  };
}

(async () => {
  const b = await launch();
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: true });
  const dbg = (fn, arg) => p.evaluate(async ([src, a]) => {
    const m = await import('/games/cragmoor/game.js');
    try { return new Function('d', 'a', src)(m._debug, a); } catch { return null; }
  }, [fn, arg]);
  const until = async (src, secs = 6) => { for (let i = 0; i < secs * 10; i++) { const v = await dbg(src); if (v) return v; await p.waitForTimeout(100); } return null; };
  const shot = (name) => p.screenshot({ path: path.join(OUT, `cragmoor-maker-${name}.png`), clip: TOP });
  await p.goto(BASE + 'play.html?g=cragmoor');
  await poll(() => dbg('return d.world.chunks.size >= 9'), 20000);
  await dbg('d.S.opts.shaders = false; d.S.optsChanged = true;');
  const page_ = () => dbg('return d.home.page');
  // Create New World, focus on Describe… (A opens it)
  const openDescribe = async () => {
    await dbg('d.homePage("create"); d.home.focus = 8');
    await press(p, 'z');
    await p.waitForSelector('#fa-online:not([hidden]) textarea', { timeout: 5000 }).catch(() => {});
  };
  const dialog = () => p.evaluate(() => { const el = document.querySelector('#fa-online'); return el && !el.hidden ? el.innerText : ''; });

  // ---------------------------------------------------------------- no model on this browser
  await openDescribe();
  const text0 = await dialog();
  check('Create New World → Describe… opens a box to describe a world in', /Describe a world/.test(text0) && await p.isVisible('#fa-online textarea'), text0.slice(0, 80));
  check('…saying in one line why there\'s no helper, and that it finds the closest ready-made world', /GPU/.test(text0) && /closest ready-made/.test(text0) && /Find it/.test(text0), text0.replace(/\n/g, ' | ').slice(0, 200));
  const chips = await p.$$eval('#fa-online .fa-net-chip', (els) => els.map((e) => e.textContent));
  await p.click('#fa-online .fa-net-chip >> nth=0');
  check('…with examples to start from (a tap fills the box) and a With a story tick box', chips.length >= 5 && (await p.inputValue('#fa-online textarea')) === chips[0] && await p.isVisible('#fa-online .fa-net-tick input'), chips.join(' | '));
  await shot('ask');
  await p.fill('#fa-online textarea', 'Snowy islands of ice and frost, with no monsters at all');
  await p.click('#fa-online button:has-text("Find it")');
  await until('return d.home.page === "made"');
  const m0 = await dbg('const r = d.home.mk.result; return [d.home.page, r.source, r.key, r.recipe.creatures.hostile, r.notes.join(" "), r.reason]');
  check('without the model: the closest ready-made world to the words, with the wish for no monsters applied', m0?.[0] === 'made' && m0[1] === 'match' && m0[2] === 'frozen' && m0[3] === false && /No monsters/.test(m0[4]), JSON.stringify(m0));
  await shot('match');
  await press(p, 'ArrowRight');
  const m1 = await dbg('return d.home.mk.result.key');
  check('…◀▶ offers the other ready-made worlds', m1 && m1 !== 'frozen', m1);
  await press(p, 'x');                      // B: back to Create New World
  check('…and B goes back to Create New World', (await page_()) === 'create');

  // ---------------------------------------------------------------- the helper writes it (a fake engine)
  await p.evaluate(installFake, 'fast');
  await openDescribe();
  check('with the helper ready, the box says the helper writes it', /writes it/.test(await dialog()) && /Write it/.test(await dialog()));
  await p.fill('#fa-online textarea', 'Red canyons and dunes with a few oasis towns');
  await p.check('#fa-online .fa-net-tick input');
  await p.click('#fa-online button:has-text("Write it")');
  const making = await until('return d.home.page === "making" && d.home.mk.tokens > 0', 4);
  await shot('making');
  check('it shows its progress while writing: which part, and what it\'s writing', !!making && await dbg('return d.home.mk.of === 2 && d.home.mk.tail.length > 0'));
  await until('return d.home.page === "made"', 10);
  const r1 = await dbg('const r = d.home.mk.result; return { page: d.home.page, src: r.source, name: r.recipe.name, story: typeof r.recipe.story === "object" ? r.recipe.story.title : r.recipe.story, steps: r.recipe.story.chapters ? r.recipe.story.chapters.reduce((n, c) => n + c.steps.length, 0) : 0, notes: r.notes, calls: window.__fakeCalls }');
  check('two passes, the world and its story, then the summary of what it wrote', r1?.page === 'made' && r1.src === 'model' && r1.name === 'Rustwater Reach' && r1.story === 'The Silent Bell' && r1.steps === 6 && r1.calls === 2, JSON.stringify(r1));
  check('…with what was fixed to fit said', r1?.notes?.some((n) => /trees/.test(n)), JSON.stringify(r1?.notes));
  await shot('made');
  // Try again (X): writes another from the same words
  await press(p, 'c');
  await until('return d.home.page === "made" && window.__fakeCalls >= 4', 10);
  check('Try again (X) writes it again from the same words', (await p.evaluate(() => window.__fakeCalls)) === 4 && (await page_()) === 'made');
  // Save…: the recipe as a file
  await dbg('d.home.focus = 3');
  await press(p, 'z');
  await p.waitForSelector('#fa-online:not([hidden]) button:has-text("Save")', { timeout: 5000 }).catch(() => {});
  check('Save… offers the recipe as a file', /Save the recipe of Rustwater Reach/.test(await dialog()));
  await p.click('#fa-online button:has-text("Cancel")');
  // Create online server: named after the world
  await dbg('d.home.focus = 4');
  await press(p, 'z');
  await p.waitForSelector('#fa-online:not([hidden]) input.fa-online-input', { timeout: 5000 }).catch(() => {});
  check('Create online server asks a name for it, the world\'s own', (await p.inputValue('#fa-online input.fa-online-input').catch(() => '')) === 'Rustwater Reach');
  await p.click('#fa-online button:has-text("Cancel")');
  await dbg('d.homePage("main")');
  // Tweak (Y): into Customise, with the written recipe picked
  await p.evaluate(installFake, 'fast');
  await openDescribe();
  await p.fill('#fa-online textarea', 'Red canyons');
  await p.click('#fa-online button:has-text("Write it")');
  await until('return d.home.page === "made"', 10);
  check('a description with no story in it, the box unticked: one pass, free play', (await p.evaluate(() => window.__fakeCalls)) === 1 && (await dbg('return d.home.mk.result.recipe.story')) === 'none');
  await press(p, 'v');
  const tw = await dbg('return [d.home.page, d.home.land, d.home.from && d.home.from.page]');
  check('Tweak… (Y) opens Customise with the written world picked', tw?.[0] === 'land' && tw[1] === 'file:0' && tw[2] === 'create', JSON.stringify(tw));
  await press(p, 'x');                      // Done: back to Create New World, the recipe kept
  check('…and back on Create New World it\'s the Recipe', (await dbg('return d.home.page === "create" && d.home.land === "file:0"')) === true);

  // ---------------------------------------------------------------- Cancel, and a garbled answer
  await p.evaluate(installFake, 'slow');
  await openDescribe();
  await p.fill('#fa-online textarea', 'A swamp of witches');
  await p.click('#fa-online button:has-text("Write it")');
  await until('return d.home.page === "making"', 4);
  await p.waitForTimeout(300);
  await press(p, 'x');                      // B: Cancel
  const cancelled = await until('return d.home.page === "create" && !d.home.mk', 4);
  check('Cancel (B) while it writes stops it and goes back', !!cancelled);
  await p.evaluate(installFake, 'garbled');
  await openDescribe();
  await p.fill('#fa-online textarea', 'Volcanoes and lava everywhere');
  await p.click('#fa-online button:has-text("Write it")');
  await until('return d.home.page === "made"', 6);
  const g = await dbg('const r = d.home.mk.result; return [r.source, r.key, r.reason, r.retry]');
  check('an answer that can\'t be read: said, and the closest ready-made world instead, with Try again', g?.[0] === 'match' && g[1] === 'volcanic' && /garbled/.test(g[2]) && g[3] === true, JSON.stringify(g));

  // ---------------------------------------------------------------- tapping, and Create
  await p.evaluate(installFake, 'fast');
  await openDescribe();
  await p.fill('#fa-online textarea', 'Red canyons with a mystery to solve');
  await p.click('#fa-online button:has-text("Write it")');
  await until('return d.home.page === "made"', 10);
  // tap Create on the game screen
  const scr = await p.evaluate(() => { const r = document.querySelector('#fa-game canvas:not(.fa-gl)').getBoundingClientRect(); return { x: r.x, y: r.y, s: r.width / 320 }; });
  const at = (gx, gy) => [scr.x + gx * scr.s, scr.y + gy * scr.s];
  await p.mouse.click(...at(14 + 35, 180));     // the first button of the row at y 172 (Create)
  let ph = '';
  for (let i = 0; i < 30 && ph !== 'play'; i++) { await p.waitForTimeout(500); ph = await dbg('return d.S.player.frozen ? "frozen" : d.S.phase'); }
  const made = await dbg('return [d.S.phase, d.S.recipe && d.S.recipe.name, d.ST.id, d.S.name]');
  check('a tap on Create starts the written world, with its story', made?.[0] === 'play' && made[1] === 'Rustwater Reach' && made[2] === 'custom' && made[3] === 'Rustwater Reach', JSON.stringify(made));
  check('…kept on the phone with the other recipes', await p.evaluate(() => JSON.parse(localStorage.getItem('fold-arcade.cragmoor.recipes') || '[]').some((r) => r.name === 'Rustwater Reach')));
  await shot('play');
  check('no errors', !p.errors.length, p.errors.join('; '));
  await ctx.close();
  await b.close();
  done();
})();
