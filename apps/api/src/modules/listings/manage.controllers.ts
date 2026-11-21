import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import type { Locale } from '@realestate/i18n';
import { ReqLocale } from '../../common/locale.decorator';
import { type AuthUser, CurrentUser, Roles } from '../auth/decorators';
import { ListingsWriteService } from './listings-write.service';
import { ListingsService } from './listings.service';
import { MediaService } from './media.service';

/** Agent workspace: own listings in every status. Admins may act on any listing. */
@Controller('v1/agent/listings')
@Roles('agent', 'admin')
export class AgentListingsController {
  constructor(
    private readonly read: ListingsService,
    private readonly write: ListingsWriteService,
    private readonly media: MediaService,
  ) {}

  @Get()
  async mine(@CurrentUser() user: AuthUser, @ReqLocale() locale: Locale) {
    return { locale, items: await this.read.listByOwner(user.id, locale) };
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.write.create(user, body);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.write.getEditable(id, user);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.write.update(id, user, body);
  }

  @Post(':id/submit')
  @HttpCode(200)
  submit(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.write.submit(id, user);
  }

  @Post(':id/archive')
  @HttpCode(200)
  archive(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.write.archive(id, user);
  }

  // ── media ──
  @Post(':id/media/uploads')
  requestUpload(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.media.requestUpload(id, user, body);
  }

  @Post(':id/media')
  confirmUpload(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.media.confirm(id, user, body);
  }

  @Put(':id/media/order')
  reorder(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.media.reorder(id, user, body);
  }

  @Delete(':id/media/:mediaId')
  @HttpCode(204)
  async removeMedia(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('mediaId', new ParseUUIDPipe({ errorHttpStatusCode: 404 })) mediaId: string,
  ) {
    await this.media.remove(id, mediaId, user);
  }
}

/** Moderation queue. */
@Controller('v1/admin/listings')
@Roles('admin')
export class AdminListingsController {
  constructor(private readonly write: ListingsWriteService) {}

  @Get()
  async queue(@Query('status') status?: string) {
    const allowed = ['draft', 'pending_review', 'published', 'archived'] as const;
    const s = allowed.find((x) => x === status) ?? 'pending_review';
    return { status: s, items: await this.write.reviewQueue(s) };
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(@CurrentUser() admin: AuthUser, @Param('id') id: string) {
    return this.write.approve(id, admin);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(@CurrentUser() admin: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.write.reject(id, admin, body);
  }
}
