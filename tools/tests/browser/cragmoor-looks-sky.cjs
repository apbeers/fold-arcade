// Cragmoor's Shaders looks in the browser, the sky's and the whole picture's (games/cragmoor/looks.js and the files
// it names): the night sky (turning stars, the Milky Way, the moon's phase), valley mist at dawn, light shafts round
// the low sun, the colour grade at blue hour, fireflies at dusk. Each one, in a scene built for it, changes the
// picture when on, within its main-thread time and draw calls; everything on at once stays within budget; Options →
// Graphics steps Auto, Low, Medium, High, Ultra and a fixed level caps the options; no shader fails to compile. The
// looks near the ground: cragmoor-looks.cjs; the shared start: lib/cragmoor-looks.cjs. Pictures in
// tools/tests/out/looks-*.png.
//
//   node tools/tests/browser/cragmoor-looks-sky.cjs    (server: tools/test-server.sh start)

const { check, done, until, frame } = require('../lib/browser.cjs');
const { all, openLooks } = require('../lib/cragmoor-looks.cjs');

(async () => {
  const { b, p, dbg, errors, save, force, scene, settle, shot, diff, shaders, costs, effect, ground } = await openLooks();
  // ---- the night sky: turning stars, the Milky Way, the moon's phase
  await scene(`${ground} d.S.time = 0.95; d.S.day = 3; Object.assign(P, { x: x0 + 0.5, y: y0 + 30, z: z0 + 0.5, yaw: 0, pitch: 0.55 })`);
  await settle(4);
  await effect('night', 'The night sky: stars turning with the hours, the Milky Way', 0.1);
  // the moon, a few days from full: a lit side and a dark side (looking at it)
  await scene(`${ground} d.S.time = 0.75; d.S.day = 2; const an = 0.75 * Math.PI * 2, s = { x: -Math.cos(an), y: -Math.sin(an), z: -0.3 }; const l = Math.hypot(s.x, s.y, s.z);
    Object.assign(P, { x: x0 + 0.5, y: y0 + 30, z: z0 + 0.5, yaw: Math.atan2(-s.x, -s.z), pitch: Math.asin(s.y / l) })`);
  await settle(4); await shot('moon'); await save('moon');
  // ---- mist in the valleys at dawn, seen from above
  await scene(`${ground} d.S.time = 0.02; Object.assign(P, { x: x0 + 0.5, y: y0 + 30, z: z0 + 0.5, yaw: 1, pitch: -0.35 })`, { mist: 1, mistBase: +(await dbg(`${ground} return y0`)) + 6 });
  await settle(4);
  await effect('mist', 'Mist lying in the low ground at dawn');
  // ---- light shafts, toward the low sun (time 0 is sunrise, 0.25 noon, 0.5 sunset)
  await scene(`${ground} d.S.time = 0.43; const an = 0.43 * Math.PI * 2, s = { x: Math.cos(an), z: 0.3 }; Object.assign(P, { x: x0 + 0.5, y: y0 + 30, z: z0 + 0.5, yaw: Math.atan2(-s.x, -s.z), pitch: 0.3 })`);
  await settle(4);
  await effect('rays', 'Light shafts round the sun, through leaves and clouds', 0.1);
  // (the grade at blue hour: the sun just under the horizon, where it's strongest)
  await dbg('d.S.time = 0.512; return 1'); await settle(3);
  await effect('grade', 'The colour grade: blue hour');
  // ---- fireflies at dusk over grass (on a warm evening; a lawn of turf with nothing on it, whatever the land is here)
  await scene(`${ground} for (let x = -21; x <= 21; x++) for (let z = -21; z <= 21; z++) { w.set(x0 + x, y0, z0 + z, 3, 0); for (let h = 1; h <= 6; h++) w.set(x0 + x, y0 + h, z0 + z, 0, 0); }
    d.S.time = 0.76; Object.assign(P, { x: x0 + 0.5, y: y0 + 2.6, z: z0 + 0.5, yaw: 0, pitch: -0.1 })`, { dusk: 1, warm: 1 });
  await force(all(1));
  const ff = await until(() => dbg('window.__cpu(3); return (d.R.motesShown?.fireflies || 0) > 3'), 20000, 100);
  check(`Fireflies at dusk over the grass (${await dbg('return d.R.motesShown?.fireflies')})`, ff === true);
  await force({ ...all(1), fireflies: 0 });
  await dbg('window.__cpu(3); return 1');
  check('…none with the effect off', await dbg('return (d.R.motesShown?.fireflies || 0) === 0 && !d.R.motes.p.visible'));
  const ffCost = JSON.parse(await dbg('const a = window.__cpu(15); d.R.looksForce = null; const b = window.__cpu(15); return JSON.stringify(b - a)'));
  costs.fireflies = { ms: +ffCost.toFixed(3) };
  check(`…costing little (${costs.fireflies.ms} ms a frame)`, ffCost < 0.6);
  await force(all(1)); await frame(p); await frame(p); await shot('fireflies'); await save('fireflies');

  // ---- everything on: the main thread's time a frame and draw calls, against all off
  const sum = JSON.parse(await dbg(`d.R.looksForce = ${JSON.stringify(all(0))}; window.__cpu(3); const a = window.__cpu(21), ca = window.__calls();
    d.R.looksForce = ${JSON.stringify(all(1))}; window.__cpu(3); const b = window.__cpu(21), cb = window.__calls(); return JSON.stringify({ off: a, on: b, calls: cb[0] - ca[0] })`));
  console.log('  costs a frame (main thread, ms; draw calls):', JSON.stringify(costs));
  check(`Everything on costs ${(sum.on - sum.off).toFixed(2)} ms a frame more on the main thread (${sum.on.toFixed(2)} for ${sum.off.toFixed(2)}) and ${sum.calls} draw calls`, sum.on - sum.off < 1.5 && sum.calls <= 3, JSON.stringify(sum));

  // ---- Options → Graphics: Auto, Low, Medium, High, Ultra; a fixed level caps the options in effect
  await dbg('d.R.looksForce = null; d.R.looksOverride = null; return 1');
  const opts = JSON.parse(await dbg(`const o = d.S.opts; o.farLand = 3; o.shaders = true; const g = d.kk.graphics;
    d.openOptions(); const m = d.kk.menu, row = m.items().find((it) => it.label === 'Graphics'); m.choose('Graphics');
    const seen = []; for (const w of ['Low', 'Medium', 'High', 'Ultra', 'Auto']) { m.choose(w); seen.push(g.label()); }
    const page = m.page().title; m.close();
    return JSON.stringify({ seen, row: !!row, page })`));
  check(`Options → Graphics (the kit's selector) steps through ${opts.seen.join(', ')}`, opts.row && opts.page === 'Graphics' && opts.seen.join() === 'Low,Medium,High,Ultra,Auto (Ultra)', JSON.stringify(opts));
  await dbg("d.kk.graphics.set('low'); d.S.optsChanged = true; return 1"); await settle(3);
  const low = JSON.parse(await dbg('return JSON.stringify({ rich: d.R.rich, far: d.R.farland?.level, scale: d.kk.renderScale, mine: d.S.opts.shaders, farMine: d.S.opts.farLand })'));
  check('Graphics Low: Shaders off, distant land Near, a little less sharpness; your own options kept', !low.rich && low.far === 1 && low.scale === 0.8 && low.mine === true && low.farMine === 3, JSON.stringify(low));
  await dbg("d.kk.graphics.set('auto'); d.S.opts.farLand = 2; d.S.optsChanged = true; return 1"); await settle(3);
  const back = JSON.parse(await dbg('return JSON.stringify({ rich: d.R.rich, far: d.R.farland?.level, scale: d.kk.renderScale })'));
  check('…Auto again: all back as you chose', back.rich && back.far === 2 && back.scale === 1, JSON.stringify(back));
  check('no errors, and every shader compiled', !errors.length, errors.slice(0, 3).join(' | '));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
