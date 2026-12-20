// 3D view: the colours of block light (pure, no imports: mesh.js in the world worker and the bots read it).
// Torches, lanterns, fires and lamps burn warm orange, lava and magma red-orange, glowcaps cool teal, crystals
// blue, glowberries yellow-green, the enchanting table violet... Each light's colour spreads with its light in the
// world worker's flood fill (mesh.js computeLight: a cell takes the colour of the brightest light reaching it),
// and each vertex gets the colour of the light round it, mixed by how bright each is. Stored as two numbers (an
// opponent pair: red against green, red and green against blue, kept as the difference from a torch's), so colours
// mix smoothly across a face; the world shader turns it back into a colour (LAMP_GLSL), with Shaders on only (Shaders
// off keeps one torch colour). Kept in the spare bits of each vertex's tile number: the meshes are no bigger.

// Linear RGB, brightest channel 1. The default (any glowing block not listed) is a torch's.
const WARM = [1, 0.5, 0.17];
const C = {
  20: WARM, 42: WARM, 110: WARM, 117: [1, 0.6, 0.26], 308: [1, 0.46, 0.12], 26: [1, 0.42, 0.12], 103: [1, 0.55, 0.22],   // torch, lantern, campfire, lamp, fire, forge, cooking pot
  297: [1, 0.3, 0.06], 37: [1, 0.26, 0.05],                     // lava, magma
  43: [0.5, 1, 0.55],                                            // glowgel
  111: [0.42, 0.72, 1], 307: [0.45, 0.78, 1], 338: [0.6, 0.6, 1], // crystal, crystal bud, storm glass
  331: [1, 0.42, 0.62],                                          // heart crystal
  125: [0.3, 0.92, 1],                                           // glowcap (cave glowroot)
  305: [0.86, 1, 0.42],                                          // glowberry vine
  18: [1, 0.82, 0.38], 300: [0.62, 0.82, 1],                     // sunstone, skyiron
  124: [0.72, 0.45, 1],                                          // enchanting table (soul light)
};
export const lampRGB = (id) => C[id] || WARM;
// rgb -> the opponent pair of its hue (the colour scaled to r + g + b = 1: red against green, red and green against
// blue)
const opp = ([r, g, b]) => { const s = r + g + b || 1; return [(r - g) / s, ((r + g) / 2 - b) / s]; };
const W0 = opp(WARM);
// rgb -> the pair as it is kept: two bytes 0..255, 128 128 a torch's colour (the difference from it, in 127ths of 2)
export function encodeLamp(rgb) {
  return opp(rgb).map((o, i) => Math.max(1, Math.min(255, Math.round(128 + (o - W0[i]) * 63.5))));
}
// the pair -> rgb, brightest channel 1 (the same sum as LAMP_GLSL)
export function decodeLamp(a, b) {
  const o1 = (a - 128) / 63.5 + W0[0], o2 = (b - 128) / 63.5 + W0[1], s = (1 + o2) / 1.5;
  const c = [(s + o1) / 2, (s - o1) / 2, 1 - s].map((x) => Math.max(0, x)), m = Math.max(...c, 1e-6);
  return c.map((x) => x / m);
}
// a packed pair (a | b << 8) per block id that glows, 0 for the rest (mesh.js seeds the flood with it)
export function lampTable(EMIT) {
  const t = new Uint16Array(EMIT.length);
  for (let id = 0; id < EMIT.length; id++) if (EMIT[id]) { const [a, b] = encodeLamp(lampRGB(id)); t[id] = a | (b << 8); }
  return t;
}
// a torch's colour (and where there's no block light)
export const NEUTRAL = 128 | (128 << 8);
// A vertex keeps its colour in the spare high bits of its tile number (mesh.js Buf: tiles take 9 bits), as one of
// 11 x 11 steps of the pair round a torch's (step 5, 8): code = i + j * 11 (0..120). The vertex shader splits it off
// (vLamp: i, j), so colours still blend smoothly across a face.
const STEP = [0.2, 0.17], MID = [5, 8];
export const LAMP_BITS = 9, NEUTRAL_CODE = MID[0] + MID[1] * 11;
export function lampCode(packed) {
  const q = (v, k) => Math.max(0, Math.min(10, Math.round(MID[k] + (v - 128) / 63.5 / STEP[k])));
  return q(packed & 255, 0) + q(packed >> 8, 1) * 11;
}
// a code back to the colour (as the shader does)
export function codeRGB(code) {
  const i = code % 11, j = Math.floor(code / 11);
  return decodeLamp(128 + (i - MID[0]) * STEP[0] * 63.5, 128 + (j - MID[1]) * STEP[1] * 63.5);
}
export const LAMP_GLSL = `
vec3 lampCol(vec2 p) {
  float o1 = (p.x - ${MID[0].toFixed(1)}) * ${STEP[0].toFixed(3)} + ${W0[0].toFixed(4)}, o2 = (p.y - ${MID[1].toFixed(1)}) * ${STEP[1].toFixed(3)} + ${W0[1].toFixed(4)};
  float s = (1.0 + o2) / 1.5;
  vec3 c = max(vec3((s + o1) * 0.5, (s - o1) * 0.5, 1.0 - s), 0.0);
  return c / max(c.r, max(c.g, max(c.b, 1e-4)));
}`;
