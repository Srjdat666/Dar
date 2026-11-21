/**
 * Typed mirror of migrations/*.sql (the SQL is the source of truth — see 0000_init.sql).
 * Domain-typed columns (localized_text, localized_name, translation_source) are jsonb underneath.
 * Naming: every bilingual {ar, en} column ends in `_i18n` (TS: `…I18n`).
 */
import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  char,
  customType,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type { LocalizedName, LocalizedText, TranslationSource } from '@realestate/i18n';

// ───────── custom column types ─────────
const citext = customType<{ data: string }>({ dataType: () => 'citext' });

const jsonDomain = <T>(name: string) =>
  customType<{ data: T; driverData: string | T | null }>({
    dataType: () => name,
    // null must stay SQL NULL — JSON.stringify(null) would send the jsonb literal 'null' and fail the domain check.
    toDriver: (value) => (value == null ? null : JSON.stringify(value)),
    fromDriver: (value) => (typeof value === 'string' ? JSON.parse(value) : value) as T,
  });

export const localizedText = jsonDomain<LocalizedText>('localized_text');
export const translationSource = jsonDomain<TranslationSource>('translation_source');
export const localizedName = jsonDomain<LocalizedName>('localized_name');

/** Write as EWKT via `point(lng, lat)`; read lat/lng with ST_Y/ST_X in queries. */
const geographyPoint = customType<{ data: string }>({ dataType: () => 'geography(Point,4326)' });
export const point = (lng: number, lat: number) => `SRID=4326;POINT(${lng} ${lat})`;

const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });
const tstzrange = customType<{ data: string }>({ dataType: () => 'tstzrange' });

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
};

// ───────── enums ─────────
export const appLocale = pgEnum('app_locale', ['ar', 'en']);
export const userRole = pgEnum('user_role', ['admin', 'buyer', 'agent']);
export const listingType = pgEnum('listing_type', ['sale', 'rent']);
export const propertyKind = pgEnum('property_kind', ['apartment', 'villa', 'land', 'office', 'shop', 'building']);
export const listingStatus = pgEnum('listing_status', ['draft', 'pending_review', 'published', 'archived']);
export const bookingKind = pgEnum('booking_kind', ['viewing', 'rental']);
export const bookingStatus = pgEnum('booking_status', ['pending_payment', 'confirmed', 'cancelled', 'completed']);
export const paymentStatus = pgEnum('payment_status', ['initiated', 'authorized', 'captured', 'failed', 'refunded']);
export const escrowState = pgEnum('escrow_state', ['none', 'held', 'released', 'refunded']);

// ───────── identity ─────────
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: citext('email').notNull().unique(),
  phone: text('phone').unique(),
  passwordHash: text('password_hash').notNull(),
  fullNameI18n: localizedName('full_name_i18n').notNull(),
  role: userRole('role').notNull().default('buyer'),
  preferredLocale: appLocale('preferred_locale').notNull().default('ar'),
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  ...timestamps,
});

export const refreshTokens = pgTable('refresh_tokens', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  familyId: uuid('family_id').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  /** Replaced by a newer token in the same family (grace window applies). */
  rotatedAt: timestamp('rotated_at', { withTimezone: true }),
  /** Logout or theft detection — final. */
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamps.createdAt,
});

export const agentProfiles = pgTable('agent_profiles', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  agencyNameI18n: localizedText('agency_name_i18n'),
  bioI18n: localizedText('bio_i18n'),
  licenseNo: text('license_no'),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
});

// ───────── lookups ─────────
export const cities = pgTable('cities', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameI18n: localizedText('name_i18n').notNull(),
  center: geographyPoint('center'),
});

export const amenities = pgTable('amenities', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameI18n: localizedText('name_i18n').notNull(),
  icon: text('icon'),
});

// ───────── listings ─────────
export const properties = pgTable('properties', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: uuid('owner_id').notNull().references(() => users.id),
  cityId: integer('city_id').notNull().references(() => cities.id),
  listingType: listingType('listing_type').notNull(),
  kind: propertyKind('kind').notNull(),
  status: listingStatus('status').notNull().default('draft'),
  titleI18n: localizedText('title_i18n').notNull(),
  descriptionI18n: localizedText('description_i18n').notNull(),
  addressI18n: localizedText('address_i18n'),
  slugI18n: jsonb('slug_i18n').$type<LocalizedText>().notNull(),
  translationSource: translationSource('translation_source').notNull(),
  /** Derived from translation_source (read-only); the publish guard is the DB CHECK. */
  isMachineTranslated: boolean('is_machine_translated').generatedAlwaysAs(sql``),
  priceAmount: numeric('price_amount', { precision: 15, scale: 3 }).notNull(),
  currency: char('currency', { length: 3 }).notNull().default('LYD'),
  areaSqm: numeric('area_sqm', { precision: 10, scale: 2 }),
  bedrooms: smallint('bedrooms'),
  bathrooms: smallint('bathrooms'),
  location: geographyPoint('location').notNull(),
  searchAr: tsvector('search_ar').generatedAlwaysAs(sql``),
  searchEn: tsvector('search_en').generatedAlwaysAs(sql``),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  reviewedBy: uuid('reviewed_by').references(() => users.id),
  reviewNote: text('review_note'),
  ...timestamps,
});

export const propertyAmenities = pgTable(
  'property_amenities',
  {
    propertyId: uuid('property_id').notNull().references(() => properties.id, { onDelete: 'cascade' }),
    amenityId: integer('amenity_id').notNull().references(() => amenities.id),
  },
  (t) => [primaryKey({ columns: [t.propertyId, t.amenityId] })],
);

export const propertyMedia = pgTable('property_media', {
  id: uuid('id').primaryKey().defaultRandom(),
  propertyId: uuid('property_id').notNull().references(() => properties.id, { onDelete: 'cascade' }),
  storageKey: text('storage_key').notNull(),
  mimeType: text('mime_type').notNull(),
  altI18n: jsonb('alt_i18n').$type<Partial<LocalizedText>>(),
  sortOrder: smallint('sort_order').notNull().default(0),
  sizeBytes: integer('size_bytes'),
  createdAt: timestamps.createdAt,
});

// ───────── bookings & payments ─────────
export const bookings = pgTable('bookings', {
  id: uuid('id').primaryKey().defaultRandom(),
  propertyId: uuid('property_id').notNull().references(() => properties.id),
  buyerId: uuid('buyer_id').notNull().references(() => users.id),
  kind: bookingKind('kind').notNull(),
  status: bookingStatus('status').notNull().default('pending_payment'),
  during: tstzrange('during').notNull(),
  locale: appLocale('locale').notNull(),
  ...timestamps,
});

export const payments = pgTable('payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  bookingId: uuid('booking_id').notNull().references(() => bookings.id),
  amount: numeric('amount', { precision: 15, scale: 3 }).notNull(),
  currency: char('currency', { length: 3 }).notNull().default('LYD'),
  status: paymentStatus('status').notNull().default('initiated'),
  escrow: escrowState('escrow').notNull().default('none'),
  provider: text('provider').notNull(),
  providerRef: text('provider_ref').unique(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  receipt: jsonb('receipt').$type<{ ar: unknown; en: unknown }>(),
  ...timestamps,
});

export const ledgerEntries = pgTable('ledger_entries', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  paymentId: uuid('payment_id').notNull().references(() => payments.id),
  account: text('account').$type<'buyer' | 'escrow' | 'agent' | 'platform_fee' | 'refund'>().notNull(),
  amount: numeric('amount', { precision: 15, scale: 3 }).notNull(),
  memo: text('memo'),
  createdAt: timestamps.createdAt,
});

export const outbox = pgTable('outbox', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  aggregate: text('aggregate').notNull(),
  aggregateId: uuid('aggregate_id').notNull(),
  event: text('event').$type<'upserted' | 'deleted'>().notNull(),
  createdAt: timestamps.createdAt,
  processedAt: timestamp('processed_at', { withTimezone: true }),
});
