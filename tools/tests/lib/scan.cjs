// Scanning a friend's invite, for the tests of it: a phone that has never opened the arcade, at the scanner, whose camera
// is a stand-in stream (see(P, code) shows it a code's QR); taps are counted from then on, and watch() notes every
// screen on the way. const { freshPhone, see, taps, watch, title } = scanner({ b, base, server, shot })
const { page } = require('./browser.cjs');

const PHONE = { width: 390, height: 844 };
const title = (P) => P.p.evaluate(() => document.querySelector('.fa-share:not([hidden]) .fa-sh-panel')?.innerText.replace(/\s+/g, ' ').trim() || '').catch(() => '');
const api = async (P, method, url, body) => P.p.evaluate(async ([m, u, d]) => (await import('/kit/vault-cloud.js')).cloud.request(m, u, d), [method, url, body]);

function scanner({ b, base, server, shot, o = {} }) {
  // A phone that has never been here, at the scanner, its camera seeing nothing yet. Taps are counted from then on.
  async function freshPhone(slow = 0) {
    const P = await page(b, PHONE, o);
    await P.p.addInitScript((slow) => {
      const real = window.fetch;                 // slow: the game isn't here yet when the code is read, and takes a while (it waits for "Joining <the game>…", not the "Joining…" as the code is looked up)
      if (slow) window.fetch = async (u, o) => { if (/\/games\/\w+\/.*check=/.test(String(u))) { while (!/Joining \S/.test(sessionStorage.seen || '')) await new Promise((r) => setTimeout(r, 50)); await new Promise((r) => setTimeout(r, slow)); } return real(u, o); };
      addEventListener('pointerdown', () => { sessionStorage.taps = 1 + Number(sessionStorage.taps || 0); }, true);
      addEventListener('keydown', () => { sessionStorage.taps = 1 + Number(sessionStorage.taps || 0); }, true);
      // every screen of the share panel, as the page itself sees it (one that comes and goes between two looks counts)
      new MutationObserver(() => {
        const t = document.querySelector('.fa-share:not([hidden]) .fa-sh-panel')?.innerText.replace(/\s+/g, ' ').trim(), seen = JSON.parse(sessionStorage.seen || '[]');
        if (t && !seen.includes(t)) { seen.push(t); sessionStorage.seen = JSON.stringify(seen); }
      }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
      const c = document.createElement('canvas'); c.width = c.height = 480;
      const g = c.getContext('2d');
      window.__camera = null;
      setInterval(() => { g.fillStyle = '#ddd'; g.fillRect(0, 0, 480, 480); if (window.__camera) g.drawImage(window.__camera, 90, 90, 300, 300); }, 60);
      const devices = navigator.mediaDevices || {};
      devices.getUserMedia = async () => c.captureStream(15);
      if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { value: devices });
    }, slow);
    await P.p.goto(`${base}index.html?server=${server}`);
    await P.p.click('.fa-share button:has-text("That’s me")', { timeout: 15000 });
    await P.p.click('.people-btn:has-text("Scan")');
    await P.p.waitForFunction(() => document.querySelector('.fa-sh-video')?.videoWidth > 0, null, { timeout: 8000 });
    return P;
  }
  const see = (P, code) => P.p.evaluate(async (t) => {
    const { qrCanvas } = await import('/kit/qr.js');
    sessionStorage.taps = 0; delete sessionStorage.seen;
    window.__camera = qrCanvas(`https://andrewbeers.me/fold-arcade/#w=${t}`, { px: 6 });
  }, code);
  const taps = (P) => P.p.evaluate(() => Number(sessionStorage.taps));
  const notices = (P) => P.p.evaluate(async () => (await import('/kit/notice.js')).notices()).catch(() => []);
  // Every screen that comes by on the way (the share panel's words, then the notices)
  async function watch(P, until_, ms) {
    const seen = new Set(), said = new Set(), end = Date.now() + ms;
    let ok = false, shown = false;
    while (Date.now() < end && !(ok = await until_())) {
      const t = await title(P);
      if (t && !seen.has(t.replace(/\d+/g, '#'))) { seen.add(t.replace(/\d+/g, '#')); if (/Getting/.test(t) && !shown) { shown = true; await shot(P, 'joining').catch(() => {}); } }
      for (const n of await notices(P)) said.add(n);
      await new Promise((r) => setTimeout(r, 80));
    }
    for (const t of JSON.parse(await P.p.evaluate(() => sessionStorage.seen || '[]').catch(() => '[]'))) if (!seen.has(t.replace(/\d+/g, '#'))) seen.add(t.replace(/\d+/g, '#'));
    return { ok, seen: [...seen], said: [...said] };
  }
  return { freshPhone, see, taps, watch };
}
module.exports = { scanner, title, api, PHONE };
