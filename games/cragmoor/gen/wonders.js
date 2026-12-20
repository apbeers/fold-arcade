// Stage 'wonders': the chunk's wonder of nature, if it has one (wonders.js: geysers, vents, sinkholes and
// cenotes, arches, stone bridges, sea stacks and arches, waterfalls, boulders, fallen logs).
import { wonderAt, buildWonder } from '../wonders.js';

export default {
  name: 'wonders',
  reads: ['wonders', 'volcanic', 'wkinds'],
  chunk(ctx) { const ws = wonderAt(ctx.seed, ctx.cx, ctx.cz); if (ws) buildWonder(ctx.w, ws, ctx.colAt); },
};
