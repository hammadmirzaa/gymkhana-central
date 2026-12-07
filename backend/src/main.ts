import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { uploadRoot } from './common/files.js';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { config } from './config.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn', 'log'] });
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  // photos, cheque scans and letters are shown from here (the old API served the same folder at /Upload)
  app.useStaticAssets(uploadRoot(), { prefix: '/Upload', index: false, dotfiles: 'deny' });
  app.enableCors({ origin: config.corsOrigins, credentials: true });
  app.getHttpAdapter().getInstance().set('trust proxy', 1);
  await app.listen(config.port);
  console.log(`GymKhana API listening on http://localhost:${config.port}`);
}
await bootstrap();
