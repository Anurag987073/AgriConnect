// Finds what can be animated inside a loaded GLB, and applies one controller frame to it.
// Works with Ready Player Me-style, Avaturn-style, MetaHuman-export or any GLB that carries ARKit and/or Oculus morph targets.
import { morphWeights } from './visemes.js';
import { GESTURE_PROFILE, LIMITS } from './gestures.js';

const GESTURES_OFF = import.meta.env?.VITE_AVATAR_GESTURES === 'off';
const BONES = { head: /(^|[^a-z])head$/i, neck: /neck$/i, spine: /spine2$|chest$|spine1$/i, eyeL: /lefteye$|eye_?l$/i, eyeR: /righteye$|eye_?r$/i,
  rArm: /(^|[^a-z])rightarm$/i, rFore: /rightforearm$/i, rHand: /righthand$/i, lArm: /(^|[^a-z])leftarm$/i, lFore: /leftforearm$/i, lHand: /lefthand$/i };

export function inspectModel(root) {
  const meshes = []; const names = new Set(); const bones = {};
  root.traverse((o) => {
    if (o.isMesh && o.morphTargetDictionary && o.morphTargetInfluences) { meshes.push(o); for (const k of Object.keys(o.morphTargetDictionary)) names.add(k); }
    if (o.isBone || o.type === 'Bone') for (const [k, re] of Object.entries(BONES)) if (!bones[k] && re.test(o.name) && !/headtop|head_end/i.test(o.name)) bones[k] = o;
  });
  const base = Object.fromEntries(Object.entries(bones).map(([k, b]) => [k, b.quaternion.clone()]));
  const scaleBase = bones.spine ? bones.spine.scale.clone() : null;
  const gestureReady = ['rArm', 'rFore', 'rHand', 'lArm', 'lFore', 'lHand'].every((k) => bones[k]);
  return { gestureReady, meshes, names, bones, base, scaleBase, hasVisemes: names.has('viseme_aa'), hasArkit: names.has('jawOpen') };
}

function setMorph(meshes, name, value) {
  for (const m of meshes) { const i = m.morphTargetDictionary[name]; if (i !== undefined) m.morphTargetInfluences[i] = value; }
}

// THREE is passed in so this file needs no import of three (keeps it testable and keeps the 3D library out of the main bundle).
export function applyFrame(rig, f, THREE) {
  const { meshes, names } = rig; const w = morphWeights(f.vis, names);
  const set = (k, v) => { if (names.has(k)) w[k] = v; };
  set('eyeBlinkLeft', f.blink); set('eyeBlinkRight', f.blink);
  set('mouthSmileLeft', Math.max(w.mouthSmileLeft || 0, f.expr.smile)); set('mouthSmileRight', Math.max(w.mouthSmileRight || 0, f.expr.smile));
  set('browInnerUp', f.expr.browInner); set('browOuterUpLeft', f.expr.browOuter); set('browOuterUpRight', f.expr.browOuter);
  set('cheekSquintLeft', f.expr.squint); set('cheekSquintRight', f.expr.squint);
  set('eyeLookInLeft', Math.max(0, -f.eye.x)); set('eyeLookOutLeft', Math.max(0, f.eye.x)); set('eyeLookInRight', Math.max(0, f.eye.x)); set('eyeLookOutRight', Math.max(0, -f.eye.x));
  set('eyeLookUpLeft', Math.max(0, f.eye.y)); set('eyeLookUpRight', Math.max(0, f.eye.y)); set('eyeLookDownLeft', Math.max(0, -f.eye.y)); set('eyeLookDownRight', Math.max(0, -f.eye.y));
  for (const k of names) setMorph(meshes, k, w[k] ?? 0);

  const e = new THREE.Euler(); const q = new THREE.Quaternion();
  const rot = (bone, key, rx, ry, rz) => { if (!bone) return; e.set(rx, ry, rz); q.setFromEuler(e); bone.quaternion.copy(rig.base[key]).multiply(q); };
  rot(rig.bones.head, 'head', f.head.rx * 0.7, f.head.ry * 0.7, f.head.rz * 0.7);
  rot(rig.bones.neck, 'neck', f.head.rx * 0.3, f.head.ry * 0.3, f.head.rz * 0.3);
  if (!rig.hasArkit) { rot(rig.bones.eyeL, 'eyeL', -f.eye.y, f.eye.x, 0); rot(rig.bones.eyeR, 'eyeR', -f.eye.y, f.eye.x, 0); }
  if (rig.gestureReady && f.gesture && !GESTURES_OFF) {
    for (const [side, g] of [['r', f.gesture.right], ['l', f.gesture.left]]) {
      const sgn = side === 'r' ? 1 : -1;                                   // the left arm mirrors the right
      const per = { Arm: [0, 0, 0], ForeArm: [0, 0, 0], Hand: [0, 0, 0] };
      for (const [ch, p] of Object.entries(GESTURE_PROFILE)) { const i = 'xyz'.indexOf(p.axis); per[p.bone][i] += p.sign * Math.min(LIMITS[ch], g[ch]) * (p.axis === 'x' ? 1 : sgn); }
      for (const [bone, key] of [['Arm', 'Arm'], ['ForeArm', 'Fore'], ['Hand', 'Hand']]) { const b = rig.bones[`${side}${key}`]; const [ax, ay, az] = per[bone]; rot(b, `${side}${key}`, ax, ay, az); }
    }
  }
  if (rig.bones.spine && rig.scaleBase) { const s = 1 + f.breath * 0.012; rig.bones.spine.scale.set(rig.scaleBase.x * s, rig.scaleBase.y * s, rig.scaleBase.z * s); }
}

export function disposeScene(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) { for (const v of Object.values(m)) if (v && v.isTexture) v.dispose(); m.dispose(); }
  });
}
