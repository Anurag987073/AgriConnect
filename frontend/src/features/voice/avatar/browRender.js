// Eyebrows of the photo rig: the brow and the forehead skin right above it are moved up a few px (the same sheared-cell warp as the jaw),
// fading to nothing at the eyelid, so the brow rises and the eye stays put. No extra image, only photo pixels.
import { BROWS, browCells } from './photoRig.js';

export class BrowRenderer {
  constructor() { this.cv = BROWS.map((b) => { const c = document.createElement('canvas'); return { c, x: c.getContext('2d'), k: 0, b, m: null }; }); }
  mask(o, k) {                                                                                       // alpha 1 inside, fading to 0 over the outer 6 px
    if (o.m && o.m.width === o.c.width) return o.m; const W = o.c.width; const H = o.c.height; const m = document.createElement('canvas'); m.width = W; m.height = H; const x = m.getContext('2d'); const f = 6 * k;
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'destination-out';
    for (const [a, b, c, d, rx, ry, rw, rh] of [[0, 0, f, 0, 0, 0, f, H], [W, 0, W - f, 0, W - f, 0, f, H], [0, 0, 0, f, 0, 0, W, f], [0, H, 0, H - f, 0, H - f, W, f]]) { const g = x.createLinearGradient(a, b, c, d); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(rx, ry, rw, rh); }
    o.m = m; return m;
  }
  draw(ctx, img, lift, scale = 1) {
    if (lift.inner < 0.12 && lift.outer < 0.12) return false;
    const k = Math.max(1, Math.min(3, Math.ceil(scale)));
    for (const o of this.cv) {
      const { x: X0, y: Y0, w, h } = o.b.box; if (o.k !== k) { o.c.width = Math.round(w * k); o.c.height = Math.round(h * k); o.k = k; o.m = null; }
      const p = o.x; p.setTransform(1, 0, 0, 1, 0, 0); p.globalCompositeOperation = 'source-over'; p.clearRect(0, 0, o.c.width, o.c.height); p.imageSmoothingQuality = 'high';
      p.drawImage(img, X0, Y0, w, h, 0, 0, w * k, h * k);
      for (const c of browCells(o.b, lift.inner, lift.outer)) { p.setTransform(k, k * c.b, 0, k * c.dd, k * (c.x - X0), k * (c.y - Y0)); p.drawImage(img, c.sx, c.sy, c.sw, c.sh, 0, 0, c.sw, c.sh); }
      p.setTransform(1, 0, 0, 1, 0, 0); p.globalCompositeOperation = 'destination-in'; p.drawImage(this.mask(o, k), 0, 0); p.globalCompositeOperation = 'source-over';
      ctx.drawImage(o.c, X0, Y0, w, h);
    }
    return true;
  }
}
