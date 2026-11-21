import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { amenities, cities, point, properties, propertyAmenities, propertyMedia, users } from '@realestate/db';
import { locales, type Locale, type LocalizedText, type TranslationSource } from '@realestate/i18n';
import { AppError, type FieldError } from '../../common/app-error';
import { validate } from '../../common/validate';
import { DB, type Db } from '../../db/db.module';
import type { AuthUser } from '../auth/decorators';
import { StorageService } from '../storage/storage.service';
import { TranslationService, type TranslationKind } from '../translation/translation.service';
import { createListingSchema, rejectSchema, updateListingSchema } from './listing.dto';
import { slugify } from './slug';

type PropertyRow = typeof properties.$inferSelect;
type TextInput = Partial<LocalizedText> | null | undefined;
type TextKey = 'titleI18n' | 'descriptionI18n' | 'addressI18n';
type Texts = {
  titleI18n: LocalizedText;
  descriptionI18n: LocalizedText;
  addressI18n: LocalizedText | null;
  translationSource: TranslationSource;
};
/** Bilingual columns the editor writes: [column key, translation hint, required]. */
const TEXT_FIELDS = [
  ['titleI18n', 'title', true],
  ['descriptionI18n', 'description', true],
  ['addressI18n', 'address', false],
] as const satisfies readonly (readonly [TextKey, TranslationKind, boolean])[];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sameText = (a: TextInput, b: TextInput) => (a?.ar ?? null) === (b?.ar ?? null) && (a?.en ?? null) === (b?.en ?? null);
const notFound = (id: string) => new AppError('LISTING_NOT_FOUND', 404, { id });
const invalidTransition = () => new AppError('LISTING_INVALID_TRANSITION', 409);

/**
 * Listing lifecycle (agent writes, admin moderates):
 *
 *   draft ──submit──▶ pending_review ──approve──▶ published
 *     ▲                     │                        │
 *     └──────reject─────────┘        text edit ──────┘ (back to pending_review)
 *   any ──archive──▶ archived
 */
@Injectable()
export class ListingsWriteService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly translation: TranslationService,
    private readonly storage: StorageService,
  ) {}

  // ───────────────────────── access ─────────────────────────
  /** Agents see only their own listings; admins see all. Anything else is a 404 (no existence leak). */
  async loadOwned(id: string, user: AuthUser): Promise<PropertyRow> {
    if (!UUID_RE.test(id)) throw notFound(id);
    const [row] = await this.db.select().from(properties).where(eq(properties.id, id)).limit(1);
    if (!row || (user.role !== 'admin' && row.ownerId !== user.id)) throw notFound(id);
    return row;
  }

  async getEditable(id: string, user: AuthUser) {
    return this.toEditable(await this.loadOwned(id, user));
  }

  /** Full bilingual shape for editors and moderators (both languages, both slugs, review state, media). */
  async toEditable(row: PropertyRow) {
    const [[geo], [city], amenityRows, media, [owner]] = await Promise.all([
      this.db
        .select({ lat: sql<number>`ST_Y(${properties.location}::geometry)`, lng: sql<number>`ST_X(${properties.location}::geometry)` })
        .from(properties)
        .where(eq(properties.id, row.id)),
      this.db.select({ code: cities.code, nameI18n: cities.nameI18n }).from(cities).where(eq(cities.id, row.cityId)),
      this.db
        .select({ code: amenities.code })
        .from(propertyAmenities)
        .innerJoin(amenities, eq(amenities.id, propertyAmenities.amenityId))
        .where(eq(propertyAmenities.propertyId, row.id)),
      this.db.select().from(propertyMedia).where(eq(propertyMedia.propertyId, row.id)).orderBy(asc(propertyMedia.sortOrder)),
      this.db.select({ id: users.id, fullNameI18n: users.fullNameI18n }).from(users).where(eq(users.id, row.ownerId)),
    ]);

    return {
      id: row.id,
      status: row.status,
      owner,
      cityCode: city?.code,
      cityNameI18n: city?.nameI18n,
      listingType: row.listingType,
      kind: row.kind,
      titleI18n: row.titleI18n,
      descriptionI18n: row.descriptionI18n,
      addressI18n: row.addressI18n,
      slugI18n: row.slugI18n,
      translationSource: row.translationSource,
      needsReview: locales.filter((l) => row.translationSource[l] === 'machine'),
      price: { amount: row.priceAmount, currency: row.currency.trim() },
      areaSqm: row.areaSqm,
      bedrooms: row.bedrooms,
      bathrooms: row.bathrooms,
      location: { lat: Number(geo?.lat), lng: Number(geo?.lng) },
      amenities: amenityRows.map((a) => a.code),
      media: media.map((m) => ({ id: m.id, url: this.storage.publicUrl(m.storageKey), altI18n: m.altI18n, sortOrder: m.sortOrder })),
      review: { note: row.reviewNote, submittedAt: row.submittedAt, reviewedAt: row.reviewedAt },
      publishedAt: row.publishedAt,
      updatedAt: row.updatedAt,
    };
  }

  // ───────────────────────── helpers ─────────────────────────
  private async cityIdOf(code: string) {
    const [c] = await this.db.select({ id: cities.id }).from(cities).where(eq(cities.code, code)).limit(1);
    if (!c) throw new AppError('VALIDATION_FAILED', 400, undefined, { cityCode: { code: 'FIELD_INVALID' } });
    return c.id;
  }

  private async amenityIdsOf(codes: string[]) {
    const unique = [...new Set(codes)];
    if (!unique.length) return [];
    const rows = await this.db.select({ id: amenities.id, code: amenities.code }).from(amenities).where(inArray(amenities.code, unique));
    if (rows.length !== unique.length) throw new AppError('VALIDATION_FAILED', 400, undefined, { amenities: { code: 'FIELD_INVALID' } });
    return rows.map((r) => r.id);
  }

  private async uniqueSlugs(title: LocalizedText, excludeId?: string): Promise<LocalizedText> {
    const out = {} as LocalizedText;
    for (const l of locales) {
      const base = slugify(title[l], l);
      let candidate = base;
      for (;;) {
        const clash = await this.db
          .select({ id: properties.id })
          .from(properties)
          .where(and(sql`${properties.slugI18n}->>${l} = ${candidate}`, excludeId ? ne(properties.id, excludeId) : undefined))
          .limit(1);
        if (!clash.length) break;
        candidate = `${base}-${randomBytes(3).toString('hex')}`;
      }
      out[l] = candidate;
    }
    return out;
  }

  /**
   * Merge incoming bilingual text over the existing values. A language left empty is either an error
   * (LISTING_TRANSLATION_REQUIRED, per field) or — with autoTranslate — machine-translated and flagged.
   * `approve` marks languages as human-reviewed.
   */
  private async resolveTexts(
    next: Partial<Record<TextKey, TextInput>>,
    existing: PropertyRow | null,
    autoTranslate: boolean,
    approve: Locale[] = [],
  ): Promise<Texts> {
    const source: TranslationSource = existing ? { ...existing.translationSource } : { ar: 'human', en: 'human' };
    const fields: Record<string, FieldError> = {};
    let missingTranslation = false;
    const out: Partial<Record<TextKey, LocalizedText | null>> = {};

    for (const [key, kind, required] of TEXT_FIELDS) {
      const prev = existing?.[key] ?? null;
      const given = next[key];
      if (given === undefined) {
        out[key] = prev;
        continue;
      }
      const merged = { ar: (given?.ar ?? prev?.ar ?? '').trim(), en: (given?.en ?? prev?.en ?? '').trim() };
      if (!merged.ar && !merged.en) {
        if (required) fields[`${key}.ar`] = fields[`${key}.en`] = { code: 'FIELD_REQUIRED' };
        else out[key] = null;
        continue;
      }
      for (const [missing, from] of [['ar', 'en'], ['en', 'ar']] as const) {
        if (merged[missing]) continue;
        if (!autoTranslate) {
          fields[`${key}.${missing}`] = { code: 'FIELD_REQUIRED' };
          missingTranslation = true;
          continue;
        }
        merged[missing] = await this.translation.translate(merged[from], from, missing, kind);
        source[missing] = 'machine';
      }
      out[key] = merged;
    }

    if (Object.keys(fields).length) {
      throw new AppError(missingTranslation ? 'LISTING_TRANSLATION_REQUIRED' : 'VALIDATION_FAILED', 400, undefined, fields);
    }
    for (const l of approve) source[l] = 'human';
    return {
      titleI18n: out.titleI18n!,
      descriptionI18n: out.descriptionI18n!,
      addressI18n: out.addressI18n ?? null,
      translationSource: source,
    };
  }

  // ───────────────────────── agent actions ─────────────────────────
  async create(user: AuthUser, body: unknown) {
    const input = validate(createListingSchema, body);
    const [cityId, amenityIds] = await Promise.all([this.cityIdOf(input.cityCode), this.amenityIdsOf(input.amenities)]);
    const texts = await this.resolveTexts(input, null, input.autoTranslate);
    const slugI18n = await this.uniqueSlugs(texts.titleI18n);

    const row = await this.db.transaction(async (tx) => {
      const [p] = await tx
        .insert(properties)
        .values({
          ownerId: user.id,
          cityId,
          listingType: input.listingType,
          kind: input.kind,
          status: 'draft',
          ...texts,
          slugI18n,
          priceAmount: String(input.price),
          currency: input.currency,
          areaSqm: input.areaSqm == null ? null : String(input.areaSqm),
          bedrooms: input.bedrooms ?? null,
          bathrooms: input.bathrooms ?? null,
          location: point(input.location.lng, input.location.lat),
        })
        .returning();
      if (amenityIds.length) await tx.insert(propertyAmenities).values(amenityIds.map((amenityId) => ({ propertyId: p!.id, amenityId })));
      return p!;
    });
    return this.toEditable(row);
  }

  async update(id: string, user: AuthUser, body: unknown) {
    const row = await this.loadOwned(id, user);
    if (row.status === 'archived') throw invalidTransition();
    const input = validate(updateListingSchema, body);

    const texts = await this.resolveTexts(input, row, input.autoTranslate ?? false, input.approveTranslations ?? []);
    const textChanged =
      !sameText(texts.titleI18n, row.titleI18n) || !sameText(texts.descriptionI18n, row.descriptionI18n) || !sameText(texts.addressI18n, row.addressI18n);
    const sourceChanged = texts.translationSource.ar !== row.translationSource.ar || texts.translationSource.en !== row.translationSource.en;

    const patch: Partial<typeof properties.$inferInsert> = { ...texts };
    if (input.cityCode !== undefined) patch.cityId = await this.cityIdOf(input.cityCode);
    if (input.listingType !== undefined) patch.listingType = input.listingType;
    if (input.kind !== undefined) patch.kind = input.kind;
    if (input.price !== undefined) patch.priceAmount = String(input.price);
    if (input.currency !== undefined) patch.currency = input.currency;
    if (input.areaSqm !== undefined) patch.areaSqm = input.areaSqm == null ? null : String(input.areaSqm);
    if (input.bedrooms !== undefined) patch.bedrooms = input.bedrooms;
    if (input.bathrooms !== undefined) patch.bathrooms = input.bathrooms;
    if (input.location !== undefined) patch.location = point(input.location.lng, input.location.lat);
    // Slugs follow the title until the listing is first published, then stay stable (shared links, SEO).
    if (!row.publishedAt && !sameText(texts.titleI18n, row.titleI18n)) patch.slugI18n = await this.uniqueSlugs(texts.titleI18n, row.id);
    // Changing public text re-enters moderation.
    if (row.status === 'published' && (textChanged || sourceChanged)) {
      patch.status = 'pending_review';
      patch.submittedAt = new Date();
    }
    const amenityIds = input.amenities !== undefined ? await this.amenityIdsOf(input.amenities) : undefined;

    const updated = await this.db.transaction(async (tx) => {
      const [p] = await tx.update(properties).set(patch).where(eq(properties.id, row.id)).returning();
      if (amenityIds) {
        await tx.delete(propertyAmenities).where(eq(propertyAmenities.propertyId, row.id));
        if (amenityIds.length) await tx.insert(propertyAmenities).values(amenityIds.map((amenityId) => ({ propertyId: row.id, amenityId })));
      }
      return p!;
    });
    return this.toEditable(updated);
  }

  async submit(id: string, user: AuthUser) {
    const row = await this.loadOwned(id, user);
    if (row.status !== 'draft') throw invalidTransition();
    const [p] = await this.db
      .update(properties)
      .set({ status: 'pending_review', submittedAt: new Date(), reviewNote: null })
      .where(and(eq(properties.id, id), eq(properties.status, 'draft')))
      .returning();
    if (!p) throw invalidTransition();
    return this.toEditable(p);
  }

  async archive(id: string, user: AuthUser) {
    const row = await this.loadOwned(id, user);
    if (row.status === 'archived') throw invalidTransition();
    const [p] = await this.db.update(properties).set({ status: 'archived' }).where(eq(properties.id, id)).returning();
    return this.toEditable(p!);
  }

  // ───────────────────────── moderation (admin) ─────────────────────────
  async reviewQueue(status: PropertyRow['status'] = 'pending_review') {
    const rows = await this.db
      .select()
      .from(properties)
      .where(eq(properties.status, status))
      .orderBy(asc(properties.submittedAt), asc(properties.createdAt))
      .limit(100);
    return Promise.all(rows.map((r) => this.toEditable(r)));
  }

  async approve(id: string, admin: AuthUser) {
    const row = await this.loadOwned(id, admin);
    if (row.status !== 'pending_review') throw invalidTransition();
    if (locales.some((l) => row.translationSource[l] === 'machine')) throw new AppError('LISTING_TRANSLATION_REVIEW_REQUIRED', 409);
    const now = new Date();
    const [p] = await this.db
      .update(properties)
      .set({ status: 'published', publishedAt: row.publishedAt ?? now, reviewedAt: now, reviewedBy: admin.id, reviewNote: null })
      .where(and(eq(properties.id, id), eq(properties.status, 'pending_review')))
      .returning();
    if (!p) throw invalidTransition();
    return this.toEditable(p);
  }

  async reject(id: string, admin: AuthUser, body: unknown) {
    const { note } = validate(rejectSchema, body);
    const row = await this.loadOwned(id, admin);
    if (row.status !== 'pending_review') throw invalidTransition();
    const [p] = await this.db
      .update(properties)
      .set({ status: 'draft', reviewNote: note, reviewedAt: new Date(), reviewedBy: admin.id })
      .where(and(eq(properties.id, id), eq(properties.status, 'pending_review')))
      .returning();
    if (!p) throw invalidTransition();
    return this.toEditable(p);
  }
}
