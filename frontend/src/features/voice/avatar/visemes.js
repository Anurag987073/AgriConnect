// Mouth shapes. The names follow the common Oculus/ARKit-style viseme set, so a GLB that has either
//  - Oculus morph targets ("viseme_aa", "viseme_PP", ...) or
//  - ARKit blendshapes ("jawOpen", "mouthFunnel", "mouthPucker", "mouthSmileLeft", ...)
// can be driven without any per-model setup.
export const VISEMES = ['sil', 'PP', 'FF', 'TH', 'DD', 'kk', 'CH', 'SS', 'nn', 'RR', 'aa', 'E', 'I', 'O', 'U'];

// How each viseme moves an ARKit-only face (used when the model has no viseme_* targets).
export const ARKIT = {
  sil: {},
  PP: { mouthClose: 0.55, mouthPressLeft: 0.5, mouthPressRight: 0.5 },
  FF: { mouthRollLower: 0.5, mouthUpperUpLeft: 0.3, mouthUpperUpRight: 0.3, jawOpen: 0.06 },
  TH: { jawOpen: 0.14, tongueOut: 0.3 },
  DD: { jawOpen: 0.2, mouthLowerDownLeft: 0.15, mouthLowerDownRight: 0.15 },
  kk: { jawOpen: 0.24 },
  CH: { jawOpen: 0.14, mouthFunnel: 0.5, mouthPucker: 0.2 },
  SS: { jawOpen: 0.07, mouthSmileLeft: 0.3, mouthSmileRight: 0.3, mouthStretchLeft: 0.2, mouthStretchRight: 0.2 },
  nn: { jawOpen: 0.12, mouthClose: 0.2 },
  RR: { jawOpen: 0.15, mouthFunnel: 0.3 },
  aa: { jawOpen: 0.7, mouthLowerDownLeft: 0.2, mouthLowerDownRight: 0.2 },
  E: { jawOpen: 0.3, mouthSmileLeft: 0.4, mouthSmileRight: 0.4 },
  I: { jawOpen: 0.2, mouthSmileLeft: 0.5, mouthSmileRight: 0.5, mouthStretchLeft: 0.2, mouthStretchRight: 0.2 },
  O: { jawOpen: 0.35, mouthFunnel: 0.6, mouthPucker: 0.2 },
  U: { jawOpen: 0.15, mouthPucker: 0.7, mouthFunnel: 0.4 },
};

// Simple mouth numbers for faces that are not blendshape-based (the built-in placeholder head and the 2D face).
export const SHAPE = {
  sil: { open: 0, wide: 0, round: 0 }, PP: { open: 0, wide: -0.1, round: 0 }, FF: { open: 0.1, wide: 0.1, round: 0 }, TH: { open: 0.15, wide: 0.1, round: 0 },
  DD: { open: 0.25, wide: 0.1, round: 0 }, kk: { open: 0.3, wide: 0, round: 0 }, CH: { open: 0.2, wide: -0.2, round: 0.5 }, SS: { open: 0.1, wide: 0.4, round: 0 },
  nn: { open: 0.15, wide: 0, round: 0 }, RR: { open: 0.2, wide: -0.1, round: 0.3 }, aa: { open: 1, wide: 0.1, round: 0 }, E: { open: 0.4, wide: 0.5, round: 0 },
  I: { open: 0.25, wide: 0.7, round: 0 }, O: { open: 0.5, wide: -0.3, round: 0.8 }, U: { open: 0.2, wide: -0.5, round: 1 },
};

export const emptyVisemeState = () => Object.fromEntries(VISEMES.map((v) => [v, 0]));

export function mouthShape(vis) {
  let open = 0; let wide = 0; let round = 0;
  for (const v of VISEMES) { const w = vis[v] || 0; if (!w) continue; const s = SHAPE[v]; open += w * s.open; wide += w * s.wide; round += w * s.round; }
  return { open: Math.min(1, open), wide: Math.max(-1, Math.min(1, wide)), round: Math.min(1, round) };
}

// Morph-target weights for a model, from the smoothed per-viseme state. Only names the model really has are returned.
export function morphWeights(vis, names) {
  const out = {};
  if (names.has('viseme_aa')) {
    for (const v of VISEMES) { const k = `viseme_${v}`; if (names.has(k)) out[k] = Math.min(1, vis[v] || 0); }
    return out;
  }
  for (const v of VISEMES) {
    const w = vis[v] || 0; if (!w) continue;
    for (const [k, amt] of Object.entries(ARKIT[v])) if (names.has(k)) out[k] = Math.min(1, (out[k] || 0) + amt * w);
  }
  return out;
}
