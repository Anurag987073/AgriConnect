import test from 'node:test';
import assert from 'node:assert/strict';
import { base64ToBytes, bytesToBase64, bytesToInt16, int16ToBytes, floatToInt16, int16ToFloat32, downsample, FrameChunker, rms } from '../src/features/voice/pcm.js';
import { OmniProtocolSession, isOmniWsUrl } from '../src/features/voice/omniProtocolClient.js';

test('PCM helpers round-trip and resample', () => {
  const i16 = Int16Array.from([0, 1, -1, 32767, -32768, 1234]);
  assert.deepEqual(Array.from(bytesToInt16(base64ToBytes(bytesToBase64(int16ToBytes(i16))))), Array.from(i16));
  assert.ok(Math.abs(int16ToFloat32(floatToInt16(Float32Array.from([0.5, -0.5])))[0] - 0.5) < 1e-3);
  assert.deepEqual(Array.from(floatToInt16(Float32Array.from([2, -2]))), [32767, -32768]);               // clipped, not wrapped
  const d = downsample(new Float32Array(4800).fill(0.25), 48000, 16000); assert.equal(d.length, 1600); assert.ok(Math.abs(d[0] - 0.25) < 1e-6);
  assert.equal(downsample(new Float32Array(10), 16000, 16000).length, 10); assert.equal(rms(new Float32Array(0)), 0);
  const big = new Uint8Array(100000).map((_, i) => i & 255); assert.deepEqual(base64ToBytes(bytesToBase64(big)), big);
});

test('FrameChunker emits ~128 ms frames (2048 samples) and keeps the remainder', () => {
  const c = new FrameChunker(128); assert.equal(c.size, 2048);
  assert.equal(c.push(new Int16Array(1000)).length, 0);
  const frames = c.push(new Int16Array(3200)); assert.equal(frames.length, 2); assert.equal(base64ToBytes(frames[0]).length, 4096);
  assert.equal(c.buf.length, 4200 - 4096);
});

test('only wss omnidim.io addresses are accepted', () => {
  assert.ok(isOmniWsUrl('wss://live.omnidim.io/chat/start_voice_chat?request_token=x'));
  for (const u of ['ws://live.omnidim.io/x', 'wss://evil.example/x', 'wss://omnidim.io.evil.com/x', 'https://live.omnidim.io', '', null]) assert.equal(isOmniWsUrl(u), false, String(u));
});

// ---- fakes -------------------------------------------------------------------------------------------------------------
class FakeWS { static all = []; constructor(url) { this.url = url; this.readyState = 0; this.sent = []; FakeWS.all.push(this); setTimeout(() => { this.readyState = 1; this.onopen?.(); }, 0); }
  send(d) { this.sent.push(JSON.parse(d)); } close(code = 1000) { this.readyState = 3; this.closedWith = code; this.onclose?.({ code }); }
  push(o) { this.onmessage?.({ data: JSON.stringify(o) }); } serverClose(code) { this.readyState = 3; this.onclose?.({ code }); } }
class FakeCtx { constructor() { this.currentTime = 0; this.sampleRate = 48000; this.state = 'running'; this.destination = {}; this.created = []; }
  createGain() { const g = { gain: { value: 1 }, connect() {}, disconnect() {} }; this.gains = [...(this.gains || []), g]; return g; }
  createAnalyser() { return { connect() {}, context: this }; }
  createBuffer(ch, n, rate) { return { duration: n / rate, copyToChannel() {}, getChannelData() { return new Float32Array(n); } }; }
  createBufferSource() { const s = { started: null, stopped: false, connect() {}, start(at) { s.started = at; }, stop() { s.stopped = true; } }; this.created.push(s); return s; }
  close() { this.closed = true; } }
const pcmB64 = (ms) => bytesToBase64(int16ToBytes(new Int16Array(16 * ms).fill(1000)));
async function setup() {
  FakeWS.all = []; let micCb; let micStopped = false; const tracks = [{ stopped: false, stop() { this.stopped = true; } }]; let t = 1000;
  const s = new OmniProtocolSession({ WebSocketImpl: FakeWS, AudioContextImpl: FakeCtx, getUserMedia: async () => ({ getTracks: () => tracks }),
    createMic: async (ctx, stream, cb) => { micCb = cb; return { stop() { micStopped = true; } }; }, now: () => t, setIntervalImpl: () => 1, clearIntervalImpl: () => {} });
  const events = { status: [], transcript: [], error: [] }; for (const k of Object.keys(events)) s.on(k, (e) => events[k].push(e));
  await s.start({ wsUrl: 'wss://live.omnidim.io/chat/start_voice_chat?request_token=abc' });
  return { s, ws: FakeWS.all[0], events, mic: (f32) => micCb(f32), tracks, isMicStopped: () => micStopped, advance: (ms) => { t += ms; } };
}

test('connects to the given ws_url, reports status, and refuses a foreign address or missing mic permission', async () => {
  const { s, ws, events } = await setup();
  assert.equal(ws.url, 'wss://live.omnidim.io/chat/start_voice_chat?request_token=abc'); assert.deepEqual(events.status, ['connecting', 'active']); assert.ok(s.analyser);
  const bad = new OmniProtocolSession({ WebSocketImpl: FakeWS, AudioContextImpl: FakeCtx, getUserMedia: async () => ({}) });
  await assert.rejects(bad.start({ wsUrl: 'wss://evil.example/x' }), /Unexpected/);
  const denied = new OmniProtocolSession({ WebSocketImpl: FakeWS, AudioContextImpl: FakeCtx, getUserMedia: async () => { const e = new Error('no'); e.name = 'NotAllowedError'; throw e; } });
  await assert.rejects(denied.start({ wsUrl: 'wss://live.omnidim.io/x' }), (e) => e.name === 'NotAllowedError');
});

test('microphone audio is sent as 16 kHz PCM16 frames in the documented shape, and nothing is sent while muted', async () => {
  const { s, ws, mic } = await setup();
  mic(new Float32Array(48000 * 0.3).fill(0.2));                                  // 300 ms at 48 kHz -> two 128 ms frames
  assert.equal(ws.sent.length, 2); assert.equal(ws.sent[0].type, 'audio'); assert.deepEqual(Object.keys(ws.sent[0]).sort(), ['data', 'type']);
  assert.equal(bytesToInt16(base64ToBytes(ws.sent[0].data)).length, 2048); assert.ok(s.micLevel > 0.1);
  s.mute(true); mic(new Float32Array(48000).fill(0.2)); assert.equal(ws.sent.length, 2);
  s.mute(false); mic(new Float32Array(48000).fill(0.2)); assert.ok(ws.sent.length > 2);
});

test('agent audio is queued back to back through the analyser; clear (barge-in) stops it at once', async () => {
  const { s, ws } = await setup();
  ws.push({ event: 'media', media: { payload: pcmB64(200) } }); ws.push({ event: 'media', media: { payload: pcmB64(200) } });
  const [a, b] = s.ctx.created; assert.ok(Math.abs(b.started - (a.started + 0.2)) < 1e-9);          // no gap, no overlap
  assert.equal(s.isSpeaking(), true);
  s.ctx.currentTime = 0.1; assert.equal(s.isSpeaking(), true); s.ctx.currentTime = 1; assert.equal(s.isSpeaking(), false);
  s.ctx.currentTime = 0; ws.push({ event: 'media', media: { payload: pcmB64(500) } }); ws.push({ event: 'clear' });
  assert.ok(s.ctx.created.every((x) => x.stopped)); assert.equal(s.isSpeaking(), false);
});

test('transcripts: user partial/final and agent text map to the SDK-style events; a turn settles when its audio ends', async () => {
  const { s, ws, events, advance } = await setup();
  ws.push({ event: 'partial_text', media: { payload: 'gehun' } }); ws.push({ event: 'user', media: { payload: 'gehun ka bhav' } });
  ws.push({ event: 'system', media: { payload: 'Ji, gehun ka' } }); ws.push({ event: 'last_system_message', media: { payload: 'Ji, gehun ka bhav 2400 hai' } });
  assert.deepEqual(events.transcript, [{ role: 'user', text: 'gehun', final: false }, { role: 'user', text: 'gehun ka bhav', final: true }, { role: 'agent', text: 'Ji, gehun ka', final: false }, { role: 'agent', text: 'Ji, gehun ka bhav 2400 hai', final: false }]);
  ws.push({ event: 'media', media: { payload: pcmB64(100) } }); s.tick(); assert.equal(events.transcript.length, 4);       // still speaking
  s.ctx.currentTime = 5; advance(1000); s.tick(); assert.deepEqual(events.transcript.at(-1), { role: 'agent', text: 'Ji, gehun ka bhav 2400 hai', final: true });
  s.tick(); assert.equal(events.transcript.length, 5);                                                                   // settled once only
});

test('unknown events are ignored, errors surface, bad JSON is survived', async () => {
  const { ws, events } = await setup();
  ws.push({ event: 'brand_new_event', x: 1 }); ws.onmessage({ data: 'not json' }); ws.push({ event: 'error', media: { payload: 'boom' } });
  assert.equal(events.error.length, 1); assert.equal(events.error[0].message, 'boom'); assert.equal(events.transcript.length, 0);
});

test('end_call, server close and stop() each end the call exactly once and release the microphone', async () => {
  let r = await setup(); r.ws.push({ event: 'end_call', media: { payload: { reason: 'insufficient_balance' } } });
  assert.deepEqual(r.events.status.at(-1), { state: 'ended', reason: 'insufficient_balance' }); assert.ok(r.tracks[0].stopped && r.isMicStopped()); assert.equal(r.s.analyser, null);
  r = await setup(); r.ws.serverClose(1000); assert.deepEqual(r.events.status.at(-1), { state: 'ended', reason: 'hangup' });
  r = await setup(); r.s.stop(); r.s.stop(); assert.equal(r.events.status.filter((x) => x.state === 'ended').length, 1); assert.equal(r.ws.closedWith, 1000);
  r = await setup(); r.ws.serverClose(1013); assert.equal(r.events.status.at(-1).reason, 'connection_lost');
});

test('a dropped connection reconnects once to the same ws_url, then gives up', async () => {
  const { ws, events } = await setup();
  ws.serverClose(1006); await new Promise((r) => setTimeout(r, 700));
  assert.equal(FakeWS.all.length, 2); assert.equal(FakeWS.all[1].url, ws.url); assert.equal(events.status.filter((x) => x === 'active').length, 2);
  FakeWS.all[1].serverClose(1006); await new Promise((r) => setTimeout(r, 700));
  assert.equal(FakeWS.all.length, 2); assert.deepEqual(events.status.at(-1), { state: 'ended', reason: 'connection_lost' });
});

test('speaker mute silences the output but not the analyser the avatar reads', async () => {
  const { s, ws } = await setup(); const g = s.ctx.gains.at(-1);
  s.setSpeakerMuted(true); assert.equal(g.gain.value, 0); ws.push({ event: 'media', media: { payload: pcmB64(100) } }); assert.equal(s.isSpeaking(), true);
  s.setSpeakerMuted(false); assert.equal(g.gain.value, 1);
});
