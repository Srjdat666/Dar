import type { ErrorCode } from '@realestate/i18n';

export type FieldError = { code: ErrorCode; params?: Record<string, string | number> };

/** Throw this from any module. The filter localizes it — services never build user-facing text. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly status: number = 400,
    readonly params?: Record<string, string | number>,
    /** Per-field validation errors, localized individually by the filter. */
    readonly fields?: Record<string, FieldError>,
  ) {
    super(code);
  }
}
