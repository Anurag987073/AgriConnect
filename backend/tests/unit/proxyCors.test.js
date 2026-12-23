import test from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = 'x'.repeat(40);
process.env.CLIENT_ORIGINS = 'https://app.example.com';
process.env.TRUST_PROXY = '1';
const { default: app } = await import('../../app.js');
const { env } = await import('../../config/env.js');

test('TRUST_PROXY is read as a proxy count', () => {
  assert.equal(env.trustProxy, 1);
  assert.equal(app.get('trust proxy'), 1);
});

test('a disallowed browser origin gets a clean 403, not a 500', async () => {
  const server = app.listen(0);
  try {
    const url = `http://127.0.0.1:${server.address().port}/api/health`;
    const bad = await fetch(url, { headers: { Origin: 'https://evil.example' } });
    assert.equal(bad.status, 403);
    const good = await fetch(url, { headers: { Origin: 'https://app.example.com' } });
    assert.equal(good.status, 200);
    assert.equal(good.headers.get('access-control-allow-origin'), 'https://app.example.com');
  } finally { server.close(); }
});
