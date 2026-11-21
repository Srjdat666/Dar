import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import type { Locale } from '@realestate/i18n';
import { AppError } from '../../common/app-error';
import { ReqLocale } from '../../common/locale.decorator';
import { validate } from '../../common/validate';
import { toPublicUser, UsersService } from '../users/users.service';
import { loginSchema, refreshSchema, registerSchema, updateMeSchema } from './auth.dto';
import { AuthService } from './auth.service';
import { type AuthUser, CurrentUser, Public } from './decorators';

@Controller('v1/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** POST /v1/auth/register → 201 { user, accessToken, refreshToken, expiresIn } */
  @Public()
  @Post('register')
  register(@Body() body: unknown, @ReqLocale() locale: Locale) {
    return this.auth.register(validate(registerSchema, body), locale);
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() body: unknown) {
    const { email, password } = validate(loginSchema, body);
    return this.auth.login(email, password);
  }

  /** Rotates the refresh token. Re-using an old one revokes every session in its family. */
  @Public()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() body: unknown) {
    return this.auth.refresh(validate(refreshSchema, body).refreshToken);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Body() body: unknown) {
    await this.auth.logout(validate(refreshSchema, body).refreshToken);
  }
}

@Controller('v1/users/me')
export class MeController {
  constructor(
    private readonly users: UsersService,
    private readonly auth: AuthService,
  ) {}

  @Get()
  async me(@CurrentUser() current: AuthUser) {
    const user = await this.users.findById(current.id);
    if (!user) throw new AppError('UNAUTHENTICATED', 401);
    return toPublicUser(user);
  }

  /** Returns a fresh access token too — its `locale` claim must follow preferred_locale changes. */
  @Patch()
  async update(@CurrentUser() current: AuthUser, @Body() body: unknown) {
    const user = await this.users.update(current.id, validate(updateMeSchema, body));
    return { user: toPublicUser(user), accessToken: await this.auth.accessTokenFor(user) };
  }
}
