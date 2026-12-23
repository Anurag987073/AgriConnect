import test from 'node:test';
import assert from 'node:assert/strict';
import { createVoiceSession, farmerVariables, safeWsUrl, cleanVar } from '../../services/voice/omnidimClient.js';

const base = 'https://backend.omnidim.io/api/v1';
const okBody = { session_id: 4521, token: 'sess_secret', expires_at: '2026-11-02T12:15:00Z', ws_url: 'wss://live.omnidim.io/chat/start_voice_chat?request_token=sess_secret' };
const reply = (status, body) => async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('sends the documented request and returns only what the browser needs', async () => {
  let seen;
  const fetchImpl = async (url, init) => { seen = { url, init }; return new Response(JSON.stringify(okBody), { status: 201 }); };
  const out = await createVoiceSession({ apiKey: 'KEY', agentId: 277963, baseUrl: base, customVariables: { farmer_name: 'Asha' }, metadata: { user_id: 'u1' }, fetchImpl });
  assert.equal(seen.url, `${base}/sessions/create`);
  assert.equal(seen.init.method, 'POST');
  assert.equal(seen.init.headers.Authorization, 'Bearer KEY');
  assert.deepEqual(JSON.parse(seen.init.body), { agent_id: 277963, type: 'voice', custom_variables: { farmer_name: 'Asha' }, metadata: { user_id: 'u1' } });
  assert.deepEqual(Object.keys(out).sort(), ['expiresAt', 'sessionId', 'wsUrl']);
  assert.ok(!JSON.stringify(out).includes('KEY'));
});

test('documented error statuses become safe farmer-facing errors', async () => {
  const run = (status) => createVoiceSession({ apiKey: 'KEY', agentId: 1, baseUrl: base, fetchImpl: reply(status, { error: 'secret detail about balance 0.00' }) }).catch((e) => e);
  const origError = console.error; console.error = () => {};
  try {
    for (const [status, want] of [[401, 503], [402, 503], [404, 503], [429, 429], [400, 502], [500, 502]]) {
      const e = await run(status);
      assert.equal(e.status, want, `status ${status}`);
      assert.ok(!/balance|key|secret/i.test(e.message), `message leaks details for ${status}: ${e.message}`);
    }
  } finally { console.error = origError; }
});

test('network failure, bad JSON and a foreign ws_url are all refused', async () => {
  assert.equal((await createVoiceSession({ apiKey: 'K', agentId: 1, baseUrl: base, fetchImpl: async () => { throw new Error('down'); } }).catch((e) => e)).status, 502);
  assert.equal((await createVoiceSession({ apiKey: 'K', agentId: 1, baseUrl: base, fetchImpl: async () => new Response('not json', { status: 201 }) }).catch((e) => e)).status, 502);
  for (const ws_url of ['wss://evil.example/x', 'ws://live.omnidim.io/x', 'https://live.omnidim.io/x', 'wss://omnidim.io.evil.example/x', undefined, '']) {
    assert.equal((await createVoiceSession({ apiKey: 'K', agentId: 1, baseUrl: base, fetchImpl: reply(201, { ...okBody, ws_url }) }).catch((e) => e)).status, 502, String(ws_url));
  }
});

test('not configured: refuses before any network call', async () => {
  let called = false;
  const e = await createVoiceSession({ apiKey: '', agentId: 277963, baseUrl: base, fetchImpl: async () => { called = true; } }).catch((x) => x);
  assert.equal(e.status, 503); assert.equal(called, false);
  assert.equal((await createVoiceSession({ apiKey: 'K', agentId: 0, baseUrl: base }).catch((x) => x)).status, 503);
});

test('ws_url check accepts omnidim.io hosts only', () => {
  assert.ok(safeWsUrl(okBody.ws_url));
  assert.equal(safeWsUrl('wss://notomnidim.io/x'), null);
  assert.equal(safeWsUrl('garbage'), null);
});

test('variables for the agent: first name and place only, cleaned, no contact details', () => {
  const v = farmerVariables({ name: 'Asha  <b>Devi</b>', email: 'a@b.com', phone: '9876543210', village: 'Rasulpur', district: 'Meerut', state: 'Uttar Pradesh', language: 'hi' }, new Date('2026-11-02T00:00:00Z'));
  assert.deepEqual(v, { farmer_name: 'Asha', village: 'Rasulpur', district: 'Meerut', state: 'Uttar Pradesh', app_language: 'Hindi', today: '2026-11-02' });
  assert.ok(!JSON.stringify(v).includes('a@b.com') && !JSON.stringify(v).includes('9876543210'));
  assert.deepEqual(farmerVariables({ name: '' }, new Date('2026-11-02T00:00:00Z')), { app_language: 'English', today: '2026-11-02' });
  assert.equal(cleanVar('a{{x}}\nb'.padEnd(200, 'z')).length <= 80, true);
  assert.ok(!/[{}<>\n]/.test(cleanVar('a{{x}}\nb<i>')));
});
