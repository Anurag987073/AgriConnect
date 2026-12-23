// Captures the microphone as Float32 chunks. AudioWorklet where available, ScriptProcessor as the older fallback.
const WORKLET = `class AgriPcmCapture extends AudioWorkletProcessor { process(inputs) { const ch = inputs[0] && inputs[0][0]; if (ch) this.port.postMessage(ch.slice(0)); return true; } } registerProcessor('agri-pcm-capture', AgriPcmCapture);`;

export async function createMicCapture(ctx, stream, onChunk) {
  const source = ctx.createMediaStreamSource(stream);
  const silent = ctx.createGain(); silent.gain.value = 0;                 // keeps the graph running without playing the mic back
  if (ctx.audioWorklet && typeof Blob !== 'undefined') {
    try {
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
      try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
      const node = new AudioWorkletNode(ctx, 'agri-pcm-capture');
      node.port.onmessage = (e) => onChunk(e.data);
      source.connect(node); node.connect(silent); silent.connect(ctx.destination);
      return { stop() { try { node.port.onmessage = null; node.disconnect(); source.disconnect(); silent.disconnect(); } catch { /* closed */ } } };
    } catch { /* a strict Content-Security-Policy can block worklets: fall through to the older node */ }
  }
  const proc = ctx.createScriptProcessor(2048, 1, 1);
  proc.onaudioprocess = (e) => onChunk(new Float32Array(e.inputBuffer.getChannelData(0)));
  source.connect(proc); proc.connect(silent); silent.connect(ctx.destination);
  return { stop() { try { proc.onaudioprocess = null; proc.disconnect(); source.disconnect(); silent.disconnect(); } catch { /* closed */ } } };
}
