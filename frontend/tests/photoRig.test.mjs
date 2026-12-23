import test from 'node:test';
import assert from 'node:assert/strict';
import { PHOTO, jawProfile, jawWidth, jawOpenPx, jawCells, upperLipCells, mouthLens, mouthHalfWidth, lipWidth, upperLiftPx, mouthPatch, lipLineY, coverFit, smooth } from '../src/features/voice/avatar/photoRig.js';

const M = PHOTO.mouth;
test('lip line follows the head tilt and matches the corners measured on the reference photo', () => {
  assert.ok(Math.abs(lipLineY(M.cx) - 374.6) < 0.01);
  assert.ok(Math.abs(lipLineY(692) - 378) < 1.5 && Math.abs(lipLineY(808) - 350) < 6);   // left / right mouth corners of assistant-photo.webp (a smile: the line is curved)
  assert.ok(Math.abs(lipLineY(M.cx + M.halfWidth) - lipLineY(M.cx - M.halfWidth) + 24.4) < 0.6);   // right corner is higher than the left (head tilt)
  assert.ok(Math.abs(2 * M.halfWidth - 116) < 2);                                             // mouth is about 116 px wide in the photo
});
test('jaw profile: nothing above the lip line, full for lip and chin, fading down the beard to nothing under the chin', () => {
  assert.equal(jawProfile(-20), 0); assert.equal(jawProfile(0.2), 0); assert.equal(jawProfile(PHOTO.jaw.skip + 0.1), 1); assert.equal(jawProfile(30), 1);
  assert.ok(jawProfile(90) > 0 && jawProfile(90) < 1); assert.equal(jawProfile(PHOTO.jaw.fade), 0);
  let prev = 1; for (let u = PHOTO.jaw.solid; u <= PHOTO.jaw.fade; u += 5) { const p = jawProfile(u); assert.ok(p <= prev + 1e-9); prev = p; }
  assert.ok(jawWidth(M.cx) > 0.85); assert.equal(jawWidth(M.cx + 120), 0); assert.equal(jawWidth(M.cx - 130), 0);   // nothing moves past the face edge
  assert.ok(jawWidth(M.cx + 40) > 0 && jawWidth(M.cx + 40) < 1);
});
test('lower lip: moves most in the middle and not at all at the lip corners (a curved lens, not a block)', () => {
  assert.equal(lipWidth(M.cx), 1); assert.equal(lipWidth(M.cx + M.halfWidth * 1.05), 0); assert.equal(lipWidth(M.cx - M.halfWidth * 1.05), 0);
  let prev = 1; for (let x = M.cx; x <= M.cx + M.halfWidth; x += 3) { const w = lipWidth(x); assert.ok(w <= prev + 1e-9); prev = w; }
  assert.ok(lipWidth(M.cx + 10) > 0.9 && lipWidth(M.cx + 50) < 0.4);
  // right under the lip line, next to the corners, the jaw barely moves; further down the chin follows
  assert.ok(jawWidth(M.cx - 54, M, PHOTO.jaw, 1) < 0.15); assert.ok(jawWidth(M.cx - 54, M, PHOTO.jaw, 80) > 0.5);
});
test('mouth width: wide vowels stretch it a little, rounded vowels pull it in, never beyond the real lip corners', () => {
  assert.ok(mouthHalfWidth(1, 0) > mouthHalfWidth(0, 0)); assert.ok(mouthHalfWidth(0, 1) < mouthHalfWidth(0, 0) * 0.8); assert.ok(mouthHalfWidth(1, 0) <= M.halfWidth * 1.03);
  assert.ok(mouthHalfWidth(-1, 1) >= M.halfWidth * 0.5);
});
test('chin travel is zero when closed and capped when wide open', () => {
  assert.equal(jawOpenPx(0), 0); assert.ok(jawOpenPx(1) <= PHOTO.jaw.maxShift + 1e-9 && jawOpenPx(1) > 18); assert.ok(jawOpenPx(0.5) < jawOpenPx(1)); assert.ok(jawOpenPx(5) <= PHOTO.jaw.maxShift + 1e-9);
});
test('jaw cells: unmoved when closed, shifted down when open, continuous (no tears, no jumps), never above the lip line', () => {
  for (const c of jawCells(0)) { assert.ok(Math.abs(c.y - c.sy) < 1e-9); assert.ok(Math.abs(c.dd - 1) < 1e-9); }
  const d = 20; const cells = jawCells(d); assert.ok(cells.length > 600 && cells.length < 3000, `cells ${cells.length}`);
  for (const c of cells) {
    const ly = lipLineY(c.sx, M); assert.ok(c.sy >= ly + PHOTO.jaw.skip - 0.01);                   // the first rows are left to the mouth interior
    assert.ok(c.y >= c.sy - 1e-9 && c.y <= c.sy + d + 1e-9); assert.ok(c.dd > 0.3 && c.dd < 1.45, `dd ${c.dd}`);
    assert.ok(Math.abs(c.b) < 1.0, `shear ${c.b}`);                                                // continuous shift: no cell is sheared into a streak
    assert.ok(c.sx >= M.cx - PHOTO.jaw.reachL - 4 && c.sx <= M.cx + PHOTO.jaw.reachR);
  }
  const mid = cells.find((c) => Math.abs(c.sx - 750) < 4 && c.sy > lipLineY(750) + 5 && c.sy < lipLineY(750) + 20); assert.ok(Math.abs(mid.y - mid.sy - d) < 0.6);   // lower lip moves the full amount
  // skin is squeezed gently; the most (about 60%) is in the small strip between the mouth corner and the fixed headset microphone
  const full = jawCells(PHOTO.jaw.maxShift); assert.ok(Math.min(...full.map((c) => c.dd)) > 0.3, `min dd ${Math.min(...full.map((c) => c.dd))}`);
  // beneath the chin nothing moves
  assert.ok(cells.filter((c) => c.sy > lipLineY(c.sx) + PHOTO.jaw.fade - 4).every((c) => Math.abs(c.y - c.sy) < 0.25));
});
test('coarse cells (slow devices): fewer cells, same movement, still continuous', () => {
  const fine = jawCells(20); const coarse = jawCells(20, {}, M, PHOTO.jaw, true); assert.ok(coarse.length < fine.length * 0.65 && coarse.length > 200);
  for (const c of coarse) { assert.ok(c.dd > 0.05 && c.dd < 1.45 && Math.abs(c.b) < 1.4); assert.ok(c.y >= c.sy - 1e-9); }
  const mid = coarse.find((c) => Math.abs(c.sx - 750) < 6 && c.sy > lipLineY(750) + 3 && c.sy < lipLineY(750) + 20); assert.ok(Math.abs(mid.y - mid.sy - 20) < 0.8);
});
test('upper lip: the top (under the mustache) is fixed and it only gets thinner by a couple of px', () => {
  assert.equal(upperLiftPx(0), 0); assert.ok(upperLiftPx(30) <= PHOTO.lips.maxLift + 1e-9);
  for (const c of upperLipCells(22)) { assert.ok(Math.abs(c.y - c.sy) < 1e-9); assert.ok(c.dd < 1 && c.dd > 0.7); }
  assert.equal(upperLipCells(0).every((c) => Math.abs(c.dd - 1) < 1e-9), true);
});
test('mouth lens: curved, pinned at the lip corners, grows with the opening; painted teeth only when open enough (and not at all when the photo already shows teeth)', () => {
  const Mt = { ...M, realTeeth: false }; const a = mouthLens(2, 0, 0, Mt); const b = mouthLens(12, 0, 0, Mt); const c = mouthLens(22, 0, 0, Mt);
  assert.ok(c.gap > b.gap && b.gap > a.gap);
  assert.equal(a.teethAlpha, 0); assert.equal(a.teeth, 0); assert.equal(a.tongue, 0); assert.equal(a.lowerTeeth, 0);   // barely open: no teeth, no tongue
  assert.ok(b.teethAlpha > 0.9 && b.teeth > 2); assert.ok(c.teeth > b.teeth && c.teeth <= 8); assert.ok(c.tongue > 0.9 && c.lowerTeeth > 2.5);
  assert.ok(mouthLens(7, 0, 0, Mt).teethAlpha < 0.06 && mouthLens(7, 0, 0, Mt).teethAlpha < mouthLens(9, 0, 0, Mt).teethAlpha);
  const R = mouthLens(22); assert.equal(R.teeth, 0); assert.equal(R.teethAlpha, 0); assert.equal(R.lowerTeeth, 0); assert.ok(R.tongue > 0.9);   // the photo's own teeth are used                                                                           // teeth fade in, they do not pop
  for (const L of [a, b, c]) {
    assert.ok(Math.abs(L.botAt(L.xa) - L.topAt(L.xa) - PHOTO.jaw.skip) < 0.01 && Math.abs(L.botAt(L.xb) - L.topAt(L.xb) - PHOTO.jaw.skip) < 0.01);   // closed at the corners
    assert.ok(L.botAt(L.cx) - L.topAt(L.cx) > L.botAt(L.cx - 30) - L.topAt(L.cx - 30));                                                                // widest in the middle
    for (let x = L.xa; x <= L.xb; x += 2) assert.ok(L.botAt(x) >= L.topAt(x));
  }
  assert.ok(mouthLens(10, 1, 0).xb > mouthLens(10, 0, 0).xb); assert.ok(mouthLens(10, 0, 1).xb < mouthLens(10, 0, 0).xb);
  assert.ok(Math.abs(mouthLens(10, 0, 0).ya - lipLineY(mouthLens(10, 0, 0).xa)) < 1e-9);
});
// the headset microphone is fixed: it does not move with the jaw
test('headset microphone stays still while the jaw opens', () => {
  const ly = lipLineY(798); const mic = jawCells(PHOTO.jaw.maxShift).filter((c) => c.sx >= 796 && c.sx <= 806 && c.sy > ly + 30 && c.sy < ly + 54);
  assert.ok(mic.length > 0 && mic.every((c) => Math.abs(c.y - c.sy) < 0.6), 'mic rows moved');
});
test('mouth patch contains every moved pixel with a margin where nothing moves', () => {
  const P = mouthPatch(); const cells = jawCells(PHOTO.jaw.maxShift);
  for (const c of cells) { assert.ok(c.x >= P.x + P.margin - 4 && c.x + c.sw <= P.x + P.w - P.margin + 6); assert.ok(c.y + c.sh * c.dd <= P.y + P.h - P.margin + 1); assert.ok(c.y >= P.y + P.margin); }
  assert.ok(P.w < 300 && P.h < 300);
});
test('cover fit keeps the face in view on narrow and wide screens', () => {
  const wide = coverFit(900, 500); assert.ok(wide.s >= 900 / PHOTO.width); assert.ok(wide.ox <= 0 && wide.oy <= 0);
  const tall = coverFit(390, 800); assert.ok(tall.s >= 800 / PHOTO.height && tall.s < 1.04 * 800 / PHOTO.height);
  const faceX = 745 * tall.s + tall.ox; assert.ok(faceX > 40 && faceX < 350, `face x ${faceX}`);                       // face inside the 390px screen
  for (const [w, h] of [[320, 568], [360, 740], [390, 844], [430, 932], [600, 780], [820, 620], [1200, 700], [1280, 800], [1920, 1080]]) {
    const f = coverFit(w, h); assert.ok(f.ox <= 0 && f.oy <= 0 && f.ox >= w - PHOTO.width * f.s - 1e-6 && f.oy >= h - PHOTO.height * f.s - 1e-6); const fx = 745 * f.s + f.ox; assert.ok(fx > 0 && fx < w, `${w}x${h}`);
    // the whole mouth patch is on screen and the mouth is scaled uniformly (same factor in x and y: no stretching at any screen size)
    const P = mouthPatch(); const mx = M.cx * f.s + f.ox; const my = M.cy * f.s + f.oy; assert.ok(mx - M.halfWidth * f.s > 0 && mx + M.halfWidth * f.s < w && my > 0 && my < h, `mouth visible ${w}x${h}`);
  }
  assert.equal(smooth(0, 1, -1), 0); assert.equal(smooth(0, 1, 2), 1);
});

import { BROWS, browShift, browCells, browLiftPx } from '../src/features/voice/avatar/photoRig.js';
test('eyebrows: only the brow area moves, up, a few px, and never the eyelid or the eye', () => {
  for (const b of BROWS) {
    assert.equal(browShift(b, b.cx, b.lid, 3, 3), 0); assert.equal(browShift(b, b.cx, b.lid + 12, 3, 3), 0);                        // at and under the lid line: nothing moves
    assert.ok(browShift(b, b.cx, b.cy, 3, 3) > 2.4 && browShift(b, b.cx, b.cy, 3, 3) <= 3); assert.equal(browShift(b, b.cx + 140, b.cy, 3, 3), 0);
    for (const c of browCells(b, 3, 2.4)) { assert.ok(c.y <= c.sy + 1e-9 && c.sy + 3 <= b.lid + 3.1 + 1e-9); assert.ok(c.dd > 0.5 && c.dd < 1.7 && Math.abs(c.b) < 0.6); assert.ok(c.y >= c.sy - 3.01); }
    assert.equal(browCells(b, 0, 0).length, 0);
  }
  assert.deepEqual(browLiftPx(null), { inner: 0, outer: 0 }); assert.ok(browLiftPx({ browInner: 5, browOuter: 5 }).inner <= 3 && browLiftPx({ browInner: 5, browOuter: 5 }).outer <= 2.4);
});
