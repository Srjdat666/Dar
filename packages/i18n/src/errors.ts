import arErrors from '../locales/ar/errors.json';
import enErrors from '../locales/en/errors.json';
import type { Locale } from './config';

/**
 * Backend services never send prose — they throw a stable code. The gateway turns
 * the code into a message in the caller's language.
 */
export type ErrorCode = keyof typeof enErrors;

const catalog: Record<Locale, Record<ErrorCode, string>> = { ar: arErrors, en: enErrors };

export function isErrorCode(value: string): value is ErrorCode {
  return value in enErrors;
}

/** "Listing {id} not found" + { id: 'x' } → "Listing x not found" */
export function translateError(locale: Locale, code: ErrorCode, params?: Record<string, string | number>): string {
  const template = catalog[locale][code] ?? catalog.en[code] ?? code;
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(params?.[key] ?? `{${key}}`));
}
