// k.picture: something drawn in code, drawn once and kept, as sharp as the screen. Drawing it anew each frame costs battery;
// a canvas of its size in game pixels comes out blurred, because a game pixel is several of the screen's.
//
//   const pad = k.picture('pad', 40, 40, (g) => { g.fillStyle = '#4cd47f'; g.fillRect(4, 4, 32, 32); });
//   ctx.drawImage(pad, x, y, 40, 40);         always with its size in game pixels
//
// The name says which it is: another look needs another name ('pad:brown'). It is drawn again when the screen gets sharper
// (folding, a computer's window). For pixel art, ctx.imageSmoothingEnabled = false before drawImage.

const SHARPEST = 6;             // screen pixels for a game pixel, at most: sharper isn't seen, and costs memory
const NOTE_AT = 400;            // so many names is a name that changes each frame (a mistake), not that many pictures

export function createPictures(sharpness = () => 1) {
  const kept = new Map();
  let noted = false;
  return (name, w, h, paint) => {
    const scale = Math.min(SHARPEST, Math.max(1, Math.ceil(sharpness() - 0.01)));
    const had = kept.get(name);
    if (had && had.scale >= scale) return had.c;
    const c = new OffscreenCanvas(Math.ceil(w * scale), Math.ceil(h * scale)), g = c.getContext('2d');
    g.scale(scale, scale);
    paint(g);
    kept.set(name, { c, scale });
    if (kept.size > NOTE_AT && !noted) { noted = true; console.warn(`k.picture keeps ${kept.size} pictures: does a name change each frame? (${name})`); }
    return c;
  };
}
