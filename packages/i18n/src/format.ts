import { intlLocale, type Locale } from './config';

/** Real-estate prices: no fractional dinars/dirhams on display, Western digits in both languages. */
export function formatPrice(amount: number | string, currency: string, locale: Locale): string {
  return new Intl.NumberFormat(intlLocale(locale), {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(Number(amount));
}

export function formatNumber(value: number | string, locale: Locale, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(intlLocale(locale), options).format(Number(value));
}

export function formatDate(value: Date | string, locale: Locale, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(intlLocale(locale), options ?? { dateStyle: 'medium' }).format(new Date(value));
}
