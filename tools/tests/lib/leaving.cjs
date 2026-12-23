// What a page still had open when it was left, for the tests of leaving one (kit/leaving.js): spy(ctx) before the first page,
// ready(p) just before going, then none(await behind(p)) on the next page.
const { until } = require('./browser.cjs');

// Counts what the page still has open once everything has heard that it's going. t.slow: a write takes 1.5 s;
// t.never: none is ever finished (both kept busy, as an old phone's storage)
const spy = (ctx) => ctx.addInitScript(() => {
  const open = new Set(), txs = new Set(), O = IDBFactory.prototype.open, T = IDBDatabase.prototype.transaction, C = IDBDatabase.prototype.close, M = sessionStorage;
  IDBFactory.prototype.open = function (...a) { const q = O.apply(this, a); q.addEventListener('success', () => open.add(q.result)); return q; };
  IDBDatabase.prototype.close = function () { open.delete(this); return C.call(this); };
  IDBDatabase.prototype.transaction = function (s, mode, ...r) {
    const t = T.call(this, s, mode, ...r);
    txs.add(t);
    for (const e of ['complete', 'abort']) t.addEventListener(e, () => txs.delete(t));
    const abort = t.abort.bind(t); t.abort = () => { txs.delete(t); abort(); };
    const how = /play/.test(location.pathname) && M.getItem('t.how');
    if (mode === 'readwrite' && how) { const t0 = performance.now(), st = t.objectStore([].concat(s)[0]); (function more() { if (how === 'never' || performance.now() - t0 < 1500) { try { st.count('?').onsuccess = more; } catch { /* over */ } } })(); }
    return t;
  };
  addEventListener('pagehide', () => { M.setItem('t.open', JSON.stringify({ conns: open.size, txs: txs.size, from: location.pathname })); });
  // (after every listener of the page's own: ready(p) puts it last, just before a page is left)
  const mine = () => M.setItem('t.open', JSON.stringify({ conns: open.size, txs: txs.size, last: true, from: location.pathname }));
  window.__last = () => { removeEventListener('pagehide', mine); addEventListener('pagehide', mine); };
});
const behind = (p) => p.evaluate(() => JSON.parse(sessionStorage.getItem('t.open')));
// what the page was saving is saved, and the count is taken last of all when it's left
const ready = (p) => p.evaluate(async () => { await (await import('/kit/vault.js')).vault.idle(); window.__last(); });
const menuItem = (p, label) => p.evaluate((l) => { const b = [...document.querySelectorAll('#fa-menu button')].find((x) => x.textContent.includes(l)); b?.click(); return !!b; }, label);
const atHome = (p) => until(() => p.evaluate(() => document.querySelectorAll('#games .game').length > 0).catch(() => 0), 15000);
const none = (x) => x && x.last && x.conns === 0 && x.txs === 0;

module.exports = { spy, behind, ready, menuItem, atHome, none };
