import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { cloudinarySignature, cloudinaryEnabled, isImageUrl, uploadToCloudinary } from '../../services/imageService.js';

const cfg = { cloudName: 'democloud', apiKey: '12345', apiSecret: 'sekret' };
const hex = 'a'.repeat(32);

test('signature is SHA-1 of the sorted parameters plus the secret', () => {
  const expected = crypto.createHash('sha1').update('public_id=agriconnect/x&timestamp=111sekret').digest('hex');
  assert.equal(cloudinarySignature({ timestamp: 111, public_id: 'agriconnect/x' }, 'sekret'), expected);
});

test('Cloudinary is used only when cloud name, key and secret are all set', () => {
  assert.equal(cloudinaryEnabled(cfg), true);
  assert.equal(cloudinaryEnabled({ ...cfg, apiSecret: '' }), false);
});

test('only photos from our own uploader are accepted in a listing', () => {
  assert.equal(isImageUrl(`/uploads/${hex}.png`, cfg), true);
  assert.equal(isImageUrl(`https://res.cloudinary.com/democloud/image/upload/v17/agriconnect/${hex}.jpg`, cfg), true);
  assert.equal(isImageUrl(`https://res.cloudinary.com/democloud/image/upload/agriconnect/${hex}.webp`, cfg), true);
  assert.equal(isImageUrl(`https://res.cloudinary.com/othercloud/image/upload/v1/agriconnect/${hex}.jpg`, cfg), false);   // someone else's cloud
  assert.equal(isImageUrl(`https://res.cloudinary.com/democloud/image/upload/v1/other/${hex}.jpg`, cfg), false);          // not our folder
  assert.equal(isImageUrl(`https://evil.example/x.png`, cfg), false);
  assert.equal(isImageUrl(`https://res.cloudinary.com/democloud/image/upload/v1/agriconnect/${hex}.jpg`, { cloudName: '' }), false);   // Cloudinary off
});

test('upload sends a signed request and returns only a matching address', async () => {
  let seen;
  const ok = async (url, init) => { seen = { url, form: init.body }; return { ok: true, status: 200, json: async () => ({ secure_url: `https://res.cloudinary.com/democloud/image/upload/v1/${seen.form.get('public_id')}.jpg` }) }; };
  const url = await uploadToCloudinary(Buffer.from('x'), 'jpg', cfg, ok);
  assert.match(url, /^https:\/\/res\.cloudinary\.com\/democloud\/image\/upload\/v1\/agriconnect\/[a-f0-9]{32}\.jpg$/);
  assert.equal(seen.url, 'https://api.cloudinary.com/v1_1/democloud/image/upload');
  assert.equal(seen.form.get('api_key'), '12345'); assert.equal(seen.form.get('api_secret'), null);   // the secret is never sent, only the signature
  assert.equal(seen.form.get('signature'), cloudinarySignature({ public_id: seen.form.get('public_id'), timestamp: seen.form.get('timestamp') }, 'sekret'));
  assert.equal(isImageUrl(url, cfg), true);

  const bad = async () => ({ ok: true, status: 200, json: async () => ({ secure_url: 'https://evil.example/x.jpg' }) });
  await assert.rejects(uploadToCloudinary(Buffer.from('x'), 'jpg', cfg, bad), { status: 502 });
  const down = async () => ({ ok: false, status: 401, json: async () => ({ error: { message: 'Invalid Signature' } }) });
  await assert.rejects(uploadToCloudinary(Buffer.from('x'), 'jpg', cfg, down), { status: 502 });
});
