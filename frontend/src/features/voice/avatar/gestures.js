// Natural hand and arm gestures while the assistant speaks. Pure numbers (no 3D library): the controller decides WHEN and
// HOW MUCH, rig.js turns it into bone rotations. A gesture starts on an emphasised moment of speech, rises, holds with a
// small beat, and settles back. At rest the arms are not touched.
import { makeRng, damp } from './animation.js';

// Per-channel bone axes. These suit Mixamo / Ready-Player-Me-style skeletons with arms down at the sides. If your model's
// arms bend the wrong way, flip a sign here (or set an axis) and reload. Offsets are kept small on purpose.
export const GESTURE_PROFILE = {
  lift: { axis: 'z', sign: -1, bone: 'Arm' },       // arm away from the body
  flex: { axis: 'x', sign: 1, bone: 'ForeArm' },    // elbow bend: raises the hand
  twist: { axis: 'y', sign: 1, bone: 'ForeArm' },   // palm up / palm in
  tilt: { axis: 'x', sign: 1, bone: 'Hand' },       // wrist
};
export const LIMITS = { lift: 0.45, flex: 1.15, twist: 0.7, tilt: 0.4 };

const REST = { lift: 0, flex: 0, twist: 0, tilt: 0 };
const POSES = [
  { lift: 0.22, flex: 0.95, twist: 0.45, tilt: 0.2, both: false },   // open palm, explaining
  { lift: 0.12, flex: 0.65, twist: 0.15, tilt: 0.1, both: false },   // small point of emphasis
  { lift: 0.3, flex: 0.8, twist: 0.5, tilt: 0.15, both: true },      // both hands, welcoming
];

export class GestureController {
  constructor({ seed = 11 } = {}) {
    this.rng = makeRng(seed); this.t = 0; this.next = 1.5; this.g = null;
    this.r = { ...REST }; this.l = { ...REST };
  }
  update(dt, { state, level = 0 }) {
    dt = Math.min(Math.max(dt, 0.001), 0.1); this.t += dt;
    const speaking = state === 'speaking';
    if (speaking && !this.g && this.t >= this.next && level > 0.22) {
      const pose = POSES[Math.floor(this.rng() * POSES.length)]; const dur = 1.2 + this.rng() * 1.1;
      const k = 0.8 + this.rng() * 0.3; this.g = { t0: this.t, dur, pose, k };
    }
    let e = 0; let pose = null; let k = 1;
    if (this.g) {
      const p = (this.t - this.g.t0) / this.g.dur;
      if (p >= 1) { this.g = null; this.next = this.t + 0.8 + this.rng() * 2.2; }
      else { e = p < 0.25 ? p / 0.25 : p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3; e = e * e * (3 - 2 * e); pose = this.g.pose; k = this.g.k; }
    }
    if (!speaking && this.g) { this.g = null; this.next = this.t + 1; }
    const beat = speaking ? 0.08 * level * Math.sin(this.t * 7) : 0;
    const goalR = {}; const goalL = {};
    for (const key of Object.keys(REST)) {
      goalR[key] = pose ? pose[key] * k * e + (key === 'flex' ? beat * e : 0) : 0;
      goalL[key] = pose && pose.both ? goalR[key] * 0.9 : 0;
    }
    for (const key of Object.keys(REST)) { this.r[key] = damp(this.r[key], goalR[key], 7, dt); this.l[key] = damp(this.l[key], goalL[key], 7, dt); }
    return { right: this.r, left: this.l };
  }
}
