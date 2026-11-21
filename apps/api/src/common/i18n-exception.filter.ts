import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { defaultLocale, translateError, type ErrorCode } from '@realestate/i18n';
import { AppError, type FieldError } from './app-error';

const STATUS_TO_CODE: Record<number, ErrorCode> = {
  400: 'VALIDATION_FAILED',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'ROUTE_NOT_FOUND',
};

/**
 * Every error leaves the API as
 *   { error: { code, status, message, fields?: { [field]: { code, message } } } }
 * in the caller's language.
 */
@Catch()
export class I18nExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const locale = req.locale ?? defaultLocale;

    let status = 500;
    let code: ErrorCode = 'INTERNAL_ERROR';
    let params: Record<string, string | number> | undefined;
    let fields: Record<string, FieldError> | undefined;

    if (exception instanceof AppError) {
      ({ status, code, params, fields } = exception);
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = STATUS_TO_CODE[status] ?? 'INTERNAL_ERROR';
    }
    if (status >= 500) this.logger.error(exception);

    res
      .status(status)
      .setHeader('Content-Language', locale)
      .json({
        error: {
          code,
          status,
          message: translateError(locale, code, params),
          ...(fields && {
            fields: Object.fromEntries(
              Object.entries(fields).map(([k, f]) => [k, { code: f.code, message: translateError(locale, f.code, f.params) }]),
            ),
          }),
        },
      });
  }
}
