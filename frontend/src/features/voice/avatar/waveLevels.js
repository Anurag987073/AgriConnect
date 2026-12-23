// Bar heights for the waveform. The bars move ONLY while the agent's audio is playing; otherwise they settle to a flat line.
export function waveBars({ freq, speaking, bars = 28, prev, t = 0, fallback = 0 }) {
  const out = prev && prev.length === bars ? prev.slice() : new Array(bars).fill(0);
  for (let i = 0; i < bars; i += 1) {
    let target = 0;
    if (speaking) {
      if (freq && freq.length) {                                                // real audio: log-spaced bands from about 100 Hz to 6 kHz
        const a = Math.floor(Math.pow(freq.length * 0.6, i / bars)); const b = Math.max(a + 1, Math.floor(Math.pow(freq.length * 0.6, (i + 1) / bars)));
        let s = 0; for (let k = a; k < b && k < freq.length; k += 1) s += freq[k]; target = Math.min(1, (s / (b - a) / 255) * 1.5);
      } else target = Math.min(1, fallback * (0.55 + 0.45 * Math.sin(t * 7 + i * 0.9) ** 2));          // no audio access (SDK mode): shape from the text timing
    }
    out[i] += (target - out[i]) * (target > out[i] ? 0.55 : 0.18);                // quick rise, slow fall
  }
  return out;
}
export const isFlat = (bars) => bars.every((b) => b < 0.01);
