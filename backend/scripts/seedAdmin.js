// Usage: ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=... node scripts/seedAdmin.js
// The only way to create the administrator; public registration rejects the admin role and the sign-up page has no admin option.
import { env } from '../config/env.js';
import { connectDatabase } from '../config/db.js';
import { User } from '../models/User.js';

const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters).');
  process.exit(1);
}
if (env.missing.length) { console.error(`Missing env: ${env.missing.join(', ')}`); process.exit(1); }

await connectDatabase();
// Only one administrator account is kept. A second one needs ALLOW_EXTRA_ADMINS=true on purpose.
if (!env.allowExtraAdmins && (await User.exists({ role: 'admin' }))) {
  console.error('An admin account already exists. Only one admin is allowed (set ALLOW_EXTRA_ADMINS=true to override).');
  process.exit(1);
}
// The first admin created this way is the permanent main admin. Later ones are ordinary admins that the main admin can remove.
const isMainAdmin = !(await User.exists({ role: 'admin', isMainAdmin: true }));
await User.create({ name: 'Administrator', email: ADMIN_EMAIL, password: ADMIN_PASSWORD, role: 'admin', isMainAdmin });
console.log(isMainAdmin ? 'Main admin created' : 'Admin created (a main admin already exists, so this one can be removed by it)');
process.exit(0);
