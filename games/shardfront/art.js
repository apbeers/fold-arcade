// Shardfront's models and materials, loaded from art/ (made by tools/art/shardfront.py) and ready to draw many at once.
// loadArt gives { shapes: { 'trooper.body': geometry, … }, mats: { trooper, … }, land, sky }. A piece's `-low` is the same
// with fewer triangles, for far away.

const MODELS = ['trooper', 'buggy', 'skitter', 'lancer', 'nest', 'gunview', 'rocks', 'base'];
const GLASS = new Set(['skitter', 'lancer', 'nest']), DULL = new Set(['rocks']);

export async function loadArt(three) {
  const { THREE: T } = three, { TSL } = T, at = (name) => new URL(`./art/${name}`, import.meta.url);
  const picture = async (name, o) => { const t = await three.texture(at(`${name}.webp`), o); t.flipY = !!o?.sky; return t; };
  const shapes = {}, mats = {};
  const [land, sky] = await Promise.all([
    Promise.all(['sand', 'stone'].map(async (n) => ({ color: await picture(`${n}-color`, { color: true, repeat: true }), normal: await picture(`${n}-normal`, { repeat: true }) }))),
    picture('sky', { color: true, sky: true }),
    ...MODELS.map(async (name) => {
      const [model, map, normalMap, orm, glow] = await Promise.all([
        three.model(at(`${name}.glb`)), picture(`${name}-color`, { color: true }), picture(`${name}-normal`), picture(`${name}-orm`),
        DULL.has(name) ? null : picture(`${name}-glow`, { color: true })]);
      model.scene.traverse((o) => { if (o.isMesh) shapes[`${name}.${o.name}`] = o.geometry; });
      const m = mats[name] = new T.MeshStandardNodeMaterial({ map, normalMap, aoMap: orm, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1 });
      if (glow) { m.emissiveMap = glow; m.emissive = new T.Color('#ffffff'); m.emissiveIntensity = 3.2; }
      if (GLASS.has(name)) glassy(T, TSL, m, map, glow);
    }),
  ]);
  sky.mapping = T.EquirectangularReflectionMapping;
  return { shapes, mats, land: { sand: land[0], stone: land[1] }, sky };
}

// Glass without seeing through it (that costs a phone too much): deep in the middle, lit from inside, bright where it
// turns away from the eye, and the sky in its faces.
function glassy(T, TSL, m, map, glow) {
  const { color, float, normalView, positionViewDirection, positionWorld, texture, time, uniform } = TSL;
  const turned = float(1).sub(normalView.dot(positionViewDirection).abs()).pow(2.4);
  const tint = texture(map).rgb;
  m.colorNode = tint.mul(tint).mul(1.1);
  m.roughnessNode = float(0.09); m.metalnessNode = float(0.25);
  const pulse = positionWorld.y.mul(1.7).add(time.mul(1.5)).sin().mul(0.25).add(0.75);
  m.emissiveNode = color('#46e6cd').mul(turned).mul(0.62).add(texture(glow).rgb.mul(0.8).mul(pulse)).add(tint.mul(0.1)).mul(uniform(1));
}

// The ground: rippled sand, broken stone where it is steep or high, each picture laid twice at different sizes so that
// it never shows that it repeats. `tint` is a colour per corner.
export function groundMaterial(T, land) {
  const { attribute, float, mix, mx_noise_float, normalMap, normalWorldGeometry, positionWorld, smoothstep, texture, vec3 } = T.TSL;
  const p = positionWorld.xz, m = new T.MeshStandardNodeMaterial({ metalness: 0 });
  const two = (t, a, b, k) => mix(texture(t, p.mul(a)), texture(t, p.yx.mul(b)), k);
  const patch = smoothstep(-0.3, 0.5, mx_noise_float(p.mul(0.09)));
  const steep = smoothstep(0.86, 0.66, normalWorldGeometry.y.add(mx_noise_float(p.mul(0.7)).mul(0.08)));
  const side = positionWorld.xy.add(positionWorld.zy).mul(0.11);
  m.colorNode = mix(two(land.sand.color, 0.14, 0.047, patch.mul(0.6).add(0.2)).rgb, texture(land.stone.color, side).rgb, steep).mul(attribute('color', 'vec3'));
  const bumps = mix(two(land.sand.normal, 0.14, 0.047, float(0.35)).rgb, texture(land.stone.normal, side).rgb, steep);
  m.normalNode = normalMap(bumps, vec3(1.1, 1.1, 1).xy);
  m.roughnessNode = float(0.94);
  return m;
}

// The baked rocks up close: the stone picture over them, fine, so that they hold up when you stand beside one.
export function closeStone(T, m, land) {
  const { normalWorldGeometry, positionWorld, texture, mix, abs, mx_noise_float, vec3 } = T.TSL, p = positionWorld.mul(0.24), n = abs(normalWorldGeometry);
  const over = mix(mix(texture(land.stone.color, p.xy), texture(land.stone.color, p.zy), n.x.greaterThan(n.z).select(1, 0)), texture(land.stone.color, p.xz), n.y.greaterThan(0.75).select(1, 0)).rgb;
  // (of the stone picture only its light and dark, so the rocks don't come out twice as red)
  const grey = over.dot(vec3(0.3, 0.55, 0.15)), bands = mx_noise_float(vec3(positionWorld.x.mul(0.05), positionWorld.y.mul(1.5), positionWorld.z.mul(0.05))).mul(0.16).add(1);
  m.colorNode = texture(m.map).rgb.mul(grey.pow(1.25).mul(5.2)).mul(vec3(1.02, 1.17, 1.2)).mul(bands);
}
