import { z } from 'zod';
import { defaultLocale, locales, type Locale } from './config';

/** Mirrors the Postgres `localized_text` domain: both languages required and non-blank. */
export type LocalizedText = Record<Locale, string>;

export const localizedTextSchema = z.object({
  ar: z.string().trim().min(1),
  en: z.string().trim().min(1),
}) satisfies z.ZodType<LocalizedText>;

/** Same shape, but a language may be missing while an agent drafts (machine-translation fills the gap). */
export const draftLocalizedTextSchema = z.object({
  ar: z.string().trim().optional(),
  en: z.string().trim().optional(),
});

/** Mirrors the Postgres `localized_name` domain: at least one language, the other optional. */
export type LocalizedName = Partial<LocalizedText>;

const ARABIC_SCRIPT = /[؀-ۿݐ-ݿࢠ-ࣿ]/;

/** Which locale a free-text value (e.g. a person's name) is written in, judged by its script. */
export function localeOfText(text: string): Locale {
  return ARABIC_SCRIPT.test(text) ? 'ar' : 'en';
}

/** Put a single-script value under the locale its script belongs to, keeping the other language. */
export function withText(existing: Partial<LocalizedText> | null | undefined, text: string): Partial<LocalizedText> {
  return { ...(existing ?? {}), [localeOfText(text)]: text.trim() };
}

export type TranslationOrigin = 'human' | 'machine';
export type TranslationSource = Record<Locale, TranslationOrigin>;

export const translationSourceSchema = z.object({
  ar: z.enum(['human', 'machine']),
  en: z.enum(['human', 'machine']),
});

/** Pick the active language, falling back to the default then to any non-empty value. */
export function pick(text: Partial<LocalizedText> | null | undefined, locale: Locale): string {
  if (!text) return '';
  return text[locale] || text[defaultLocale] || locales.map((l) => text[l]).find(Boolean) || '';
}

/** True when the given locale's text was machine-translated and still awaits human review. */
export function isMachineTranslated(source: TranslationSource | null | undefined, locale: Locale): boolean {
  return source?.[locale] === 'machine';
}
