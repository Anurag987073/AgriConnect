// One place that decides where mouth movement comes from, so the 3D avatar and the 2D face behave the same:
//   1. the agent's REAL audio (an AnalyserNode on the audio we play)      -> bus.analyser()
//   2. otherwise the agent's transcript text, timed like speech            -> bus.agentText()   (used with the official SDK, which gives no audio access)
import { AnalyserReader } from './audioVisemes.js';
import { TextLipSync } from './textVisemes.js';

// The client holds the sound back by AUDIO_LEAD s after the analyser (a DelayNode), so the mouth can start moving just before the sound
// is heard, as real lips do. The mouth itself trails the analyser by about SMOOTHING s (the smoothing that keeps it from flickering).
export const AUDIO_LEAD = 0.04; const SMOOTHING = 0.06;
export const visualDelay = (ctx) => { const l = (ctx?.outputLatency || 0) + (ctx?.baseLatency || 0) + (ctx?.__lead ?? 0); return Math.max(0, Math.min(0.35, l - 0.02 - SMOOTHING)); };

export class LipSyncSource {
  constructor(bus) { this.bus = bus; this.reader = null; this.readerFor = null; this.text = new TextLipSync(); this.lastText = ''; this.queue = []; this.delay = 0; }
  sample(nowMs) {
    const raw = this.sampleNow(nowMs); if (raw.source !== 'audio' || !(this.delay > 0)) return raw;
    this.queue.push({ t: nowMs, s: raw }); const due = nowMs - this.delay * 1000;
    while (this.queue.length > 1 && this.queue[1].t <= due) this.queue.shift();
    const out = this.queue[0].t <= due ? this.queue[0].s : { ...raw, viseme: 'sil', openness: 0, shape: { open: 0, wide: 0, round: 0 }, speaking: false };
    return { ...out, userLevel: raw.userLevel };
  }
  sampleNow(nowMs) {
    const bus = this.bus; const an = bus.analyser?.() || null;
    if (an) {
      if (this.readerFor !== an) { this.reader = new AnalyserReader(an); this.readerFor = an; }
      const r = this.reader.read();
      this.delay = visualDelay(an.context);
      return { viseme: r.viseme, openness: r.openness, shape: r.shape, rms: r.rms, speaking: Boolean(bus.isSpeaking?.()), userLevel: bus.micLevel?.() || 0, source: 'audio' };
    }
    this.readerFor = null;
    const txt = bus.agentText?.() || '';
    if (txt !== this.lastText) { this.text.feed(txt, nowMs); this.lastText = txt; }
    const s = this.text.sample(nowMs);
    return { viseme: s.viseme, openness: s.openness, speaking: s.active, userLevel: 0, source: 'text' };
  }
}
