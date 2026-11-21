import type { Locale } from '@realestate/i18n';

/**
 * URL slug per language. Arabic keeps Arabic letters (browsers show them decoded in the address bar),
 * minus diacritics/tatweel, with alef variants unified so "إطلالة" and "اطلالة" give the same slug.
 */
export function slugify(text: string, locale: Locale): string {
  let s = text.normalize('NFKC').toLowerCase();
  if (locale === 'ar') {
    s = s.replace(/[ً-ٰٟـ]/g, '').replace(/[أإآٱ]/g, 'ا');
  } else {
    // Strip ALL combining marks, not just Latin accents: NFKD splits "أ" into "ا" + U+0654,
    // and a leftover mark would otherwise become a hyphen ("الا-ندلس").
    s = s.normalize('NFKD').replace(/\p{M}/gu, '');
  }
  s = s
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
  return s || 'listing';
}
