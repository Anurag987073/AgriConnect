import { useEffect, useRef } from 'react';
import useAvatarFrame from './useAvatarFrame.js';
import { mouthShape } from './visemes.js';

// 2D illustrated version of the same character. Used (1) as the floating button, (2) while the 3D scene loads, and
// (3) when the device has no WebGL. With animate=true it moves from the same frames as the 3D avatar (blink, breathing,
// head, mouth), written straight to SVG attributes so React does not re-render every frame.
export default function AvatarFace({ bus, getStatus, animate = false, reduceMotion = false, title = '' }) {
  const next = useAvatarFrame({ bus: bus || {}, getStatus: getStatus || (() => ({ phase: 'idle' })), reduceMotion });
  const r = useRef({});
  useEffect(() => {
    if (!animate) return undefined;
    let raf; let last = performance.now();
    const loop = (now) => {
      const dt = (now - last) / 1000; last = now; const f = next(dt); const p = r.current; const mo = mouthShape(f.vis);
      p.head?.setAttribute('transform', `translate(0 ${(f.breath * 1.2).toFixed(2)}) rotate(${(f.head.rz * 25).toFixed(2)} 100 150) translate(${(f.head.ry * 14).toFixed(2)} ${(f.head.rx * 10).toFixed(2)})`);
      const ry = 1.6 + 17 * mo.open; const rx = 11 + 7 * mo.wide - 5 * mo.round;
      p.mouth?.setAttribute('rx', rx.toFixed(2)); p.mouth?.setAttribute('ry', ry.toFixed(2));
      p.teeth?.setAttribute('opacity', mo.open > 0.3 ? '1' : '0');
      for (const k of ['lidL', 'lidR']) p[k]?.setAttribute('height', (13 * Math.min(1, f.blink)).toFixed(2));
      for (const k of ['browL', 'browR']) p[k]?.setAttribute('transform', `translate(0 ${(-f.expr.browInner * 5 - f.expr.browOuter * 2).toFixed(2)})`);
      for (const k of ['irisL', 'irisR']) p[k]?.setAttribute('transform', `translate(${(f.eye.x * 14).toFixed(2)} ${(f.eye.y * -10).toFixed(2)})`);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf);
  }, [animate, next]);
  const ref = (k) => (el) => { if (el) r.current[k] = el; };
  return (
    <svg viewBox="0 12 200 150" role="img" aria-label={title} className="h-full w-full" preserveAspectRatio="xMidYMid slice">
      <rect y="0" width="200" height="200" fill="#e6efe4" />
      <path d="M14 200 C18 158 58 144 100 144 C142 144 182 158 186 200Z" fill="#2f5d3a" />
      <rect x="86" y="128" width="28" height="26" rx="8" fill="#a06c46" />
      <g ref={ref('head')}>
        <ellipse cx="53" cy="96" rx="7" ry="12" fill="#a06c46" /><ellipse cx="147" cy="96" rx="7" ry="12" fill="#a06c46" />
        <ellipse cx="100" cy="92" rx="47" ry="57" fill="#b47b52" />
        <path d="M52 86 C48 40 78 26 100 26 C124 26 152 40 148 86 C142 64 126 56 100 56 C74 56 58 64 52 86Z" fill="#1b1411" />
        <g ref={ref('browL')}><path d="M68 76 Q80 70 91 75" stroke="#1b1411" strokeWidth="4.5" strokeLinecap="round" fill="none" /></g>
        <g ref={ref('browR')}><path d="M109 75 Q120 70 132 76" stroke="#1b1411" strokeWidth="4.5" strokeLinecap="round" fill="none" /></g>
        <ellipse cx="80" cy="91" rx="10" ry="6.5" fill="#f6f1e8" /><ellipse cx="120" cy="91" rx="10" ry="6.5" fill="#f6f1e8" />
        <circle ref={ref('irisL')} cx="80" cy="91" r="4.4" fill="#2a1a10" /><circle ref={ref('irisR')} cx="120" cy="91" r="4.4" fill="#2a1a10" />
        <rect ref={ref('lidL')} x="68" y="83" width="24" height="0" fill="#b47b52" /><rect ref={ref('lidR')} x="108" y="83" width="24" height="0" fill="#b47b52" />
        <path d="M100 96 Q95 116 100 119 Q106 118 104 112" stroke="#8d5b38" strokeWidth="3" strokeLinecap="round" fill="none" />
        <path d="M74 131 Q86 119 100 124 Q114 119 126 131 Q113 126 100 128 Q87 126 74 131Z" fill="#1b1411" />
        <g transform="translate(100 138)">
          <ellipse ref={ref('mouth')} cx="0" cy="0" rx="11" ry="1.6" fill="#4a1713" />
          <rect ref={ref('teeth')} x="-7" y="-4" width="14" height="3" rx="1" fill="#f3efe8" opacity="0" />
        </g>
      </g>
    </svg>
  );
}
