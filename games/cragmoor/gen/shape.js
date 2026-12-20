// Stage 'shape': the land's shape, climate and kinds of land, rivers and lakes, for each column of the chunk
// (land2.js column2, land 3's shape: continents, ranges, rivers from head pools, lakes and oases, volcanoes,
// star craters, salt flats, basalt coasts). Everything after reads ctx.cols.
import { CHUNK } from '../defs.js';
import { column } from '../gen.js';

export default {
  name: 'shape',
  reads: ['size', 'variety', 'ocean', 'mountains', 'rivers', 'lakes', 'biomes', 'volcanic', 'wonders'],
  chunk(ctx) {
    const { seed, x0, z0, cols, G } = ctx;
    for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) cols[x + z * CHUNK] = column(seed, x0 + x, z0 + z, G);
  },
};
