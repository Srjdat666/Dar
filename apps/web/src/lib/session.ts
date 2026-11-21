import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { defaultLocale } from '@realestate/i18n';
import { api, type User } from './api';
import { ACCESS_COOKIE, REFRESH_COOKIE, accessCookie, refreshCookie } from './auth-cookies';

/** Only callable from Server Actions / Route Handlers (cookie writes). */
export async function setSession(t: { accessToken: string; refreshToken?: string; expiresIn?: number }) {
  const jar = await cookies();
  jar.set(ACCESS_COOKIE, t.accessToken, accessCookie(t.expiresIn));
  if (t.refreshToken) jar.set(REFRESH_COOKIE, t.refreshToken, refreshCookie());
}

export async function clearSession() {
  const jar = await cookies();
  jar.delete(ACCESS_COOKIE);
  jar.delete(REFRESH_COOKIE);
}

export async function getAccessToken() {
  return (await cookies()).get(ACCESS_COOKIE)?.value;
}

export async function getRefreshToken() {
  return (await cookies()).get(REFRESH_COOKIE)?.value;
}

/**
 * Page guard: signed-in user with one of `roles`, plus their token. Not signed in → sign-in page;
 * wrong role → home. (The API enforces the same rules; this only avoids rendering dead pages.)
 */
export async function requireUser(locale: string, roles?: User['role'][]): Promise<{ user: User; token: string }> {
  const user = await getCurrentUser();
  if (!user) return redirect(`/${locale}/sign-in`);
  if (roles && !roles.includes(user.role)) redirect(`/${locale}`);
  return { user, token: (await getAccessToken())! };
}

/** The signed-in user, verified by the API. Deduplicated per request (header + page share one call). */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const token = await getAccessToken();
  if (!token) return null;
  const r = await api<User>('/v1/users/me', defaultLocale, { token });
  return r.ok ? r.data : null;
});
