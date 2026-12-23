export function webglAvailable() {
  try { const c = document.createElement('canvas'); return Boolean(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}
// Rough device class, used to pick resolution and frame rate. Not a promise about the GPU, just a safe default.
export function deviceTier() {
  const mem = navigator.deviceMemory || 4; const cores = navigator.hardwareConcurrency || 4;
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const level = mem <= 2 || cores <= 2 ? 'low' : mobile || mem <= 4 || cores <= 4 ? 'mid' : 'high';
  return { level, mobile, reduceMotion, dpr: level === 'low' ? 1 : level === 'mid' ? 1.25 : 1.75, fps: level === 'low' ? 24 : level === 'mid' ? 30 : 60 };
}
export async function glbAvailable(url) {
  try { const r = await fetch(url, { method: 'HEAD' }); return r.ok && !/text\/html/i.test(r.headers.get('content-type') || ''); } catch { return false; }   // dev servers answer a missing file with index.html
}

// Is there a real file of the expected kind at this address? (a dev server answers a missing file with index.html)
export async function assetAvailable(url, kind = /./) {
  try { const r = await fetch(url, { method: 'HEAD' }); const ct = r.headers.get('content-type') || ''; return r.ok && !/text\/html/i.test(ct) && kind.test(ct + ' ' + url); } catch { return false; }
}
