// Makes kit/vendor/three-gpu.min.js: Three.js with its WebGPU renderer, and the loaders and effects a game may use
// (kit/webgpu.js). Only for a new version or another effect: the result is committed, nobody needs this to play or build.
//
//   node tools/three-gpu.mjs <an empty folder to work in>        (gets three and esbuild from npm)
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const THREE = '0.187.0', ESBUILD = '0.28.2', dir = process.argv[2];
if (!dir) { console.error('usage: node tools/three-gpu.mjs <an empty folder to work in>'); process.exit(1); }
const run = (cmd, args) => execFileSync(cmd, args, { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] });
const addon = (names, from) => `export { ${names} } from 'three/addons/${from}.js';`;
writeFileSync(join(dir, 'entry.js'), [
  "export * from 'three/webgpu';", "export * as TSL from 'three/tsl';",
  addon('GLTFLoader', 'loaders/GLTFLoader'), addon('HDRLoader', 'loaders/HDRLoader'), addon('UltraHDRLoader', 'loaders/UltraHDRLoader'),
  addon('MeshoptDecoder', 'libs/meshopt_decoder.module'), addon('clone as cloneSkinned', 'utils/SkeletonUtils'),
  addon('CSMShadowNode', 'csm/CSMShadowNode'), addon('SkyMesh', 'objects/SkyMesh'),
  ...[['bloom', 'Bloom'], ['ao', 'GTAO'], ['denoise', 'Denoise'], ['fxaa', 'FXAA'], ['smaa', 'SMAA'], ['godrays', 'Godrays'], ['film', 'Film']].map(([n, f]) => addon(n, `tsl/display/${f}Node`)),
].join('\n'));
run('npm', ['init', '-y']);
run('npm', ['i', '--silent', `three@${THREE}`, `esbuild@${ESBUILD}`]);
run('npx', ['esbuild', 'entry.js', '--bundle', '--minify', '--format=esm', '--target=safari17', '--legal-comments=none', '--outfile=out.js']);
const out = new URL('../kit/vendor/three-gpu.min.js', import.meta.url);
writeFileSync(out, `/* three.js r${THREE.split('.')[1]} with its WebGPU renderer, TSL, glTF loading and the effects kit/webgpu.js names, MIT License, Copyright 2010-2025 three.js authors. https://threejs.org. Includes meshoptimizer decoder (MIT, Arseny Kapoulkine). Bundled and minified with esbuild: tools/three-gpu.mjs. */\n${readFileSync(join(dir, 'out.js'), 'utf8')}`);
