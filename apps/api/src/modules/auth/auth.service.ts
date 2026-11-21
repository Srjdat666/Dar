import { Injectable } from '@nestjs/common';
import { withText, type Locale } from '@realestate/i18n';
import { AppError } from '../../common/app-error';
import { toPublicUser, UsersService, type UserRow } from '../users/users.service';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';

const claimsOf = (u: UserRow) => ({ sub: u.id, role: u.role, locale: u.preferredLocale });

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
  ) {}

  private async session(user: UserRow, familyId?: string) {
    return { user: toPublicUser(user), ...(await this.tokens.issuePair(claimsOf(user), familyId)) };
  }

  async register(
    input: { email: string; password: string; fullName: string; role: 'buyer' | 'agent'; preferredLocale?: Locale },
    requestLocale: Locale,
  ) {
    const user = await this.users.create({
      email: input.email,
      // One name at sign-up, filed under the language its script belongs to; the other can be added later.
      fullNameI18n: withText(null, input.fullName),
      role: input.role,
      preferredLocale: input.preferredLocale ?? requestLocale,
      passwordHash: await this.passwords.hash(input.password),
    });
    return this.session(user);
  }

  async login(email: string, password: string) {
    const user = await this.users.findByEmail(email);
    const { ok, needsRehash } = await this.passwords.verify(user?.passwordHash ?? null, password);
    // Same error for "no such user" and "wrong password" — no account enumeration.
    if (!user || !ok) throw new AppError('AUTH_INVALID_CREDENTIALS', 401);
    if (needsRehash) await this.users.update(user.id, { passwordHash: await this.passwords.hash(password) });
    return this.session(user);
  }

  async refresh(refreshToken: string) {
    const { userId, familyId } = await this.tokens.consumeRefresh(refreshToken);
    const user = await this.users.findById(userId);
    if (!user) throw new AppError('AUTH_REFRESH_INVALID', 401);
    return this.session(user, familyId); // same family → reuse detection keeps working
  }

  logout(refreshToken: string) {
    return this.tokens.revokeByToken(refreshToken);
  }

  /** Fresh access token after profile changes (e.g. preferred language) so claims aren't stale. */
  accessTokenFor(user: UserRow) {
    return this.tokens.signAccess(claimsOf(user));
  }
}
