import { Module } from '@nestjs/common';
import { AdminListingsController, AgentListingsController } from './manage.controllers';
import { ListingsController } from './listings.controller';
import { ListingsWriteService } from './listings-write.service';
import { ListingsService } from './listings.service';
import { MediaService } from './media.service';

@Module({
  controllers: [ListingsController, AgentListingsController, AdminListingsController],
  providers: [ListingsService, ListingsWriteService, MediaService],
  exports: [ListingsService],
})
export class ListingsModule {}
