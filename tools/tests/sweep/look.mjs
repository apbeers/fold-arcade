// Print the blocks round a spot, layer by layer (for looking into an issue the sweep found):
//   node tools/tests/sweep/look.mjs --era roman --seed 9001 --at -248,40,266 [--r 5] [--up 4] [--down 2]
import { Area, worldGen } from './lib.mjs';
import { BLOCKS } from '../../../games/cragmoor/defs.js';
const args = process.argv.slice(2);
const opt = (k, d = null) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const G = worldGen({ recipe: opt('recipe'), era: opt('era'), land: Number(opt('land', 4)) });
const area = new Area(Number(opt('seed', 9001)), G, { fix: args.includes('--fix') });
const [x, y, z] = opt('at').split(',').map(Number), r = Number(opt('r', 5));
const legend = new Map(); let next = 0;
const CH = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%&*+=?';
const ch = (id, m) => { if (id === 0) return '.'; const k = `${id}`; if (!legend.has(k)) legend.set(k, CH[next++ % CH.length]); return legend.get(k); };
for (let yy = y + Number(opt('up', 4)); yy >= y - Number(opt('down', 2)); yy--) {
  console.log(`y ${yy}   (x ${x - r}..${x + r} across, z ${z - r}..${z + r} down; * = the spot)`);
  for (let zz = z - r; zz <= z + r; zz++) {
    let row = '';
    for (let xx = x - r; xx <= x + r; xx++) { const id = area.get(xx, yy, zz); row += (xx === x && zz === z && yy === y) ? '*' : ch(id, area.getMeta(xx, yy, zz)); row += ' '; }
    console.log('  ' + row);
  }
}
console.log('spot:', BLOCKS[area.get(x, y, z)]?.key, 'meta', area.getMeta(x, y, z));
console.log([...legend].map(([id, c]) => `${c}=${BLOCKS[id]?.key}`).join(' '));
