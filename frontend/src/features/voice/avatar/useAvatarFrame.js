import { useRef } from 'react';
import { AvatarController, avatarState } from './animation.js';
import { LipSyncSource } from './lipsyncSource.js';

// Returns next(dt) -> the frame to draw. Shared by the GLB avatar, the placeholder head and the 2D face.
export default function useAvatarFrame({ bus, getStatus, reduceMotion = false }) {
  const ref = useRef(null);
  if (!ref.current) ref.current = { ctrl: new AvatarController({ reduceMotion }), src: new LipSyncSource(bus) };
  return (dt) => {
    const { ctrl, src } = ref.current; const st = getStatus();
    const s = src.sample(performance.now());
    const state = avatarState({ phase: st.phase, muted: st.muted, speaking: s.speaking, orb: st.orb });
    return ctrl.update(dt, { state, viseme: s.viseme, openness: s.openness, shape: s.shape, userLevel: s.userLevel });
  };
}
