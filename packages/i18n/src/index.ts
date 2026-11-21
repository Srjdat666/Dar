export * from './config';
export * from './localized';
export * from './format';
export * from './errors';

import arWeb from '../locales/ar/web.json';
import enWeb from '../locales/en/web.json';
import type { Locale } from './config';

/** UI messages for next-intl (and later the mobile app). */
export const webMessages = { ar: arWeb, en: enWeb } satisfies Record<Locale, typeof enWeb>;
export type WebMessages = typeof enWeb;
