import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const UPLOADS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'uploads');

/** The app's request handler. */
export function handler(req, res) {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    return res.end('ok');
  }
  const m = req.method === 'GET' && req.url.match(/^\/files\/([^/?#]+)$/);
  if (m) {
    let name;
    try { name = decodeURIComponent(m[1]); } catch { name = ''; }
    const file = path.resolve(UPLOADS, name);
    if (!name || name.includes('/') || name.includes('\\') || path.dirname(file) !== UPLOADS || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404);
      return res.end('not found');
    }
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${path.basename(file)}"` });
    return fs.createReadStream(file).pipe(res);
  }
  res.writeHead(404);
  res.end('not found');
}

export const createServer = () => http.createServer(handler);
