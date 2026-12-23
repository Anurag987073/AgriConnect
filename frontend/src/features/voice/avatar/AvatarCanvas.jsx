import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import GlbAvatar from './GlbAvatar.jsx';

// The 3D scene. Loaded lazily (three.js is big), mounted only while the voice panel is open, and paused when the tab is hidden.
// It renders on demand at a capped frame rate and lowers its own quality if the device cannot keep up.
function Loop({ active, fps }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!active) return undefined;
    let raf; let last = 0;
    const tick = (t) => { if (t - last >= 1000 / fps - 3) { last = t; invalidate(); } raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [active, fps, invalidate]);
  return null;
}
function Monitor({ target, onSlow }) {
  const acc = useRef({ n: 0, sum: 0 });
  useFrame((_, dt) => { const a = acc.current; a.n += 1; a.sum += dt; if (a.n >= 90) { if (a.sum / a.n > 1 / target * 1.6) onSlow(); a.n = 0; a.sum = 0; } });
  return null;
}

export default function AvatarCanvas({ glbUrl, bus, getStatus, tier, onInfo }) {
  const [visible, setVisible] = useState(() => document.visibilityState !== 'hidden');
  const [q, setQ] = useState({ dpr: tier.dpr, fps: tier.fps });
  useEffect(() => { const f = () => setVisible(document.visibilityState !== 'hidden'); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  const slow = useCallback(() => setQ((c) => (c.fps > 24 || c.dpr > 1 ? { dpr: 1, fps: Math.max(24, Math.min(c.fps, 30)) } : c)), []);
  const model = <Suspense fallback={null}><GlbAvatar url={glbUrl} bus={bus} getStatus={getStatus} reduceMotion={tier.reduceMotion} onInfo={onInfo} /></Suspense>;
  return (
    <Canvas frameloop="demand" dpr={q.dpr} camera={{ fov: 28, position: [0, 0, 3.2], near: 0.05, far: 100 }}
      gl={{ antialias: !tier.mobile, alpha: true, powerPreference: 'low-power', stencil: false, depth: true }} style={{ touchAction: 'none' }}>
      <hemisphereLight args={['#ffffff', '#6b5a4a', 0.75]} />
      <directionalLight position={[1.5, 2, 2.5]} intensity={1.5} />
      <directionalLight position={[-2, 1.4, -1.5]} intensity={0.55} color="#fff1d6" />
      <Loop active={visible} fps={q.fps} /><Monitor target={q.fps} onSlow={slow} />
      {model}
    </Canvas>
  );
}
