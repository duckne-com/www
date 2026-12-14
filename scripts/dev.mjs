#!/usr/bin/env node
/**
 * Local server for site/, resolving paths the way GitHub Pages does, with live reload:
 *
 *   npm run dev                # http://localhost:8090
 *   PORT=3000 npm run dev
 *
 * - /privacy-policy serves privacy-policy/index.html (also privacy-policy.html), like Pages.
 * - A missing page answers 404 with site/404.html.
 * - Saving any file under site/ reloads open pages (a small script added to HTML responses only
 *   here; the files on disk are untouched).
 * No dependencies: Node's http, fs and fs.watch.
 */
import { createReadStream, watch } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';

import { resolvePath, root } from './site.mjs';

const port = Number(process.env.PORT ?? 8090);
const host = process.env.HOST ?? '127.0.0.1';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

const RELOAD = '/__reload';
const RELOAD_SCRIPT = `<script>new EventSource('${RELOAD}').onmessage = () => location.reload();</script>`;

const clients = new Set();

async function send(res, file, status = 200) {
  const type = TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', 'no-store');
  if (type.startsWith('text/html')) {
    const html = await readFile(file, 'utf8');
    const body = html.includes('</body>') ? html.replace('</body>', `${RELOAD_SCRIPT}</body>`) : html + RELOAD_SCRIPT;
    res.writeHead(status);
    res.end(body);
    return;
  }
  res.writeHead(status);
  createReadStream(file).pipe(res);
}

const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');
  if (pathname === RELOAD) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write(': connected\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  // Pages redirects a directory without its trailing slash; do the same so relative links behave.
  const file = resolvePath(pathname);
  const dir = path.join(root, pathname);
  if (file && !pathname.endsWith('/') && file === path.join(dir, 'index.html') && pathname !== '/') {
    res.writeHead(301, { Location: `${pathname}/` });
    res.end();
    return;
  }
  try {
    if (file) await send(res, file);
    else await send(res, path.join(root, '404.html'), 404);
    console.log(`${file ? 200 : 404} ${pathname}`);
  } catch (error) {
    res.writeHead(500);
    res.end(String(error));
  }
});

let pending = null;
watch(root, { recursive: true }, (_event, name) => {
  clearTimeout(pending);
  pending = setTimeout(() => {
    console.log(`changed ${name ?? ''}: reloading ${clients.size} page(s)`);
    for (const client of clients) client.write('data: reload\n\n');
  }, 80);
});

server.listen(port, host, () => {
  console.log(`www: serving ${path.relative(process.cwd(), root) || '.'} at http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
  console.log('     edit a file under site/ and open pages reload');
});
