// Browser client for Omni Dimension's documented WEB CALL PROTOCOL (https://docs.omnidim.io/docs/web-call-protocol).
// It has the same small surface as the official SDK's WebSession (start / mute / stop / on('status'|'transcript'|'error')),
// so useVoiceSession can use either. The reason it exists: here the agent's audio passes through OUR Web Audio graph,
// which gives the avatar an AnalyserNode to lip-sync to the real voice. The official SDK plays audio internally and
// exposes no audio to read.
//
//   send    { type: 'audio', data: base64(16 kHz mono PCM16) }
//   receive { event: 'media', media: { payload: base64 PCM16 } }   queue for playback
//           { event: 'clear' }                                     the visitor interrupted: stop and drop everything queued
//           { event: 'end_call', media: { payload: { reason } } }  call over
//           { event: 'user' | 'partial_text' | 'system' | 'last_system_message', media: { payload: text } }
//           { event: 'error', ... }                                may still continue
//   Reconnecting to the same ws_url re-attaches to the same conversation (done once automatically).
import { FrameChunker, PROTOCOL_RATE, base64ToBytes, bytesToInt16, downsample, floatToInt16, int16ToFloat32, rms } from './pcm.js';
import { createMicCapture } from './micCapture.js';
import { AUDIO_LEAD } from './avatar/lipsyncSource.js';

const HOST_OK = /(^|\.)omnidim\.io$/i;
export const isOmniWsUrl = (u) => { try { const x = new URL(String(u)); return x.protocol === 'wss:' && HOST_OK.test(x.hostname); } catch { return false; } };

export class OmniProtocolSession {
  constructor({ WebSocketImpl, AudioContextImpl, getUserMedia, createMic = createMicCapture, now = () => Date.now(), setIntervalImpl = (...a) => setInterval(...a), clearIntervalImpl = (...a) => clearInterval(...a) } = {}) {
    this.WS = WebSocketImpl || globalThis.WebSocket; this.AC = AudioContextImpl || globalThis.AudioContext || globalThis.webkitAudioContext;
    // Defaults are wrapped: browsers throw "Illegal invocation" if setInterval etc. are called as methods of another object.
    this.gum = getUserMedia || ((c) => navigator.mediaDevices.getUserMedia(c)); this.createMic = createMic; this.now = now;
    this.setI = setIntervalImpl; this.clearI = clearIntervalImpl;
    this.handlers = { status: [], transcript: [], error: [] };
    this.analyser = null; this.micLevel = 0; this.muted = false; this.speakerMuted = false; this.stopping = false; this.reconnects = 0; this.ended = false;
    this.sources = new Set(); this.nextTime = 0; this.lastMedia = 0; this.agentText = ''; this.agentOpen = false;
  }
  on(event, cb) { (this.handlers[event] ||= []).push(cb); return this; }
  emit(event, payload) { for (const cb of this.handlers[event] || []) { try { cb(payload); } catch { /* a listener must not break the call */ } } }
  isSpeaking() { return Boolean(this.ctx) && this.nextTime > this.ctx.currentTime + 0.01; }

  async start({ wsUrl, audioContext }) {
    if (!isOmniWsUrl(wsUrl)) throw new Error('Unexpected voice address');
    if (!this.WS || !this.AC) throw new Error('This browser cannot run a voice call');
    this.wsUrl = wsUrl; this.emit('status', 'connecting');
    this.stream = await this.gum({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });   // NotAllowedError reaches the caller
    this.ctx = audioContext || new this.AC(); if (this.ctx.state === 'suspended') await this.ctx.resume?.();
    this.gain = this.ctx.createGain(); this.analyser = this.ctx.createAnalyser();
    // analyser first: the avatar keeps lip-syncing when the speaker is muted. A short delay after the analyser holds the sound back so
    // the lips can lead it by a few ms, as in real speech (the avatar compensates the rest, see lipsyncSource.visualDelay).
    if (this.ctx.createDelay) { const lead = this.ctx.createDelay(0.2); lead.delayTime.value = AUDIO_LEAD; this.ctx.__lead = AUDIO_LEAD; this.analyser.connect(lead); lead.connect(this.gain); } else this.analyser.connect(this.gain);
    this.gain.connect(this.ctx.destination);          // analyser first: the avatar keeps lip-syncing when the speaker is muted
    if (this.speakerMuted) this.gain.gain.value = 0;
    this.chunker = new FrameChunker(128);
    this.mic = await this.createMic(this.ctx, this.stream, (f32) => this.onMic(f32));
    await this.connect();
    this.timer = this.setI(() => this.tick(), 250);
  }

  connect() {
    return new Promise((resolve, reject) => {
      let opened = false; const ws = new this.WS(this.wsUrl); this.ws = ws;
      ws.onopen = () => { opened = true; this.emit('status', 'active'); resolve(); };
      ws.onmessage = (e) => this.onFrame(e.data);
      ws.onerror = () => { if (!opened) reject(new Error('Could not connect to the voice service')); };
      ws.onclose = (e) => { if (ws !== this.ws) return; if (!opened) { reject(new Error('Could not connect to the voice service')); return; } this.onClose(e); };
    });
  }

  onClose(e) {
    if (this.stopping || this.ended) return;
    if (e?.code === 1013) { this.finish('connection_lost'); return; }                                   // platform at capacity
    if (e?.code === 1000) { this.finish('hangup'); return; }                                            // the server ended the conversation
    if (this.reconnects < 1) { this.reconnects += 1; setTimeout(() => { if (!this.stopping && !this.ended) this.connect().catch(() => this.finish('connection_lost')); }, 500); return; }
    this.finish('connection_lost');
  }

  onMic(f32) {
    if (this.muted || !this.ws || this.ws.readyState !== 1) return;
    const small = downsample(f32, this.ctx.sampleRate, PROTOCOL_RATE);
    this.micLevel = rms(small);
    for (const data of this.chunker.push(floatToInt16(small))) this.ws.send(JSON.stringify({ type: 'audio', data }));
  }

  onFrame(raw) {
    let msg; try { msg = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw)); } catch { return; }
    const p = msg?.media?.payload;
    switch (msg?.event) {
      case 'media': if (typeof p === 'string') this.play(p); break;
      case 'clear': this.clear(); break;
      case 'end_call': this.finish(typeof p === 'object' && p?.reason ? p.reason : 'hangup'); break;
      case 'partial_text': if (typeof p === 'string') this.emit('transcript', { role: 'user', text: p, final: false }); break;
      case 'user': if (typeof p === 'string') this.emit('transcript', { role: 'user', text: p, final: true }); break;
      case 'system': case 'last_system_message':
        if (typeof p === 'string' && p.trim()) { this.agentText = p; this.agentOpen = true; this.emit('transcript', { role: 'agent', text: p, final: false }); }
        break;
      case 'error': this.emit('error', new Error(typeof p === 'string' ? p : msg.message || 'Voice service error')); break;
      default: break;                                                                                    // unknown events are ignored, as the docs ask
    }
  }

  play(b64) {
    if (!this.ctx) return;
    const f32 = int16ToFloat32(bytesToInt16(base64ToBytes(b64))); if (!f32.length) return;
    const buf = this.ctx.createBuffer(1, f32.length, PROTOCOL_RATE); buf.copyToChannel ? buf.copyToChannel(f32, 0) : buf.getChannelData(0).set(f32);
    const src = this.ctx.createBufferSource(); src.buffer = buf; src.connect(this.analyser);
    const at = Math.max(this.ctx.currentTime + 0.03, this.nextTime);                                    // small cushion, then back to back
    src.start(at); this.nextTime = at + buf.duration; this.lastMedia = this.now();
    this.sources.add(src); src.onended = () => this.sources.delete(src);
  }

  clear() {                                                                                             // barge-in: silence at once
    for (const s of this.sources) { try { s.onended = null; s.stop(); } catch { /* already stopped */ } }
    this.sources.clear(); this.nextTime = 0;
  }

  tick() {                                                                                              // an agent turn is settled once its audio has finished
    if (this.agentOpen && !this.isSpeaking() && this.now() - this.lastMedia > 700) { this.agentOpen = false; this.emit('transcript', { role: 'agent', text: this.agentText, final: true }); }
  }

  setSpeakerMuted(m) { this.speakerMuted = Boolean(m); if (this.gain) this.gain.gain.value = this.speakerMuted ? 0 : 1; }
  mute(m) { this.muted = Boolean(m); if (this.muted) { this.chunker?.reset(); this.micLevel = 0; } }

  finish(reason) {
    if (this.ended) return; this.ended = true; this.cleanup(); this.emit('status', { state: 'ended', reason });
  }
  stop() {
    if (this.stopping) return; this.stopping = true;
    try { this.ws?.close(1000); } catch { /* closed */ }
    this.finish('stopped');
  }
  cleanup() {
    if (this.timer) this.clearI(this.timer);
    this.clear(); try { this.mic?.stop(); } catch { /* closed */ }
    try { this.stream?.getTracks().forEach((t) => t.stop()); } catch { /* closed */ }
    try { this.ctx?.close(); } catch { /* closed */ }
    this.analyser = null; this.ctx = null;
  }
}
