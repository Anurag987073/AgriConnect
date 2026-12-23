// Real-audio lip-sync: reads the agent's actual voice from a Web Audio AnalyserNode and turns loudness and a coarse
// spectrum into a mouth shape. Loudness -> how far the mouth opens. Where the energy sits -> which shape:
//   mostly high frequencies (s, sh, f)  -> SS      mostly low frequencies (oo, o) -> U / O
//   strong middle/upper-middle (ee, e)  -> I / E   otherwise (aa)                 -> aa
// It is a light-weight estimate (no speech recognition), so it works the same for Hindi, Hinglish and English.
const clamp01 = (x) => Math.max(0, Math.min(1, x));

export function classifyFrame({ rms, low, mid, high }, gate = 0.012) {
  if (rms < gate) return { viseme: 'sil', balance: 0 };
  const total = low + mid + high; if (total <= 1e-9) return { viseme: 'sil', balance: 0 };
  const l = low / total; const m = mid / total; const h = high / total;
  if (h > 0.45) return { viseme: 'SS' };
  if (l > 0.62) return { viseme: rms < 0.06 ? 'U' : 'O' };
  if (l > 0.46 && m < 0.36) return { viseme: 'O' };
  if (m > 0.5) return { viseme: h > 0.24 ? 'I' : 'E' };
  return { viseme: 'aa' };
}

// ---- Vowel shape from the spectrum envelope -------------------------------------------------------------------------
// Vowels are told apart by their first two formants (peaks of the spectral envelope):
//   F1 (about 300-900 Hz) is HIGH when the jaw is open (aa) and LOW when it is nearly closed (i, u).
//   F2 (about 900-2800 Hz) is HIGH when the lips are spread (i, e) and LOW when they are rounded (u, o).
// So F1 drives the jaw and F2 drives spread versus rounded lips. The same physics holds for Hindi, English and Hinglish, because
// it reads the voice, not the words. Noisy sounds (s, sh, f) have most energy above 2.2 kHz and no formants.
// The result is continuous mouth numbers, not a label, so the mouth glides between shapes instead of switching.
export function formants(freq, binHz) {
  const n = freq.length; const half = Math.max(1, Math.round(220 / binHz)); const env = new Float32Array(n);
  let acc = 0; let cnt = 0;                                                     // running mean over +-220 Hz: smooths away the pitch harmonics
  for (let i = 0; i < Math.min(n, half); i += 1) { acc += freq[i]; cnt += 1; }
  for (let i = 0; i < n; i += 1) {
    const add = i + half; const del = i - half - 1; if (add < n) { acc += freq[add]; cnt += 1; } if (del >= 0) { acc -= freq[del]; cnt -= 1; }
    env[i] = acc / Math.max(1, cnt);
  }
  const peak = (lo, hi) => { let best = -1; let bv = -1; const a = Math.max(1, Math.floor(lo / binHz)); const b = Math.min(n - 2, Math.ceil(hi / binHz)); for (let i = a; i <= b; i += 1) if (env[i] > bv) { bv = env[i]; best = i; } return { hz: best * binHz, v: bv }; };
  const f1 = peak(250, 950); const f2 = peak(Math.max(900, f1.hz + 250), 3000);
  return { f1: f1.hz, f2: f2.hz, strength: f1.v / 255 };
}

export function vowelShape({ f1, f2, env, fric }) {
  const f1n = clamp01((f1 - 320) / 480); const f2n = clamp01((f2 - 950) / 1500);
  if (fric > 0.5) return { open: 0.3 * env, wide: 0.35, round: 0 };                       // s, sh, f: teeth close together, lips a little spread
  const open = env * (0.38 + 0.62 * f1n);                                                  // jaw: loudness shaped by how open the vowel is
  const spread = f2n * (1 - 0.55 * f1n); const round = clamp01((1 - f2n) * (1 - 0.75 * f1n) * 1.15);
  return { open: clamp01(open), wide: Math.max(-1, Math.min(1, spread * 1.1 - round * 0.5)), round };
}

export const visemeOf = (s, fric) => (fric > 0.5 ? 'SS' : s.round > 0.5 ? (s.open > 0.4 ? 'O' : 'U') : s.wide > 0.45 ? (s.open > 0.4 ? 'E' : 'I') : 'aa');

export class AnalyserReader {
  constructor(analyser) {
    this.a = analyser; this.a.fftSize = 1024; this.a.smoothingTimeConstant = 0.15;
    this.time = new Float32Array(this.a.fftSize); this.freq = new Uint8Array(this.a.frequencyBinCount);
    this.binHz = this.a.context.sampleRate / this.a.fftSize; this.peak = 0.08; this.voiced = false;
    this.f1 = 600; this.f2 = 1500; this.fric = 0;
  }
  band(lo, hi) {
    const a = Math.max(1, Math.floor(lo / this.binHz)); const b = Math.min(this.freq.length - 1, Math.ceil(hi / this.binHz));
    let s = 0; for (let i = a; i <= b; i += 1) { const v = this.freq[i] / 255; s += v * v; }
    return s;
  }
  read() {
    this.a.getFloatTimeDomainData(this.time); this.a.getByteFrequencyData(this.freq);
    let s = 0; for (let i = 0; i < this.time.length; i += 1) s += this.time[i] * this.time[i];
    const rms = Math.sqrt(s / this.time.length);
    this.peak = Math.max(this.peak * 0.997, rms, 0.05);                          // adapts to how loud the voice is
    // noise gate with hysteresis, so a hiss around the threshold does not make the lips flutter
    this.voiced = this.voiced ? rms > 0.009 : rms > 0.014;
    if (!this.voiced) { this.fric = 0; return { rms, viseme: 'sil', openness: 0, shape: { open: 0, wide: 0, round: 0 } }; }
    const low = this.band(150, 800); const mid = this.band(800, 2200); const high = this.band(2200, 7000); const tot = low + mid + high || 1;
    const fricNow = clamp01((high / tot - 0.3) / 0.35); this.fric += (fricNow - this.fric) * 0.5;
    const fm = formants(this.freq, this.binHz);
    this.f1 += (fm.f1 - this.f1) * 0.45; this.f2 += (fm.f2 - this.f2) * 0.45;      // formants glide between vowels
    // quiet voice -> lips slightly apart; normal speech -> half open; loud/open vowels -> wide
    const env = clamp01(0.1 + 1.15 * Math.pow(rms / this.peak, 0.8));
    const shape = vowelShape({ f1: this.f1, f2: this.f2, env, fric: this.fric });
    return { rms, viseme: visemeOf(shape, this.fric), openness: env, shape, f1: this.f1, f2: this.f2 };
  }
}
