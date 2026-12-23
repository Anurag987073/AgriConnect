import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';

export const UPLOAD_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'uploads');
export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
// Photos saved on this server's own disk (development, or listings made before Cloudinary was switched on).
export const IMAGE_URL = /^\/uploads\/[a-f0-9]{32}\.(jpg|png|webp)$/;
export const CLOUDINARY_FOLDER = 'agriconnect';

// Never trust the filename or the Content-Type the client sent: look at the first bytes of the file.
export function sniffImage(buf) {
  if (buf.length > 12 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

// ---- Cloudinary (signed upload over its REST API; no SDK needed) ----
export const cloudinaryEnabled = (c = env.cloudinary) => Boolean(c.cloudName && c.apiKey && c.apiSecret);

// Cloudinary signs the request parameters (sorted, without file/api_key) followed by the API secret, with SHA-1.
export const cloudinarySignature = (params, secret) =>
  crypto.createHash('sha1').update(Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&') + secret).digest('hex');

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// The only Cloudinary addresses we accept in a listing: our own cloud, our own folder, a name we generated.
export const cloudinaryUrlPattern = (cloudName) => new RegExp(`^https://res\\.cloudinary\\.com/${escapeRegex(cloudName)}/image/upload/(v\\d+/)?${CLOUDINARY_FOLDER}/[a-f0-9]{32}\\.(jpg|png|webp)$`);

// True for a photo path our uploader produced. Used by the product and equipment validators, so nobody can attach an arbitrary link.
export function isImageUrl(value, c = env.cloudinary) {
  if (typeof value !== 'string') return false;
  if (IMAGE_URL.test(value)) return true;
  return Boolean(c.cloudName) && cloudinaryUrlPattern(c.cloudName).test(value);
}

export async function uploadToCloudinary(buf, ext, c = env.cloudinary, fetchImpl = fetch) {
  const publicId = `${CLOUDINARY_FOLDER}/${crypto.randomBytes(16).toString('hex')}`;
  const timestamp = Math.floor(Date.now() / 1000);
  const signed = { public_id: publicId, timestamp };
  const form = new FormData();
  form.append('file', new Blob([buf], { type: ext === 'jpg' ? 'image/jpeg' : `image/${ext}` }), `photo.${ext}`);
  form.append('api_key', c.apiKey); form.append('timestamp', String(timestamp)); form.append('public_id', publicId);
  form.append('signature', cloudinarySignature(signed, c.apiSecret));
  const res = await fetchImpl(`https://api.cloudinary.com/v1_1/${encodeURIComponent(c.cloudName)}/image/upload`, { method: 'POST', body: form, signal: AbortSignal.timeout(20_000) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.secure_url) {
    console.error('Cloudinary upload failed:', res.status, json?.error?.message || '');
    const err = new Error('Photo storage is not working right now. Please try again later'); err.status = 502; throw err;
  }
  // Keep only an address that matches what the validators accept, so a surprising reply can never be stored.
  if (!cloudinaryUrlPattern(c.cloudName).test(json.secure_url)) { console.error('Cloudinary returned an unexpected URL'); const err = new Error('Photo storage returned an unexpected answer'); err.status = 502; throw err; }
  return json.secure_url;
}

// Saves a photo and returns the address to store: a Cloudinary https URL when Cloudinary is set up, otherwise a local /uploads path.
export async function saveImage(buf) {
  const ext = sniffImage(buf);
  if (!ext) return null;
  if (cloudinaryEnabled()) return uploadToCloudinary(buf, ext);
  if (env.nodeEnv === 'production') console.warn('Cloudinary is not configured: photos are saved on local disk, which most hosts wipe on every deploy.');
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const name = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
  await fs.writeFile(path.join(UPLOAD_DIR, name), buf, { flag: 'wx' });
  return `/uploads/${name}`;
}
