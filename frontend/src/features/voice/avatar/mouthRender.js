// Draws the mouth of the photo rig. It is shared by PhotoPuppet and by the screenshot test page, so what is tested is what ships.
//
// How it works (no static image is ever pasted over the mouth):
//   1. The area around the mouth is copied from the photo into a small off-screen "patch" canvas, in PHOTO pixels (at 1x..3x),
//      so the result does not depend on the screen size: the finished patch is scaled once, together with the photo.
//   2. The mouth interior is painted as a curved lens between the lifted upper lip and the dropped lower lip: dark cavity,
//      tongue, upper teeth (only when the mouth is open enough), a little lower teeth, and shading toward the corners.
//   3. The lower face is redrawn from the photo as small sheared cells whose shift is continuous (lower lip and chin drop, the
//      beard follows and fades out under the chin). The upper lip strip is squeezed up a few px. Lips and beard are real photo
//      pixels, so skin and hair texture stay intact.
//   4. The edge of the patch is feathered and nothing moves there, so the patch joins the photo without a seam.
import { PHOTO, jawCells, upperLipCells, mouthLens, mouthPatch, smooth } from './photoRig.js';

const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export class MouthRenderer {
  constructor() { this.patch = mouthPatch(); this.k = 0; this.cv = null; this.cx = null; this.mask = null; this.key = ''; this.ms = 4; this.coarse = false; }

  ensure(k) {
    if (this.k === k && this.cv) return; const { w, h } = this.patch; this.k = k;
    this.cv = makeCanvas(Math.round(w * k), Math.round(h * k)); this.cx = this.cv.getContext('2d');
    this.mask = this.buildMask(k);
  }

  // Alpha mask: 1 inside, fading to 0 over the outer margin (where nothing moves)
  buildMask(k) {
    const { w, h, margin } = this.patch; const c = makeCanvas(Math.round(w * k), Math.round(h * k)); const x = c.getContext('2d'); const f = margin * k * 0.9; const W = c.width; const H = c.height;
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'destination-out';
    const edge = (x0, y0, x1, y1, rx, ry, rw, rh) => { const g = x.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(rx, ry, rw, rh); };
    edge(0, 0, f, 0, 0, 0, f, H); edge(W, 0, W - f, 0, W - f, 0, f, H); edge(0, 0, 0, f, 0, 0, W, f); edge(0, H, 0, H - f, 0, H - f, W, f);
    return c;
  }

  // ctx: main canvas context, already transformed into photo pixels. img: the photo. mo: { open, wide, round } (open 0..1).
  // d: chin travel in photo px. scale: photo px -> device px (to pick the patch resolution).
  draw(ctx, img, d, wide, round, scale = 1) {
    if (d < 0.25) return false;                                  // closed: the photo itself is the closed mouth
    const k = Math.max(1, Math.min(3, Math.ceil(scale))); const { x: PX, y: PY, w: PW, h: PH } = this.patch;
    const key = `${Math.round(d * 6)}|${Math.round(wide * 10)}|${Math.round(round * 10)}|${k}|${this.coarse}`;
    if (key === this.key && this.cv) { ctx.drawImage(this.cv, PX, PY, PW, PH); return true; }   // same mouth as last frame: reuse it
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0; this.ensure(k); this.key = key;
    const { x: X0, y: Y0, w, h } = this.patch; const p = this.cx; const shape = { wide, round };
    p.save(); p.setTransform(1, 0, 0, 1, 0, 0); p.globalCompositeOperation = 'source-over'; p.clearRect(0, 0, this.cv.width, this.cv.height);
    p.imageSmoothingEnabled = true; p.imageSmoothingQuality = 'high';
    p.drawImage(img, X0, Y0, w, h, 0, 0, w * k, h * k);          // the photo as it is
    p.setTransform(k, 0, 0, k, -X0 * k, -Y0 * k);
    this.interior(p, mouthLens(d, wide, round));
    this.cells(p, upperLipCells(d, shape), img, k, X0, Y0);
    this.cells(p, jawCells(d, shape, undefined, undefined, this.coarse), img, k, X0, Y0);
    p.setTransform(1, 0, 0, 1, 0, 0); p.globalCompositeOperation = 'destination-in'; p.drawImage(this.mask, 0, 0); p.globalCompositeOperation = 'source-over'; p.restore();
    ctx.drawImage(this.cv, X0, Y0, w, h);
    // self-tuning: if building the mouth takes long on this device, use coarser cells; go back to fine ones when there is time to spare
    if (t0) { this.ms = this.ms * 0.9 + (performance.now() - t0) * 0.1; if (!this.coarse && this.ms > 9) this.coarse = true; else if (this.coarse && this.ms < 4) this.coarse = false; }
    return true;
  }

  cells(p, list, img, k, X0, Y0) {
    for (const c of list) {
      p.setTransform(k, k * c.b, 0, k * c.dd, k * (c.x - X0), k * (c.y - Y0));
      p.drawImage(img, c.sx, c.sy, c.sw, c.sh, 0, 0, c.sw, c.sh);
    }
    p.setTransform(k, 0, 0, k, -X0 * k, -Y0 * k);
  }

  interior(p, L) {
    const N = 30; const dx = (L.xb - L.xa) / N; const pad = 0.7;
    p.save(); p.beginPath();
    for (let i = 0; i <= N; i += 1) { const x = L.xa + dx * i; const y = L.topAt(x) - pad; if (i) p.lineTo(x, y); else p.moveTo(x, y); }
    for (let i = N; i >= 0; i -= 1) { const x = L.xa + dx * i; p.lineTo(x, L.botAt(x) + pad); }
    p.closePath(); p.clip();
    if ('filter' in p) p.filter = 'blur(0.45px)';                // soft, like a real wet mouth interior (ignored where unsupported)

    const yTop = Math.min(L.topAt(L.xa), L.topAt(L.cx)) - 2; const yBot = L.botAt(L.cx) + 2; const mid = (L.topAt(L.cx) + L.botAt(L.cx)) / 2;
    // 1. dark cavity: warm dark red at the top, nearly black at the back/bottom
    const cav = p.createLinearGradient(0, yTop, 0, yBot); cav.addColorStop(0, '#2a0b09'); cav.addColorStop(0.5, '#3a100d'); cav.addColorStop(1, '#190605');
    p.fillStyle = cav; p.fillRect(L.xa - 3, yTop - 3, L.hw * 2 + 6, yBot - yTop + 10);

    // 2. tongue: a soft mauve mound that rises from the bottom as the mouth opens (big when wide open, like a real "aah")
    if (L.tongue > 0.02) {
      const grow = smooth(9, 24, L.gap); const th = L.gap * (0.3 + 0.28 * grow); const ty = L.botAt(L.cx) + th * 0.12; const rx = L.hw * (0.46 + 0.14 * grow);
      const g = p.createRadialGradient(L.cx + 1, ty - th * 0.62, 1, L.cx + 1, ty - th * 0.2, Math.max(th * 1.15, 3));
      g.addColorStop(0, `rgba(196,110,116,${0.95 * L.tongue})`); g.addColorStop(0.55, `rgba(160,76,84,${0.92 * L.tongue})`); g.addColorStop(1, 'rgba(96,36,40,0)');
      p.fillStyle = g; p.beginPath(); p.ellipse(L.cx + 1, ty, rx, th, 0.07, 0, Math.PI * 2); p.fill();
      p.strokeStyle = `rgba(104,38,44,${0.38 * L.tongue})`; p.lineWidth = 0.9; p.beginPath(); p.moveTo(L.cx + 1, ty - th * 0.85); p.lineTo(L.cx + 1, ty - th * 0.15); p.stroke();   // faint median groove
    }

    // 3. lower teeth: a short row of teeth standing on the lower lip, with a slightly wavy top edge, shaded toward the sides
    if (L.lowerTeeth > 0.4) {
      const span = L.hw * 0.5; const hgt = L.lowerTeeth; p.save(); p.globalAlpha = Math.min(1, L.lowerTeeth / 2.2);
      const topAtX = (x) => { const t = (x - L.cx) / span; return L.botAt(x) - hgt * (1 - 0.35 * t * t) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 4)), 0.5) + 0.35 * Math.sin((x - L.cx) * 0.46); };
      p.beginPath();
      for (let i = 0; i <= 24; i += 1) { const x = L.cx - span + (2 * span * i) / 24; if (i) p.lineTo(x, topAtX(x)); else p.moveTo(x, topAtX(x)); }
      for (let i = 24; i >= 0; i -= 1) { const x = L.cx - span + (2 * span * i) / 24; p.lineTo(x, L.botAt(x) + 1.5); }
      p.closePath(); p.clip();
      const y0 = L.botAt(L.cx) - hgt - 1; const g = p.createLinearGradient(0, y0, 0, L.botAt(L.cx)); g.addColorStop(0, '#d7cab6'); g.addColorStop(0.6, '#c2b39f'); g.addColorStop(1, '#8c7868'); p.fillStyle = g; p.fillRect(L.cx - span, y0 - 1, span * 2, hgt + 4);
      p.strokeStyle = 'rgba(100,82,66,0.3)'; p.lineWidth = 0.7; for (const o of [0, -11, 11, -22, 22]) { const x = L.cx + o * (L.hw / 47.5); p.beginPath(); p.moveTo(x, y0); p.lineTo(x, y0 + hgt + 2); p.stroke(); }
      const sh = p.createLinearGradient(L.cx - span, 0, L.cx + span, 0); sh.addColorStop(0, 'rgba(30,8,6,0.85)'); sh.addColorStop(0.3, 'rgba(30,8,6,0)'); sh.addColorStop(0.7, 'rgba(30,8,6,0)'); sh.addColorStop(1, 'rgba(30,8,6,0.85)'); p.fillStyle = sh; p.fillRect(L.cx - span, y0 - 1, span * 2, hgt + 4);
      p.restore();
    }

    // 4. upper teeth: only from the upper lip edge downward, with a rounded, curved lower edge, shaded at the sides
    if (L.teethAlpha > 0.02 && L.teeth > 0.3) {
      const span = L.hw * 0.66; const bottomAt = (x) => { const t = (x - L.cx) / span; const rounded = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 5)), 0.5); return L.topAt(x) + L.teeth * (1 - 0.42 * t * t) * rounded; };
      p.save(); p.globalAlpha = L.teethAlpha; p.beginPath();
      for (let i = 0; i <= 28; i += 1) { const x = L.cx - span + (2 * span * i) / 28; const y = L.topAt(x) - 2; if (i) p.lineTo(x, y); else p.moveTo(x, y); }
      for (let i = 28; i >= 0; i -= 1) { const x = L.cx - span + (2 * span * i) / 28; p.lineTo(x, bottomAt(x)); }
      p.closePath(); p.clip();
      const yt = L.topAt(L.cx) - 2; const g = p.createLinearGradient(0, yt, 0, yt + L.teeth + 2); g.addColorStop(0, '#9c8b76'); g.addColorStop(0.28, '#e3d6c2'); g.addColorStop(1, '#cdbfaa');
      p.fillStyle = g; p.fillRect(L.cx - span - 1, yt - 2, span * 2 + 2, L.teeth + 8);
      p.strokeStyle = 'rgba(100,82,66,0.34)'; p.lineWidth = 0.8;                          // faint gaps between the teeth (two central incisors, two laterals)
      for (const o of [0, -16, 16, -28, 28]) { const x = L.cx + o * (L.hw / 47.5); p.beginPath(); p.moveTo(x, yt); p.lineTo(x + 0.4, yt + L.teeth + 2); p.stroke(); }
      const sh = p.createLinearGradient(L.cx - span, 0, L.cx + span, 0); sh.addColorStop(0, 'rgba(34,8,6,0.8)'); sh.addColorStop(0.28, 'rgba(34,8,6,0)'); sh.addColorStop(0.72, 'rgba(34,8,6,0)'); sh.addColorStop(1, 'rgba(34,8,6,0.8)');
      p.fillStyle = sh; p.fillRect(L.cx - span - 1, yt - 2, span * 2 + 2, L.teeth + 8);
      const ts = p.createLinearGradient(0, yt, 0, yt + 3.5); ts.addColorStop(0, 'rgba(40,10,8,0.55)'); ts.addColorStop(1, 'rgba(40,10,8,0)'); p.fillStyle = ts; p.fillRect(L.cx - span - 1, yt, span * 2 + 2, 3.5);   // shadow cast by the upper lip
      p.restore();
    }

    // 5. shading: the upper lip shades the top, the corners (cheek corridors) fall into darkness
    const top = p.createLinearGradient(0, yTop, 0, yTop + 6); top.addColorStop(0, 'rgba(18,4,3,0.55)'); top.addColorStop(1, 'rgba(18,4,3,0)'); p.fillStyle = top; p.fillRect(L.xa - 2, yTop, L.hw * 2 + 4, 6);
    const rad = p.createRadialGradient(L.cx, mid, L.hw * 0.25, L.cx, mid, L.hw * 1.05); rad.addColorStop(0, 'rgba(12,3,2,0)'); rad.addColorStop(0.7, 'rgba(12,3,2,0.25)'); rad.addColorStop(1, 'rgba(12,3,2,0.8)');
    p.fillStyle = rad; p.fillRect(L.xa - 3, yTop - 3, L.hw * 2 + 6, yBot - yTop + 10);
    p.restore();
  }
}
export { PHOTO };
