import type { z, ZodIssue } from 'zod';
import { AppError, type FieldError } from './app-error';

/** Map a zod issue to a stable, translatable field error code. */
function toFieldError(issue: ZodIssue): FieldError {
  switch (issue.code) {
    case 'invalid_type':
      return issue.received === 'undefined' || issue.received === 'null'
        ? { code: 'FIELD_REQUIRED' }
        : { code: 'FIELD_INVALID' };
    case 'invalid_string':
      return issue.validation === 'email' ? { code: 'FIELD_INVALID_EMAIL' } : { code: 'FIELD_INVALID' };
    case 'too_small':
      if (issue.type !== 'string') return { code: 'FIELD_INVALID' };
      return Number(issue.minimum) <= 1 ? { code: 'FIELD_REQUIRED' } : { code: 'FIELD_TOO_SHORT', params: { min: Number(issue.minimum) } };
    case 'too_big':
      return issue.type === 'string' ? { code: 'FIELD_TOO_LONG', params: { max: Number(issue.maximum) } } : { code: 'FIELD_INVALID' };
    default:
      return { code: 'FIELD_INVALID' };
  }
}

/** Parse a request body; on failure throw VALIDATION_FAILED with one localized message per field. */
export function validate<S extends z.ZodTypeAny>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;
  const fields: Record<string, FieldError> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || '_';
    fields[key] ??= toFieldError(issue); // first issue per field wins
  }
  throw new AppError('VALIDATION_FAILED', 400, undefined, fields);
}
