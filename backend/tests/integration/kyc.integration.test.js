// Needs a throwaway MongoDB: TEST_MONGODB_URI=mongodb://127.0.0.1:27017/agriconnect_test npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { proofs, phoneFor } from '../helpers/proofs.js';

const uri = process.env.TEST_MONGODB_URI;
const run = uri ? test : test.skip;
if (uri) { process.env.MONGODB_URI = uri; process.env.JWT_SECRET ||= 'test-secret-test-secret'; }

const PDF = () => new Blob([Buffer.from('%PDF-1.4 test document')], { type: 'application/pdf' });
const JPG = () => new Blob([Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)])], { type: 'image/jpeg' });

run('verification: documents after signup, admin verifies once, then products go live at once', async () => {
  const { default: app } = await import('../../app.js');
  const mongoose = (await import('mongoose')).default;
  const { User } = await import('../../models/User.js');
  const { Product } = await import('../../models/Product.js');
  const { KycDocument } = await import('../../models/KycDocument.js');
  await mongoose.connect(uri);
  await Promise.all([User.deleteMany({}), Product.deleteMany({}), KycDocument.deleteMany({})]);
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (path, { method = 'GET', body, token, form } = {}) => {
    const res = await fetch(base + path, { method, headers: { ...(form ? {} : { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) }, body: form ?? (body && JSON.stringify(body)) });
    const ct = res.headers.get('content-type') || '';
    return { status: res.status, ct, json: ct.includes('json') ? await res.json().catch(() => ({})) : {}, res };
  };
  const upload = (token, files) => { const form = new FormData(); for (const [k, v] of Object.entries(files)) form.append(k, v, `${k}.${v.type === 'application/pdf' ? 'pdf' : 'jpg'}`); return call('/kyc/documents', { method: 'POST', token, form }); };
  const signup = async (n, path = '/auth/register', extra = {}) => (await call(path, { method: 'POST', body: await proofs({ name: `K ${n}`, email: `k${n}@example.com`, phone: phoneFor(n, 500000000), password: 'password123', confirmPassword: 'password123', consent: true, ...extra }) })).json.data;
  const veg = { name: 'Tomato', category: 'vegetables', price: '20', unit: 'kg', stock: 50 };
  const seed = { name: 'Wheat seed', category: 'seeds', licenceNumber: 'LIC-1', price: '50', unit: 'kg', stock: 5 };

  try {
    const f1 = (await signup(1)); const t1 = f1.token; const f2 = (await signup(2)).token; const buyer = (await signup(3, '/auth/register-customer')).token;
    await User.create({ name: 'Admin', email: 'kadmin@example.com', password: 'a-long-password-1', role: 'admin' });
    const admin = (await call('/auth/admin/login', { method: 'POST', body: { email: 'kadmin@example.com', password: 'a-long-password-1' } })).json.data.token;
    assert.equal(f1.user.kycStatus, 'not_submitted');

    // nothing can be listed before verification, and the answer says why
    const blocked = await call('/products', { method: 'POST', token: t1, body: veg });
    assert.equal(blocked.status, 403); assert.equal(blocked.json.details.code, 'KYC_REQUIRED');
    assert.equal((await call('/kyc', { token: buyer })).status, 403);   // customers have nothing to verify
    assert.equal((await call('/kyc')).status, 401);

    // upload rules: both required documents, real file types, right types for the role
    assert.equal((await upload(t1, { identity: PDF() })).status, 422);
    assert.equal((await upload(t1, { identity: new Blob(['<script>alert(1)</script>'], { type: 'image/jpeg' }), farmProof: PDF() })).status, 415);
    assert.equal((await upload(t1, { identity: JPG(), farmProof: PDF(), shopProof: PDF() })).status, 422);   // a shop proof is not a farmer document
    const up = await upload(t1, { identity: JPG(), farmProof: PDF() });
    assert.equal(up.status, 201); assert.equal(up.json.data.status, 'pending'); assert.equal(up.json.data.documents.length, 2);
    assert.equal((await call('/products', { method: 'POST', token: t1, body: veg })).status, 403);   // pending is still not verified
    assert.equal(JSON.stringify(up.json).includes('PDF'), false);   // file bytes never come back in JSON

    // files: owner and admin only
    const doc = up.json.data.documents.find((d) => d.type === 'identity');
    const own = await call(`/kyc/documents/${doc.id}`, { token: t1 });
    assert.equal(own.status, 200); assert.equal(own.ct, 'image/jpeg'); assert.equal(own.res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal((await call(`/kyc/documents/${doc.id}`, { token: f2 })).status, 404);
    assert.equal((await call(`/kyc/documents/${doc.id}`)).status, 401);
    assert.equal((await call(`/kyc/documents/${doc.id}`, { token: admin })).status, 200);

    // admin queue: only admins; a stale approval (documents changed since) is refused
    assert.equal((await call('/admin/kyc', { token: t1 })).status, 403);
    const q = (await call('/admin/kyc?status=pending', { token: admin })).json.data;
    assert.equal(q.length, 1); assert.equal(q[0].documents.length, 2);
    assert.equal((await call(`/admin/kyc/${q[0].id}/review`, { method: 'PATCH', token: admin, body: { decision: 'reject' } })).status, 422);   // needs a reason
    assert.equal((await call(`/admin/kyc/${q[0].id}/review`, { method: 'PATCH', token: admin, body: { decision: 'approve', submittedAt: '2001-01-01T00:00:00.000Z' } })).status, 409);

    // an old listing that was waiting for the former review, and one an admin took down
    const owner = await User.findOne({ email: 'k1@example.com' });
    const waiting = await Product.create({ seller: owner._id, name: 'Old waiting', category: 'vegetables', pricePaise: 1000, stock: 3, status: 'pending' });
    const takenDown = await Product.create({ seller: owner._id, name: 'Taken down', category: 'vegetables', pricePaise: 1000, stock: 3, status: 'pending', takenDown: true });

    const ok = await call(`/admin/kyc/${q[0].id}/review`, { method: 'PATCH', token: admin, body: { decision: 'approve', submittedAt: q[0].submittedAt } });
    assert.equal(ok.status, 200); assert.equal(ok.json.data.published, 1);
    assert.equal((await Product.findById(waiting._id)).status, 'approved'); assert.equal((await Product.findById(takenDown._id)).status, 'pending');
    assert.equal((await call('/auth/me', { token: t1 })).json.data.user.kycStatus, 'verified');

    // verified: a new listing is live at once, with no per-product review
    const made = await call('/products', { method: 'POST', token: t1, body: veg });
    assert.equal(made.status, 201); assert.equal(made.json.data.status, 'approved');
    assert.equal((await call(`/products/${made.json.data.id}`)).status, 200);
    assert.equal((await call(`/products/${made.json.data.id}`, { method: 'PUT', token: t1, body: { ...veg, name: 'Tomato (hybrid)', description: 'Fresh' } })).json.data.status, 'approved');   // edits stay live

    // seeds need a licence document on file; adding one sends the account back to the admin once
    assert.equal((await call('/products', { method: 'POST', token: t1, body: seed })).status, 422);
    assert.equal((await upload(t1, { licence: PDF() })).json.data.status, 'pending');
    assert.equal((await call('/products', { method: 'POST', token: t1, body: veg })).status, 403);
    const q2 = (await call('/admin/kyc?status=pending', { token: admin })).json.data;
    assert.equal((await call(`/admin/kyc/${q2[0].id}/review`, { method: 'PATCH', token: admin, body: { decision: 'approve', submittedAt: q2[0].submittedAt } })).status, 200);
    assert.equal((await call('/products', { method: 'POST', token: t1, body: seed })).status, 201);

    // a listing an admin took down stays down when edited (goes back to the admin)
    assert.equal((await call(`/admin/products/${made.json.data.id}/review`, { method: 'PATCH', token: admin, body: { decision: 'reject', reason: 'bad photo' } })).status, 200);
    const edited = await call(`/products/${made.json.data.id}`, { method: 'PUT', token: t1, body: veg });
    assert.equal(edited.json.data.status, 'pending');
    assert.equal((await call(`/products/${made.json.data.id}/quick`, { method: 'PATCH', token: t1, body: { active: true } })).status, 409);

    // rejection hides the seller's shop and stops orders; re-uploading does not bring it back until an admin approves
    const address = { name: 'Buyer', phone: '9876543210', line1: '12 Main Road', district: 'Agra', state: 'Uttar Pradesh', pincode: '282001' };
    const shown = (await call('/products')).json.data.total; assert.ok(shown >= 2);
    const rejected = await call(`/admin/kyc/${q2[0].id}/review`, { method: 'PATCH', token: admin, body: { decision: 'reject', note: 'Photo is blurred' } });
    assert.equal(rejected.status, 200);
    assert.equal((await call('/products')).json.data.total, 0);
    assert.equal((await call('/orders', { method: 'POST', token: buyer, body: { items: [{ productId: waiting._id, qty: 1 }], address, paymentMethod: 'cod' } })).status, 422);
    const me = (await call('/auth/me', { token: t1 })).json.data.user; assert.equal(me.kycStatus, 'rejected'); assert.equal(me.kycNote, 'Photo is blurred');
    assert.equal((await call('/products', { method: 'POST', token: t1, body: veg })).status, 403);
    assert.equal((await upload(t1, { identity: JPG() })).json.data.status, 'pending');
    assert.equal((await call('/products')).json.data.total, 0);   // pending again, but still hidden
    const q3 = (await call('/admin/kyc?status=pending', { token: admin })).json.data;
    await call(`/admin/kyc/${q3[0].id}/review`, { method: 'PATCH', token: admin, body: { decision: 'approve', submittedAt: q3[0].submittedAt } });
    assert.ok((await call('/products')).json.data.total >= 1);

    // vendors: their own required documents, and listings go live after the same one-time check
    const v = await signup(4, '/auth/register-seller', { shopName: 'Shop', address: '12 Market Road', district: 'Agra', state: 'Uttar Pradesh', pincode: '282001' });
    assert.equal(v.user.kycStatus, 'not_submitted');
    assert.equal((await upload(v.token, { identity: JPG(), farmProof: PDF() })).status, 422);
    assert.equal((await upload(v.token, { identity: JPG() })).status, 422);
    assert.equal((await upload(v.token, { identity: JPG(), shopProof: PDF() })).status, 201);
    const vq = (await call('/admin/kyc', { token: admin })).json.data.find((x) => x.role === 'vendor');
    assert.equal((await call(`/admin/kyc/${vq.id}/review`, { method: 'PATCH', token: admin, body: { decision: 'approve' } })).status, 200);
    assert.equal((await call('/auth/me', { token: v.token })).json.data.user.seller.verification, 'verified');
    assert.equal((await call('/products', { method: 'POST', token: v.token, body: { name: 'Sprayer', category: 'machinery', price: '900', unit: 'piece', stock: 2 } })).json.data.status, 'approved');

    // deleting an account removes its documents
    const before = await KycDocument.countDocuments({ user: owner._id }); assert.ok(before >= 3);
    assert.equal((await call(`/admin/users/${owner._id}`, { method: 'DELETE', token: admin })).status, 200);
    assert.equal(await KycDocument.countDocuments({ user: owner._id }), 0);
  } finally { server.close(); await mongoose.disconnect(); }
});
