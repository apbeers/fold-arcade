// Older data on a real phone's storage (kit/migrate.js, kit/migrations/legacy-fold-arcade.js; delete this test
// with the script): a phone that was used before the vault (localStorage 'fold-arcade.*' and the IndexedDB
// 'fold-arcade', seeded from the old key shapes, lib/legacy-phone.mjs) opens the arcade and everything is
// there: the old Cragmoor world opens and plays, scores, settings and favourites show, nothing old is
// deleted, a second launch imports nothing again, and a phone with nothing old is unaffected.
//
//   node tools/tests/browser/migrate.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, until, gameReady } = require('../lib/browser.cjs');

// into the page: typed arrays are { $ta, d: base64 }
const seed = (p, local, kv) => p.evaluate(async ({ local, kv }) => {
  const dec = (v) => {
    if (Array.isArray(v)) return v.map(dec);
    if (v && typeof v === 'object') {
      if (typeof v.$ta === 'string' && typeof v.d === 'string') {
        const bytes = Uint8Array.from(atob(v.d), (c) => c.charCodeAt(0));
        const T = v.$ta === 'ArrayBuffer' ? null : globalThis[v.$ta];
        return T ? new T(bytes.buffer, 0, bytes.byteLength / T.BYTES_PER_ELEMENT) : bytes.buffer;
      }
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dec(x)]));
    }
    return v;
  };
  for (const [k, t] of Object.entries(local)) localStorage.setItem(k, t);
  const db = await new Promise((res, rej) => { const r = indexedDB.open('fold-arcade', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  await new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); for (const [k, v] of kv) t.objectStore('kv').put(dec(v), k); t.oncomplete = res; t.onerror = () => rej(t.error); });
  db.close();
}, { local, kv });
const oldCounts = (p) => p.evaluate(async () => {
  const ls = Object.keys(localStorage).filter((k) => k.startsWith('fold-arcade.')).length;
  const db = await new Promise((res, rej) => { const r = indexedDB.open('fold-arcade'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const n = await new Promise((res) => { const q = db.transaction('kv').objectStore('kv').count(); q.onsuccess = () => res(q.result); });
  db.close();
  return { ls, kv: n };
});
const record = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('fa:platform/device/migrations') || 'null')?.v || null);
const dbg = (p, fn) => p.evaluate(async (src) => {
  const m = await import('/games/cragmoor/game.js');
  try { return await new Function('d', `return (async () => { ${src} })()`)(m._debug); } catch { return null; }
}, fn);

(async () => {
  const { legacyPhone, encodeKv } = await import('../lib/legacy-phone.mjs');
  const phone = await legacyPhone();
  const b = await launch();
  // This test is about what the old data becomes, not how the world looks. Software WebGL draws a Cragmoor
  // frame in about a second, so on a busy machine a world drawn at full quality takes longer than any fixed wait
  // to come up: Shaders and Shadows off, and 3D drawn only when asked (draw3d), as the other world tests do.
  const FAST = { fast3d: { shaders: false, shadows: false }, draws: 'asked' };

  // ---- a phone from before the vault
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true, ...FAST });
    await p.goto(BASE + 'kit/version.js');                       // the app's own origin, no app code running
    await seed(p, phone.local, encodeKv(phone.kv));
    const before = await oldCounts(p);
    check('the old phone is in place (old localStorage keys and database)', before.ls >= 20 && before.kv >= 10, JSON.stringify(before));

    await p.goto(BASE + 'play.html?g=cragmoor'); await gameReady(p);
    const open = await until(() => dbg(p, `return d.worldList().some((w) => w.id === ${JSON.stringify(phone.world.id)})`), 60000, 250);
    check('Cragmoor opens with the old world in its list', !!open);
    const r1 = await record(p);
    check('the migration is recorded, with what it did', r1?.layout === 1 && r1.ran?.['legacy-fold-arcade']?.result === 'imported' && r1.ran['legacy-fold-arcade'].verified > 20, JSON.stringify(r1?.ran));
    await dbg(p, `await d.switchWorld(${JSON.stringify(phone.world.id)});`);
    // (the wait ends as soon as the world is up; the long limit is only for a machine that is very busy)
    const up = await until(() => dbg(p, 'return d.S.phase === "play" && d.world.ready && !d.S.player.frozen'), 120000, 250);
    const [x, y, z] = phone.world.block;
    const blk = await dbg(p, `return [d.S.worldId, d.world.get(${x}, ${y}, ${z}), d.S.player.hp]`);
    check('the old world opens and plays: its placed block and health are as they were', up && blk?.[0] === phone.world.id && blk[1] === phone.world.blockId && blk[2] === phone.world.hp, `up ${up}, ${JSON.stringify(blk)}`);
    check('…and nothing is kept aside as unreadable', !(await dbg(p, 'return !!d.S.badNoted || !!d.worldList().find((w) => w.kept)')));
    check('no errors', !p.errors.length, p.errors.join('; '));

    // the home screen and Settings see the rest
    await p.goto(BASE + 'settings.html');
    const rest = await p.evaluate(async () => {
      const { vault } = await import('/kit/vault.js');
      return { fav: vault.get('platform', 'settings', 'favorites'), sound: vault.get('platform', 'settings', 'sound'), scores: vault.get('snake', 'scores', 'list'), keys: vault.get('platform', 'device', 'keys') };
    });
    check('settings, favourites, scores and keys carried over', rest.fav?.join() === 'snake,cragmoor' && rest.sound === false && rest.scores?.[0]?.score === 90 && rest.keys?.sens === 7, JSON.stringify(rest));
    check('…and the Settings page shows the sound switch off', await p.evaluate(() => document.getElementById('sound').checked === false));
    check('nothing old was deleted', JSON.stringify(await oldCounts(p)) === JSON.stringify(before), JSON.stringify(await oldCounts(p)));

    // a second launch: nothing imported again
    const at = (await record(p)).ran['legacy-fold-arcade'].at;
    await p.goto(BASE + 'play.html?g=snake'); await gameReady(p);
    await p.goto(BASE);
    await p.waitForTimeout(500);
    check('a second launch imports nothing again', (await record(p)).ran['legacy-fold-arcade'].at === at);
    check('…the old copies are still all there', JSON.stringify(await oldCounts(p)) === JSON.stringify(before));
    check('no errors anywhere', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }

  // ---- a phone with nothing old on it
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.goto(BASE + 'play.html?g=snake'); await gameReady(p);
    const r = await until(() => record(p), 30000);
    check('nothing old: the migration notes there was nothing and the arcade starts as usual', r?.layout === 1 && /nothing/.test(r.ran['legacy-fold-arcade'].result), JSON.stringify(r?.ran));
    const made = await p.evaluate(async () => (await indexedDB.databases?.())?.some((d) => d.name === 'fold-arcade'));
    check('…and no old-named database was made by looking', !made);
    check('no errors', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }
  await b.close();
  done();
})();
