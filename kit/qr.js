// QR codes for the whole arcade, made and read in one place: the pairing screen (net.js), player cards,
// world invites and the scanner (share.js) all use it. Wraps the vendored maker and reader (vendor/qr.min.js).
//
//   qrMatrix(text, ecc = 'M')       { n, dark(x, y) }: the code's modules (pure: Node tests use it)
//   qrCanvas(text, { px, cls, ecc }) a <canvas> of it, white border included
//   readQR(rgba, w, h)               the text in a picture (RGBA bytes), or null
//   await readQRFromImage(file)      the text of the QR in a picture file (a photo or screenshot), or null; works
//                                    offline, the same reader as the camera's. Throws if the file isn't a picture
//   const cam = startCamera(video, { onCode(text), onFail(why) })   reads codes from the camera until
//                                    cam.stop(); onCode gets every code it sees (the caller decides which
//                                    it wants); why: 'none' (no camera here) | 'denied'

import { jsQR, qrcode } from './vendor/qr.min.js';

export function qrMatrix(text, ecc = 'M') {
  const qr = qrcode(0, ecc);
  qr.addData(String(text), 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  return { n, dark: (x, y) => qr.isDark(y, x) };
}

export function qrCanvas(text, { px = 4, cls = 'fa-qr', ecc = 'M' } = {}) {
  const m = qrMatrix(text, ecc), c = document.createElement('canvas');
  c.className = cls;
  c.width = c.height = (m.n + 8) * px;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
  for (let y = 0; y < m.n; y++) for (let x = 0; x < m.n; x++) if (m.dark(x, y)) g.fillRect((x + 4) * px, (y + 4) * px, px, px);
  return c;
}

export function readQR(rgba, w, h) {
  const hit = jsQR(rgba, w, h, { inversionAttempts: 'attemptBoth' });
  return hit ? hit.data : null;
}

// A picture file (photo library, files, a screenshot): drawn to a canvas, tried at a few sizes (a big photo's
// code can be too fine, a small one's too coarse for the reader), and in both colours.
export async function readQRFromImage(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch {
    bmp = await new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); res(img); };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('not a picture')); };
      img.src = url;
    });
  }
  const w0 = bmp.width || bmp.naturalWidth, h0 = bmp.height || bmp.naturalHeight;
  if (!w0 || !h0) throw new Error('not a picture');
  const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
  try {
    for (const max of [1600, 800, 400]) {
      const k = Math.min(1, max / Math.max(w0, h0));
      cv.width = Math.max(1, Math.round(w0 * k)); cv.height = Math.max(1, Math.round(h0 * k));
      g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);   // (a see-through picture reads on white)
      g.drawImage(bmp, 0, 0, cv.width, cv.height);
      const text = readQR(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height);
      if (text) return text;
      if (k === 1) break;
    }
  } finally { bmp.close?.(); }
  return null;
}

export function startCamera(video, { onCode, onFail = () => {} }) {
  let stream = null, timer = 0, stopped = false;
  const stop = () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); stream = null; };
  if (!navigator.mediaDevices?.getUserMedia) { onFail('none'); return { stop }; }
  navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then((s) => {
    if (stopped) { s.getTracks().forEach((t) => t.stop()); return; }
    stream = s; video.srcObject = s;
    const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
    const tick = () => {
      if (stopped) return;
      if (video.videoWidth) {
        const k = Math.min(1, 640 / video.videoWidth);
        cv.width = Math.round(video.videoWidth * k); cv.height = Math.round(video.videoHeight * k);
        g.drawImage(video, 0, 0, cv.width, cv.height);
        const hit = jsQR(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
        if (hit?.data) { try { onCode(hit.data); } catch (e) { console.warn(e); } }
      }
      if (!stopped) timer = setTimeout(tick, 120);
    };
    tick();
  }).catch((e) => onFail(e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError' ? 'none' : 'denied'));
  return { stop };
}
