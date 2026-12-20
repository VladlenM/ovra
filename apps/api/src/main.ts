import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { AppModule } from './app.module';
import { uiPassword } from './common/middleware/ui-password';
import { config } from './config';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn'] });
  app.useBodyParser('json', { limit: '20mb' });
  app.enableCors();
  app.enableShutdownHooks();

  // Open on purpose: lets Docker, Railway, Render or an uptime monitor check that Ovra is up.
  app.getHttpAdapter().getInstance().get('/health', (_req: any, res: any) => res.json({ ok: true }));
  if (config.ui) app.use(uiPassword(config.ui));

  // In production the built web app is served from the same port, so one process is all you run.
  if (existsSync(config.webDir)) {
    app.useStaticAssets(config.webDir);
    app.getHttpAdapter().getInstance().get(/^(?!\/(api|v1)\b).*/, (_req: any, res: any) => res.sendFile(join(config.webDir, 'index.html')));
  }

  await app.listen(config.port);
  console.log(config.dev
    ? `\n  Ovra is running → open http://localhost:5173  (API on :${config.port})\n`
    : `\n  Ovra is running → http://localhost:${config.port}${config.ui ? '  (the UI asks for a password)' : ''}\n`);
}

bootstrap();
