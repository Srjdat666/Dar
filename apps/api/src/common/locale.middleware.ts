import type { NextFunction, Request, Response } from 'express';
import { isLocale, resolveLocale, type Locale } from '@realestate/i18n';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      locale: Locale;
      /** True when the client picked the language itself (?lang= or X-Locale) — beats the user's saved preference. */
      localeExplicit: boolean;
      user?: { id: string; role: 'admin' | 'buyer' | 'agent' };
    }
  }
}

/**
 * Step 1 of locale resolution (before guards):  ?lang= → X-Locale → Accept-Language → ar.
 * Step 2 happens in JwtAuthGuard: an authenticated user's preferred_locale replaces the
 * Accept-Language guess, but never an explicit choice.
 */
export function localeMiddleware(req: Request, res: Response, next: NextFunction) {
  const query = typeof req.query.lang === 'string' ? req.query.lang : undefined;
  const header = req.header('x-locale');
  const explicit = isLocale(query) ? query : isLocale(header) ? header : null;

  req.localeExplicit = explicit !== null;
  req.locale = resolveLocale(explicit, req.headers['accept-language']);
  res.setHeader('Content-Language', req.locale);
  res.setHeader('Vary', 'Accept-Language, X-Locale, Authorization');
  next();
}
