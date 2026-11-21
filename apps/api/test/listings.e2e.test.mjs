/**
 * Phase 2 e2e: bilingual listing CRUD, machine-translation review, moderation workflow, media uploads.
 * Requires the API + Docker stack running and TRANSLATION_PROVIDER=stub.
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';

const API = process.env.API_URL ?? `http://localhost:${process.env.API_PORT ?? 4000}`;
const PASS = process.env.SEED_PASSWORD;
/** Unique per run so slugs never collide with listings left by earlier runs. */
const RUN = Date.now().toString(36);

async function call(method, path, { body, token, locale } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  if (locale) headers['X-Locale'] = locale;
  const res = await fetch(`${API}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}
const tokenFor = async (email, password = PASS) =>
  (await call('POST', '/v1/auth/login', { body: { email, password } })).json.accessToken;

// 1×1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const draft = (over = {}) => ({
  cityCode: 'tripoli',
  listingType: 'sale',
  kind: 'apartment',
  titleI18n: { ar: `شقة جديدة للبيع في قرقارش ${RUN}` },
  descriptionI18n: { ar: 'شقة بثلاث غرف نوم قريبة من البحر، الطابق الرابع.' },
  price: 450000,
  areaSqm: 140,
  bedrooms: 3,
  bathrooms: 2,
  location: { lat: 32.8838, lng: 13.1302 },
  amenities: ['elevator', 'parking'],
  ...over,
});

let agent, admin, buyer, otherAgent;
before(async () => {
  [agent, admin, buyer] = await Promise.all([tokenFor('agent@dar.test'), tokenFor('admin@dar.test'), tokenFor('buyer@dar.test')]);
  const reg = await call('POST', '/v1/auth/register', {
    body: { email: `e2e-agent-${Date.now()}@dar.test`, password: 'password-123', fullName: 'Other Agent', role: 'agent' },
  });
  otherAgent = reg.json.accessToken;
});

describe('creating listings', () => {
  it('missing English without autoTranslate → per-field LISTING_TRANSLATION_REQUIRED (Arabic message)', async () => {
    const r = await call('POST', '/v1/agent/listings', { token: agent, body: draft(), locale: 'ar' });
    assert.equal(r.status, 400);
    assert.equal(r.json.error.code, 'LISTING_TRANSLATION_REQUIRED');
    assert.equal(r.json.error.message, 'يجب إدخال النص بالعربية والإنجليزية قبل النشر.');
    assert.deepEqual(Object.keys(r.json.error.fields).sort(), ['descriptionI18n.en', 'titleI18n.en']);
  });

  it('unknown city / amenity → field errors', async () => {
    const r = await call('POST', '/v1/agent/listings', {
      token: agent,
      body: draft({ cityCode: 'atlantis', titleI18n: { ar: 'أ', en: 'A' }, descriptionI18n: { ar: 'ب', en: 'B' } }),
    });
    assert.equal(r.status, 400);
    assert.ok(r.json.error.fields.cityCode);
  });

  it('buyers cannot create listings', async () => {
    assert.equal((await call('POST', '/v1/agent/listings', { token: buyer, body: draft() })).status, 403);
  });
});

describe('workflow: draft → review → reject → fix → approve → publish → edit → re-review', () => {
  let id, slug;

  it('creates a draft with machine-translated English, flagged for review', async () => {
    const r = await call('POST', '/v1/agent/listings', { token: agent, body: draft({ autoTranslate: true }) });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.status, 'draft');
    assert.deepEqual(r.json.needsReview, ['en']);
    assert.deepEqual(r.json.translationSource, { ar: 'human', en: 'machine' });
    assert.match(r.json.titleI18n.en, /^\[ar→en\] /);
    assert.equal(r.json.slugI18n.ar, `شقة-جديدة-للبيع-في-قرقارش-${RUN}`);
    assert.deepEqual(r.json.amenities.sort(), ['elevator', 'parking']);
    assert.equal(r.json.price.currency, 'LYD');
    ({ id, slugI18n: slug } = r.json);
  });

  it('is private: other agents get 404, public catalogue does not show drafts', async () => {
    assert.equal((await call('GET', `/v1/agent/listings/${id}`, { token: otherAgent })).status, 404);
    assert.equal((await call('GET', `/v1/listings/${encodeURIComponent(slug.ar)}`)).status, 404);
  });

  it('submit → pending_review; submitting twice → 409', async () => {
    const r = await call('POST', `/v1/agent/listings/${id}/submit`, { token: agent });
    assert.equal(r.status, 200);
    assert.equal(r.json.status, 'pending_review');
    const again = await call('POST', `/v1/agent/listings/${id}/submit`, { token: agent, locale: 'en' });
    assert.equal(again.status, 409);
    assert.equal(again.json.error.code, 'LISTING_INVALID_TRANSITION');
  });

  it('appears in the admin queue with both languages', async () => {
    const r = await call('GET', '/v1/admin/listings', { token: admin });
    const item = r.json.items.find((i) => i.id === id);
    assert.ok(item);
    assert.ok(item.titleI18n.ar && item.titleI18n.en);
    assert.equal((await call('GET', '/v1/admin/listings', { token: agent })).status, 403);
  });

  it('admin cannot approve while machine translation is unreviewed', async () => {
    const r = await call('POST', `/v1/admin/listings/${id}/approve`, { token: admin, locale: 'en' });
    assert.equal(r.status, 409);
    assert.equal(r.json.error.code, 'LISTING_TRANSLATION_REVIEW_REQUIRED');
  });

  it('admin rejects with a note → back to draft', async () => {
    const r = await call('POST', `/v1/admin/listings/${id}/reject`, { token: admin, body: { note: 'Please fix the English text.' } });
    assert.equal(r.status, 200);
    assert.equal(r.json.status, 'draft');
    assert.equal(r.json.review.note, 'Please fix the English text.');
  });

  it('agent fixes English and marks it reviewed → resubmits', async () => {
    const r = await call('PATCH', `/v1/agent/listings/${id}`, {
      token: agent,
      body: {
        titleI18n: { en: `New apartment for sale in Gargaresh ${RUN}` },
        descriptionI18n: { en: 'Three-bedroom apartment near the sea, fourth floor.' },
        approveTranslations: ['en'],
      },
    });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(r.json.needsReview, []);
    assert.equal(r.json.slugI18n.en, `new-apartment-for-sale-in-gargaresh-${RUN}`, 'draft slug follows the new title');
    assert.equal(r.json.titleI18n.ar, `شقة جديدة للبيع في قرقارش ${RUN}`, 'untouched language kept');
    slug = r.json.slugI18n;
    assert.equal((await call('POST', `/v1/agent/listings/${id}/submit`, { token: agent })).status, 200);
  });

  it('admin approves → published, visible publicly in both languages by either slug', async () => {
    const r = await call('POST', `/v1/admin/listings/${id}/approve`, { token: admin });
    assert.equal(r.status, 200);
    assert.equal(r.json.status, 'published');
    assert.equal(r.json.review.note, null);

    const en = await call('GET', `/v1/listings/${slug.en}`, { locale: 'en' });
    assert.equal(en.status, 200);
    assert.equal(en.json.title, `New apartment for sale in Gargaresh ${RUN}`);
    const ar = await call('GET', `/v1/listings/${encodeURIComponent(slug.ar)}`, { locale: 'ar' });
    assert.equal(ar.json.title, `شقة جديدة للبيع في قرقارش ${RUN}`);
  });

  it('editing price keeps it published; editing text sends it back to review and hides it', async () => {
    const price = await call('PATCH', `/v1/agent/listings/${id}`, { token: agent, body: { price: 430000 } });
    assert.equal(price.json.status, 'published');
    assert.equal(Number(price.json.price.amount), 430000);

    const text = await call('PATCH', `/v1/agent/listings/${id}`, {
      token: agent,
      body: { titleI18n: { ar: `شقة جديدة للبيع في قرقارش ${RUN} — سعر مخفض` } },
    });
    assert.equal(text.json.status, 'pending_review');
    assert.equal(text.json.slugI18n.ar, slug.ar, 'slug is stable after first publication');
    assert.equal((await call('GET', `/v1/listings/${slug.en}`)).status, 404);
  });

  it('archive is final for edits', async () => {
    assert.equal((await call('POST', `/v1/agent/listings/${id}/archive`, { token: agent })).json.status, 'archived');
    assert.equal((await call('PATCH', `/v1/agent/listings/${id}`, { token: agent, body: { price: 1 } })).status, 409);
  });
});

describe('slugs', () => {
  it('follow the title through review until first publication; Arabic hamza never becomes a hyphen', async () => {
    const c = await call('POST', '/v1/agent/listings', {
      token: agent,
      body: draft({ titleI18n: { ar: `شقة في حي الأندلس ${RUN}` }, descriptionI18n: { ar: 'وصف' }, autoTranslate: true }),
    });
    assert.equal(c.json.slugI18n.ar, `شقة-في-حي-الاندلس-${RUN}`);
    assert.ok(!c.json.slugI18n.en.includes('ا-ن'), `no hyphen inside a word: ${c.json.slugI18n.en}`);
    await call('POST', `/v1/agent/listings/${c.json.id}/submit`, { token: agent });
    const fixed = await call('PATCH', `/v1/agent/listings/${c.json.id}`, {
      token: admin,
      body: { titleI18n: { en: `Apartment in Hay Al-Andalus ${RUN}` }, descriptionI18n: { en: 'Description' }, approveTranslations: ['en'] },
    });
    assert.equal(fixed.json.status, 'pending_review');
    assert.equal(fixed.json.slugI18n.en, `apartment-in-hay-al-andalus-${RUN}`, 'slug follows the reviewed title while still unpublished');
    await call('POST', `/v1/agent/listings/${c.json.id}/archive`, { token: agent });
  });
});

describe('media uploads (presigned PUT → confirm)', () => {
  let id;
  before(async () => {
    const r = await call('POST', '/v1/agent/listings', {
      token: agent,
      body: draft({ titleI18n: { ar: 'فيلا للاختبار', en: 'Test villa' }, descriptionI18n: { ar: 'وصف', en: 'Description' } }),
    });
    id = r.json.id;
  });

  const requestUpload = (mimeType, token = agent) => call('POST', `/v1/agent/listings/${id}/media/uploads`, { token, body: { mimeType } });
  const put = (url, bytes, type = 'image/png') => fetch(url, { method: 'PUT', body: bytes, headers: { 'Content-Type': type } });

  it('rejects non-image types up front', async () => {
    const r = await requestUpload('image/svg+xml');
    assert.equal(r.status, 415);
    assert.equal(r.json.error.code, 'MEDIA_TYPE_NOT_ALLOWED');
  });

  it('other agents cannot request uploads for this listing', async () => {
    assert.equal((await requestUpload('image/png', otherAgent)).status, 404);
  });

  it('confirm before upload → MEDIA_NOT_UPLOADED', async () => {
    const { json } = await requestUpload('image/png');
    const r = await call('POST', `/v1/agent/listings/${id}/media`, { token: agent, body: { storageKey: json.storageKey } });
    assert.equal(r.status, 409);
    assert.equal(r.json.error.code, 'MEDIA_NOT_UPLOADED');
  });

  let mediaUrl, mediaId;
  it('uploads a real PNG directly to S3 and attaches it; the public URL serves it', async () => {
    const { json } = await requestUpload('image/png');
    assert.ok(json.uploadUrl.includes('X-Amz-Signature'));
    const up = await put(json.uploadUrl, PNG);
    assert.ok(up.ok, `S3 PUT ${up.status}`);
    const r = await call('POST', `/v1/agent/listings/${id}/media`, {
      token: agent,
      body: { storageKey: json.storageKey, altI18n: { ar: 'واجهة الفيلا', en: 'Villa front' } },
    });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.media.length, 1);
    ({ url: mediaUrl, id: mediaId } = r.json.media[0]);
    const img = await fetch(mediaUrl); // anonymous, public-read
    assert.equal(img.status, 200);
    assert.deepEqual(Buffer.from(await img.arrayBuffer()), PNG);
  });

  it('a file that only CLAIMS to be an image is rejected and deleted from storage', async () => {
    const { json } = await requestUpload('image/png');
    await put(json.uploadUrl, Buffer.from('<html><script>alert(1)</script></html>'), 'image/png');
    const r = await call('POST', `/v1/agent/listings/${id}/media`, { token: agent, body: { storageKey: json.storageKey } });
    assert.equal(r.status, 415);
    const gone = await fetch(json.uploadUrl.split('?')[0].replace(process.env.S3_ENDPOINT ?? 'http://localhost:9000', process.env.S3_PUBLIC_URL ?? 'http://localhost:9000'));
    assert.equal(gone.status, 404, 'rejected object removed');
  });

  it("cannot attach another listing's storage key", async () => {
    const r = await call('POST', `/v1/agent/listings/${id}/media`, {
      token: agent,
      body: { storageKey: 'listings/00000000-0000-0000-0000-000000000000/11111111-1111-1111-1111-111111111111.png' },
    });
    assert.equal(r.status, 400);
  });

  it('reorders and deletes media', async () => {
    const { json } = await requestUpload('image/png');
    await put(json.uploadUrl, PNG);
    const two = await call('POST', `/v1/agent/listings/${id}/media`, { token: agent, body: { storageKey: json.storageKey } });
    const ids = two.json.media.map((m) => m.id);
    const re = await call('PUT', `/v1/agent/listings/${id}/media/order`, { token: agent, body: { ids: [...ids].reverse() } });
    assert.deepEqual(re.json.media.map((m) => m.id), [...ids].reverse());

    assert.equal((await call('DELETE', `/v1/agent/listings/${id}/media/${mediaId}`, { token: agent })).status, 204);
    assert.equal((await fetch(mediaUrl)).status, 404, 'object deleted from storage');
    const after = await call('GET', `/v1/agent/listings/${id}`, { token: agent });
    assert.equal(after.json.media.length, 1);
  });
});

describe('lookups', () => {
  it('cities and amenities come back localized', async () => {
    const ar = await call('GET', '/v1/listings/lookups', { locale: 'ar' });
    assert.ok(ar.json.cities.find((c) => c.code === 'tripoli' && c.name === 'طرابلس' && c.center));
    const en = await call('GET', '/v1/listings/lookups', { locale: 'en' });
    assert.ok(en.json.amenities.find((a) => a.code === 'pool' && a.name === 'Swimming pool'));
  });
});
