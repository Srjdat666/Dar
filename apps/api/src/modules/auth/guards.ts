import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { AppError } from '../../common/app-error';
import { IS_PUBLIC, ROLES } from './decorators';
import { type Role, TokenService } from './token.service';

/**
 * Global guard #1 — authentication.
 * - Verifies `Authorization: Bearer <jwt>`; required unless the route is @Public().
 * - On public routes a valid token is still read (optional auth), an invalid one is ignored.
 * - Applies the user's preferred_locale unless the client chose a language explicitly
 *   (?lang= or X-Locale). Final priority: explicit → user preference → Accept-Language → ar.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    const req = ctx.switchToHttp().getRequest<Request>();
    const res = ctx.switchToHttp().getResponse<Response>();

    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;
    if (!token) {
      if (isPublic) return true;
      throw new AppError('UNAUTHENTICATED', 401);
    }

    let claims;
    try {
      claims = await this.tokens.verifyAccess(token);
    } catch (err) {
      if (isPublic) return true;
      throw err;
    }

    req.user = { id: claims.sub, role: claims.role };
    if (!req.localeExplicit && claims.locale) {
      req.locale = claims.locale;
      res.setHeader('Content-Language', claims.locale);
    }
    return true;
  }
}

/** Global guard #2 — authorization (RBAC). No @Roles() → any authenticated (or public) caller. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, [ctx.getHandler(), ctx.getClass()]);
    if (!roles?.length) return true;
    const user = ctx.switchToHttp().getRequest<Request>().user;
    if (!user) throw new AppError('UNAUTHENTICATED', 401);
    if (!roles.includes(user.role)) throw new AppError('FORBIDDEN', 403);
    return true;
  }
}
