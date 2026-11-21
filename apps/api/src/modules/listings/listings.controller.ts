import { Controller, Get, Param, Query } from '@nestjs/common';
import type { Locale } from '@realestate/i18n';
import { ReqLocale } from '../../common/locale.decorator';
import { Public } from '../auth/decorators';
import { ListingsService } from './listings.service';

/** Public catalogue: published listings only, shaped for one language. */
@Public()
@Controller('v1/listings')
export class ListingsController {
  constructor(private readonly listings: ListingsService) {}

  /** GET /v1/listings?limit=12  (localized via X-Locale / ?lang= / user preference / Accept-Language) */
  @Get()
  async list(@ReqLocale() locale: Locale, @Query('limit') limit?: string) {
    const n = Math.min(Math.max(Number(limit) || 12, 1), 50);
    return { locale, items: await this.listings.listPublished(locale, n) };
  }

  /** GET /v1/listings/lookups — cities & amenities in the request language (editor dropdowns, filters). */
  @Get('lookups')
  lookups(@ReqLocale() locale: Locale) {
    return this.listings.lookups(locale);
  }

  /** GET /v1/listings/:idOrSlug — accepts the id or the slug in EITHER language. */
  @Get(':idOrSlug')
  get(@ReqLocale() locale: Locale, @Param('idOrSlug') idOrSlug: string) {
    return this.listings.getOne(locale, idOrSlug);
  }
}
