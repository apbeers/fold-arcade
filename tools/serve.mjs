// Serves this checkout over HTTP for playing and testing: plain files, nothing built.
//
//   node tools/serve.mjs [port] [folder]      default: 8080 (0: any free port), this checkout; prints its address
//
// One server, two arcades, told apart by the name in the address, so each has its own saves and offline files:
//   http://127.0.0.1:<port>/   the arcade as players get it
//   http://localhost:<port>/   the same pages and kit with the games made for testing the platform
//                              (kit/tests/games/) in place of the arcade's
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listSource } from './games-list.mjs';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' };
const TEST_GAMES = 'kit/tests/games';

export function serve({ root = resolve(fileURLToPath(import.meta.url), '../..'), port = 0 } = {}) {
  let list = null;      // the test arcade's offline file list, made when first asked for
  const server = createServer(async (req, res) => {
    const testing = /^localhost(:|$)/.test(req.headers.host || '');
    let path;
    try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { path = null; }
    const no = (code) => { res.writeHead(code, { 'Content-Type': 'text/plain' }); res.end(String(code)); };
    if (path == null || path.split('/').includes('..') || !['GET', 'HEAD'].includes(req.method)) { no(400); return; }
    if (testing && path === '/files.json') {
      try { list ||= JSON.stringify((await import(join(root, 'tools/precache.mjs'))).buildManifest(TEST_GAMES)); } catch (e) { console.error(e); no(500); return; }
      res.writeHead(200, { 'Content-Type': TYPES['.json'] }); res.end(list); return;
    }
    if (!testing && path === '/games/games.js') {        // (as the games' about.json are now)
      let src;
      try { src = listSource(root); } catch (e) { console.error(e.message); no(500); return; }
      res.writeHead(200, { 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-cache' }); res.end(req.method === 'HEAD' ? '' : src); return;
    }
    if (testing && path.startsWith('/games/')) path = `/${TEST_GAMES}/${path.slice('/games/'.length)}`;
    let file = join(root, path), st;
    try { st = statSync(file); if (st.isDirectory()) st = statSync(file = join(file, 'index.html')); } catch { no(404); return; }
    const modified = new Date(Math.floor(st.mtimeMs / 1000) * 1000);
    const head = { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Last-Modified': modified.toUTCString() };
    if (Date.parse(req.headers['if-modified-since']) >= modified.getTime()) { res.writeHead(304, head); res.end(); return; }
    res.writeHead(200, { ...head, 'Content-Length': st.size });
    if (req.method === 'HEAD') { res.end(); return; }
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
  return new Promise((ok, bad) => { server.on('error', bad); server.listen(port, '127.0.0.1', () => ok({ server, port: server.address().port, close: () => server.close() })); });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [port = '8080', root] = process.argv.slice(2);
  const s = await serve({ port: Number(port), ...(root ? { root: resolve(root) } : {}) });
  console.log(`http://127.0.0.1:${s.port}/`);
}
