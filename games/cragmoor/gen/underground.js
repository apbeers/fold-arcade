// Stage 'underground': the kinds of cave (lush, dripstone, crystal), lava tubes lined with basalt and
// underground lakes. Land 3's own code (gen3.js underground, frozen with land 3), used as it is.
import { underground } from '../gen3.js';

export default {
  name: 'underground',
  reads: ['underground'],
  chunk(ctx) { if (ctx.G.underground > 0) underground(ctx.seed, ctx.cx, ctx.cz, ctx.blocks, ctx.cols, ctx.tops, ctx.G.underground); },
};
