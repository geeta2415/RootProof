const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function loadTestEnvironment() {
  const envPath = path.join(process.cwd(), '.env.test.local');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || match[1].startsWith('#') || process.env[match[1]] !== undefined) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] = value;
  }
}

loadTestEnvironment();

const baseUrl = (process.env.API_BASE_URL || 'https://rootproof-api.onrender.com').replace(/\/+$/, '');
const timeoutMs = Number(process.env.API_TIMEOUT_MS || 30000);
const fakeUuid = '00000000-0000-4000-8000-000000000000';

async function request(path, { method = 'GET', token, json, form } = {}) {
  const headers = { accept: 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  if (json !== undefined) headers['content-type'] = 'application/json';
  console.log(`[live-api] waiting: ${method} ${path}`);
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: form || (json !== undefined ? JSON.stringify(json) : undefined),
    signal: AbortSignal.timeout(timeoutMs),
  });
  console.log(`[live-api] response: ${method} ${path} — ${response.status}`);
  const raw = await response.text();
  let body;
  try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
  return { status: response.status, body, headers: response.headers };
}

function uniqueUnknownEmail() {
  return `rootproof-${crypto.randomUUID()}@example.invalid`;
}

async function login(email, password, expectedRole) {
  const result = await request('/api/auth/login', { method: 'POST', json: { email, password } });
  assert.equal(result.status, 200, `Login for the configured ${expectedRole} test account should succeed`);
  assert.equal(result.body?.user?.role, expectedRole);
  assert.ok(result.body?.token, 'login response should include a token');
  return result.body.token;
}

test('health endpoint reports that the API is available', async () => {
  const result = await request('/api/health');
  assert.equal(result.status, 200);
  assert.equal(result.body?.status, 'ok');
  assert.equal(result.body?.app, 'RootProof API');
});

test('registration validates required fields, password length and allowed roles before writing', async (t) => {
  await t.test('missing fields are rejected', async () => {
    const result = await request('/api/auth/register', { method: 'POST', json: {} });
    assert.equal(result.status, 400);
  });
  await t.test('short password is rejected', async () => {
    const result = await request('/api/auth/register', {
      method: 'POST', json: { name: 'Test', email: uniqueUnknownEmail(), password: 'short', role: 'business' },
    });
    assert.equal(result.status, 400);
  });
  await t.test('verifier self-registration is rejected', async () => {
    const result = await request('/api/auth/register', {
      method: 'POST', json: { name: 'Test', email: uniqueUnknownEmail(), password: 'long-enough', role: 'verifier' },
    });
    assert.equal(result.status, 400);
  });
});

test('login rejects missing fields and an unknown account', async (t) => {
  await t.test('missing credentials return 400', async () => {
    const result = await request('/api/auth/login', { method: 'POST', json: {} });
    assert.equal(result.status, 400);
  });
  await t.test('unknown email returns 401', async () => {
    const result = await request('/api/auth/login', {
      method: 'POST', json: { email: uniqueUnknownEmail(), password: 'not-a-real-password' },
    });
    assert.equal(result.status, 401);
  });
});

test('forgot-password gives the generic response for a definitely unknown email', async () => {
  const result = await request('/api/auth/forgot-password', {
    method: 'POST', json: { email: uniqueUnknownEmail() },
  });
  assert.equal(result.status, 200);
  assert.equal(result.body?.message, 'If an account exists for that email, reset instructions have been sent.');
});

test('reset-password refuses malformed and too-short reset requests before database access', async (t) => {
  await t.test('malformed token returns 400', async () => {
    const result = await request('/api/auth/reset-password', {
      method: 'POST', json: { token: 'not-a-token', password: 'LongEnough1' },
    });
    assert.equal(result.status, 400);
    assert.equal(result.body?.error, 'Invalid or expired reset link');
  });
  await t.test('short password returns 400', async () => {
    const result = await request('/api/auth/reset-password', {
      method: 'POST', json: { token: 'a'.repeat(64), password: 'short' },
    });
    assert.equal(result.status, 400);
    assert.equal(result.body?.error, 'Password must be at least 8 characters');
  });
});

test('protected routes reject requests without a bearer token', async (t) => {
  const paths = [
    '/api/profile',
    '/api/browse/projects',
    '/api/purchases/mine',
    '/api/owner/purchases',
    '/api/verifier/submissions',
  ];
  for (const path of paths) {
    await t.test(`${path} returns 401`, async () => {
      const result = await request(path);
      assert.equal(result.status, 401);
    });
  }
});

const accounts = {
  business: [process.env.TEST_BUSINESS_EMAIL, process.env.TEST_BUSINESS_PASSWORD],
  owner: [process.env.TEST_OWNER_EMAIL, process.env.TEST_OWNER_PASSWORD],
  verifier: [process.env.TEST_VERIFIER_EMAIL, process.env.TEST_VERIFIER_PASSWORD],
};
const configured = (role) => accounts[role].every(Boolean);

for (const role of Object.keys(accounts)) {
  test(`${role} account can use its read-only project routes and is denied other roles`, {
    skip: !configured(role) && `Set TEST_${role.toUpperCase()}_EMAIL and TEST_${role.toUpperCase()}_PASSWORD in server/.env.test.local`,
  }, async (t) => {
    const [email, password] = accounts[role];
    const token = await login(email, password, role);

    await t.test('profile returns the signed-in account and role', async () => {
      const result = await request('/api/profile', { token });
      assert.equal(result.status, 200);
      assert.equal(result.body?.role, role);
      assert.equal(result.body?.email, email);
    });

    if (role === 'business') {
      await t.test('browse list and invalid-filter handling', async () => {
        const list = await request('/api/browse/projects', { token });
        assert.equal(list.status, 200);
        assert.ok(Array.isArray(list.body));
        for (const project of list.body) {
          assert.equal(project.status, 'active');
          assert.ok(Number(project.units_remaining) > 0);
        }
        const invalidFilter = await request('/api/browse/projects?minPrice=not-a-number', { token });
        assert.equal(invalidFilter.status, 400);
        const badProjectId = await request('/api/browse/projects/not-a-uuid', { token });
        assert.equal(badProjectId.status, 404);
      });

      await t.test('purchase creation validates project and quantity inputs before writing', async (t) => {
        await t.test('missing project ID is rejected', async () => {
          const result = await request('/api/purchases', { method: 'POST', token, json: {} });
          assert.equal(result.status, 400);
        });
        await t.test('zero quantity is rejected', async () => {
          const result = await request('/api/purchases', {
            method: 'POST', token, json: { projectId: fakeUuid, quantity: 0 },
          });
          assert.equal(result.status, 400);
        });
        await t.test('fractional quantity is rejected', async () => {
          const result = await request('/api/purchases', {
            method: 'POST', token, json: { projectId: fakeUuid, quantity: 1.5 },
          });
          assert.equal(result.status, 400);
        });
      });

      await t.test('purchase history contains safe, visible purchase fields', async (t) => {
                const result = await request('/api/purchases/mine', { token });
        assert.equal(result.status, 200);
        assert.ok(Array.isArray(result.body));
        for (const purchase of result.body) {
          assert.ok(purchase.id);
          assert.ok(purchase.project_title);
          assert.ok(purchase.status);
          if (purchase.certificate_url) assert.equal(purchase.status, 'certified');
        }

        const certified = result.body.find((purchase) => purchase.status === 'certified' && purchase.certificate_url);
        await t.test('saved certificate is returned for a certified purchase', {
          skip: !certified && 'This business has no certified purchase with a saved certificate URL',
        }, async () => {
          const certificate = await request(`/api/purchases/${certified.id}/certificate`, { token });
          assert.equal(certificate.status, 200);
          assert.equal(certificate.body?.certificateUrl, certified.certificate_url);
        });

        const notReady = result.body.find((purchase) => !purchase.certificate_url && ['pending', 'under_review', 'verified'].includes(purchase.status));
        await t.test('certificate is not exposed before it is ready', {
          skip: !notReady && 'This business has no purchase awaiting a certificate',
        }, async () => {
          const certificate = await request(`/api/purchases/${notReady.id}/certificate`, { token });
          assert.equal(certificate.status, 409);
          assert.equal(certificate.body?.error, 'Certificate not ready yet');
        });
      });

      await t.test('certificate route validates malformed purchase IDs', async () => {
        const result = await request('/api/purchases/not-a-uuid/certificate', { token });
        assert.equal(result.status, 400);
      });

      await t.test('change-password refuses an incorrect current password without changing the account', async () => {
        const result = await request('/api/auth/change-password', {
          method: 'POST', token,
          json: { currentPassword: `wrong-${crypto.randomUUID()}`, newPassword: `NewPass-${crypto.randomUUID()}` },
        });
        assert.equal(result.status, 401);
      });

      for (const path of ['/api/owner/purchases', '/api/verifier/submissions']) {
        await t.test(`business cannot access ${path}`, async () => {
          const result = await request(path, { token });
          assert.equal(result.status, 403);
        });
      }

      await t.test('wrong password does not authenticate the business account', async () => {
        const result = await request('/api/auth/login', {
          method: 'POST', json: { email, password: `wrong-${crypto.randomUUID()}` },
        });
        assert.equal(result.status, 401);
      });
    }

    if (role === 'owner') {
      await t.test('owner project list is available and does not mutate data', async () => {
        const result = await request('/api/projects/mine', { token });
        assert.equal(result.status, 200);
        assert.ok(Array.isArray(result.body));
        for (const project of result.body) {
          assert.ok(project.id);
          assert.ok(project.title);
          assert.ok(Number(project.units_remaining) <= Number(project.total_units_available));
        }
      });

      await t.test('owner purchases expose status, attempts and rejection reason fields', async () => {
        const result = await request('/api/owner/purchases', { token });
        assert.equal(result.status, 200);
        assert.ok(Array.isArray(result.body));
        for (const purchase of result.body) {
          assert.ok(purchase.id);
          assert.ok(purchase.status);
          assert.ok(Number.isInteger(Number(purchase.attempts)));
          assert.ok(Object.hasOwn(purchase, 'last_rejection_reason'));
        }
      });

      await t.test('proof upload rejects a missing file before touching a purchase', async () => {
        const form = new FormData();
        form.append('proofType', 'photo');
        const result = await request(`/api/owner/purchases/${fakeUuid}/proof`, { method: 'POST', token, form });
        assert.equal(result.status, 400);
        assert.equal(result.body?.error, 'A file is required');
      });

      await t.test('project routes reject invalid inputs before database changes', async (t) => {
        await t.test('invalid create request is rejected', async () => {
          const result = await request('/api/projects', { method: 'POST', token, json: {} });
          assert.equal(result.status, 400);
        });
        await t.test('invalid project IDs cannot be edited, closed or deleted', async () => {
          const updated = await request('/api/projects/not-a-uuid', { method: 'PUT', token, json: {} });
          const closed = await request('/api/projects/not-a-uuid/close', { method: 'PATCH', token });
          const deleted = await request('/api/projects/not-a-uuid', { method: 'DELETE', token });
          assert.equal(updated.status, 404);
          assert.equal(closed.status, 404);
          assert.equal(deleted.status, 404);
        });
      });

      await t.test('owner cannot access verifier review queue', async () => {
        const result = await request('/api/verifier/submissions', { token });
        assert.equal(result.status, 403);
      });
    }

    if (role === 'verifier') {
      await t.test('review queue is an oldest-first list', async () => {
        const result = await request('/api/verifier/submissions', { token });
        assert.equal(result.status, 200);
        assert.ok(Array.isArray(result.body));
        const timestamps = result.body.map((item) => Date.parse(item.submitted_at));
        assert.ok(timestamps.every(Number.isFinite), 'each submission should include a valid submitted_at');
        assert.deepEqual(timestamps, [...timestamps].sort((a, b) => a - b));
      });

      await t.test('reject requires a written reason', async () => {
        const result = await request(`/api/verifier/submissions/${fakeUuid}/reject`, {
          method: 'POST', token, json: { reason: '   ' },
        });
        assert.equal(result.status, 400);
        assert.equal(result.body?.error, 'A written reason is required');
      });

      await t.test('owner routes refuse the verifier account', async () => {
        const result = await request('/api/owner/purchases', { token });
        assert.equal(result.status, 403);
      });
    }
  });
}
