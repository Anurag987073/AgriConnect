import { useEffect, useRef } from 'react';
import { waveBars } from './waveLevels.js';

// Animated waveform above the controls. Reads the real frequency data of the agent's audio when we play it
// (bus.analyser) and is flat whenever nothing is playing.
export default function VoiceWave({ bus, getStatus, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current; const ctx = c.getContext('2d'); let raf; let bars = null; let freq = null; let level = 0;
    const fit = () => { const r = c.getBoundingClientRect(); const dpr = Math.min(window.devicePixelRatio || 1, 2); c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    const ro = new ResizeObserver(fit); ro.observe(c); fit();
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const r = c.getBoundingClientRect(); const w = r.width; const h = r.height; if (!w) return;
      const an = bus.analyser?.() || null; const st = getStatus();
      const speaking = st.phase === 'live' && !st.speakerMuted && (an ? Boolean(bus.isSpeaking?.()) : st.orb === 'speaking');
      if (an) { if (!freq || freq.length !== an.frequencyBinCount) freq = new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(freq); } else freq = null;
      level += ((speaking ? 0.8 : 0) - level) * 0.1;
      bars = waveBars({ freq, speaking, prev: bars, t: now / 1000, fallback: level });
      ctx.clearRect(0, 0, w, h); const n = bars.length; const gap = Math.max(3, w / n * 0.38); const bw = (w - gap * (n - 1)) / n; const mid = h / 2;
      const g = ctx.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(52,216,106,0.15)'); g.addColorStop(0.5, 'rgba(120,245,160,0.95)'); g.addColorStop(1, 'rgba(52,216,106,0.15)');
      ctx.fillStyle = g; ctx.shadowColor = 'rgba(60,230,120,0.7)'; ctx.shadowBlur = speaking ? 10 : 0;
      for (let i = 0; i < n; i += 1) {
        const env = Math.sin(Math.PI * (i + 0.5) / n) ** 0.7;                       // taller in the middle
        const bh = Math.max(2.5, bars[i] * env * h * 0.95); const x = i * (bw + gap);
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, mid - bh / 2, bw, bh, bw / 2) : ctx.rect(x, mid - bh / 2, bw, bh); ctx.fill();
      }
    };
    raf = requestAnimationFrame(loop); return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [bus, getStatus]);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
