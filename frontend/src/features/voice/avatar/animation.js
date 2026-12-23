// Everything about HOW the avatar moves, with no rendering code, so it can be tested on its own.
// AvatarController.update() is called once per frame and returns plain numbers; the 3D rig (or the placeholder head,
// or the 2D face) just applies them.
import { VISEMES, emptyVisemeState, mouthShape } from './visemes.js';
import { GestureController } from './gestures.js';

export const damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export function makeRng(seed = 1) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Natural blinking: every 2 to 6 seconds, about 160 ms long, sometimes a quick double blink.
export class Blinker {
  constructor(rng) { this.rng = rng; this.start = -1; this.next = 1.2 + rng() * 2; }
  value(t) {
    if (this.start < 0 && t >= this.next) { this.start = t; }
    if (this.start < 0) return 0;
    const k = t - this.start;
    if (k > 0.16) { this.start = -1; this.next = t + (this.rng() < 0.15 ? 0.22 : 2 + this.rng() * 4); return 0; }
    return k < 0.06 ? k / 0.06 : 1 - (k - 0.06) / 0.1;                        // fast close, slower open
  }
}

export const breathing = (t) => (Math.sin((2 * Math.PI * t) / 4.2) + 1) / 2;   // about 14 breaths a minute

const AMP = { idle: 0.035, listening: 0.045, speaking: 0.06 };
export function headMotion(t, state, level, reduce = false) {
  const k = reduce ? 0.3 : 1; const a = (AMP[state] ?? AMP.idle) * k;
  const noise = (f, p) => Math.sin(t * f + p) + 0.5 * Math.sin(t * f * 2.31 + p * 1.7);
  let rx = a * 0.6 * noise(0.41, 0.3); let ry = a * noise(0.29, 1.1); let rz = a * 0.5 * noise(0.23, 2.2);
  if (state === 'listening') { rz += 0.05 * k; rx += 0.025 * k * Math.sin(t * 1.3); }                    // attentive tilt, slow nods
  if (state === 'speaking') { rx += 0.05 * k * level * Math.sin(t * 5.5); ry += 0.03 * k * level * Math.sin(t * 3.1); }   // movement follows emphasis
  return { rx, ry, rz };
}

export function expressionTargets(state, level) {
  switch (state) {
    case 'speaking': return { smile: 0.22 + 0.15 * level, browInner: 0.1 + 0.3 * level, browOuter: 0.1 + 0.3 * level, squint: 0.1 };
    case 'listening': return { smile: 0.12, browInner: 0.3, browOuter: 0.1, squint: 0.05 };
    default: return { smile: 0.16, browInner: 0.05, browOuter: 0, squint: 0.05 };
  }
}

export class AvatarController {
  constructor({ seed = 7, reduceMotion = false } = {}) {
    this.rng = makeRng(seed); this.blinker = new Blinker(this.rng); this.t = 0; this.reduce = reduceMotion;
    this.vis = emptyVisemeState(); this.mouth = { open: 0, wide: 0, round: 0 }; this.head = { rx: 0, ry: 0, rz: 0 }; this.eye = { x: 0, y: 0 }; this.eyeTarget = { x: 0, y: 0 }; this.nextSaccade = 1;
    this.expr = { smile: 0.16, browInner: 0.05, browOuter: 0, squint: 0.05 }; this.level = 0; this.blink = 0; this.emph = 0; this.prevOpen = 0;
    this.gestures = new GestureController({ seed: seed + 4 });
  }
  // input: { state: 'idle'|'listening'|'speaking', viseme, openness, userLevel }
  update(dt, input) {
    dt = clamp(dt, 0.001, 0.1); this.t += dt; const t = this.t; const state = input.state || 'idle';
    const speaking = state === 'speaking';
    // mouth: the current viseme rises fast, the others fall away, so shapes blend into each other (co-articulation)
    const target = speaking ? input.viseme || 'sil' : 'sil'; const open = speaking ? clamp(input.openness || 0, 0, 1) : 0;
    for (const v of VISEMES) this.vis[v] = damp(this.vis[v], v === target ? open : 0, v === target ? 28 : 16, dt);
    // the mouth numbers used by the photo rig and the 2D face: the viseme blend smoothed once more, with a fast attack (the lips
    // follow the voice) and a slower release (they do not snap shut between syllables). When speech stops they ease back to closed.
    const ms = speaking && input.shape ? input.shape : mouthShape(this.vis); const m = this.mouth;
    m.open = damp(m.open, ms.open, !speaking ? 11 : ms.open > m.open ? 38 : 17, dt); m.wide = damp(m.wide, ms.wide, 22, dt); m.round = damp(m.round, ms.round, 22, dt);
    if (m.open < 0.004) m.open = 0;
    this.level = damp(this.level, speaking ? open : clamp(input.userLevel || 0, 0, 1), 8, dt);
    // face
    // stress: a quick rise of the voice (a stressed syllable) gives a small head nod and a brief brow lift, as people do when they talk
    const rise = Math.max(0, m.open - this.prevOpen); this.prevOpen = m.open; this.emph = damp(Math.min(1, this.emph + rise * 2.2), 0, 4.5, dt);
    const goal = expressionTargets(state, this.level); goal.browInner += 0.22 * this.emph; goal.browOuter += 0.14 * this.emph;
    for (const k of Object.keys(goal)) this.expr[k] = damp(this.expr[k], goal[k], 3, dt);
    const h = headMotion(t, state, this.level, this.reduce); h.rx += 0.045 * (this.reduce ? 0.3 : 1) * this.emph;
    for (const k of ['rx', 'ry', 'rz']) this.head[k] = damp(this.head[k], h[k], 6, dt);
    // eyes: small darts every 1 to 3 seconds; while talking or listening they mostly stay on the person
    if (t >= this.nextSaccade) {
      const onCamera = state !== 'idle' && this.rng() < 0.75;
      this.eyeTarget = onCamera ? { x: 0, y: 0 } : { x: (this.rng() - 0.5) * 0.3, y: (this.rng() - 0.5) * 0.16 };
      this.nextSaccade = t + 1 + this.rng() * 2.2;
    }
    this.eye.x = damp(this.eye.x, this.eyeTarget.x, 18, dt); this.eye.y = damp(this.eye.y, this.eyeTarget.y, 18, dt);
    this.blink = this.blinker.value(t);
    const gesture = this.gestures.update(dt, { state, level: this.level });
    return { gesture, vis: this.vis, mouth: this.mouth, head: this.head, eye: this.eye, expr: this.expr, blink: this.blink, breath: breathing(t) * (this.reduce ? 0.4 : 1), state, level: this.level };
  }
}

// Idle/listening/speaking from the voice state. "muted" counts as idle: the avatar is not listening.
export function avatarState({ phase, muted, speaking, orb }) {
  if (phase !== 'live') return 'idle';
  if (muted) return 'idle';
  if (speaking || orb === 'speaking') return 'speaking';
  return 'listening';
}
