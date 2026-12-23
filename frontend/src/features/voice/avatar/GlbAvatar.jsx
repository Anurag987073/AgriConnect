import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import useAvatarFrame from './useAvatarFrame.js';
import { applyFrame, disposeScene, inspectModel } from './rig.js';

// Loads the realistic GLB and drives its morph targets and bones. Decoding uses meshopt (bundled with three, no network).
// Frame the character from the head down to the waist (head, jacket and hands, like the reference), whatever size the model was exported at.
function frameHead(scene, rig, camera) {
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene); const size = box.getSize(new THREE.Vector3());
  const head = new THREE.Vector3();
  if (rig.bones.head) rig.bones.head.getWorldPosition(head); else head.set(0, box.max.y - size.y * 0.08, 0);
  const visible = size.y * 0.5; const dist = visible / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  camera.position.set(head.x, head.y - visible * 0.3, head.z + dist); camera.lookAt(head.x, head.y - visible * 0.3, head.z);
  camera.near = dist / 20; camera.far = dist * 20; camera.updateProjectionMatrix();
}

export default function GlbAvatar({ url, bus, getStatus, reduceMotion, onInfo }) {
  const gltf = useLoader(GLTFLoader, url, (loader) => loader.setMeshoptDecoder(MeshoptDecoder));
  const camera = useThree((s) => s.camera); const next = useAvatarFrame({ bus, getStatus, reduceMotion });
  const rig = useMemo(() => inspectModel(gltf.scene), [gltf]);
  const info = useRef(onInfo); info.current = onInfo;      // a ref, so a new callback from the parent never re-runs the effect below (it disposes the scene)
  useEffect(() => {
    frameHead(gltf.scene, rig, camera); info.current?.({ morphs: rig.names.size, visemes: rig.hasVisemes, arkit: rig.hasArkit, head: Boolean(rig.bones.head) });
    return () => { disposeScene(gltf.scene); useLoader.clear(GLTFLoader, url); };
  }, [gltf, rig, camera, url]);
  useFrame((_, dt) => applyFrame(rig, next(dt), THREE));
  return <primitive object={gltf.scene} />;
}
