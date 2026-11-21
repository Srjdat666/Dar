import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { amenities, cities, properties, propertyAmenities, propertyMedia } from '@realestate/db';
import { isMachineTranslated, locales, pick, type Locale, type LocalizedText } from '@realestate/i18n';
import { AppError } from '../../common/app-error';
import { DB, type Db } from '../../db/db.module';
import { StorageService } from '../storage/storage.service';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const excerpt = (text: string, max = 140) => (text.length > max ? `${text.slice(0, max).trimEnd()}…` : text);

/** Read side: everything here is shaped for ONE language. Writes live in ListingsWriteService. */
@Injectable()
export class ListingsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly storage: StorageService,
  ) {}

  private baseSelect() {
    return this.db
      .select({
        id: properties.id,
        slugI18n: properties.slugI18n,
        titleI18n: properties.titleI18n,
        descriptionI18n: properties.descriptionI18n,
        addressI18n: properties.addressI18n,
        translationSource: properties.translationSource,
        listingType: properties.listingType,
        kind: properties.kind,
        status: properties.status,
        reviewNote: properties.reviewNote,
        priceAmount: properties.priceAmount,
        currency: properties.currency,
        areaSqm: properties.areaSqm,
        bedrooms: properties.bedrooms,
        bathrooms: properties.bathrooms,
        lat: sql<number>`ST_Y(${properties.location}::geometry)`,
        lng: sql<number>`ST_X(${properties.location}::geometry)`,
        cityNameI18n: cities.nameI18n,
      })
      .from(properties)
      .innerJoin(cities, eq(cities.id, properties.cityId));
  }

  /** All images of the given listings, ordered (first = cover). */
  private async mediaFor(ids: string[]) {
    if (!ids.length) return new Map<string, { url: string; altI18n: Partial<LocalizedText> | null }[]>();
    const rows = await this.db
      .select({ propertyId: propertyMedia.propertyId, storageKey: propertyMedia.storageKey, altI18n: propertyMedia.altI18n })
      .from(propertyMedia)
      .where(inArray(propertyMedia.propertyId, ids))
      .orderBy(asc(propertyMedia.sortOrder));
    const map = new Map<string, { url: string; altI18n: Partial<LocalizedText> | null }[]>();
    for (const r of rows) {
      const list = map.get(r.propertyId) ?? [];
      list.push({ url: this.storage.publicUrl(r.storageKey), altI18n: r.altI18n });
      map.set(r.propertyId, list);
    }
    return map;
  }

  private toCard(row: Awaited<ReturnType<ListingsService['baseSelect']>>[number], locale: Locale, cover: string | null) {
    return {
      id: row.id,
      slug: row.slugI18n[locale],
      slugI18n: row.slugI18n,
      title: pick(row.titleI18n, locale),
      excerpt: excerpt(pick(row.descriptionI18n, locale)),
      listingType: row.listingType,
      kind: row.kind,
      city: pick(row.cityNameI18n, locale),
      price: { amount: row.priceAmount, currency: row.currency.trim() },
      areaSqm: row.areaSqm,
      bedrooms: row.bedrooms,
      bathrooms: row.bathrooms,
      cover,
      machineTranslated: isMachineTranslated(row.translationSource, locale),
    };
  }

  async listPublished(locale: Locale, limit: number) {
    const rows = await this.baseSelect().where(eq(properties.status, 'published')).orderBy(desc(properties.publishedAt)).limit(limit);
    const media = await this.mediaFor(rows.map((r) => r.id));
    return rows.map((r) => this.toCard(r, locale, media.get(r.id)?.[0]?.url ?? null));
  }

  async listByOwner(ownerId: string, locale: Locale) {
    const rows = await this.baseSelect().where(eq(properties.ownerId, ownerId)).orderBy(desc(properties.updatedAt));
    const media = await this.mediaFor(rows.map((r) => r.id));
    return rows.map((r) => ({
      ...this.toCard(r, locale, media.get(r.id)?.[0]?.url ?? null),
      status: r.status,
      reviewNote: r.reviewNote,
      // Which languages still need a human review before this can be published.
      needsReview: locales.filter((l) => isMachineTranslated(r.translationSource, l)),
    }));
  }

  async getOne(locale: Locale, idOrSlug: string) {
    const match = UUID_RE.test(idOrSlug)
      ? eq(properties.id, idOrSlug)
      : or(sql`${properties.slugI18n}->>'ar' = ${idOrSlug}`, sql`${properties.slugI18n}->>'en' = ${idOrSlug}`);

    const [row] = await this.baseSelect().where(and(match, eq(properties.status, 'published'))).limit(1);
    if (!row) throw new AppError('LISTING_NOT_FOUND', 404, { id: idOrSlug });

    const [amenityRows, media] = await Promise.all([
      this.db
        .select({ code: amenities.code, nameI18n: amenities.nameI18n, icon: amenities.icon })
        .from(propertyAmenities)
        .innerJoin(amenities, eq(amenities.id, propertyAmenities.amenityId))
        .where(eq(propertyAmenities.propertyId, row.id)),
      this.mediaFor([row.id]),
    ]);
    const images = (media.get(row.id) ?? []).map((m) => ({ url: m.url, altI18n: m.altI18n ? pick(m.altI18n, locale) : '' }));

    return {
      ...this.toCard(row, locale, images[0]?.url ?? null),
      description: pick(row.descriptionI18n, locale),
      addressI18n: row.addressI18n ? pick(row.addressI18n, locale) : null,
      location: { lat: Number(row.lat), lng: Number(row.lng) },
      amenities: amenityRows.map((a) => ({ code: a.code, name: pick(a.nameI18n, locale), icon: a.icon })),
      images,
    };
  }

  /** Lookups for editor dropdowns, localized. */
  async lookups(locale: Locale) {
    const [cityRows, amenityRows] = await Promise.all([
      this.db.select({ code: cities.code, nameI18n: cities.nameI18n, center: sql<string>`ST_AsText(${cities.center}::geometry)` }).from(cities),
      this.db.select({ code: amenities.code, nameI18n: amenities.nameI18n, icon: amenities.icon }).from(amenities),
    ]);
    const parse = (wkt: string | null) => {
      const m = wkt?.match(/POINT\(([-\d.]+) ([-\d.]+)\)/);
      return m ? { lng: Number(m[1]), lat: Number(m[2]) } : null;
    };
    return {
      cities: cityRows.map((c) => ({ code: c.code, name: pick(c.nameI18n, locale), center: parse(c.center) })),
      amenities: amenityRows.map((a) => ({ code: a.code, name: pick(a.nameI18n, locale), icon: a.icon })),
    };
  }
}
