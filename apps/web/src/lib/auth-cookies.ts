/** Shared by middleware (edge) and server code — no next/headers import here. */
export const ACCESS_COOKIE = 'dar_at';
export const REFRESH_COOKIE = 'dar_rt';

const base = {
  httpOnly: true, // tokens are never readable from JS
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};

export const accessCookie = (expiresIn = 900) => ({ ...base, maxAge: expiresIn });
export const refreshCookie = () => ({ ...base, maxAge: 30 * 24 * 60 * 60 });

/** Reads `exp` without verifying (the API verifies). Used only to decide when to refresh. */
export function expiresWithin(jwt: string, seconds: number): boolean {
  try {
    const payload = JSON.parse(atob(jwt.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/')));
    return payload.exp * 1000 - Date.now() < seconds * 1000;
  } catch {
    return true;
  }
}
