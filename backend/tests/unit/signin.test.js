import test from 'node:test';
import assert from 'node:assert/strict';
process.env.JWT_SECRET ||= 'test-secret-test-secret-test';
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:1/unused';
const { User } = await import('../../models/User.js');
const { signin } = await import('../../controllers/authController.js');
const { createAdmin } = await import('../../controllers/adminController.js');
const { env } = await import('../../config/env.js');

// The controller is run with a fake User lookup, so no database is needed.
const account = (o) => ({ _id: 'u1', tokenVersion: 0, isActive: true, comparePassword: async (p) => p === 'right-password', toSafeObject() { return { id: this._id, role: this.role }; }, ...o });
async function run(user, body) {
  const real = User.findOne; User.findOne = () => ({ select: async () => user });
  const out = {}; const res = { json: (v) => { out.body = v; }, status() { return this; } };
  try { await signin({ body }, res, (err) => { out.err = err; }); } finally { User.findOne = real; }
  return out;
}

test('every role signs in through the same endpoint and gets its own role back', async () => {
  for (const role of ['farmer', 'vendor', 'customer', 'admin']) {
    const out = await run(account({ role }), { identifier: 'a@b.co', password: 'right-password' });
    assert.equal(out.err, undefined, role); assert.equal(out.body.data.user.role, role); assert.ok(out.body.data.token);
  }
});
test('wrong password and unknown account give the same 401', async () => {
  assert.equal((await run(account({ role: 'farmer' }), { identifier: 'a@b.co', password: 'nope' })).err.status, 401);
  assert.equal((await run(null, { identifier: 'a@b.co', password: 'right-password' })).err.status, 401);
});
test('the administrator cannot sign in with a mobile number; blocked accounts get 403 after the right password', async () => {
  assert.equal((await run(account({ role: 'admin' }), { identifier: '9876543210', password: 'right-password' })).err.status, 401);
  assert.equal((await run(account({ role: 'customer', isActive: false }), { identifier: 'a@b.co', password: 'right-password' })).err.status, 403);
  assert.equal((await run(account({ role: 'customer', isActive: false }), { identifier: 'a@b.co', password: 'bad' })).err.status, 401);
});
test('extra admin accounts are refused unless switched on', async () => {
  assert.equal(env.allowExtraAdmins, false);
  const out = {}; await createAdmin({ user: { isMainAdmin: true }, body: { name: 'X Y', email: 'x@y.co', password: 'a-long-password-1' } }, { status() { return this; }, json() {} }, (e) => { out.err = e; });
  assert.equal(out.err.status, 403); assert.match(out.err.message, /disabled/i);
});
