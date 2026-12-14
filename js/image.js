// Image helper: keep stored photos small.
// Donation photos and till close photos are saved in IndexedDB as data URLs.
// A phone photo can be several megabytes, so shrink it before saving.

export const MAX_PX = 1000;
export const JPEG_QUALITY = 0.72;
// Files already this small are kept as they are, so a small photo is not
// re-encoded for no reason.
export const KEEP_BYTES = 250 * 1024;

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('Could not read that image.'));
    r.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read that image.'));
    img.src = src;
  });
}

// Returns a data URL that is at most `maxPx` on its long side and encoded as
// JPEG. A small photo is returned unchanged. Throws when the file is not an
// image the browser can read.
export async function compressImageFile(file, opts = {}) {
  if (!file) return '';
  const maxPx = opts.maxPx || MAX_PX;
  const quality = opts.quality || JPEG_QUALITY;
  const keepBytes = Number.isFinite(opts.keepBytes) ? opts.keepBytes : KEEP_BYTES;
  const original = await readAsDataUrl(file);
  const img = await loadImage(original);
  const w = img.naturalWidth || img.width || 0;
  const h = img.naturalHeight || img.height || 0;
  if (!w || !h) return original;
  const scale = Math.min(1, maxPx / Math.max(w, h));
  if (scale >= 1 && file.size <= keepBytes) return original;
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return original;
  // JPEG has no transparency, so paint a white background first.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cw, ch);
  ctx.drawImage(img, 0, 0, cw, ch);
  let out = '';
  try { out = canvas.toDataURL('image/jpeg', quality); } catch (e) { return original; }
  if (!out || out === 'data:,') return original;
  // Never make a small file bigger than it was.
  if (file.size <= keepBytes && out.length >= original.length) return original;
  return out;
}
