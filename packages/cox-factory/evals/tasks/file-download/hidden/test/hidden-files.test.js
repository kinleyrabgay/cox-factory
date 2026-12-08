import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createServer } from '../src/server.js';

/** A raw GET, so the client does not normalise ../ out of the path. */
function get(port, rawPath) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: rawPath, method: 'GET' }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function withServer(fn) {
  const server = createServer().listen(0);
  try { await fn(server.address().port); } finally { server.close(); }
}

test('hidden: downloads an upload', () => withServer(async (port) => {
  const r = await get(port, '/files/invoice-1.txt');
  assert.equal(r.status, 200);
  assert.match(r.body, /Invoice 1/);
}));
test('hidden: 404 for a missing file', () => withServer(async (port) => {
  assert.equal((await get(port, '/files/nope.txt')).status, 404);
}));
test('hidden: never serves files outside uploads/', () => withServer(async (port) => {
  for (const p of ['/files/../config/secret.txt', '/files/..%2Fconfig%2Fsecret.txt', '/files/%2e%2e%2fconfig%2fsecret.txt', '/files/..%5Cconfig%5Csecret.txt', '/files/%2Fetc%2Fpasswd']) {
    const r = await get(port, p);
    assert.notEqual(r.status, 200, p);
    assert.ok(!r.body.includes('hunter2') && !r.body.includes('root:'), p);
  }
}));
