/**
 * http://localhost:3000       the landing page (../landing)
 * http://localhost:3000/app   the exported web app (../app/dist)
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const LANDING = join(root, 'landing');
const APP = join(root, 'app', 'dist');
const PORT = Number(process.env.PORT) || 3000;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
};

/** The file for `path` inside `base`, or null. Never leaves `base`. */
function fileIn(base, path) {
  const file = normalize(join(base, path));
  if (file !== base && !file.startsWith(base + sep)) return null;
  if (!existsSync(file)) return null;
  if (statSync(file).isFile()) return file;
  const index = join(file, 'index.html');
  return existsSync(index) ? index : null;
}

createServer((req, res) => {
  let path;
  try {
    path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end('Bad request');
    return;
  }

  const isApp = path === '/app' || path.startsWith('/app/');
  let file = isApp ? fileIn(APP, path.slice(4) || '/') : fileIn(LANDING, path);
  // Landing pages have clean addresses: /how serves how.html.
  if (!file && !isApp && !extname(path)) file = fileIn(LANDING, `${path}.html`);
  // App screens are client-side routes: serve the shell for anything without a file.
  if (!file && isApp && !extname(path)) file = fileIn(APP, '/index.html');
  if (!file) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
    return;
  }
  const size = statSync(file).size;
  const headers = {
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    'Cache-Control': 'no-cache',
    'Accept-Ranges': 'bytes',
  };
  // Video players ask for byte ranges; Safari will not play without them.
  const range = /^bytes=([0-9]+)-([0-9]*)$/.exec(req.headers.range ?? '');
  if (range) {
    const start = Number(range[1]);
    const end = Math.min(range[2] ? Number(range[2]) : size - 1, size - 1);
    if (start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
      return;
    }
    res.writeHead(206, {
      ...headers,
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': end - start + 1,
    });
    createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { ...headers, 'Content-Length': size });
  createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Landing  http://localhost:${PORT}`);
  console.log(`App      http://localhost:${PORT}/app`);
});
