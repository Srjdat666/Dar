import type { WebMessages } from '@realestate/i18n';
import type { routing } from './i18n/routing';

// Type-safe t('...') keys and locale values across the app.
declare module 'next-intl' {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: WebMessages;
  }
}
