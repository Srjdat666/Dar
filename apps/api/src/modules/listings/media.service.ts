import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { propertyMedia } from '@realestate/db';
import { AppError } from '../../common/app-error';
import { validate } from '../../common/validate';
import { DB, type Db } from '../../db/db.module';
import type { AuthUser } from '../auth/decorators';
import { StorageService } from '../storage/storage.service';
import { confirmMediaSchema, reorderMediaSchema, uploadRequestSchema } from './listing.dto';
import { ListingsWriteService } from './listings-write.service';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGES_PER_LISTING = 20;

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' };

/** Identify the real file type from its first bytes — a client-declared Content-Type is not trusted. */
function sniff(b: Uint8Array): string | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(4, 8) === 'ftyp' && ['avif', 'avis'].includes(ascii(8, 12))) return 'image/avif';
  return null;
}

/**
 * Upload flow (no bytes through the API):
 *  1. POST …/media/uploads {mimeType}       → presigned PUT url + storageKey (10 min)
 *  2. client PUTs the file directly to S3
 *  3. POST …/media {storageKey, alt?}        → verified (exists, size, real image type) and attached
 */
@Injectable()
export class MediaService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly storage: StorageService,
    private readonly listings: ListingsWriteService,
  ) {}

  private async count(propertyId: string) {
    const [r] = await this.db.select({ n: sql<number>`count(*)::int` }).from(propertyMedia).where(eq(propertyMedia.propertyId, propertyId));
    return r?.n ?? 0;
  }

  async requestUpload(listingId: string, user: AuthUser, body: unknown) {
    const { mimeType } = validate(uploadRequestSchema, body);
    const listing = await this.listings.loadOwned(listingId, user);
    const ext = EXT[mimeType.toLowerCase()];
    if (!ext) throw new AppError('MEDIA_TYPE_NOT_ALLOWED', 415);
    if ((await this.count(listing.id)) >= MAX_IMAGES_PER_LISTING) throw new AppError('MEDIA_LIMIT_REACHED', 409, { max: MAX_IMAGES_PER_LISTING });

    const storageKey = `listings/${listing.id}/${randomUUID()}.${ext}`;
    return {
      storageKey,
      uploadUrl: await this.storage.presignPut(storageKey, 600),
      method: 'PUT',
      expiresIn: 600,
      maxBytes: MAX_IMAGE_BYTES,
    };
  }

  async confirm(listingId: string, user: AuthUser, body: unknown) {
    const { storageKey, altI18n } = validate(confirmMediaSchema, body);
    const listing = await this.listings.loadOwned(listingId, user);
    // The key must be one we issued for THIS listing (no attaching other listings' files or path tricks).
    if (!new RegExp(`^listings/${listing.id}/[0-9a-f-]{36}\\.(jpg|png|webp|avif)$`).test(storageKey)) {
      throw new AppError('VALIDATION_FAILED', 400, undefined, { storageKey: { code: 'FIELD_INVALID' } });
    }

    const head = await this.storage.head(storageKey);
    if (!head) throw new AppError('MEDIA_NOT_UPLOADED', 409);
    const reject = async (err: AppError) => {
      await this.storage.delete(storageKey);
      throw err;
    };
    if (head.size > MAX_IMAGE_BYTES) await reject(new AppError('MEDIA_TOO_LARGE', 413, { maxMb: MAX_IMAGE_BYTES / 1024 / 1024 }));
    const realType = sniff(await this.storage.firstBytes(storageKey));
    if (!realType) await reject(new AppError('MEDIA_TYPE_NOT_ALLOWED', 415));
    if ((await this.count(listing.id)) >= MAX_IMAGES_PER_LISTING) {
      await reject(new AppError('MEDIA_LIMIT_REACHED', 409, { max: MAX_IMAGES_PER_LISTING }));
    }

    const existing = await this.db.select({ id: propertyMedia.id }).from(propertyMedia).where(eq(propertyMedia.storageKey, storageKey)).limit(1);
    if (!existing.length) {
      const [{ next }] = (await this.db
        .select({ next: sql<number>`coalesce(max(${propertyMedia.sortOrder}) + 1, 0)::int` })
        .from(propertyMedia)
        .where(eq(propertyMedia.propertyId, listing.id))) as [{ next: number }];
      await this.db.insert(propertyMedia).values({
        propertyId: listing.id,
        storageKey,
        mimeType: realType!,
        sizeBytes: head.size,
        altI18n: altI18n ?? null,
        sortOrder: next,
      });
    }
    return this.listings.getEditable(listing.id, user);
  }

  /** First image = cover. */
  async reorder(listingId: string, user: AuthUser, body: unknown) {
    const { ids } = validate(reorderMediaSchema, body);
    const listing = await this.listings.loadOwned(listingId, user);
    const current = await this.db
      .select({ id: propertyMedia.id })
      .from(propertyMedia)
      .where(eq(propertyMedia.propertyId, listing.id))
      .orderBy(asc(propertyMedia.sortOrder));
    const known = new Set(current.map((m) => m.id));
    if (ids.length !== known.size || !ids.every((id) => known.has(id))) {
      throw new AppError('VALIDATION_FAILED', 400, undefined, { ids: { code: 'FIELD_INVALID' } });
    }
    await this.db.transaction(async (tx) => {
      for (const [i, id] of ids.entries()) await tx.update(propertyMedia).set({ sortOrder: i }).where(eq(propertyMedia.id, id));
    });
    return this.listings.getEditable(listing.id, user);
  }

  async remove(listingId: string, mediaId: string, user: AuthUser) {
    const listing = await this.listings.loadOwned(listingId, user);
    const [m] = await this.db
      .delete(propertyMedia)
      .where(and(eq(propertyMedia.propertyId, listing.id), eq(propertyMedia.id, mediaId)))
      .returning({ storageKey: propertyMedia.storageKey });
    if (!m) throw new AppError('MEDIA_NOT_FOUND', 404);
    await this.storage.delete(m.storageKey);
  }
}
