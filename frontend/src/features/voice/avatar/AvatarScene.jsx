import { Component, Suspense, lazy, useEffect, useMemo, useState } from 'react';
import FarmBackdrop from './FarmBackdrop.jsx';
import PhotoPuppet from './PhotoPuppet.jsx';
import { assetAvailable, deviceTier, webglAvailable } from './webgl.js';

const AvatarCanvas = lazy(() => import('./AvatarCanvas.jsx'));
export const GLB_URL = import.meta.env.VITE_AVATAR_GLB_URL || '/avatar/agriconnect-male.glb';
export const PHOTO_URL = import.meta.env.VITE_AVATAR_PHOTO_URL || '/avatar/assistant-photo.webp';

class Boundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { this.props.onError?.(error); }
  render() { return this.state.failed ? null : this.props.children; }
}

// The assistant, filling the whole panel. In order of preference:
//   1. your rigged 3D model (GLB with face blendshapes) in front of the farm backdrop
//   2. the rigged photo (PhotoPuppet)  - what you see until a GLB is added, and if 3D fails
export default function AvatarScene({ bus, getStatus, uiState }) {
  const tier = useMemo(deviceTier, []);
  const [mode, setMode] = useState('check');     // check | glb | photo | none
  useEffect(() => {
    let live = true;
    (async () => {
      const glb = webglAvailable() && await assetAvailable(GLB_URL, /model|gltf|octet|\.glb/i);
      if (!live) return; if (glb) { setMode('glb'); return; }
      const photo = await assetAvailable(PHOTO_URL, /image/i); if (live) setMode(photo ? 'photo' : 'none');
    })();
    return () => { live = false; };
  }, []);
  const onError = () => setMode((m) => (m === 'glb' ? 'photo' : 'none'));
  return (
    <div className="absolute inset-0 bg-[#7d9a63]" data-avatar-mode={mode} data-avatar-state={uiState}>
      {mode === 'glb' && (
        <Boundary key="glb" onError={onError}>
          <FarmBackdrop />
          <Suspense fallback={null}><div className="absolute inset-0"><AvatarCanvas glbUrl={GLB_URL} bus={bus} getStatus={getStatus} tier={tier} /></div></Suspense>
        </Boundary>
      )}
      {mode === 'photo' && <Boundary key="photo" onError={onError}><PhotoPuppet src={PHOTO_URL} bus={bus} getStatus={getStatus} tier={tier} reduceMotion={tier.reduceMotion} /></Boundary>}
      {mode === 'none' && <FarmBackdrop />}
    </div>
  );
}
