// Small audio helpers for the documented Omni Dimension web call protocol: 16 kHz, mono, 16-bit little-endian PCM, base64 in JSON.
export const PROTOCOL_RATE = 16000;

export function bytesToBase64(bytes) {
  let s = ''; const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}
export function base64ToBytes(b64) {
  const bin = atob(b64); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}
export function floatToInt16(f32) {
  const out = new Int16Array(f32.length);
  for (let i = 0; i < f32.length; i += 1) { const v = Math.max(-1, Math.min(1, f32[i])); out[i] = v < 0 ? v * 0x8000 : v * 0x7fff; }
  return out;
}
export function int16ToFloat32(i16) {
  const out = new Float32Array(i16.length);
  for (let i = 0; i < i16.length; i += 1) out[i] = i16[i] / 0x8000;
  return out;
}
// PCM16 little-endian bytes -> Int16Array, whatever the byte offset of the incoming buffer.
export function bytesToInt16(bytes) {
  const n = bytes.length >> 1; const out = new Int16Array(n);
  for (let i = 0; i < n; i += 1) { const v = bytes[2 * i] | (bytes[2 * i + 1] << 8); out[i] = v & 0x8000 ? v - 0x10000 : v; }
  return out;
}
export function int16ToBytes(i16) {
  const out = new Uint8Array(i16.length * 2);
  for (let i = 0; i < i16.length; i += 1) { const v = i16[i]; out[2 * i] = v & 0xff; out[2 * i + 1] = (v >> 8) & 0xff; }
  return out;
}
// Box-filter downsample (averages the samples that fall into each output sample, which also removes most aliasing).
export function downsample(f32, inRate, outRate = PROTOCOL_RATE) {
  if (outRate >= inRate) return f32;
  const ratio = inRate / outRate; const n = Math.floor(f32.length / ratio); const out = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const a = Math.floor(i * ratio); const b = Math.min(f32.length, Math.floor((i + 1) * ratio));
    let sum = 0; for (let j = a; j < b; j += 1) sum += f32[j];
    out[i] = sum / Math.max(1, b - a);
  }
  return out;
}
export function rms(f32) { if (!f32.length) return 0; let s = 0; for (let i = 0; i < f32.length; i += 1) s += f32[i] * f32[i]; return Math.sqrt(s / f32.length); }

// Collects microphone samples (already 16 kHz) and hands back base64 frames of about `ms` milliseconds.
export class FrameChunker {
  constructor(ms = 128) { this.size = Math.round((PROTOCOL_RATE * ms) / 1000); this.buf = new Int16Array(0); }
  push(i16) {
    const merged = new Int16Array(this.buf.length + i16.length); merged.set(this.buf); merged.set(i16, this.buf.length);
    const frames = []; let off = 0;
    while (merged.length - off >= this.size) { frames.push(bytesToBase64(int16ToBytes(merged.subarray(off, off + this.size)))); off += this.size; }
    this.buf = merged.slice(off); return frames;
  }
  reset() { this.buf = new Int16Array(0); }
}
