// Needs a throwaway MongoDB: TEST_MONGODB_URI=mongodb://127.0.0.1:27017/agriconnect_test npm test
// Skipped when TEST_MONGODB_URI is not set. It wipes users and notifications in that database.
// Omni Dimension is never contacted: the one request the code makes to omnidim.io is answered by a fake in this file,
// so this test costs nothing and needs no API key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { proofs, phoneFor } from '../helpers/proofs.js';

const uri = process.env.TEST_MONGODB_URI;
const run = uri ? test : test.skip;
if (uri) { process.env.MONGODB_URI = uri; process.env.JWT_SECRET ||= 'test-secret-test-secret'; process.env.VOICE_SESSIONS_PER_HOUR = '2'; }

run('voice: login required (any role), safe session start, command validation, per-farmer limit', async () => {
  const { default: app } = await import('../../app.js');
  const { env } = await import('../../config/env.js');
  const mongoose = (await import('mongoose')).default;
  await mongoose.connect(uri);
  await Promise.all(['users', 'notifications'].map((c) => mongoose.connection.collection(c).deleteMany({})));

  const omni = []; const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('omnidim.io')) {
      omni.push({ url: String(url), init });
      return new Response(JSON.stringify({ session_id: 1, token: 'sess_SECRET', expires_at: '2030-01-01T00:00:00Z', ws_url: 'wss://live.omnidim.io/chat/start_voice_chat?request_token=sess_SECRET' }), { status: 201 });
    }
    return realFetch(url, init);
  };
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (path, { method = 'GET', body, token } = {}) => {
    const res = await realFetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
    return { status: res.status, json: await res.json().catch(() => ({})) };
  };
  const account = (n) => ({ name: `Asha Devi ${n}`, email: `v${n}@example.com`, phone: phoneFor(n, 400000000), password: 'password123', confirmPassword: 'password123', consent: true });

  try {
    const farmer = (await call('/auth/register', { method: 'POST', body: await proofs(account(1)) })).json.data.token;
    const farmer2 = (await call('/auth/register', { method: 'POST', body: await proofs(account(2)) })).json.data.token;
    const customer = (await call('/auth/register-customer', { method: 'POST', body: await proofs(account(3)) })).json.data.token;

    // No login: refused. Any signed-in role (the assistant is on every page) is allowed, e.g. a customer.
    for (const [m, p] of [['GET', '/voice/status'], ['POST', '/voice/session'], ['POST', '/voice/command']]) {
      assert.equal((await call(p, { method: m })).status, 401, `${p} without login`);
      assert.equal((await call(p, { method: m, token: 'not-a-real-token' })).status, 401, `${p} with a bad token`);
    }
    assert.equal((await call('/voice/status', { token: customer })).status, 200);
    assert.equal((await call('/voice/command', { method: 'POST', token: customer, body: { text: 'hello there' } })).status, 200);

    // Not configured: the button is told to stay off and no session can be created.
    env.omnidimApiKey = ''; env.omnidimAgentId = 0;
    assert.equal((await call('/voice/status', { token: farmer })).json.data.enabled, false);
    assert.equal((await call('/voice/session', { method: 'POST', token: farmer })).status, 503);
    assert.equal(omni.length, 0);

    // Configured: one request to Omni Dimension, key only in the server-side header, browser gets the ws_url only.
    env.omnidimApiKey = 'KEY-FROM-ENV'; env.omnidimAgentId = 277963;
    assert.equal((await call('/voice/status', { token: farmer })).json.data.enabled, true);
    const s = await call('/voice/session', { method: 'POST', token: farmer });
    assert.equal(s.status, 201);
    assert.match(s.json.data.wsUrl, /^wss:\/\/live\.omnidim\.io\//);
    assert.ok(!JSON.stringify(s.json).includes('KEY-FROM-ENV'));
    assert.equal(omni.length, 1);
    assert.equal(omni[0].init.headers.Authorization, 'Bearer KEY-FROM-ENV');
    const sent = JSON.parse(omni[0].init.body);
    assert.equal(sent.agent_id, 277963); assert.equal(sent.type, 'voice');
    assert.equal(sent.custom_variables.farmer_name, 'Asha');
    assert.ok(!JSON.stringify(sent).includes('@example.com') && !JSON.stringify(sent).includes('9400000001'));   // no email or phone

    // The limit is per farmer account (2 an hour in this test): the 3rd is refused, another farmer is not affected.
    assert.equal((await call('/voice/session', { method: 'POST', token: farmer })).status, 201);
    assert.equal((await call('/voice/session', { method: 'POST', token: farmer })).status, 429);
    assert.equal((await call('/voice/session', { method: 'POST', token: farmer2 })).status, 201);
    assert.equal(omni.length, 3);

    // Commands: validated, read-only, and unrelated talk produces nothing.
    for (const bad of [{}, { text: '' }, { text: 123 }, { text: 'x'.repeat(301) }]) assert.equal((await call('/voice/command', { method: 'POST', token: farmer, body: bad })).status, 422, JSON.stringify(bad).slice(0, 40));
    assert.deepEqual((await call('/voice/command', { method: 'POST', token: farmer, body: { text: 'hello there' } })).json.data, { intent: 'none', ok: true });
    const w = await call('/voice/command', { method: 'POST', token: farmer, body: { text: 'आज मौसम कैसा है' } });
    assert.equal(w.status, 200); assert.deepEqual(w.json.data.needs, ['location']);      // no district or farm yet: asks, does not guess
    const p = await call('/voice/command', { method: 'POST', token: farmer, body: { text: 'beej kharidna hai' } });
    assert.equal(p.json.data.card.type, 'products'); assert.ok(Array.isArray(p.json.data.card.items));
    const n = await call('/voice/command', { method: 'POST', token: farmer, body: { text: 'crop doctor kholo' } });
    assert.equal(n.json.data.navigate, '/disease');
  } finally {
    globalThis.fetch = realFetch; server.close(); await mongoose.disconnect();
  }
});
