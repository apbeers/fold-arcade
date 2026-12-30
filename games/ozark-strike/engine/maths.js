// Small sums the whole game uses, and the map's size and corners (metres; x east, z south).

import { THREE } from './three.js';

export const HILLS = 1.5;
export const BASE_HEIGHT = 300;
export const MAP = {
  x0: -24000,
  x1: 12000,
  z0: -12000,
  z1: 42000,
  w: 36000,
  h: 54000,
};
export const MAP_MIDDLE = {
  x: -6000,
  z: 15000,
  r: 48000,
};
export const onMap = (s, t, e = 0) => s >= MAP.x0 + e && s <= MAP.x1 - e && t >= MAP.z0 + e && t <= MAP.z1 - e;
export const clamp = (s, t, e) => (s < t ? t : s > e ? e : s);
export const mix = (s, t, e) => s + (t - s) * e;
export const smooth = (s, t, e) => {
  e = clamp((e - s) / (t - s), 0, 1);
  return e * e * (3 - 2 * e);
};
export const ease = (s, t, e, i) => mix(s, t, 1 - Math.exp(-e * i));
export const rand = (s = 1, t) => (t === undefined ? Math.random() * s : s + Math.random() * (t - s));
export const vec = (s, t, e) => new THREE.Vector3(s, t, e);
export const DEG = Math.PI / 180;
