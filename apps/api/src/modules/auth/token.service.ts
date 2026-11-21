import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { errors as joseErrors, jwtVerify, SignJWT } from 'jose';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { refreshTokens } from '@realestate/db';
import type { Locale } from '@realestate/i18n';
import { AppError } from '../../common/app-error';
import { DB, type Db } from '../../db/db.module';

export type Role = 'admin' | 'buyer' | 'agent';
export type AccessClaims = { sub: string; role: Role; locale: Locale };
export type TokenPair = { accessToken: string; refreshToken: string; expiresIn: number };

const ACCESS_TTL_S = 15 * 60;
const REFRESH_TTL_DAYS = 30;
/**
 * A rotated refresh token presented again within this window is treated as a benign race
 * (two tabs / parallel requests refreshing at once), not as theft.
 */
const REUSE_GRACE_S = 30;
const ISSUER = 'dar-api';
const AUDIENCE = 'dar';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

@Injectable()
export class TokenService {
  private readonly logger = new Logger(TokenService.name);
  private readonly key: Uint8Array;

  constructor(@Inject(DB) private readonly db: Db) {
    const secret = process.env.JWT_ACCESS_SECRET;
    if (!secret || secret.length < 32) {
      if (process.env.NODE_ENV === 'production') throw new Error('JWT_ACCESS_SECRET must be set (>= 32 chars)');
      this.logger.warn('JWT_ACCESS_SECRET missing/short — using an insecure dev key');
    }
    this.key = new TextEncoder().encode(secret ?? 'insecure-dev-key-insecure-dev-key!!');
  }

  // ───────── access tokens (stateless JWT) ─────────
  signAccess(claims: AccessClaims): Promise<string> {
    return new SignJWT({ role: claims.role, locale: claims.locale })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(claims.sub)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_TTL_S}s`)
      .sign(this.key);
  }

  async verifyAccess(token: string): Promise<AccessClaims> {
    try {
      const { payload } = await jwtVerify(token, this.key, { issuer: ISSUER, audience: AUDIENCE, algorithms: ['HS256'] });
      return { sub: payload.sub!, role: payload.role as Role, locale: payload.locale as Locale };
    } catch (err) {
      if (err instanceof joseErrors.JWTExpired) throw new AppError('AUTH_TOKEN_EXPIRED', 401);
      throw new AppError('UNAUTHENTICATED', 401);
    }
  }

  // ───────── refresh tokens (opaque, hashed at rest, rotated, family-revoked on reuse) ─────────
  private async issueRefresh(userId: string, familyId: string = randomUUID()): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.db.insert(refreshTokens).values({
      userId,
      familyId,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + REFRESH_TTL_DAYS * 86_400_000),
    });
    return token;
  }

  async issuePair(claims: AccessClaims, familyId?: string): Promise<TokenPair> {
    const [accessToken, refreshToken] = await Promise.all([this.signAccess(claims), this.issueRefresh(claims.sub, familyId)]);
    return { accessToken, refreshToken, expiresIn: ACCESS_TTL_S };
  }

  /**
   * Consume a refresh token. Returns the owning user id + family so the caller can issue a new pair.
   * - unknown / expired → AUTH_REFRESH_INVALID
   * - already rotated (outside the grace window) → revoke the WHOLE family → AUTH_REFRESH_REUSED
   */
  async consumeRefresh(token: string): Promise<{ userId: string; familyId: string }> {
    const [row] = await this.db.select().from(refreshTokens).where(eq(refreshTokens.tokenHash, sha256(token))).limit(1);
    // Revoked (logout / theft) is final — no grace window, ever.
    if (!row || row.revokedAt || row.expiresAt <= new Date()) throw new AppError('AUTH_REFRESH_INVALID', 401);

    if (row.rotatedAt) {
      const withinGrace = Date.now() - row.rotatedAt.getTime() < REUSE_GRACE_S * 1000;
      if (withinGrace) return { userId: row.userId, familyId: row.familyId };
      await this.revokeFamily(row.familyId);
      this.logger.warn(`Refresh token reuse detected — family ${row.familyId} revoked (user ${row.userId})`);
      throw new AppError('AUTH_REFRESH_REUSED', 401);
    }

    // Conditional update = atomic claim; a concurrent request that loses the race re-reads and takes the grace path.
    const claimed = await this.db
      .update(refreshTokens)
      .set({ rotatedAt: new Date() })
      .where(and(eq(refreshTokens.id, row.id), isNull(refreshTokens.rotatedAt), isNull(refreshTokens.revokedAt)))
      .returning({ id: refreshTokens.id });
    if (claimed.length === 0) return this.consumeRefresh(token);

    return { userId: row.userId, familyId: row.familyId };
  }

  async revokeFamily(familyId: string) {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
  }

  /** Logout: revoke the session (family) this token belongs to. Unknown tokens are ignored. */
  async revokeByToken(token: string) {
    const [row] = await this.db
      .select({ familyId: refreshTokens.familyId })
      .from(refreshTokens)
      .where(and(eq(refreshTokens.tokenHash, sha256(token)), gt(refreshTokens.expiresAt, new Date())))
      .limit(1);
    if (row) await this.revokeFamily(row.familyId);
  }
}
