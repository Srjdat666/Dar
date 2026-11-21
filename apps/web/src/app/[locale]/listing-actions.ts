'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { defaultLocale, isLocale, type Locale } from '@realestate/i18n';
import { api, type EditableListing } from '@/lib/api';
import { getAccessToken } from '@/lib/session';

export type EditorState = { message?: string; fields?: Record<string, string>; saved?: boolean } | undefined;

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const localeOf = (fd: FormData): Locale => {
  const l = fd.get('locale');
  return isLocale(l) ? l : defaultLocale;
};
const pair = (fd: FormData, k: string) => ({ ar: str(fd, `${k}.ar`), en: str(fd, `${k}.en`) });
const num = (fd: FormData, k: string) => (str(fd, k) === '' ? null : str(fd, k));

async function token(locale: Locale) {
  const t = await getAccessToken();
  if (!t) redirect(`/${locale}/sign-in`);
  return t;
}

/** Create (no id) or update (id) from the bilingual editor form. */
export async function saveListing(_: EditorState, fd: FormData): Promise<EditorState> {
  const locale = localeOf(fd);
  const id = str(fd, 'id');
  const body: Record<string, unknown> = {
    cityCode: str(fd, 'cityCode'),
    listingType: str(fd, 'listingType'),
    kind: str(fd, 'kind'),
    titleI18n: pair(fd, 'titleI18n'),
    descriptionI18n: pair(fd, 'descriptionI18n'),
    addressI18n: pair(fd, 'addressI18n'),
    price: str(fd, 'price'),
    areaSqm: num(fd, 'areaSqm'),
    bedrooms: num(fd, 'bedrooms'),
    bathrooms: num(fd, 'bathrooms'),
    location: { lat: str(fd, 'lat'), lng: str(fd, 'lng') },
    amenities: fd.getAll('amenities').map(String),
    autoTranslate: fd.get('autoTranslate') === 'on',
  };
  if (id) body.approveTranslations = fd.getAll('approve').map(String);

  const r = await api<EditableListing>(id ? `/v1/agent/listings/${id}` : '/v1/agent/listings', locale, {
    method: id ? 'PATCH' : 'POST',
    token: await token(locale),
    body,
  });
  if (!r.ok) return { message: r.message, fields: r.fields };
  if (!id) redirect(`/${locale}/dashboard/listings/${r.data.id}`);
  revalidatePath(`/${locale}/dashboard/listings/${id}`);
  return { saved: true };
}

async function transition(fd: FormData, path: string, body?: unknown) {
  const locale = localeOf(fd);
  const r = await api<EditableListing>(path, locale, { method: 'POST', token: await token(locale), body });
  return { locale, r };
}

export async function submitListing(fd: FormData) {
  const id = str(fd, 'id');
  const { locale } = await transition(fd, `/v1/agent/listings/${id}/submit`);
  revalidatePath(`/${locale}/dashboard/listings/${id}`);
}

export async function archiveListing(fd: FormData) {
  const id = str(fd, 'id');
  const { locale } = await transition(fd, `/v1/agent/listings/${id}/archive`);
  redirect(`/${locale}/dashboard`);
}

// ── moderation ──
export async function approveListing(fd: FormData) {
  const { locale } = await transition(fd, `/v1/admin/listings/${str(fd, 'id')}/approve`);
  revalidatePath(`/${locale}/admin/review`);
}

export async function rejectListing(fd: FormData) {
  const { locale } = await transition(fd, `/v1/admin/listings/${str(fd, 'id')}/reject`, { note: str(fd, 'note') });
  revalidatePath(`/${locale}/admin/review`);
}

// ── media (called from the client uploader; bytes go browser → S3 directly) ──
type MediaResult = { ok: true } | { ok: false; message: string };

export async function requestUpload(locale: Locale, listingId: string, mimeType: string) {
  const r = await api<{ uploadUrl: string; storageKey: string; maxBytes: number }>(
    `/v1/agent/listings/${listingId}/media/uploads`,
    locale,
    { method: 'POST', token: await token(locale), body: { mimeType } },
  );
  return r.ok ? ({ ok: true, ...r.data } as const) : ({ ok: false, message: r.message } as const);
}

export async function confirmUpload(locale: Locale, listingId: string, storageKey: string): Promise<MediaResult> {
  const r = await api(`/v1/agent/listings/${listingId}/media`, locale, {
    method: 'POST',
    token: await token(locale),
    body: { storageKey },
  });
  return r.ok ? { ok: true } : { ok: false, message: r.message };
}

export async function deleteMedia(locale: Locale, listingId: string, mediaId: string): Promise<MediaResult> {
  const r = await api(`/v1/agent/listings/${listingId}/media/${mediaId}`, locale, { method: 'DELETE', token: await token(locale) });
  return r.ok ? { ok: true } : { ok: false, message: r.message };
}

export async function reorderMedia(locale: Locale, listingId: string, ids: string[]): Promise<MediaResult> {
  const r = await api(`/v1/agent/listings/${listingId}/media/order`, locale, {
    method: 'PUT',
    token: await token(locale),
    body: { ids },
  });
  return r.ok ? { ok: true } : { ok: false, message: r.message };
}
