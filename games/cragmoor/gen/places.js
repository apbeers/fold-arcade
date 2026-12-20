// Stage 'places': roads between settlements, the big places (mines, castles, fishing villages, mountain
// places, deep places, Great Libraries, Emberhold) and the small ones (camps, towers, docks, temples, the
// cottage where you begin...), sites.js buildSites. The eras' villages, towns and cities are the next
// stage's (settlements); buildSites leaves them to it.
import { buildSites } from '../sites.js';

export default {
  name: 'places',
  reads: ['places', 'villages', 'story', 'kinds', 'keep', 'names', 'palette'],
  chunk(ctx) { buildSites(ctx.seed, ctx.cx, ctx.cz, ctx.blocks, ctx.meta, ctx.cols); },
};
