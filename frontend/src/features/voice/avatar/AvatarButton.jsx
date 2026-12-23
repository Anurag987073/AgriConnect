import { useState } from 'react';
import AvatarFace from './AvatarFace.jsx';

const POSTER = import.meta.env.VITE_AVATAR_POSTER_URL || '/avatar/poster.webp';   // face crop of the assistant photo
const RING = { idle: 'ring-leaf/30', listening: 'ring-leaf', speaking: 'ring-gold' };

// The floating button: the character's face instead of a microphone icon. If you set VITE_AVATAR_POSTER_URL (a
// portrait render of your GLB, e.g. /avatar/poster.webp) it is used here; otherwise the built-in illustrated face is shown. It never loads the
// 3D library: that only happens when the panel is opened (and is prefetched on hover or focus).
export default function AvatarButton({ onClick, label, uiState, live }) {
  const [poster, setPoster] = useState(Boolean(POSTER));
  const prefetch = () => { import('./AvatarCanvas.jsx').catch(() => {}); };
  return (
    <button type="button" onClick={onClick} onMouseEnter={prefetch} onFocus={prefetch} aria-label={label} title={label}
      className={`fixed bottom-5 right-5 z-40 h-16 w-16 overflow-hidden rounded-full bg-leaf-light shadow-xl ring-4 transition hover:scale-105 focus:outline-none focus-visible:ring-gold ${RING[uiState] || RING.idle} ${uiState === 'speaking' ? 'animate-pulse' : ''}`}>
      {poster ? <img src={POSTER} alt="" className="h-full w-full object-cover" onError={() => setPoster(false)} draggable="false" /> : <AvatarFace title="" />}
      {live && <span className="absolute right-0.5 top-0.5 h-3.5 w-3.5 rounded-full bg-gold ring-2 ring-white" aria-hidden="true" />}
    </button>
  );
}
