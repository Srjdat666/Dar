import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

export * from './schema';
export { schema };

export const DEFAULT_DATABASE_URL = 'postgres://app:app_dev_pw@localhost:5433/realestate';

export function createDb(url = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL, options?: { max?: number }) {
  const client = postgres(url, { max: options?.max ?? 10, onnotice: () => {} });
  const db = drizzle(client, { schema, casing: 'snake_case' });
  return { db, client };
}

export type Db = ReturnType<typeof createDb>['db'];
