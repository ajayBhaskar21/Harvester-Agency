import assert from 'node:assert/strict';
import { test } from 'node:test';
import User from '../src/models/User.js';
import { ensureAdmin } from '../src/ensureAdmin.js';

function restoreEnv(t) {
  const adminName = process.env.ADMIN_NAME;
  const adminPhone = process.env.ADMIN_PHONE;
  const adminPassword = process.env.ADMIN_PASSWORD;
  t.after(() => {
    if (adminName === undefined) delete process.env.ADMIN_NAME;
    else process.env.ADMIN_NAME = adminName;
    if (adminPhone === undefined) delete process.env.ADMIN_PHONE;
    else process.env.ADMIN_PHONE = adminPhone;
    if (adminPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = adminPassword;
  });
}

test('does not create an initial admin without configured credentials', async (t) => {
  restoreEnv(t);
  delete process.env.ADMIN_PHONE;
  delete process.env.ADMIN_PASSWORD;
  t.mock.method(User, 'estimatedDocumentCount', async () => 0);
  const create = t.mock.method(User, 'create', async () => {
    throw new Error('Unexpected admin creation');
  });

  await assert.rejects(
    ensureAdmin(),
    /ADMIN_PHONE and ADMIN_PASSWORD must be set before initializing an empty database/
  );
  assert.equal(create.mock.callCount(), 0);
});

test('creates the first super admin with explicitly configured credentials', async (t) => {
  restoreEnv(t);
  process.env.ADMIN_NAME = 'Configured Admin';
  process.env.ADMIN_PHONE = '9876500000';
  process.env.ADMIN_PASSWORD = 'configured-strong-password';
  t.mock.method(User, 'estimatedDocumentCount', async () => 0);
  t.mock.method(User, 'findOne', async () => null);
  const create = t.mock.method(User, 'create', async (admin) => admin);

  const admin = await ensureAdmin();

  assert.equal(admin.name, 'Configured Admin');
  assert.equal(admin.phone, '9876500000');
  assert.equal(admin.role, 'SUPERADMIN');
  assert.notEqual(admin.passwordHash, 'configured-strong-password');
  assert.equal(create.mock.callCount(), 1);
});
