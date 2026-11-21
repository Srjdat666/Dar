import { z } from 'zod';
import { locales } from '@realestate/i18n';

const email = z.string().trim().toLowerCase().min(1).email().max(254);
const password = z.string().min(8).max(128);

export const registerSchema = z.object({
  email,
  password,
  fullName: z.string().trim().min(2).max(120),
  /** Admins are never self-registered. */
  role: z.enum(['buyer', 'agent']).default('buyer'),
  /** Defaults to the request locale when omitted. */
  preferredLocale: z.enum(locales).optional(),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(128),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1).max(200),
});

export const updateMeSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120),
    /** Set names per language explicitly; "" removes that language (at least one must remain). */
    fullNameI18n: z
      .object({ ar: z.string().trim().max(120).optional(), en: z.string().trim().max(120).optional() })
      .strict()
      .refine((v) => Object.values(v).every((s) => s === '' || (s?.length ?? 0) >= 2), { message: 'FIELD_TOO_SHORT' }),
    phone: z.string().trim().min(6).max(20).nullable(),
    preferredLocale: z.enum(locales),
  })
  .partial()
  .strict();
