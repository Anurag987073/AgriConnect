import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTranscript, shouldSendCommand, endReason, orbState } from '../src/features/voice/transcript.js';

test('interim snapshots replace the open turn instead of being appended', () => {
  let t = [];
  t = applyTranscript(t, { role: 'user', text: 'mausam', final: false });
  t = applyTranscript(t, { role: 'user', text: 'mausam kaisa', final: false });
  t = applyTranscript(t, { role: 'user', text: 'mausam kaisa hai', final: true });
  assert.equal(t.length, 1); assert.equal(t[0].text, 'mausam kaisa hai'); assert.equal(t[0].final, true);
});

test('speaker changes and a new turn after a settled one start new bubbles', () => {
  let t = applyTranscript([], { role: 'user', text: 'hello', final: true });
  t = applyTranscript(t, { role: 'agent', text: 'Namaste', final: false });
  t = applyTranscript(t, { role: 'agent', text: 'Namaste, boliye', final: true });
  t = applyTranscript(t, { role: 'user', text: 'gehun ka bhav', final: true });
  assert.deepEqual(t.map((x) => x.role), ['user', 'agent', 'user']);
  assert.equal(new Set(t.map((x) => x.id)).size, 3);
});

test('repeated finals, empty text, unknown roles and junk are ignored', () => {
  const a = applyTranscript([], { role: 'user', text: 'ok jee', final: true });
  assert.equal(applyTranscript(a, { role: 'user', text: 'ok jee', final: true }), a);
  for (const bad of [null, undefined, {}, { role: 'user', text: '  ' }, { role: 'system', text: 'x' }, { role: 'user', text: 5 }]) assert.equal(applyTranscript(a, bad), a);
  assert.equal(applyTranscript([], { role: 'user', text: ' <b>hi</b> ', final: true })[0].text, '<b>hi</b>');   // kept as text; React escapes it
});

test('a command is sent once, only for a settled user turn of useful length', () => {
  const sent = new Set();
  let t = applyTranscript([], { role: 'user', text: 'mausam', final: false });
  assert.equal(shouldSendCommand(t, sent), null);
  t = applyTranscript(t, { role: 'user', text: 'mausam batao', final: true });
  const cmd = shouldSendCommand(t, sent); assert.equal(cmd.text, 'mausam batao');
  sent.add(cmd.id); assert.equal(shouldSendCommand(t, sent), null);
  assert.equal(shouldSendCommand(applyTranscript([], { role: 'user', text: 'ha', final: true }), new Set()), null);
  assert.equal(shouldSendCommand(applyTranscript([], { role: 'agent', text: 'namaste ji', final: true }), new Set()), null);
});

test('end reasons and orb states', () => {
  assert.equal(endReason({ state: 'ended', reason: 'insufficient_balance' }), 'insufficient_balance');
  assert.equal(endReason({ state: 'ended', reason: 'weird' }), 'other'); assert.equal(endReason('ended'), 'other');
  assert.equal(orbState({ phase: 'idle' }), 'idle'); assert.equal(orbState({ phase: 'connecting' }), 'connecting');
  assert.equal(orbState({ phase: 'live', muted: true }), 'muted');
  assert.equal(orbState({ phase: 'live', lastRole: 'agent', lastFinal: false, idleMs: 300 }), 'speaking');
  assert.equal(orbState({ phase: 'live', lastRole: 'user', lastFinal: false, idleMs: 300 }), 'hearing');
  assert.equal(orbState({ phase: 'live', lastRole: 'agent', lastFinal: false, idleMs: 4000 }), 'listening');
  assert.equal(orbState({ phase: 'live', lastRole: 'agent', lastFinal: true, idleMs: 100 }), 'listening');
});
