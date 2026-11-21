import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { Locale } from '@realestate/i18n';

/** `@ReqLocale() locale: Locale` — the locale resolved by localeMiddleware. */
export const ReqLocale = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): Locale => ctx.switchToHttp().getRequest<Request>().locale,
);
