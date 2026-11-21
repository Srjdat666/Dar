export const locales = ['ar', 'en'] as const;
export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = 'ar';

/** Platform default currency (Libyan Dinar). Per-listing currency is stored in the DB. */
export const DEFAULT_CURRENCY = 'LYD';

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (locales as readonly string[]).includes(value);
}

export function dir(locale: Locale): 'rtl' | 'ltr' {
  return locale === 'ar' ? 'rtl' : 'ltr';
}

/**
 * BCP-47 tag used for every Intl formatter. `-u-nu-latn` forces Western digits in the Arabic UI.
 * Plain `ar` (not `ar-LY`): CLDR's ar-LY uses "." for thousands (1.250.000); `ar` gives the agreed 1,250,000.
 */
export function intlLocale(locale: Locale): string {
  return locale === 'ar' ? 'ar-u-nu-latn' : 'en-GB';
}

/**
 * Resolve the request locale. Priority: explicit (?lang / user setting) → Accept-Language → default.
 * Accept-Language q-weights are honoured: "en-US;q=0.4, ar;q=0.9" → ar.
 */
export function resolveLocale(explicit?: string | null, acceptLanguage?: string | null): Locale {
  if (isLocale(explicit)) return explicit;
  if (acceptLanguage) {
    const ranked = acceptLanguage
      .split(',')
      .map((part) => {
        const [tag = '', ...params] = part.trim().split(';');
        const q = params.find((p) => p.trim().startsWith('q='));
        return { base: tag.trim().toLowerCase().split('-')[0], q: q ? Number(q.split('=')[1]) : 1 };
      })
      .filter((x) => !Number.isNaN(x.q))
      .sort((a, b) => b.q - a.q);
    for (const { base } of ranked) if (isLocale(base)) return base;
  }
  return defaultLocale;
}
