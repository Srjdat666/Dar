import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from './i18n/routing';
import { ACCESS_COOKIE, REFRESH_COOKIE, accessCookie, expiresWithin, refreshCookie } from './lib/auth-cookies';

const intl = createMiddleware(routing);
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/**
 * 1. Silent session refresh: access token missing/expiring + refresh token present →
 *    rotate via the API, set new cookies, redirect to the same URL (so the page renders with them).
 *    The API's 30s reuse grace window makes parallel requests (prefetches, tabs) safe.
 * 2. Locale routing (next-intl): cookie → Accept-Language → default 'ar'; / → /ar.
 */
export default async function middleware(req: NextRequest) {
  const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;
  const accessToken = req.cookies.get(ACCESS_COOKIE)?.value;

  if (req.method === 'GET' && refreshToken && (!accessToken || expiresWithin(accessToken, 60))) {
    let res: Response;
    try {
      res = await fetch(`${API_URL}/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
        cache: 'no-store',
      });
    } catch {
      return intl(req); // API down: carry on signed-out-looking, keep cookies for later
    }

    if (res.ok) {
      const t = (await res.json()) as { accessToken: string; refreshToken: string; expiresIn: number };
      const redirect = NextResponse.redirect(req.nextUrl);
      redirect.cookies.set(ACCESS_COOKIE, t.accessToken, accessCookie(t.expiresIn));
      redirect.cookies.set(REFRESH_COOKIE, t.refreshToken, refreshCookie());
      return redirect;
    }
    if (res.status === 401) {
      // Revoked / expired / reused: drop the session, then route normally.
      const response = intl(req);
      response.cookies.delete(ACCESS_COOKIE);
      response.cookies.delete(REFRESH_COOKIE);
      return response;
    }
  }

  return intl(req);
}

export const config = {
  matcher: '/((?!api|_next|_vercel|.*\\..*).*)',
};
