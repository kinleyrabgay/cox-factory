import http from 'node:http';

/** The app's request handler. */
export function handler(req, res) {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    return res.end('ok');
  }
  res.writeHead(404);
  res.end('not found');
}

export const createServer = () => http.createServer(handler);
