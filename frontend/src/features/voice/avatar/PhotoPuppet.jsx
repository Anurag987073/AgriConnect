import { useEffect, useRef } from 'react';
import useAvatarFrame from './useAvatarFrame.js';
import { mouthShape } from './visemes.js';
import { PHOTO, coverFit, jawOpenPx, browLiftPx } from './photoRig.js';
import { BrowRenderer } from './browRender.js';
import { MouthRenderer } from './mouthRender.js';

// The assistant on screen BEFORE you add a 3D model: your photo, rigged on a canvas. It is not a still picture: the lower
// jaw and lips open from the same lip-sync frames as the 3D avatar (real audio from Omni Dimension), the eyelids blink, and
// the head and breathing move a little. The pose and background of the photo stay as they are, so hand gestures only exist
// with a 3D model. Landmarks are in photoRig.js. Needs no WebGL.
export default function PhotoPuppet({ src, bus, getStatus, tier, reduceMotion }) {
  const next = useAvatarFrame({ bus, getStatus, reduceMotion });
  const ref = useRef(null); const nextRef = useRef(next); nextRef.current = next;

  useEffect(() => {
    const canvas = ref.current; const ctx = canvas.getContext('2d'); const img = new Image(); let raf; let alive = true; let last = performance.now(); let lastDraw = 0;
    const size = { w: 0, h: 0, dpr: 1 }; const mouthRenderer = new MouthRenderer(); const browRenderer = new BrowRenderer();
    const fit = () => { size.dpr = Math.min(window.devicePixelRatio || 1, tier?.dpr || 1.5); size.w = Math.max(1, canvas.clientWidth || Math.round(canvas.getBoundingClientRect().width)); size.h = Math.max(1, canvas.clientHeight || Math.round(canvas.getBoundingClientRect().height)); canvas.width = Math.round(size.w * size.dpr); canvas.height = Math.round(size.h * size.dpr); };
    const ro = new ResizeObserver(fit); ro.observe(canvas); fit();
    const frameMs = 1000 / (tier?.fps ? Math.min(tier.fps, 45) : 30);

    const draw = (f) => {
      const { s, ox, oy } = coverFit(size.w, size.h); const mo = f.mouth || mouthShape(f.vis); const d = jawOpenPx(mo.open);
      ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0); ctx.fillStyle = '#7d9a63'; ctx.fillRect(0, 0, size.w, size.h);
      ctx.setTransform(s * size.dpr, 0, 0, s * size.dpr, ox * size.dpr, oy * size.dpr); ctx.imageSmoothingQuality = 'high';
      // a very small head sway and breath; the background moves with it, so it is kept tiny
      const k = reduceMotion ? 0.3 : 1; const P = PHOTO.pivot; const B = PHOTO.breathPivot; const bs = 1 + f.breath * 0.004 * k;
      ctx.translate(f.head.ry * 36 * k, f.head.rx * 24 * k);
      ctx.translate(B.x, B.y); ctx.scale(bs, bs); ctx.translate(-B.x, -B.y);
      ctx.translate(P.x, P.y); ctx.rotate(f.head.rz * 0.22 * k); ctx.translate(-P.x, -P.y);
      ctx.drawImage(img, 0, 0);

      if (f.blink > 0.04) for (const e of PHOTO.eyes) {                         // eyelids: the skin just above the eye, stretched down over it
        const top = e.cy - e.ry - 3; const cover = (2 * e.ry + 6) * Math.min(1, f.blink);
        ctx.save(); ctx.beginPath(); ctx.ellipse(e.cx, e.cy, e.rx + 4, e.ry + 4, e.rot, 0, Math.PI * 2); ctx.clip();
        ctx.drawImage(img, e.lidFrom.x - e.rx - 4, e.lidFrom.y, 2 * e.rx + 8, e.lidFrom.h, e.cx - e.rx - 4, top, 2 * e.rx + 8, cover);
        ctx.strokeStyle = 'rgba(40,24,18,0.55)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(e.cx - e.rx, top + cover); ctx.lineTo(e.cx + e.rx, top + cover + (e.rot * 4)); ctx.stroke();
        ctx.restore();
      }

      // eyebrows: lifted a few px with the expression (and briefly on stressed syllables); the eyes under them never move
      browRenderer.draw(ctx, img, browLiftPx(f.expr), s * size.dpr);

      // mouth: interior (cavity, tongue, teeth when open enough) painted as a curved lens, lips and jaw warped from the photo itself
      mouthRenderer.draw(ctx, img, d, mo.wide, mo.round, s * size.dpr);
    };

    const loop = (now) => {
      if (!alive) return; raf = requestAnimationFrame(loop);
      if (!img.complete || !img.naturalWidth || now - lastDraw < frameMs - 2) return;
      const dt = (now - last) / 1000; last = now; lastDraw = now; draw(nextRef.current(dt));
    };
    img.onload = () => { raf = requestAnimationFrame(loop); }; img.src = src;
    return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); };
  }, [src, tier, reduceMotion]);

  return <canvas ref={ref} className="absolute inset-0 h-full w-full" role="img" aria-label="" />;
}
