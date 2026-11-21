import { z } from 'zod';
import { locales } from '@realestate/i18n';

/** Either language may be omitted when `autoTranslate` is on — the service fills it and flags it `machine`. */
const localized = (max: number) =>
  z
    .object({
      ar: z.string().trim().max(max).optional(),
      en: z.string().trim().max(max).optional(),
    })
    .strict();

const optionalNumber = (schema: z.ZodNumber) =>
  z.preprocess((v) => (v === '' || v === undefined ? undefined : v === null ? null : Number(v)), schema.nullable().optional());

const listingFields = {
  cityCode: z.string().trim().min(1).max(40),
  listingType: z.enum(['sale', 'rent']),
  kind: z.enum(['apartment', 'villa', 'land', 'office', 'shop', 'building']),
  titleI18n: localized(140),
  descriptionI18n: localized(5000),
  addressI18n: localized(200).nullable().optional(),
  price: z.coerce.number().positive().max(1e12),
  currency: z.string().trim().toUpperCase().length(3).default('LYD'),
  areaSqm: optionalNumber(z.number().positive().max(1e7)),
  bedrooms: optionalNumber(z.number().int().min(0).max(50)),
  bathrooms: optionalNumber(z.number().int().min(0).max(50)),
  location: z.object({
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
  }),
  amenities: z.array(z.string().trim().min(1).max(40)).max(30).default([]),
  /** Fill a missing language with machine translation (flagged for human review). */
  autoTranslate: z.boolean().default(false),
};

export const createListingSchema = z.object(listingFields).strict();

export const updateListingSchema = z
  .object({
    ...listingFields,
    currency: z.string().trim().toUpperCase().length(3),
    amenities: z.array(z.string().trim().min(1).max(40)).max(30),
    autoTranslate: z.boolean().default(false),
    /** "I have reviewed the machine-translated text in these languages." */
    approveTranslations: z.array(z.enum(locales)).max(2).default([]),
  })
  .partial()
  .strict();

export const rejectSchema = z.object({ note: z.string().trim().min(3).max(1000) }).strict();

export const uploadRequestSchema = z.object({ mimeType: z.string().trim().min(1).max(100) }).strict();

export const confirmMediaSchema = z
  .object({
    storageKey: z.string().trim().min(1).max(300),
    altI18n: z.object({ ar: z.string().trim().max(200).optional(), en: z.string().trim().max(200).optional() }).strict().optional(),
  })
  .strict();

export const reorderMediaSchema = z.object({ ids: z.array(z.string().uuid()).min(1).max(50) }).strict();
