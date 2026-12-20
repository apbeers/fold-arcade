// Run-length coding of a chunk's blocks and meta for saves (pure, no imports: world.js and the
// simulation worker use it). A saved chunk is { b, m }: blocks and meta, each as [value, count, value,
// count, ...] in a Uint16Array (every world format has stored them so).

export function rle(a) {
  const out = [];
  for (let i = 0; i < a.length;) {
    const v = a[i]; let n = 1;
    while (i + n < a.length && a[i + n] === v && n < 65535) n++;
    out.push(v, n);
    i += n;
  }
  return Uint16Array.from(out);
}
export function unrle(r, len, Type = Uint8Array) {
  const a = new Type(len);
  let p = 0;
  for (let i = 0; i < r.length; i += 2) { a.fill(r[i], p, p + r[i + 1]); p += r[i + 1]; }
  return a;
}
