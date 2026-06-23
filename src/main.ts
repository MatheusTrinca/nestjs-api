import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);

  app.setGlobalPrefix('api');

  app.useGlobalFilters(new AllExceptionsFilter());

  await app.listen(configService.getOrThrow<number>('PORT'));
}

void bootstrap().catch((error) => {
  console.error(error);
  process.exit(1);
});
