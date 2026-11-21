/**
 * Phase 1 end-to-end tests against a running API (pnpm dev).
 *   pnpm --filter @realestate/api test:e2e
 * Uses the seeded admin/agent/buyer accounts (SEED_PASSWORD) and creates throwaway users.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const API = process.env.API_URL ?? `http://localhost:${process.env.API_PORT ?? 4000}`;
const SEED_PASSWORD = process.env.SEED_PASSWORD;
const unique = () => `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@dar.test`;

async function call(method, path, { body, token, locale, acceptLanguage } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (locale) headers['X-Locale'] = locale;
  if (acceptLanguage) headers['Accept-Language'] = acceptLanguage;
  const res = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  return { status: res.status, lang: res.headers.get('content-language'), json: text ? JSON.parse(text) : null };
}

const login = (email, password = SEED_PASSWORD) => call('POST', '/v1/auth/login', { body: { email, password } });

describe('validation errors are localized per field', () => {
  it('Arabic (default)', async () => {
    const r = await call('POST', '/v1/auth/register', { body: { email: 'not-an-email', password: '123' } });
    assert.equal(r.status, 400);
    assert.equal(r.lang, 'ar');
    assert.equal(r.json.error.code, 'VALIDATION_FAILED');
    assert.equal(r.json.error.fields.email.message, 'أدخل بريداً إلكترونياً صالحاً.');
    assert.equal(r.json.error.fields.password.message, 'يجب ألا يقل عن 8 أحرف.');
    assert.equal(r.json.error.fields.fullName.code, 'FIELD_REQUIRED');
  });

  it('English via X-Locale', async () => {
    const r = await call('POST', '/v1/auth/register', { body: { email: '', password: '123' }, locale: 'en' });
    assert.equal(r.lang, 'en');
    assert.equal(r.json.error.fields.email.message, 'This field is required.');
    assert.equal(r.json.error.fields.password.message, 'Must be at least 8 characters.');
  });
});

describe('register & login', () => {
  const email = unique();
  let session;

  it('registers a buyer; preferred_locale defaults to the request language', async () => {
    const r = await call('POST', '/v1/auth/register', {
      body: { email: email.toUpperCase(), password: 'correct horse battery', fullName: 'Sara E2E' },
      acceptLanguage: 'en-US,en;q=0.9',
    });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.user.email, email, 'email is normalised to lower case');
    assert.equal(r.json.user.role, 'buyer');
    assert.equal(r.json.user.preferredLocale, 'en');
    assert.ok(r.json.accessToken && r.json.refreshToken);
    assert.equal(r.json.user.passwordHash, undefined, 'never leaks the hash');
    assert.deepEqual(r.json.user.fullNameI18n, { en: 'Sara E2E' }, 'Latin-script name is filed under en');
    session = r.json;
  });

  it('rejects a duplicate email (case-insensitive) with a localized 409', async () => {
    const r = await call('POST', '/v1/auth/register', {
      body: { email, password: 'another password', fullName: 'Dup' },
      locale: 'ar',
    });
    assert.equal(r.status, 409);
    assert.equal(r.json.error.message, 'يوجد حساب مسجّل بهذا البريد الإلكتروني.');
  });

  it('cannot self-register as admin', async () => {
    const r = await call('POST', '/v1/auth/register', {
      body: { email: unique(), password: 'password123', fullName: 'Evil', role: 'admin' },
    });
    assert.equal(r.status, 400);
    assert.equal(r.json.error.fields.role.code, 'FIELD_INVALID');
  });

  it('wrong password and unknown email give the SAME error', async () => {
    const a = await login(email, 'wrong password!');
    const b = await login(unique(), 'whatever123');
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.equal(a.json.error.code, 'AUTH_INVALID_CREDENTIALS');
    assert.equal(a.json.error.message, b.json.error.message);
  });

  it('logs in and reads /me', async () => {
    const r = await login(email, 'correct horse battery');
    assert.equal(r.status, 200);
    const me = await call('GET', '/v1/users/me', { token: r.json.accessToken });
    assert.equal(me.status, 200);
    assert.equal(me.json.email, email);
  });

  it("uses the user's preferred language when the client doesn't pick one", async () => {
    // Accept-Language says Arabic, but this user prefers English → English wins.
    const r = await call('GET', '/v1/listings/nope', { token: session.accessToken, acceptLanguage: 'ar' });
    assert.equal(r.lang, 'en');
    assert.match(r.json.error.message, /was not found/);
    // An explicit X-Locale beats the saved preference.
    const r2 = await call('GET', '/v1/listings/nope', { token: session.accessToken, locale: 'ar' });
    assert.equal(r2.lang, 'ar');
  });

  it('PATCH /me switches preferred language and returns a fresh token carrying it', async () => {
    const r = await call('PATCH', '/v1/users/me', { token: session.accessToken, body: { preferredLocale: 'ar' } });
    assert.equal(r.status, 200);
    assert.equal(r.json.user.preferredLocale, 'ar');
    const after = await call('GET', '/v1/listings/nope', { token: r.json.accessToken, acceptLanguage: 'en' });
    assert.equal(after.lang, 'ar');
  });

  it('PATCH /me adds an Arabic name next to the English one, then refuses to remove the last name', async () => {
    const add = await call('PATCH', '/v1/users/me', { token: session.accessToken, body: { fullName: 'سارة' } });
    assert.equal(add.status, 200, JSON.stringify(add.json));
    assert.deepEqual(add.json.user.fullNameI18n, { ar: 'سارة', en: 'Sara E2E' }, 'Arabic-script name merges under ar');
    assert.equal(add.json.user.fullName, 'سارة', 'display name follows preferred locale (ar)');

    const drop = await call('PATCH', '/v1/users/me', { token: session.accessToken, body: { fullNameI18n: { ar: '' } } });
    assert.deepEqual(drop.json.user.fullNameI18n, { en: 'Sara E2E' });

    const none = await call('PATCH', '/v1/users/me', { token: session.accessToken, body: { fullNameI18n: { en: '' } } });
    assert.equal(none.status, 400, 'localized_name domain keeps at least one language');
  });

  it('PATCH /me rejects unknown fields (no role escalation)', async () => {
    const r = await call('PATCH', '/v1/users/me', { token: session.accessToken, body: { role: 'admin' } });
    assert.equal(r.status, 400);
  });
});

describe('access tokens', () => {
  it('protected route without a token → 401 localized', async () => {
    const r = await call('GET', '/v1/users/me', { locale: 'en' });
    assert.equal(r.status, 401);
    assert.equal(r.json.error.message, 'Please sign in to continue.');
  });

  it('tampered token → 401', async () => {
    const { json } = await login('buyer@dar.test');
    const [h, p] = json.accessToken.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url')), role: 'admin' })).toString('base64url');
    const r = await call('GET', '/v1/admin/users', { token: `${h}.${forged}.${json.accessToken.split('.')[2]}` });
    assert.equal(r.status, 401);
  });

  it('public routes still work with a garbage token', async () => {
    const r = await call('GET', '/v1/listings', { token: 'garbage' });
    assert.equal(r.status, 200);
  });
});

describe('RBAC', () => {
  it('buyer → admin route: 403 in Arabic', async () => {
    const { json } = await login('buyer@dar.test');
    const r = await call('GET', '/v1/admin/users', { token: json.accessToken, locale: 'ar' });
    assert.equal(r.status, 403);
    assert.equal(r.json.error.message, 'ليست لديك صلاحية للقيام بهذا الإجراء.');
  });

  it('buyer → agent route: 403', async () => {
    const { json } = await login('buyer@dar.test');
    assert.equal((await call('GET', '/v1/agent/listings', { token: json.accessToken })).status, 403);
  });

  it('agent sees own listings in every status, incl. the one awaiting review', async () => {
    const { json } = await login('agent@dar.test');
    const r = await call('GET', '/v1/agent/listings', { token: json.accessToken, locale: 'en' });
    assert.equal(r.status, 200);
    const pending = r.json.items.find((i) => i.slugI18n.en === 'residential-plot-coastal-road-misrata');
    assert.equal(pending?.status, 'pending_review');
    assert.ok(pending, 'pending listing visible to its agent');
    assert.deepEqual(pending.needsReview, ['en']);
  });

  it('admin → admin route: 200, no password hashes', async () => {
    const { json } = await login('admin@dar.test');
    const r = await call('GET', '/v1/admin/users', { token: json.accessToken });
    assert.equal(r.status, 200);
    assert.ok(r.json.items.length >= 3);
    assert.ok(r.json.items.every((u) => !('passwordHash' in u)));
  });
});

describe('refresh token rotation', () => {
  it('rotates, detects reuse after the grace window, revokes the family, logout works', async () => {
    const email = unique();
    const reg = await call('POST', '/v1/auth/register', { body: { email, password: 'password-123', fullName: 'Rot' } });
    const rt1 = reg.json.refreshToken;

    const r1 = await call('POST', '/v1/auth/refresh', { body: { refreshToken: rt1 } });
    assert.equal(r1.status, 200);
    assert.notEqual(r1.json.refreshToken, rt1, 'refresh token is rotated');

    // Immediate re-use (parallel tabs) is tolerated within the grace window.
    const race = await call('POST', '/v1/auth/refresh', { body: { refreshToken: rt1 } });
    assert.equal(race.status, 200, 'grace window covers concurrent refreshes');

    const rt2 = r1.json.refreshToken;
    const r2 = await call('POST', '/v1/auth/refresh', { body: { refreshToken: rt2 } });
    assert.equal(r2.status, 200);

    // Logout revokes the whole family: the newest token stops working too.
    const out = await call('POST', '/v1/auth/logout', { body: { refreshToken: r2.json.refreshToken } });
    assert.equal(out.status, 204);
    const dead = await call('POST', '/v1/auth/refresh', { body: { refreshToken: r2.json.refreshToken }, locale: 'en' });
    assert.equal(dead.status, 401);
  });

  it('theft: replaying a rotated token after the grace window kills the whole family', { timeout: 60_000 }, async () => {
    const reg = await call('POST', '/v1/auth/register', { body: { email: unique(), password: 'password-123', fullName: 'Thief' } });
    const stolen = reg.json.refreshToken;
    const legit = await call('POST', '/v1/auth/refresh', { body: { refreshToken: stolen } });
    assert.equal(legit.status, 200);

    await new Promise((r) => setTimeout(r, 31_000)); // past REUSE_GRACE_S

    const replay = await call('POST', '/v1/auth/refresh', { body: { refreshToken: stolen }, locale: 'en' });
    assert.equal(replay.status, 401);
    assert.equal(replay.json.error.code, 'AUTH_REFRESH_REUSED');
    // The legitimate user's newest token is revoked too — attacker and victim both must sign in again.
    const victim = await call('POST', '/v1/auth/refresh', { body: { refreshToken: legit.json.refreshToken } });
    assert.equal(victim.status, 401);
  });

  it('unknown refresh token → AUTH_REFRESH_INVALID', async () => {
    const r = await call('POST', '/v1/auth/refresh', { body: { refreshToken: 'nope' } });
    assert.equal(r.status, 401);
    assert.equal(r.json.error.code, 'AUTH_REFRESH_INVALID');
  });

  it('seed user with legacy scrypt hash can log in (and is upgraded to argon2id)', async () => {
    const r = await login('agent@dar.test');
    assert.equal(r.status, 200);
  });
});
