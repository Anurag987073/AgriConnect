import test from 'node:test';
import assert from 'node:assert/strict';
import { VISEMES, morphWeights, mouthShape, emptyVisemeState, ARKIT } from '../src/features/voice/avatar/visemes.js';
import { textToVisemes, TextLipSync } from '../src/features/voice/avatar/textVisemes.js';
import { classifyFrame, AnalyserReader } from '../src/features/voice/avatar/audioVisemes.js';
import { AvatarController, Blinker, makeRng, breathing, headMotion, avatarState, damp } from '../src/features/voice/avatar/animation.js';
import { inspectModel, applyFrame } from '../src/features/voice/avatar/rig.js';

const seq = (s) => textToVisemes(s).map((x) => x.v);

test('text -> visemes works for Devanagari, Hinglish and English', () => {
  assert.deepEqual(seq('नमस्ते'), ['nn', 'aa', 'PP', 'aa', 'SS', 'DD', 'E']);   // na-ma-ste (no vowel after the half "s")
  assert.ok(seq('गेहूं').includes('U') && seq('गेहूं').includes('nn'));
  assert.deepEqual(seq('bhav'), ['PP', 'aa', 'FF']);                                // "bh" is one lip sound
  assert.ok(seq('Hello wheat price').includes('sil'));                              // spaces become short pauses
  assert.ok(seq('shukriya').includes('CH')); assert.ok(seq('ऑर्डर').includes('O'));
  assert.deepEqual(seq(''), []); assert.deepEqual(seq(null), []); assert.deepEqual(seq('123 !!!'), []);
  for (const x of textToVisemes('कृषि फसल मंडी भाव weather mausam')) assert.ok(VISEMES.includes(x.v) && x.d > 0);
});

test('timed text lip-sync only adds the new part of a growing transcript and resets on a new turn', () => {
  const t = new TextLipSync(); t.feed('gehun', 0); const first = t.queue.length;
  t.feed('gehun ka bhav', 100); assert.ok(t.queue.length > first);
  const before = t.queue.length; t.feed('gehun ka bhav', 200); assert.equal(t.queue.length, before);   // same snapshot: nothing added
  t.feed('namaste', 300); assert.equal(t.prev, 'namaste');                                              // different text: starts over
  let now = 300; const seen = new Set();
  for (let i = 0; i < 80; i += 1) { now += 30; const s = t.sample(now); seen.add(s.viseme); assert.ok(s.openness >= 0 && s.openness <= 1); }
  assert.ok(seen.size > 2); assert.equal(t.sample(now + 5000).viseme, 'sil');
});

test('audio classification: silence, sibilants, rounded and open vowels', () => {
  assert.equal(classifyFrame({ rms: 0.001, low: 1, mid: 1, high: 1 }).viseme, 'sil');
  assert.equal(classifyFrame({ rms: 0.1, low: 0.1, mid: 0.2, high: 1 }).viseme, 'SS');
  assert.equal(classifyFrame({ rms: 0.03, low: 1, mid: 0.2, high: 0.05 }).viseme, 'U');
  assert.equal(classifyFrame({ rms: 0.15, low: 1, mid: 0.2, high: 0.05 }).viseme, 'O');
  assert.equal(classifyFrame({ rms: 0.1, low: 0.2, mid: 1, high: 0.1 }).viseme, 'E');
  assert.equal(classifyFrame({ rms: 0.1, low: 0.2, mid: 1, high: 0.5 }).viseme, 'I');
  assert.equal(classifyFrame({ rms: 0.1, low: 0.5, mid: 0.6, high: 0.2 }).viseme, 'aa');
});

test('AnalyserReader maps loud to open and quiet to closed, adapting to the voice level', () => {
  const mk = (amp) => ({ fftSize: 0, smoothingTimeConstant: 0, frequencyBinCount: 512, context: { sampleRate: 48000 },
    getFloatTimeDomainData(a) { for (let i = 0; i < a.length; i += 1) a[i] = amp * Math.sin(i * 0.3); },
    getByteFrequencyData(a) { a.fill(0); for (let i = 10; i < 40; i += 1) a[i] = 200; } });
  const loud = new AnalyserReader(mk(0.4)); let r; for (let i = 0; i < 5; i += 1) r = loud.read();
  assert.ok(r.rms > 0.2 && r.openness > 0.6 && r.viseme !== 'sil');
  const quiet = new AnalyserReader(mk(0.002)).read(); assert.equal(quiet.viseme, 'sil'); assert.equal(quiet.openness, 0);
});

test('morph weights: Oculus models use viseme_* targets, ARKit-only models use blendshape combos, unknown names are never returned', () => {
  const vis = emptyVisemeState(); vis.aa = 0.8;
  assert.deepEqual(morphWeights(vis, new Set(['viseme_aa', 'viseme_PP', 'jawOpen'])), { viseme_aa: 0.8, viseme_PP: 0 });
  const ark = morphWeights(vis, new Set(Object.keys(Object.assign({}, ...Object.values(ARKIT)))));
  assert.ok(Math.abs(ark.jawOpen - 0.56) < 1e-9);
  assert.deepEqual(morphWeights(vis, new Set(['somethingElse'])), {});
  vis.U = 1; assert.ok(morphWeights(vis, new Set(['mouthPucker'])).mouthPucker >= 0.7);
  const s = mouthShape({ ...emptyVisemeState(), aa: 1 }); assert.equal(s.open, 1);
});

test('blinks are every 2-6 s, about 160 ms, and always return to open', () => {
  const b = new Blinker(makeRng(3)); const starts = []; let prev = 0;
  for (let t = 0; t < 60; t += 0.01) { const v = b.value(t); assert.ok(v >= 0 && v <= 1); if (prev === 0 && v > 0) starts.push(t); prev = v; }
  assert.ok(starts.length >= 10 && starts.length <= 40, `blinks: ${starts.length}`);
  assert.equal(b.value(61), 0);
});

test('breathing and head motion stay in a small natural range and follow the state', () => {
  for (let t = 0; t < 30; t += 0.1) { const b = breathing(t); assert.ok(b >= 0 && b <= 1); const h = headMotion(t, 'speaking', 1); for (const k of ['rx', 'ry', 'rz']) assert.ok(Math.abs(h[k]) < 0.3); }
  const maxOf = (st) => Math.max(...Array.from({ length: 300 }, (_, i) => Math.abs(headMotion(i / 10, st, 1).ry)));
  assert.ok(maxOf('speaking') > maxOf('idle'));
  assert.ok(Math.max(...Array.from({ length: 300 }, (_, i) => Math.abs(headMotion(i / 10, 'speaking', 1, true).ry))) < maxOf('speaking'));   // reduced motion
});

test('controller: mouth moves only while speaking and relaxes after; frame values stay bounded', () => {
  const c = new AvatarController({ seed: 1 }); let f;
  for (let i = 0; i < 60; i += 1) f = c.update(1 / 60, { state: 'speaking', viseme: 'aa', openness: 0.9, userLevel: 0 });
  assert.ok(f.vis.aa > 0.7 && f.vis.sil < 0.05 && f.state === 'speaking');
  for (let i = 0; i < 90; i += 1) f = c.update(1 / 60, { state: 'idle', viseme: 'aa', openness: 0.9 });
  assert.ok(f.vis.aa < 0.02);                                                          // ignores audio when not speaking
  for (let i = 0; i < 600; i += 1) { f = c.update(1 / 60, { state: ['idle', 'listening', 'speaking'][i % 3], viseme: VISEMES[i % 15], openness: Math.random(), userLevel: Math.random() });
    for (const v of Object.values(f.vis)) assert.ok(v >= 0 && v <= 1.0001);
    assert.ok(f.blink >= 0 && f.blink <= 1 && f.breath >= 0 && f.breath <= 1 && Math.abs(f.eye.x) < 0.2 && Math.abs(f.head.rz) < 0.3); }
  assert.equal(c.update(10, { state: 'idle' }).state, 'idle');                          // a long frame is clamped, never explodes
  assert.ok(Math.abs(damp(0, 1, 10, 0.1) - (1 - Math.exp(-1))) < 1e-9);
});

test('the three visible states: idle, listening, speaking', () => {
  assert.equal(avatarState({ phase: 'idle' }), 'idle'); assert.equal(avatarState({ phase: 'connecting' }), 'idle'); assert.equal(avatarState({ phase: 'ended' }), 'idle');
  assert.equal(avatarState({ phase: 'live', muted: true, speaking: true }), 'idle');
  assert.equal(avatarState({ phase: 'live' }), 'listening'); assert.equal(avatarState({ phase: 'live', speaking: true }), 'speaking');
  assert.equal(avatarState({ phase: 'live', orb: 'speaking' }), 'speaking'); assert.equal(avatarState({ phase: 'live', orb: 'hearing' }), 'listening');
  const c = new AvatarController(); const eyes = []; for (let i = 0; i < 600; i += 1) { c.update(1 / 60, { state: 'listening' }); }
  assert.ok(c.expr.browInner > c.expr.smile * 0.5);                                      // attentive brows while listening
});

test('rig: finds morphs and bones in a GLB-like scene and writes weights and rotations', () => {
  const THREE = { Euler: class { set() { return this; } }, Quaternion: class { setFromEuler() { return this; } } };
  const mkQ = () => ({ clone() { return mkQ(); }, copy() { return this; }, multiply() { return this; } });
  const mesh = { isMesh: true, morphTargetDictionary: { viseme_aa: 0, eyeBlinkLeft: 1, mouthSmileLeft: 2, notUsed: 3 }, morphTargetInfluences: [9, 9, 9, 9] };
  const bone = (name) => ({ isBone: true, name, quaternion: mkQ(), scale: { x: 1, y: 1, z: 1, clone() { return { x: 1, y: 1, z: 1 }; }, set(x, y, z) { Object.assign(this, { x, y, z }); } } });
  const bones = [bone('Hips'), bone('Spine2'), bone('Neck'), bone('Head'), bone('HeadTop_End'), bone('LeftEye'), bone('RightEye')];
  const root = { traverse(fn) { [mesh, ...bones].forEach(fn); } };
  const rig = inspectModel(root);
  assert.equal(rig.meshes.length, 1); assert.ok(rig.hasVisemes && !rig.hasArkit);
  assert.equal(rig.bones.head.name, 'Head'); assert.equal(rig.bones.neck.name, 'Neck'); assert.equal(rig.bones.spine.name, 'Spine2'); assert.equal(rig.bones.eyeL.name, 'LeftEye');
  const vis = emptyVisemeState(); vis.aa = 0.6;
  applyFrame(rig, { vis, blink: 1, expr: { smile: 0.2, browInner: 0.1, browOuter: 0, squint: 0 }, eye: { x: 0, y: 0 }, head: { rx: 0, ry: 0, rz: 0 }, breath: 1 }, THREE);
  assert.equal(mesh.morphTargetInfluences[0], 0.6); assert.equal(mesh.morphTargetInfluences[1], 1);
  assert.equal(mesh.morphTargetInfluences[2], 0.2); assert.equal(mesh.morphTargetInfluences[3], 0);   // unused morphs are reset, not left at 9
  assert.ok(rig.bones.spine.scale.x > 1);
});

import { GestureController, LIMITS } from '../src/features/voice/avatar/gestures.js';
test('gestures: start only while speaking on emphasis, stay within limits, settle back, mirror for both hands', () => {
  const g = new GestureController({ seed: 3 }); let peak = 0; let both = 0; let out;
  for (let i = 0; i < 60 * 40; i += 1) { out = g.update(1 / 60, { state: 'speaking', level: 0.8 }); for (const k of Object.keys(LIMITS)) { peak = Math.max(peak, out.right[k] / LIMITS[k]); assert.ok(out.right[k] <= LIMITS[k] + 1e-6 && out.right[k] > -0.2, k); } if (out.left.flex > 0.3) both += 1; }
  assert.ok(peak > 0.4, `peak ${peak}`); assert.ok(both > 0);
  for (let i = 0; i < 240; i += 1) out = g.update(1 / 60, { state: 'listening', level: 0 }); for (const k of Object.keys(LIMITS)) assert.ok(Math.abs(out.right[k]) < 0.02 && Math.abs(out.left[k]) < 0.02, `${k} settles`);
  const quiet = new GestureController({ seed: 3 }); for (let i = 0; i < 1800; i += 1) out = quiet.update(1 / 60, { state: 'speaking', level: 0.05 }); assert.ok(out.right.flex < 0.01);   // no emphasis, no gesture
  const idle = new GestureController({ seed: 4 }); for (let i = 0; i < 1800; i += 1) out = idle.update(1 / 60, { state: 'idle', level: 1 }); assert.ok(out.right.flex < 0.01);
});

test('mouth: opens smoothly with the voice (no jumps), eases back to closed when speech ends, quiet voice = slightly open', () => {
  const c = new AvatarController({ seed: 2 }); let f; let prev = 0; let maxStep = 0;
  for (let i = 0; i < 90; i += 1) { f = c.update(1 / 60, { state: 'speaking', viseme: 'aa', openness: i < 30 ? 0.2 : 0.95 }); maxStep = Math.max(maxStep, Math.abs(f.mouth.open - prev)); prev = f.mouth.open; }
  assert.ok(f.mouth.open > 0.85 && f.mouth.open <= 1); assert.ok(maxStep < 0.4, `step ${maxStep}`);                   // a jump from 0.2 to 0.95 is spread over several frames, never one frame
  const quiet = new AvatarController({ seed: 2 }); for (let i = 0; i < 40; i += 1) f = quiet.update(1 / 60, { state: 'speaking', viseme: 'aa', openness: 0.2 });
  assert.ok(f.mouth.open > 0.1 && f.mouth.open < 0.3);
  const closing = []; for (let i = 0; i < 40; i += 1) { f = c.update(1 / 60, { state: 'idle', viseme: 'sil', openness: 0 }); closing.push(f.mouth.open); }
  for (let i = 1; i < closing.length; i += 1) assert.ok(closing[i] <= closing[i - 1] + 1e-9);                         // monotonic: no bounce
  assert.ok(closing[5] > 0.2 && closing[39] < 0.03);                                                                  // not a snap, but closed within a second
  for (let i = 0; i < 60; i += 1) f = c.update(1 / 60, { state: 'idle', viseme: 'sil', openness: 0 }); assert.equal(f.mouth.open, 0);
});

test('AnalyserReader: noise gate has hysteresis and quiet speech opens the lips only slightly', () => {
  const mk = (amp) => ({ fftSize: 0, smoothingTimeConstant: 0, frequencyBinCount: 512, context: { sampleRate: 48000 }, amp,
    getFloatTimeDomainData(a) { for (let i = 0; i < a.length; i += 1) a[i] = this.amp * Math.sin(i * 0.3); }, getByteFrequencyData(a) { a.fill(0); for (let i = 10; i < 40; i += 1) a[i] = 200; } });
  const an = mk(0.4); const r = new AnalyserReader(an); for (let i = 0; i < 5; i += 1) r.read();                       // a loud phrase sets the level
  an.amp = 0.03; const low = r.read(); assert.ok(low.openness > 0.1 && low.openness < 0.45, `low ${low.openness}`);
  const fresh = mk(0.0155); assert.equal(new AnalyserReader(fresh).read().openness, 0);                                 // rms 0.011 is below the on-threshold: silent
  an.amp = 0.0155; assert.ok(r.read().openness > 0);                                                                 // but once the voice is on it stays on down to rms 0.009 (no flutter)                                                            // between the two thresholds: stays voiced (no flutter)
  an.amp = 0.004; assert.equal(r.read().openness, 0);
});

import { formants, vowelShape } from '../src/features/voice/avatar/audioVisemes.js';
import { visualDelay, AUDIO_LEAD } from '../src/features/voice/avatar/lipsyncSource.js';
test('formants: finds F1/F2 of a spectrum with two broad peaks, and maps vowels to jaw / spread / round', () => {
  const binHz = 46.875; const spec = new Uint8Array(512); for (let i = 0; i < 512; i += 1) { const hz = i * binHz; spec[i] = Math.round(40 + 190 * Math.exp(-(((hz - 700) / 150) ** 2)) + 150 * Math.exp(-(((hz - 1250) / 200) ** 2))); }
  const f = formants(spec, binHz); assert.ok(Math.abs(f.f1 - 700) < 120, `f1 ${f.f1}`); assert.ok(Math.abs(f.f2 - 1250) < 200, `f2 ${f.f2}`);
  const aa = vowelShape({ f1: 750, f2: 1250, env: 0.8, fric: 0 }); const ii = vowelShape({ f1: 320, f2: 2400, env: 0.8, fric: 0 }); const uu = vowelShape({ f1: 340, f2: 850, env: 0.8, fric: 0 });
  assert.ok(aa.open > 0.7 && aa.round < 0.35); assert.ok(ii.open < 0.45 && ii.wide > 0.6); assert.ok(uu.round > 0.6 && uu.open < 0.45 && uu.wide < 0.1);   // aa: wide jaw, ii: spread lips, uu: rounded lips
  const ss = vowelShape({ f1: 500, f2: 2000, env: 0.8, fric: 0.9 }); assert.ok(ss.open < 0.3 && ss.round === 0);                                       // s / sh: teeth nearly together
});
test('visual delay: the mouth is held back by what the device adds, minus the natural lip lead, never negative', () => {
  assert.equal(visualDelay({}), 0); assert.equal(visualDelay(null), 0);
  const d = visualDelay({ outputLatency: 0.2, baseLatency: 0.01, __lead: AUDIO_LEAD }); assert.ok(d > 0.12 && d < 0.2, `delay ${d}`);                      // bluetooth-like latency
  assert.ok(visualDelay({ outputLatency: 0.032, baseLatency: 0.01, __lead: AUDIO_LEAD }) < 0.02);                                                      // laptop speakers: nearly nothing
  assert.ok(visualDelay({ outputLatency: 5 }) <= 0.35);
});
