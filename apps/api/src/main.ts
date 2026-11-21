import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { I18nExceptionFilter } from './common/i18n-exception.filter';
import { localeMiddleware } from './common/locale.middleware';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({
    origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000',
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept-Language', 'X-Locale'],
    exposedHeaders: ['Content-Language'],
  });
  app.use(localeMiddleware); // resolves req.locale before any guard/handler runs
  app.useGlobalFilters(new I18nExceptionFilter());
  app.enableShutdownHooks();

  const port = Number(process.env.API_PORT ?? 4000);
  await app.listen(port);
  console.log(`API listening on http://localhost:${port}`);
}

bootstrap();
