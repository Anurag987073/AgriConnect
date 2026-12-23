// Geometry for the photo-based face rig (PhotoPuppet). Pure numbers, no canvas, so it can be tested.
// All coordinates are pixels of public/avatar/assistant-photo.webp (1480 x 1063). If you replace the photo,
// replace these landmarks too (measure them on your image; see public/avatar/README.md).
//
// Landmarks measured on the current photo (the AgriConnect AI Assistant, smiling, head tilted ~11 degrees):
//   mouth corners ~ (692, 378) and (808, 349). The photo's mouth is already open in a smile, so the "lip line" is the lower
//   edge of the upper teeth: it is a curve (smile), y = cy + slope*(x-cx) + curve*(x-cx)^2, through (700,379) (750,374.6) (800,358).
//   The real upper teeth stay as they are; the lower lip and chin drop from this line and the dark mouth interior opens between.
export const PHOTO = {
  width: 1480, height: 1063,
  focus: { x: 0.5, y: 0.27 },                               // the point kept in view when the screen is narrower than the photo (the face)
  mouth: { cx: 750, cy: 374.6, slope: -0.21, curve: -0.00244, halfWidth: 58, realTeeth: true },   // realTeeth: the photo already shows teeth, so none are painted
  lips: { upperH: 8, lowerH: 22, maxLift: 1.5 },             // visible lip heights; the upper lip lifts at most this many px
  jaw: { reachL: 125, reachR: 58, maxShift: 20, skip: 0.5, solid: 50, fade: 125,
    shield: { x0: 745, x1: 795, u0: 6, u1: 30, u2: 54, u3: 100 } },
  //   reachL/R: how far left/right of the mouth the jaw moves (the face edge)    maxShift: largest chin travel
  //   skip: rows under the lip line that are left to the mouth interior          solid: rows that move rigidly with the lower lip
  //   fade: rows (below the lip line) where the movement has faded to zero (under the chin, the neck does not move)
  //   shield: the headset microphone sits on the right cheek; in the rows u0..u3 below the lips, right of x0, nothing moves (a real mic is fixed)
  eyes: [
    { cx: 665, cy: 262, rx: 35, ry: 9, rot: -0.16, lidFrom: { x: 665, y: 238, h: 8 } },
    { cx: 786, cy: 238, rx: 32, ry: 11, rot: -0.19, lidFrom: { x: 786, y: 212, h: 8 } },
  ],
  pivot: { x: 745, y: 540 },                                 // head sway turns around here (base of the neck)
  breathPivot: { x: 740, y: 1063 },
};

const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lipLineY = (x, m = PHOTO.mouth) => m.cy + m.slope * (x - m.cx) + (m.curve || 0) * (x - m.cx) * (x - m.cx);

// ---- Jaw ---------------------------------------------------------------------------------------------------------------
// How much the jaw moves at distance u below the lip line: 0 above it, full for the lower lip and chin, fading down the beard
export const jawProfile = (u, j = PHOTO.jaw) => (u < j.skip ? 0 : 1 - smooth(j.solid, j.fade, u));

// Half width of the mouth opening for a shape: wide vowels stretch it a little, rounded ones pull it in. It never goes past the
// real lip corners by more than a pixel, so the opening always ends where the photo's own lip line ends.
export const mouthHalfWidth = (wide = 0, round = 0, m = PHOTO.mouth) => m.halfWidth * Math.max(0.5, Math.min(1.02, 0.94 + 0.08 * wide - 0.3 * round));

// Lower-lip movement across the mouth: largest in the middle, exactly zero at the corners (they stay on the face, only the
// middle of the lower lip drops), so the opening is a curved lens and not a block.
export function lipWidth(x, wide = 0, round = 0, m = PHOTO.mouth) {
  const hw = mouthHalfWidth(wide, round, m); const t = (x - m.cx) / hw; if (Math.abs(t) >= 1) return 0;
  return Math.pow(1 - t * t, 1.1 + 0.4 * round);   // exponent > 1: flat at the corners, no sharp cusp (no shear, no tearing)
}

// Horizontal falloff of the jaw movement. Next to the lips only the width of the mouth opens (the corners taper instead of
// tearing); further down the whole chin follows and fades out at the face edge, so the cheeks do not shear.
export const jawWidth = (x, m = PHOTO.mouth, j = PHOTO.jaw, u = 99, wide = 0, round = 0) => {
  const dx = x - m.cx; const reach = dx < 0 ? j.reachL : j.reachR;
  const body = 1 - smooth(reach * 0.45, reach, Math.abs(dx));
  const lip = lipWidth(x, wide, round, m);
  const sh = j.shield ? smooth(j.shield.x0, j.shield.x1, x) * smooth(j.shield.u0, j.shield.u1, u) * (1 - smooth(j.shield.u2, j.shield.u3, u)) : 0;   // the fixed headset microphone
  return (lip + (body * 0.9 - lip) * smooth(12, 92, u)) * (1 - sh);      // slow hand-over: the skin beside the lip corners is never stretched into a smear
};

// Chin travel in pixels for an openness 0..1 (slightly eased, so small openings stay small)
export const jawOpenPx = (open) => PHOTO.jaw.maxShift * Math.pow(clamp01(open), 1.05);

// The displacement of one point of the lower face, in px
export const jawShiftU = (x, u, d, wide = 0, round = 0, m = PHOTO.mouth, j = PHOTO.jaw) => d * jawProfile(u, j) * jawWidth(x, m, j, u, wide, round);
export const jawShift = (x, y, d, wide = 0, round = 0, m = PHOTO.mouth, j = PHOTO.jaw) => jawShiftU(x, y - lipLineY(x, m), d, wide, round, m, j);

// Upper lip: it only lifts a touch (a few px at most) and gets a little thinner while the mouth is open
export const upperLiftPx = (d) => Math.min(PHOTO.lips.maxLift, 0.14 * d);

// Cells of the lower face, each one a small parallelogram of the source photo: source rect (sx, sy, sw, sh) drawn so that
// its top-left corner lands at (x, y), sheared by `b` (vertical offset per px to the right) and scaled vertically by `dd`.
// Because the shift is continuous, neighbouring cells meet exactly and the beard is only moved and gently squeezed, never torn.
export function jawCells(d, shape = {}, m = PHOTO.mouth, j = PHOTO.jaw, coarse = false) {
  const wide = shape.wide || 0; const round = shape.round || 0; const cells = []; const cw = coarse ? 6 : 4;   // coarse: about 45% fewer cells for slow phones
  const x0 = Math.floor(m.cx - j.reachL); const x1 = Math.ceil(m.cx + j.reachR);
  for (let x = x0; x < x1; x += cw) {
    const xm = x + cw / 2; if (jawWidth(xm, m, j, 99, wide, round) <= 0.001 && lipWidth(xm, wide, round, m) <= 0.001) continue;
    const ly = lipLineY(x, m); let y = ly + j.skip;   // cell tops follow the lip line at the cell's left edge
    while (y < ly + j.fade) {
      const u = y - ly; const h = u < j.solid + 6 ? (coarse ? 4 : 3) : (coarse ? 9 : 6);
      // the right edge of the cell sits slightly higher relative to the (tilted) lip line; never look above the first row
      const uR = Math.max(j.skip, u - (lipLineY(x + cw, m) - ly)); const sTL = jawShiftU(x, u, d, wide, round, m, j); const sTR = jawShiftU(x + cw, uR, d, wide, round, m, j); const sBL = jawShiftU(x, u + h, d, wide, round, m, j);
      const dd = 1 + (sBL - sTL) / h;
      if (dd > 0.05) cells.push({ sx: x, sy: y, sw: cw + 0.6, sh: h + 0.5, x, y: y + sTL, b: (sTR - sTL) / cw, dd });   // 0.5 px overlap each way: no hairline seams
      y += h;
    }
  }
  return cells;
}

// Upper lip cells: the strip of lip above the lip line is squeezed upward a little (its top, under the mustache, never moves).
export function upperLipCells(d, shape = {}, m = PHOTO.mouth) {
  const wide = shape.wide || 0; const round = shape.round || 0; const cells = []; const cw = 3; const H = PHOTO.lips.upperH - 2; const lift = upperLiftPx(d);
  const hw = mouthHalfWidth(wide, round, m);
  for (let x = Math.floor(m.cx - hw); x < m.cx + hw; x += cw) {
    const xm = x + cw / 2; const w = lipWidth(xm, wide, round, m); if (w <= 0.001) continue; const ly = lipLineY(xm, m);
    const sh = H + PHOTO.jaw.skip; cells.push({ sx: x, sy: ly - H, sw: cw + 0.6, sh, x, y: ly - H, b: 0, dd: (sh - lift * w) / sh });
  }
  return cells;
}

// The mouth interior (the dark opening between the lips) for jaw travel d: a curved lens between the lifted upper lip and the
// dropped lower lip, with where teeth and tongue may show. All numbers in photo px.
export function mouthLens(d, wide = 0, round = 0, m = PHOTO.mouth) {
  const hw = mouthHalfWidth(wide, round, m); const lift = upperLiftPx(d); const skip = PHOTO.jaw.skip;
  const topAt = (x) => lipLineY(x, m) - lift * lipWidth(x, wide, round, m);
  const botAt = (x) => lipLineY(x, m) + skip + d * lipWidth(x, wide, round, m);
  const gap = d + lift;                                           // opening in the middle
  const open = smooth(7.5, 12.5, gap);                            // teeth only appear once the mouth is open enough to show them
  const roomForTeeth = smooth(8, 22, gap);
  return {
    cx: m.cx, cy: m.cy, hw, xa: m.cx - hw, xb: m.cx + hw, ya: lipLineY(m.cx - hw, m), yb: lipLineY(m.cx + hw, m), topAt, botAt, gap, depth: gap,
    teeth: m.realTeeth ? 0 : open * (1.6 + 6.4 * roomForTeeth) * (1 + 0.12 * Math.max(0, wide)),     // height of the upper teeth below the upper lip edge (0 = hidden)
    teethAlpha: m.realTeeth ? 0 : open,
    lowerTeeth: m.realTeeth ? 0 : smooth(10.5, 19, gap) * 4.6, tongue: smooth(9, 17, gap),
  };
}

// Eyelid: how much of the eye opening the lid covers, 0 open .. 1 shut
export const lidCover = (blink) => clamp01(blink);

// The patch of the photo that the mouth layer redraws: the whole warped area plus a margin where nothing moves (so the patch
// joins the photo invisibly). Photo px, integers.
export function mouthPatch(m = PHOTO.mouth, j = PHOTO.jaw, margin = 12) {
  const x = Math.floor(m.cx - j.reachL - margin); const x2 = Math.ceil(m.cx + j.reachR + margin);
  let lo = Infinity; let hi = -Infinity;                       // the lip line is a curve: take its highest and lowest point across the jaw
  for (let px = m.cx - j.reachL; px <= m.cx + j.reachR + 0.01; px += 4) { const ly = lipLineY(px, m); lo = Math.min(lo, ly); hi = Math.max(hi, ly); }
  const y = Math.floor(lo - PHOTO.lips.upperH - margin - 4); const y2 = Math.ceil(hi + j.fade + margin + 6);   // +6: the last row of cells can reach a few px past the fade line
  return { x, y, w: x2 - x, h: y2 - y, margin };
}

// Cover-fit of the photo into a box, keeping the focus point in view. Returns scale and offset (CSS px).
export function coverFit(cw, ch, iw = PHOTO.width, ih = PHOTO.height, focus = PHOTO.focus) {
  const s = Math.max(cw / iw, ch / ih) * 1.035;                 // 3.5% overscan: the head sway never reveals an edge
  const ox = Math.min(0, Math.max(cw - iw * s, cw / 2 - focus.x * iw * s));
  const oy = Math.min(0, Math.max(ch - ih * s, ch / 2 - focus.y * ih * s));
  return { s, ox, oy };
}

// ---- Eyebrows ----------------------------------------------------------------------------------------------------------
// Measured on the current photo (4x zoom with a grid). `inner` is the end next to the nose, `outer` the end at the temple.
// `lid` is the y of the top of the eyelid right under the brow: nothing at or below it moves, so the eye never changes.
export const BROWS = [
  { cx: 655, cy: 218, rx: 50, ry: 14, slope: -0.21, inner: { x: 700 }, outer: { x: 612 }, lid: 244, box: { x: 600, y: 192, w: 112, h: 54 } },
  { cx: 775, cy: 196, rx: 44, ry: 13, slope: -0.17, inner: { x: 740 }, outer: { x: 815 }, lid: 220, box: { x: 728, y: 174, w: 100, h: 48 } },
];
// How far (px, upward positive) a point of the brow area moves for the given inner/outer lift
export function browShift(b, x, y, liftInner, liftOuter) {
  const t = clamp01((x - b.inner.x) / (b.outer.x - b.inner.x));                      // 0 at the nose end, 1 at the temple end
  const lift = liftInner + (liftOuter - liftInner) * t;
  const cy = b.cy + b.slope * (x - b.cx); const dx = (x - b.cx) / b.rx; const dy = (y - cy) / b.ry;
  const w = 1 - smooth(0.45, 1, Math.hypot(dx, dy * (dy > 0 ? 1.15 : 0.9)));         // soft oval around the brow
  const eye = 1 - smooth(b.lid - 9, b.lid, y);                                       // fades to nothing at the eyelid
  return lift * w * eye;
}
export function browCells(b, liftInner, liftOuter, cw = 4, ch = 3) {
  const cells = []; const { x: bx, y: by, w, h } = b.box;
  for (let x = bx; x < bx + w; x += cw) for (let y = by; y < by + h; y += ch) {
    const sTL = -browShift(b, x, y, liftInner, liftOuter); const sTR = -browShift(b, x + cw, y, liftInner, liftOuter); const sBL = -browShift(b, x, y + ch, liftInner, liftOuter);
    if (Math.abs(sTL) < 0.02 && Math.abs(sTR) < 0.02 && Math.abs(sBL) < 0.02) continue;
    cells.push({ sx: x, sy: y, sw: cw + 0.6, sh: ch + 0.5, x, y: y + sTL, b: (sTR - sTL) / cw, dd: 1 + (sBL - sTL) / ch });
  }
  return cells;
}
// Brow lifts in px from the expression numbers (browInner/browOuter are about 0..0.6): small on purpose, a real brow moves a few px
export const browLiftPx = (e) => ({ inner: Math.min(3, (e?.browInner || 0) * 5), outer: Math.min(2.4, (e?.browOuter || 0) * 4) });
