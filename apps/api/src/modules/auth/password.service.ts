import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { scryptSync, timingSafeEqual } from 'node:crypto';

/**
 * argon2id for all new hashes. Legacy `scrypt$salt$hash` (from the Phase 0 seed) still verifies
 * and is flagged for transparent re-hashing on the next successful login.
 */
@Injectable()
export class PasswordService {
  /** Verifying against this keeps login timing identical for unknown emails (no user enumeration). */
  private readonly dummyHash = hash('timing-equaliser-not-a-real-password');

  hash(password: string): Promise<string> {
    return hash(password); // @node-rs/argon2 defaults to argon2id
  }

  async verify(stored: string | null, password: string): Promise<{ ok: boolean; needsRehash: boolean }> {
    if (!stored) {
      await verify(await this.dummyHash, password).catch(() => false);
      return { ok: false, needsRehash: false };
    }
    if (stored.startsWith('scrypt$')) {
      const [, salt = '', expected = ''] = stored.split('$');
      const actual = scryptSync(password, Buffer.from(salt, 'base64'), 64);
      const exp = Buffer.from(expected, 'base64');
      const ok = exp.length === actual.length && timingSafeEqual(actual, exp);
      return { ok, needsRehash: ok };
    }
    return { ok: await verify(stored, password).catch(() => false), needsRehash: false };
  }
}
