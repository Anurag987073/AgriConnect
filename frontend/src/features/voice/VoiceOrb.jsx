import { motion, useReducedMotion } from 'framer-motion';
import { Mic, MicOff, Loader2 } from 'lucide-react';

// Animated circle for the call state. The SDK gives no audio levels, so the motion follows the state, not the volume.
const LOOK = {
  idle: { ring: 'bg-leaf-light', core: 'bg-forest', pulse: 0 },
  connecting: { ring: 'bg-gold-light', core: 'bg-gold', pulse: 1 },
  listening: { ring: 'bg-leaf-light', core: 'bg-leaf', pulse: 1 },
  hearing: { ring: 'bg-leaf-light', core: 'bg-leaf', pulse: 2 },
  speaking: { ring: 'bg-gold-light', core: 'bg-forest', pulse: 2 },
  muted: { ring: 'bg-earth-light', core: 'bg-earth', pulse: 0 },
};

export default function VoiceOrb({ state }) {
  const reduce = useReducedMotion(); const look = LOOK[state] || LOOK.idle;
  const Icon = state === 'muted' ? MicOff : state === 'connecting' ? Loader2 : Mic;
  const speed = state === 'speaking' || state === 'hearing' ? 0.9 : 1.8;
  const anim = (scale, delay = 0) => (look.pulse && !reduce ? { animate: { scale: [1, scale, 1], opacity: [0.55, 0.15, 0.55] }, transition: { duration: speed, repeat: Infinity, ease: 'easeInOut', delay } } : {});
  return (
    <div className="relative mx-auto flex h-28 w-28 items-center justify-center" aria-hidden="true" data-state={state}>
      <motion.span className={`absolute inset-0 rounded-full ${look.ring}`} {...anim(1.35)} />
      <motion.span className={`absolute inset-3 rounded-full ${look.ring}`} {...anim(1.25, 0.25)} />
      <span className={`relative flex h-16 w-16 items-center justify-center rounded-full text-white shadow-lg ${look.core}`}>
        <Icon className={`h-7 w-7 ${state === 'connecting' ? 'animate-spin' : ''}`} />
      </span>
      {state === 'speaking' && (
        <span className="absolute -bottom-1 flex items-end gap-0.5">
          {[0, 1, 2, 3, 4].map((i) => (
            <motion.span key={i} className="w-1 rounded bg-forest" style={{ height: 6 }}
              animate={reduce ? undefined : { height: [4, 16, 6, 12, 4] }} transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.12 }} />
          ))}
        </span>
      )}
    </div>
  );
}
