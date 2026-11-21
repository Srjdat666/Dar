import { Inject, Injectable } from '@nestjs/common';
import { desc, eq, sql } from 'drizzle-orm';
import { users } from '@realestate/db';
import { localeOfText, locales, pick, type Locale, type LocalizedName } from '@realestate/i18n';
import { AppError } from '../../common/app-error';
import { DB, type Db } from '../../db/db.module';
import type { Role } from '../auth/token.service';

export type UserRow = typeof users.$inferSelect;

/** The only user shape that ever leaves the API (never the password hash). */
export function toPublicUser(u: UserRow) {
  return {
    id: u.id,
    email: u.email,
    /** Display name, in the user's own preferred language when they have it. */
    fullName: pick(u.fullNameI18n, u.preferredLocale),
    fullNameI18n: u.fullNameI18n,
    phone: u.phone,
    role: u.role,
    preferredLocale: u.preferredLocale,
    emailVerified: !!u.emailVerifiedAt,
    createdAt: u.createdAt,
  };
}
export type PublicUser = ReturnType<typeof toPublicUser>;

const isUniqueViolation = (err: unknown): boolean => {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === '23505' || e?.cause?.code === '23505';
};
const isCheckViolation = (err: unknown): boolean => {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === '23514' || e?.cause?.code === '23514';
};

@Injectable()
export class UsersService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async findByEmail(email: string): Promise<UserRow | undefined> {
    const [u] = await this.db.select().from(users).where(eq(users.email, email)).limit(1);
    return u;
  }

  async findById(id: string): Promise<UserRow | undefined> {
    const [u] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return u;
  }

  async create(input: { email: string; passwordHash: string; fullNameI18n: LocalizedName; role: Role; preferredLocale: Locale }) {
    try {
      const [u] = await this.db.insert(users).values(input).returning();
      return u!;
    } catch (err) {
      if (isUniqueViolation(err)) throw new AppError('AUTH_EMAIL_TAKEN', 409);
      throw err;
    }
  }

  /**
   * `fullName` (one string) lands under the locale of its script; `fullNameI18n` sets languages explicitly,
   * and an empty string removes that language. Both merge atomically in SQL — the other language is kept.
   * The `localized_name` domain rejects removing the last remaining language.
   */
  async update(
    id: string,
    input: Partial<Pick<UserRow, 'phone' | 'preferredLocale' | 'passwordHash'>> & { fullName?: string; fullNameI18n?: LocalizedName },
  ) {
    const { fullName, fullNameI18n, ...patch } = input;
    const names: LocalizedName = { ...(fullNameI18n ?? {}) };
    if (fullName !== undefined) names[localeOfText(fullName)] = fullName.trim();
    const set = Object.fromEntries(Object.entries(names).filter(([, v]) => v?.trim()));
    const remove = locales.filter((l) => names[l] !== undefined && !names[l]?.trim());

    const values: Record<string, unknown> = { ...patch };
    if (Object.keys(set).length || remove.length) {
      values.fullNameI18n = sql`(${users.fullNameI18n} || ${JSON.stringify(set)}::jsonb) - ${sql.raw(`'{${remove.join(',')}}'`)}::text[]`;
    }
    try {
      const [u] = await this.db.update(users).set(values).where(eq(users.id, id)).returning();
      if (!u) throw new AppError('UNAUTHENTICATED', 401);
      return u;
    } catch (err) {
      if (isUniqueViolation(err)) throw new AppError('FIELD_INVALID', 409);
      if (isCheckViolation(err)) throw new AppError('VALIDATION_FAILED', 400, undefined, { fullNameI18n: { code: 'FIELD_REQUIRED' } });
      throw err;
    }
  }

  async list(limit = 50) {
    const rows = await this.db.select().from(users).orderBy(desc(users.createdAt)).limit(limit);
    return rows.map((u) => toPublicUser(u));
  }
}
