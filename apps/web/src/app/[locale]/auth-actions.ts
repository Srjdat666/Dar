'use server';

import { redirect } from 'next/navigation';
import { isLocale, defaultLocale, type Locale } from '@realestate/i18n';
import { api, type AuthResponse, type User } from '@/lib/api';
import { clearSession, getAccessToken, getRefreshToken, setSession } from '@/lib/session';

/** Errors arrive already translated by the API (X-Locale = the page's locale). */
export type FormState = { message?: string; fields?: Record<string, string>; values?: Record<string, string> } | undefined;

const localeOf = (fd: FormData): Locale => {
  const l = fd.get('locale');
  return isLocale(l) ? l : defaultLocale;
};
const str = (fd: FormData, key: string) => String(fd.get(key) ?? '');

export async function signIn(_: FormState, fd: FormData): Promise<FormState> {
  const locale = localeOf(fd);
  const r = await api<AuthResponse>('/v1/auth/login', locale, {
    method: 'POST',
    body: { email: str(fd, 'email'), password: str(fd, 'password') },
  });
  if (!r.ok) return { message: r.message, fields: r.fields, values: { email: str(fd, 'email') } };
  await setSession(r.data);
  // Land in the user's saved language, not necessarily the one they signed in from.
  redirect(`/${r.data.user.preferredLocale}/account`);
}

export async function register(_: FormState, fd: FormData): Promise<FormState> {
  const locale = localeOf(fd);
  const values = { email: str(fd, 'email'), fullName: str(fd, 'fullName'), role: str(fd, 'role') || 'buyer' };
  const r = await api<AuthResponse>('/v1/auth/register', locale, {
    method: 'POST',
    body: { ...values, password: str(fd, 'password'), preferredLocale: locale },
  });
  if (!r.ok) return { message: r.message, fields: r.fields, values };
  await setSession(r.data);
  redirect(`/${r.data.user.preferredLocale}/account`);
}

export async function signOut(fd: FormData) {
  const locale = localeOf(fd);
  const refreshToken = await getRefreshToken();
  if (refreshToken) await api('/v1/auth/logout', locale, { method: 'POST', body: { refreshToken } });
  await clearSession();
  redirect(`/${locale}`);
}

export async function updatePreferredLocale(fd: FormData) {
  const current = localeOf(fd);
  const preferredLocale = fd.get('preferredLocale');
  const token = await getAccessToken();
  if (!token) redirect(`/${current}/sign-in`);
  if (!isLocale(preferredLocale)) redirect(`/${current}/account`);

  const r = await api<{ user: User; accessToken: string }>('/v1/users/me', current, {
    method: 'PATCH',
    token,
    body: { preferredLocale },
  });
  if (!r.ok) redirect(`/${current}/sign-in`);
  await setSession({ accessToken: r.data.accessToken }); // new token carries the new locale claim
  redirect(`/${r.data.user.preferredLocale}/account`);
}
