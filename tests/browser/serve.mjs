// Serves dist/ under /omni/, the way GitHub Pages does.
import { createServer } from 'node:http'
import { readFileSync, existsSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2' }
export const serve = (port = 0) => new Promise(r => { const s = createServer((q, a) => { const u = new URL(q.url, 'http://x').pathname; if (!u.startsWith('/omni/')) { a.writeHead(404); return a.end() } let f = join('dist', normalize(u.slice(5))); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html'); if (!existsSync(f)) { a.writeHead(404); return a.end() } a.writeHead(200, { 'content-type': T[extname(f)] ?? 'application/octet-stream' }); a.end(readFileSync(f)) }); s.listen(port, () => r({ url: `http://localhost:${s.address().port}/omni/`, close: () => s.close() })) })
