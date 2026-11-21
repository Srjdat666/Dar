import type { Locale } from '@realestate/i18n';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/**
 * Naming: a `…I18n` field is always a bilingual {ar, en} object; a plain field (title, city, …) is
 * already resolved to the request language by the API.
 */
export type ListingCard = {
  id: string;
  slug: string;
  slugI18n: { ar: string; en: string };
  title: string;
  excerpt: string;
  listingType: 'sale' | 'rent';
  kind: string;
  city: string;
  price: { amount: string; currency: string };
  areaSqm: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  cover: string | null;
  machineTranslated: boolean;
};

export type ListingDetail = ListingCard & {
  description: string;
  address: string | null;
  location: { lat: number; lng: number };
  amenities: { code: string; name: string; icon: string | null }[];
  images: { url: string; alt: string }[];
};

export type ListingStatus = 'draft' | 'pending_review' | 'published' | 'archived';

export type AgentListing = ListingCard & {
  status: ListingStatus;
  reviewNote: string | null;
  needsReview: Locale[];
};

type L10n = { ar: string; en: string };

/** Bilingual editor/moderator shape (GET /v1/agent/listings/:id). */
export type EditableListing = {
  id: string;
  status: ListingStatus;
  owner?: { id: string; fullNameI18n: Partial<L10n> };
  cityCode: string;
  cityNameI18n: L10n;
  listingType: 'sale' | 'rent';
  kind: 'apartment' | 'villa' | 'land' | 'office' | 'shop' | 'building';
  titleI18n: L10n;
  descriptionI18n: L10n;
  addressI18n: L10n | null;
  slugI18n: L10n;
  translationSource: Record<Locale, 'human' | 'machine'>;
  needsReview: Locale[];
  price: { amount: string; currency: string };
  areaSqm: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  location: { lat: number; lng: number };
  amenities: string[];
  media: { id: string; url: string; altI18n: Partial<L10n> | null; sortOrder: number }[];
  review: { note: string | null; submittedAt: string | null; reviewedAt: string | null };
  publishedAt: string | null;
  updatedAt: string;
};

export type Lookups = {
  cities: { code: string; name: string; center: { lat: number; lng: number } | null }[];
  amenities: { code: string; name: string; icon: string | null }[];
};

export type Role = 'admin' | 'agent' | 'buyer';

export type User = {
  id: string;
  email: string;
  /** Display name in the user's preferred language (falls back to the other). */
  fullName: string;
  fullNameI18n: Partial<L10n>;
  phone: string | null;
  role: Role;
  preferredLocale: Locale;
  emailVerified: boolean;
  createdAt: string;
};

export type AuthResponse = { user: User; accessToken: string; refreshToken: string; expiresIn: number };

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code?: string; message: string; fields?: Record<string, string> };

type Init = { method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'; body?: unknown; token?: string };

/**
 * Server-side API call. The URL locale is the user's explicit choice on the web, so it's sent as
 * X-Locale (beats their saved preference); error messages come back already translated.
 */
export async function api<T>(path: string, locale: Locale, init: Init = {}): Promise<ApiResult<T>> {
  try {
    const res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        'Accept-Language': locale,
        'X-Locale': locale,
        ...(init.body !== undefined && { 'Content-Type': 'application/json' }),
        ...(init.token && { Authorization: `Bearer ${init.token}` }),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: 'no-store',
    });
    if (res.status === 204) return { ok: true, data: undefined as T };
    const body = await res.json();
    if (!res.ok) {
      const err = body?.error ?? {};
      const fields = err.fields
        ? Object.fromEntries(Object.entries(err.fields as Record<string, { message: string }>).map(([k, v]) => [k, v.message]))
        : undefined;
      return { ok: false, status: res.status, code: err.code, message: err.message ?? res.statusText, fields };
    }
    return { ok: true, data: body as T };
  } catch {
    return { ok: false, status: 0, message: 'unreachable' };
  }
}
