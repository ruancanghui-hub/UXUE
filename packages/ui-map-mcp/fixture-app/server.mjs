import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT || 4177);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

const routes = {
  '/': 'index.html',
  '/orders': 'orders.html',
  '/orders/detail': 'order-detail.html',
  '/me': 'me.html'
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const path = url.pathname.replace(/\/$/, '') || '/';
  const file = routes[path] ?? (path.startsWith('/') ? path.slice(1) : path);
  const abs = join(__dirname, file.endsWith('.html') || file.includes('.') ? file : `${file}.html`);
  try {
    const data = await readFile(abs);
    res.writeHead(200, { 'Content-Type': MIME[extname(abs)] || 'text/plain; charset=utf-8' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Not found: ${path}`);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  process.stdout.write(`fixture-app http://127.0.0.1:${PORT}\n`);
});
