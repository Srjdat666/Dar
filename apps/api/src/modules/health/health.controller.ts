import { Controller, Get, Inject } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Locale } from '@realestate/i18n';
import { ReqLocale } from '../../common/locale.decorator';
import { DB, type Db } from '../../db/db.module';
import { Public } from '../auth/decorators';

@Public()
@Controller('health')
export class HealthController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  async health(@ReqLocale() locale: Locale) {
    const started = Date.now();
    await this.db.execute(sql`SELECT 1`);
    return { status: 'ok', locale, db: { up: true, latencyMs: Date.now() - started } };
  }
}
