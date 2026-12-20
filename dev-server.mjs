// Local test server: static files + the same API as Netlify (data kept in ./.data).
// Usage:  ADMIN_PASSWORD=your-test-password node dev-server.mjs     (PowerShell: $env:ADMIN_PASSWORD="..."; node dev-server.mjs)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.CMS_LOCAL = '1';
const root = path.dirname(fileURLToPath(import.meta.url));
const site = path.join(root, 'site');
const port = Number(process.env.PORT || 8888);
const { default: api } = await import('./netlify/functions/api.mjs');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.pdf': 'application/pdf', '.md': 'text/markdown' };

http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://${req.headers.host}`);
  if (u.pathname.startsWith('/api/')) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const r = await api(new Request(u, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body }), { ip: req.socket.remoteAddress });
    const headers = {}; r.headers.forEach((v, k) => { headers[k] = v; });
    const sc = r.headers.getSetCookie?.(); if (sc?.length) headers['set-cookie'] = sc;
    res.writeHead(r.status, headers); res.end(Buffer.from(await r.arrayBuffer())); return;
  }
  let p = decodeURIComponent(u.pathname);
  if (p.startsWith('/p/')) p = '/page.html';
  if (p === '/admin' || p === '/admin/') p = '/admin/index.html';
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(site, path.normalize(p));
  if (!file.startsWith(site) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('Not found'); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`Site: http://127.0.0.1:${port}   Admin: http://127.0.0.1:${port}/admin`));
