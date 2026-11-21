import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { DbModule } from './db/db.module';
import { AuthModule } from './modules/auth/auth.module';
import { JwtAuthGuard, RolesGuard } from './modules/auth/guards';
import { HealthController } from './modules/health/health.controller';
import { ListingsModule } from './modules/listings/listings.module';
import { StorageModule } from './modules/storage/storage.service';
import { TranslationModule } from './modules/translation/translation.module';
import { UsersModule } from './modules/users/users.module';

/**
 * Modular monolith: each feature module owns its tables and exposes a service interface.
 * Guards run in order: authentication (JwtAuthGuard) → authorization (RolesGuard).
 * Upcoming: search (ES + Redis), bookings, payments.
 */
@Module({
  imports: [DbModule, StorageModule, TranslationModule, UsersModule, AuthModule, ListingsModule],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
