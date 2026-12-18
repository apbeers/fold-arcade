// The sky for Shaders mode: single scattering through the air (Rayleigh for the blue,
// Mie for the haze around the sun), air mass from the sun's height (Kasten–Young), and
// ozone, which keeps twilight overhead blue-violet. The same model in GLSL (sky dome,
// fog, water reflections) and in JS (sunlight, sky light and cloud colours), so the
// world, the fog and the sky always agree. Values are linear and HDR (noon horizon ≈ 1).

const BR = [0.11, 0.30, 0.80];      // Rayleigh, relative per channel
const BM = 0.06;                    // Mie
const OZ = [0.06, 0.15, 0.007];     // ozone absorption
const KS = 0.22, KV = 0.45, KO = 0.6, GAIN = 1.3, G = 0.78, VP = 0.7;   // VP: view path, compressed
export const NIGHT_SKY = [0.0035, 0.006, 0.014];

const f = (x) => x.toFixed(4);
export const ATMOS_GLSL = `
const vec3 A_BR = vec3(${BR.map(f)});
const float A_BM = ${f(BM)};
const vec3 A_OZ = vec3(${OZ.map(f)});
float airMass(float sy) {
  float e = max(sy, -0.035);
  float deg = asin(min(1.0, e)) * 57.29578;
  return 1.0 / (max(e, 0.0) + 0.50572 * pow(max(deg + 6.07995, 0.5), -1.6364));
}
vec3 sunTransmit(float sy) {
  return exp(-((A_BR + A_BM) * ${f(KS)} + A_OZ * ${f(KO)}) * airMass(sy));
}
// sky radiance looking along d (unit) with the sun along s (unit); no sun disc or stars
vec3 atmos(vec3 d, vec3 s) {
  float mu = dot(d, s);
  float pR = 0.75 * (1.0 + mu * mu);
  float pM = ${f((1 - G * G) / (4 * Math.PI) * 3)} / pow(${f(1 + G * G)} - ${f(2 * G)} * mu, 1.5);
  vec3 ext = A_BR + A_BM;
  vec3 scat = (A_BR * pR + A_BM * pM) * sunTransmit(s.y) * (1.0 - exp(-ext * pow(airMass(d.y), ${f(VP)}) * ${f(KV)})) / ext;
  float up = clamp((s.y + 0.1) / 0.14, 0.0, 1.0);
  return scat * ${f(GAIN)} * up;
}
`;

function airMass(sy) {
  const e = Math.max(sy, -0.035);
  const deg = Math.asin(Math.min(1, e)) * 180 / Math.PI;
  return 1 / (Math.max(e, 0) + 0.50572 * Math.pow(Math.max(deg + 6.07995, 0.5), -1.6364));
}

// Light that reaches the ground from the sun, per channel (0..1).
export function sunTransmit(sy) {
  const am = airMass(sy);
  return BR.map((b, i) => Math.exp(-((b + BM) * KS + OZ[i] * KO) * am));
}

export function atmos(d, s) {
  const mu = d[0] * s[0] + d[1] * s[1] + d[2] * s[2];
  const pR = 0.75 * (1 + mu * mu);
  const pM = (1 - G * G) / (4 * Math.PI) * 3 / Math.pow(1 + G * G - 2 * G * mu, 1.5);
  const t = sunTransmit(s[1]), amV = Math.pow(airMass(d[1]), VP);
  const up = Math.min(1, Math.max(0, (s[1] + 0.1) / 0.14));
  return BR.map((b, i) => {
    const ext = b + BM;
    return (b * pR + BM * pM) * t[i] * (1 - Math.exp(-ext * amV * KV)) / ext * GAIN * up;
  });
}
