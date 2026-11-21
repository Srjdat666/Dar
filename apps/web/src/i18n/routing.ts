import { defineRouting } from 'next-intl/routing';
import { defaultLocale, locales } from '@realestate/i18n';

export const routing = defineRouting({
  locales,
  defaultLocale, // 'ar'
  localePrefix: 'always', // every URL is /ar/... or /en/...
});
